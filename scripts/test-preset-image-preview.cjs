// Run after npm run build: electron scripts/test-preset-image-preview.cjs
// Add --dev to also exercise the source HTML entry through a temporary Vite server.
// Exercise the production controller, preloads and renderer in real Electron.
const { app, BrowserWindow, session } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { registerLocalMediaScheme, installLocalMediaProtocol, toLocalMediaUrl } = require('../dist-electron/electron/ipc/local-media-protocol');
const { registerPresetImagePreview } = require('../dist-electron/electron/ipc/preset-image-preview');

const root = path.resolve(__dirname, '..');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'nai-preset-preview-test-'));
app.setPath('userData', profile);
registerLocalMediaScheme();
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(check, label) {
  for (let i = 0; i < 200; i++) {
    if (await check()) return;
    await delay(25);
  }
  throw new Error(`Timed out: ${label}`);
}

app.whenReady().then(async () => {
  const timeout = setTimeout(() => { console.error('Preview test timed out'); app.exit(1); }, 30_000);
  let parent;
  let devServer;
  try {
    let devServerUrl;
    if (process.argv.includes('--dev')) {
      const { createServer } = await import('vite');
      devServer = await createServer({
        root,
        server: { host: '127.0.0.1', port: 5179, strictPort: false, open: false },
      });
      await devServer.listen();
      devServerUrl = `http://127.0.0.1:${devServer.httpServer.address().port}/`;
    }
    await installLocalMediaProtocol();
    const firstFrames = new Map();
    const readLayout = `(()=>{
      const image=document.querySelector('.image-preview-stage img');
      const rect=image?.getBoundingClientRect();
      return { width:innerWidth,height:innerHeight,naturalWidth:image?.naturalWidth,
        image:rect&&{x:rect.x,y:rect.y,width:rect.width,height:rect.height},
        backgrounds:[document.documentElement,document.body,document.getElementById('root')].map(element=>getComputedStyle(element).backgroundColor) };
    })()`;
    app.on('browser-window-created', (_event, win) => {
      win.once('show', () => {
        if (win !== parent) firstFrames.set(win.id, win.webContents.executeJavaScript(readLayout));
      });
    });
    let delayedImages = 0, shownBeforeImageLoaded = false;
    session.defaultSession.webRequest.onBeforeRequest({ urls: ['nai-local://*/*'] }, (_details, callback) => {
      // Reproduce an uncached/slow reference image, rather than testing only a
      // tiny cached image that can load before the old premature ready signal.
      // Switching images in an already visible viewer is allowed. Only track
      // windows that were still preparing their first frame for this request.
      const openingPreviews = BrowserWindow.getAllWindows().filter(win => win !== parent && !win.isVisible());
      setTimeout(() => {
        if (openingPreviews.some(win => !win.isDestroyed() && win.isVisible())) shownBeforeImageLoaded = true;
        delayedImages++;
        callback({});
      }, 250);
    });
    const images = [[360, 540, '#658c83'], [540, 360, '#d4b47e']].map(([width, height, color], index) => {
      const file = path.join(profile, `image-${index}.svg`);
      fs.writeFileSync(file, `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="${color}"/><text x="30" y="80" font-size="38">Preview ${index + 1}</text></svg>`);
      return { src: toLocalMediaUrl(file), alt: `Reference ${index + 1}` };
    });
    parent = new BrowserWindow({
      // Keep the test windows away from the user's desktop.
      x: -10000, y: -10000, width: 900, height: 650, show: false,
      titleBarStyle: 'hidden', titleBarOverlay: { color: '#00000000', symbolColor: '#f1f1eb', height: 38 },
      webPreferences: { preload: path.join(root, 'dist-electron/electron/preload.js'), sandbox: false },
    });
    registerPresetImagePreview({
      getParent: () => parent,
      getLanguage: () => 'zh-CN',
      preloadPath: path.join(root, 'dist-electron/electron/preset-image-preview-preload.js'),
      rendererPath: path.join(root, 'dist/preset-image-preview.html'),
      devServerUrl,
    });
    await parent.loadURL('data:text/html,<html><body>Native parent window</body></html>');
    parent.show();
    const initial = { bounds: parent.getBounds(), maximized: parent.isMaximized(), snapped: parent.isSnapped() };
    assert.equal(await parent.webContents.executeJavaScript('navigator.windowControlsOverlay.visible'), true);
    const run = code => parent.webContents.executeJavaScript(code);
    const state = () => ({ bounds: parent.getBounds(), maximized: parent.isMaximized(), snapped: parent.isSnapped() });
    const getChild = () => BrowserWindow.getAllWindows().find(win => win !== parent);
    async function open(index = 1, previewImages = images) {
      await run(`window.previewClosed=false; window.previewError=null;
        window.naiDesktop.openPresetImagePreview(${JSON.stringify({ images: previewImages, index })}).then(()=>{window.previewClosed=true;}, error=>{window.previewError=String(error);}); true;`);
      await until(async () => {
        const child = getChild();
        return child && child.isVisible() && await child.webContents.executeJavaScript('!!document.querySelector(".image-preview-stage img")?.naturalWidth');
      }, 'visible preview with loaded image');
      const child = getChild();
      assert.equal(child.getParentWindow(), parent);
      assert.equal(child.isModal(), true);
      assert.equal(child.isResizable(), false);
      assert.equal(parent.isEnabled(), false, 'modal must block accidental parent clicks');
      const bounds = child.getBounds(), parentBounds = parent.getBounds();
      assert.equal(bounds.x, parentBounds.x);
      assert.equal(bounds.y, parentBounds.y);
      // Windows can round the physical-pixel conversion up by a DIP at 125% DPI.
      assert.ok(bounds.width >= parentBounds.width && bounds.width <= parentBounds.width + 2);
      assert.ok(bounds.height >= parentBounds.height && bounds.height <= parentBounds.height + 2);
      assert.equal(await child.webContents.executeJavaScript('typeof window.naiDesktop'), 'undefined', 'preview must not expose main-window close');
      assert.equal(shownBeforeImageLoaded, false, 'preview must stay hidden until the image has decoded');
      const firstFrame = await firstFrames.get(child.id);
      assert.ok(firstFrame.naturalWidth > 0, 'first visible frame already has its image');
      assert.deepEqual(firstFrame.backgrounds, Array(3).fill('rgb(17, 19, 24)'), 'document edges share the native dark background');
      await delay(100);
      assert.deepEqual(await child.webContents.executeJavaScript(readLayout), firstFrame, 'viewport and fitted image do not jump after show');
      assert.deepEqual(state(), initial);
      return child;
    }
    async function verifyClosed() {
      await until(() => !getChild(), 'preview closed');
      await until(() => run('window.previewClosed'), 'open promise settled');
      assert.equal(parent.isDestroyed(), false);
      assert.equal(parent.isEnabled(), true);
      assert.deepEqual(state(), initial);
      assert.equal(await run('navigator.windowControlsOverlay.visible'), true, 'native Snap controls retained');
    }
    async function verifyWheelZoom(child) {
      let passiveWarnings = 0;
      const onConsole = event => { if (event.message.includes('passive event listener')) passiveWarnings++; };
      child.webContents.on('console-message', onConsole);
      const result = await child.webContents.executeJavaScript(`(async()=>{
        const stage=document.querySelector('.image-preview-stage'),image=stage.querySelector('img');
        const wait=()=>new Promise(resolve=>setTimeout(resolve,20));
        const read=()=>{
          const r=image.getBoundingClientRect(),m=new DOMMatrix(getComputedStyle(image).transform);
          return {left:r.left,top:r.top,zoom:m.a,panX:m.e,panY:m.f};
        };
        const wheel=(deltaY,x,y)=>{
          const event=new WheelEvent('wheel',{bubbles:true,cancelable:true,clientX:x,clientY:y,deltaY});
          stage.dispatchEvent(event);
          if(!event.defaultPrevented)throw new Error('Wheel scrolling was not canceled');
        };
        let maxDrift=0;
        for(const rapid of [false,true])for(const position of [{x:.22,y:.18},{x:.88,y:.92}]){
          const initial=read(),rect=image.getBoundingClientRect();
          const x=Math.round(rect.left+rect.width*position.x),y=Math.round(rect.top+rect.height*position.y);
          const point={x:x-initial.left,y:y-initial.top};
          for(let i=0;i<18;i++){
            wheel(-120,x,y);
            if(!rapid){
              await wait();const r=read();
              maxDrift=Math.max(maxDrift,Math.hypot(r.left+point.x*r.zoom-x,r.top+point.y*r.zoom-y));
            }
          }
          await wait();const enlarged=read();
          if(enlarged.zoom!==8)throw new Error('Zoom limit was not reached');
          maxDrift=Math.max(maxDrift,Math.hypot(enlarged.left+point.x*enlarged.zoom-x,enlarged.top+point.y*enlarged.zoom-y));
          const beforeZero=JSON.stringify(read());wheel(0,x,y);await wait();
          if(JSON.stringify(read())!==beforeZero)throw new Error('Horizontal wheel changed the view');
          for(let i=0;i<18;i++){
            wheel(120,x+i*7,y-i*5);
            if(!rapid){
              await wait();const r=read(),remaining=(r.zoom-1)/(enlarged.zoom-1);
              if(Math.hypot(r.panX-enlarged.panX*remaining,r.panY-enlarged.panY*remaining)>.1)throw new Error('Zoom-out did not return proportionally to fit');
            }
          }
          await wait();const final=read();
          if(final.zoom!==1||Math.hypot(final.left-initial.left,final.top-initial.top)>.1)throw new Error('Zoom-out did not restore fitted view');
        }
        return {maxDrift,aspect:image.naturalWidth/image.naturalHeight};
      })()`);
      assert.ok(result.maxDrift < .1, `cursor drift: ${result.maxDrift}px`);
      child.webContents.debugger.attach('1.3');
      try {
        const point = await child.webContents.executeJavaScript(`(()=>{const r=document.querySelector('.image-preview-stage img').getBoundingClientRect();return {x:r.left+r.width*.25,y:r.top+r.height*.25};})()`);
        for (const deltaY of [-120, 120]) {
          await child.webContents.debugger.sendCommand('Input.dispatchMouseEvent', { type: 'mouseWheel', ...point, deltaX: 0, deltaY });
          await delay(100);
          const zoom = await child.webContents.executeJavaScript(`new DOMMatrix(getComputedStyle(document.querySelector('.image-preview-stage img')).transform).a`);
          assert.ok(deltaY < 0 ? zoom > 1 : zoom === 1, 'native wheel changes zoom and returns to fit');
        }
      } finally {
        child.webContents.debugger.detach();
        child.webContents.removeListener('console-message', onConsole);
      }
      assert.equal(passiveWarnings, 0, 'wheel handler must be non-passive');
      console.log(`PASS: cursor-anchored wheel zoom, rapid input, shifted cursor on zoom-out, native wheel; aspect=${result.aspect}, drift=${result.maxDrift}px`);
    }

    let child = await open();
    let view = code => child.webContents.executeJavaScript(code);
    assert.equal(await view('document.querySelector(".image-preview-stage img").alt'), 'Reference 2');
    assert.equal(await view('document.querySelector(".image-preview-navigation").textContent.includes("上一页")'), true);
    assert.equal(await view('!!document.querySelector(".window-controls, .title-bar")'), false);
    await verifyWheelZoom(child);
    await view('document.querySelector("[aria-label=放大]").click()');
    await until(() => view('document.querySelector(".image-preview-zoom span").textContent==="125%"'), 'zoom');
    await view('document.querySelector(".image-preview-viewer").dispatchEvent(new KeyboardEvent("keydown",{key:"ArrowLeft",bubbles:true}));');
    await until(() => view('document.querySelector(".image-preview-stage img").alt==="Reference 1" && document.querySelector(".image-preview-zoom span").textContent==="100%"'), 'navigation resets zoom');
    await until(() => view('document.querySelector(".image-preview-stage img").naturalWidth===360'), 'portrait loaded');
    await verifyWheelZoom(child);
    await view('document.querySelector("[aria-label=放大]").click()');
    await delay(50);
    child.webContents.debugger.attach('1.3');
    const point = await view('(()=>{const r=document.querySelector(".image-preview-stage").getBoundingClientRect();return {x:Math.round(r.width/2),y:Math.round(r.height/2)}})()');
    await child.webContents.debugger.sendCommand('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount: 1 });
    await child.webContents.debugger.sendCommand('Input.dispatchMouseEvent', { type: 'mouseMoved', x: point.x, y: point.y + 45, buttons: 1 });
    await child.webContents.debugger.sendCommand('Input.dispatchMouseEvent', { type: 'mouseReleased', x: point.x, y: point.y + 45, button: 'left', clickCount: 1 });
    await delay(50);
    assert.notEqual(await view('new DOMMatrix(getComputedStyle(document.querySelector(".image-preview-stage img")).transform).f'), 0, 'zoomed image can be dragged');
    child.webContents.debugger.detach();
    const screenshot = path.join(root, '.tmp/preset-image-preview/preview.png');
    fs.mkdirSync(path.dirname(screenshot), { recursive: true });
    fs.writeFileSync(screenshot, (await child.webContents.capturePage()).toPNG());
    await view('document.querySelector(".preset-image-preview-close").click();');
    await verifyClosed();
    console.log('PASS: native parent controls retained; modal blocks parent; image selection, localized navigation, zoom, drag, close button');

    child = await open(0);
    await child.webContents.executeJavaScript('window.dispatchEvent(new KeyboardEvent("keydown",{key:"Escape",bubbles:true}));');
    await verifyClosed();
    child = await open(0);
    await child.webContents.executeJavaScript('document.querySelector(".image-preview-stage").click();');
    await verifyClosed();
    console.log('PASS: Escape and background close only the preview; reopen restores parent bounds and Snap state');
    assert.ok(delayedImages >= 3, 'regression exercised delayed image loads');
    console.log('PASS: delayed images stay hidden until decoded; first visible layout remains stable; document edges are dark');

    const invalid = await run(`window.naiDesktop.openPresetImagePreview({images:[{src:"https://example.com/image.png",alt:""}],index:0}).then(()=>false,()=>true)`);
    assert.equal(invalid, true);
    assert.equal(getChild(), undefined);
    const referenceSrc = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
    child = await open(0, [{ src: referenceSrc, alt: "Reference image" }]);
    assert.equal(await child.webContents.executeJavaScript('document.querySelector(".image-preview-stage img").src'), referenceSrc);
    await child.webContents.executeJavaScript('document.querySelector(".preset-image-preview-close").click();');
    await verifyClosed();
    console.log('PASS: uploaded raster reference image previews in the native viewer');
    child = await open(0);
    parent.destroy();
    await until(() => child.isDestroyed(), 'parent shutdown closes preview');
    console.log('PASS: unexposed URLs rejected; closing parent leaves no orphan preview');
    console.log(`Screenshot: ${screenshot}`);
    console.log(`PASS: ${devServerUrl ? 'development source entry' : 'production build entry'}`);
    clearTimeout(timeout);
    await devServer?.close();
    app.exit(0);
  } catch (error) {
    console.error(error);
    clearTimeout(timeout);
    await devServer?.close();
    app.exit(1);
  }
});
