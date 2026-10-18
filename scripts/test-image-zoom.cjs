// Run with the Vite renderer running: npx electron scripts/test-image-zoom.cjs
// Execute the production component and CSS, with only application services stubbed.
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const root = path.resolve(__dirname, '..');
const fixtureName = `image-zoom-test-${process.pid}`;
const fixture = path.join(root, '.tmp', fixtureName);
fs.mkdirSync(fixture, { recursive: true });
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'nai-image-zoom-')));
const source = fs.readFileSync(path.join(root, 'src/app/App.tsx'), 'utf8');
const component = source.slice(source.indexOf('type ViewableImage ='), source.indexOf('function ImageCanvas()'));
const stripComponent = source.slice(source.indexOf('function OutputImageStrip()'), source.indexOf('// ── Settings modal'));
fs.writeFileSync(path.join(fixture, 'index.html'), '<div id="root"></div><script type="module" src="./fixture.tsx"></script>');
fs.writeFileSync(path.join(fixture, 'fixture.tsx'), `
import React, {useRef,useState,useMemo,useEffect,useCallback,useSyncExternalStore} from 'react';
import {createRoot} from 'react-dom/client';
import {useVirtualizer} from '@tanstack/react-virtual';
import {movePreviewImage} from '/src/shared/images/image-order';
import clsx from 'clsx';
import {wallpaperText} from '/src/shared/wallpaper';
import {zoomImageAt, type ImageView} from '/src/shared/images/image-zoom';
import '/src/styles/styles.css';
let state:any = {settings:{language:'zh-CN'},history:[],activeTab:'generate',bootDone:false};
const listeners=new Set<()=>void>();
const useAppStore = (select:any) => select(useSyncExternalStore(callback=>{listeners.add(callback);return ()=>listeners.delete(callback);},()=>state));
useAppStore.getState=()=>state;
useAppStore.setState=(next:any)=>{state={...state,...(typeof next==='function'?next(state):next)};listeners.forEach(callback=>callback());};
state.selectImage=(item:any)=>useAppStore.setState({currentImage:item});
const AppPortal=({children}:any)=><>{children}</>;
const Button=({children,...props}:any)=><button {...props}>{children}</button>;
const desktopUiText = (_language:any,key:string) => key;
const adjacentPreviewImage = () => undefined;
${component}
${stripComponent}
const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="832" height="1216"><rect width="832" height="1216" fill="#ccc"/><circle cx="416" cy="220" r="15" fill="red"/><circle cx="640" cy="1140" r="15" fill="blue"/></svg>';
const image = {fileUrl:'data:image/svg+xml,'+encodeURIComponent(svg),width:832,height:1216};
const root = createRoot(document.getElementById('root')!);
window.resetZoomFixture = (key:number) => root.render(<div className="canvas-area" style={{position:'absolute',left:20,top:20,width:680,height:760}}><ZoomableImageStage key={key} image={image} alt="Zoom test"/></div>);
window.resetZoomFixture(0);
window.mountStrip=()=>{
  const items=Array.from({length:4},(_,i)=>({id:String(i),fileUrl:image.fileUrl,filePath:'image-'+i+'.png'}));
  useAppStore.setState({history:items,currentImage:items[3]});
  const host=document.createElement('div');host.style.cssText='position:absolute;left:20px;top:800px;width:680px;height:110px';document.body.append(host);
  createRoot(host).render(<OutputImageStrip/>);
};
window.stripOrder=()=>state.history.map((item:any)=>item.id).join(',');
`);

app.whenReady().then(async () => {
  const win = new BrowserWindow({show:false,width:900,height:950,webPreferences:{sandbox:true,backgroundThrottling:false,offscreen:true}});
  const timeout = setTimeout(() => {console.error('Zoom test timed out');app.exit(1);},30000);
  try {
    let passiveWarnings = 0;
    win.webContents.on('console-message', event => {
      if(event.message.includes('passive event listener')) passiveWarnings++;
      else if(event.level === 'error') console.log('renderer:', event.message);
    });
    await win.loadURL(`http://127.0.0.1:5173/.tmp/${fixtureName}/index.html`);
    const run = code => win.webContents.executeJavaScript(code);
    await run(`new Promise((resolve,reject)=>{let n=0;const timer=setInterval(()=>{if(document.querySelector('.zoom-image')?.complete&&document.querySelector('.zoom-frame')?.offsetHeight>0){clearInterval(timer);resolve(true);}else if(n++>100){clearInterval(timer);reject(new Error('Fixture did not load'));}},50);})`);
    await run(`(async()=>{
      const opened=[];
      window.naiDesktop={openImage:async url=>{opened.push(url);return {ok:true};}};
      const frame=document.querySelector('.zoom-frame'),shell=document.querySelector('.zoom-frame-shell');
      frame.dispatchEvent(new MouseEvent('click',{bubbles:true,button:0}));
      frame.dispatchEvent(new MouseEvent('dblclick',{bubbles:true,button:2}));
      shell.dispatchEvent(new MouseEvent('dblclick',{bubbles:true,button:0}));
      if(opened.length)throw new Error('Single click, right click or background opened image');
      frame.dispatchEvent(new MouseEvent('dblclick',{bubbles:true,button:0}));
      const r=frame.getBoundingClientRect();
      shell.dispatchEvent(new WheelEvent('wheel',{bubbles:true,cancelable:true,clientX:r.left+30,clientY:r.top+30,deltaY:-120}));
      await new Promise(resolve=>setTimeout(resolve,30));
      frame.dispatchEvent(new MouseEvent('dblclick',{bubbles:true,button:0}));
      if(opened.length!==2||opened.some(url=>url!==document.querySelector('.zoom-image').src))throw new Error('Double click did not open the current image');
    })()`);
    console.log('PASS: left double-click opens current image at fit and zoomed sizes; other clicks do not');
    await run(`(()=>{
      let nativeDrags=0;
      window.naiDesktop.startImageDrag=()=>nativeDrags++;
      const image=document.querySelector('.zoom-image');
      const drag=new DragEvent('dragstart',{bubbles:true,cancelable:true,dataTransfer:new DataTransfer()});
      image.dispatchEvent(drag);
      if(!drag.defaultPrevented||nativeDrags)throw new Error('Zoomed image started native drag-out');
      const frame=document.querySelector('.zoom-frame');
      const down=new MouseEvent('mousedown',{bubbles:true,cancelable:true,button:0});
      frame.dispatchEvent(down);
      if(!down.defaultPrevented)throw new Error('Zoomed mouse-down can start browser selection/drag');
    })()`);
    win.webContents.debugger.attach('1.3');
    const clickPoint = await run(`(()=>{window.openedImages=[];window.naiDesktop.openImage=async url=>{window.openedImages.push(url);return {ok:true};};const r=document.querySelector('.zoom-frame-shell').getBoundingClientRect();return {x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2)};})()`);
    for(const clickCount of [1,2]) {
      await win.webContents.debugger.sendCommand('Input.dispatchMouseEvent',{type:'mousePressed',...clickPoint,button:'left',clickCount});
      await win.webContents.debugger.sendCommand('Input.dispatchMouseEvent',{type:'mouseReleased',...clickPoint,button:'left',clickCount});
    }
    const openedCount = await run('window.openedImages.length');
    const beforeDrag = await run("getComputedStyle(document.querySelector('.zoom-frame')).transform");
    await win.webContents.debugger.sendCommand('Input.dispatchMouseEvent',{type:'mousePressed',...clickPoint,button:'left',clickCount:1});
    await win.webContents.debugger.sendCommand('Input.dispatchMouseEvent',{type:'mouseMoved',x:clickPoint.x-25,y:clickPoint.y-25,buttons:1});
    await win.webContents.debugger.sendCommand('Input.dispatchMouseEvent',{type:'mouseReleased',x:clickPoint.x-25,y:clickPoint.y-25,button:'left',clickCount:1});
    await new Promise(resolve=>setTimeout(resolve,30));
    const dragState = await run("({transform:getComputedStyle(document.querySelector('.zoom-frame')).transform,opened:window.openedImages.length,panning:document.querySelector('.zoom-frame-shell').classList.contains('is-panning')})");
    if(dragState.transform===beforeDrag||dragState.opened!==openedCount||dragState.panning)throw new Error('Native drag failed or opened the image');
    win.webContents.debugger.detach();
    if(openedCount!==1)throw new Error(`Real zoomed double-click opened ${openedCount} images instead of 1`);
    console.log('PASS: native zoomed double-click sequence');
    const result = await run(`(async()=>{
      const wait = () => new Promise(r=>setTimeout(r,20));
      const read = () => {
        const frame=document.querySelector('.zoom-frame'),shell=document.querySelector('.zoom-frame-shell');
        const f=frame.getBoundingClientRect(),s=shell.getBoundingClientRect(),m=new DOMMatrix(getComputedStyle(frame).transform);
        return {left:f.left,top:f.top,width:f.width,height:f.height,zoom:m.a,panX:m.e,panY:m.f,shellLeft:s.left,shellTop:s.top,scrollX:shell.scrollLeft,scrollY:shell.scrollTop};
      };
      const results=[];
      let key=1;
      for(const rapid of [false,true]) for(const position of [{x:.5,y:.2},{x:.9,y:.98}]) {
        window.resetZoomFixture(key++); await wait(); await wait();
        const initial=read();
        const clientX=Math.round(initial.left+initial.width*position.x),clientY=Math.round(initial.top+initial.height*position.y);
        const point={x:clientX-initial.left,y:clientY-initial.top};
        const rows=[];
        for(const delta of [-120,120]) {
          for(let i=0;i<12;i++) {
            document.querySelector('.zoom-frame-shell').dispatchEvent(new WheelEvent('wheel',{bubbles:true,cancelable:true,clientX,clientY,deltaY:delta}));
            if(!rapid) {await wait(); const r=read();rows.push({...r,driftX:r.left+point.x*r.zoom-clientX,driftY:r.top+point.y*r.zoom-clientY});}
          }
          await wait(); const r=read();rows.push({...r,driftX:r.left+point.x*r.zoom-clientX,driftY:r.top+point.y*r.zoom-clientY});
        }
        results.push({rapid,position,initial,final:rows.at(-1),maxDrift:Math.max(...rows.map(r=>Math.hypot(r.driftX,r.driftY))),rows});
      }
      return results;
    })()`);
    fs.writeFileSync(path.join(fixture,'results.json'),JSON.stringify(result,null,2));
    for (const r of result) console.log(JSON.stringify({rapid:r.rapid,position:r.position,maxDrift:r.maxDrift,final:r.final}));
    if(result.some(r=>r.maxDrift>0.1))throw new Error('Cursor drift exceeds 0.1 CSS pixel');
    win.webContents.debugger.attach('1.3');
    for(const delay of [30,1]) {
      const anchor = await run(`(async()=>{window.resetZoomFixture(${1000}+${delay});await new Promise(r=>setTimeout(r,60));const r=document.querySelector('.zoom-frame').getBoundingClientRect();return {x:Math.round(r.left+r.width*.7),y:Math.round(r.top+r.height*.22)};})()`);
      const rows=[];
      await win.webContents.debugger.sendCommand('Input.dispatchMouseEvent',{type:'mouseMoved',x:anchor.x,y:anchor.y});
      for(const direction of [-1,1]) {
        for(let i=0;i<12;i++) {
          await win.webContents.debugger.sendCommand('Input.dispatchMouseEvent',{type:'mouseWheel',x:anchor.x,y:anchor.y,deltaY:120*direction,deltaX:0});
          await new Promise(r=>setTimeout(r,delay));
        }
        await new Promise(r=>setTimeout(r,100));
        rows.push(await run(`(()=>{const f=document.querySelector('.zoom-frame'),s=document.querySelector('.zoom-frame-shell'),r=f.getBoundingClientRect();return {transform:getComputedStyle(f).transform,left:r.left,top:r.top,scrollX:s.scrollLeft,scrollY:s.scrollTop};})()`));
      }
      console.log(JSON.stringify({native:true,delay,rows}));
      if(Number(rows[0].transform.match(/^matrix\(([^,]+)/)?.[1]) <= 1) throw new Error('Native zoom-in was not delivered');
      if(!rows.at(-1).transform.startsWith('matrix(1, 0, 0, 1,')) throw new Error('Native zoom-out did not return to fit');
    }
    win.webContents.debugger.detach();
    const changedAnchor = await run(`(async()=>{
      window.resetZoomFixture(2000);await new Promise(r=>setTimeout(r,60));
      const shell=document.querySelector('.zoom-frame-shell'),frame=document.querySelector('.zoom-frame');
      const initial=frame.getBoundingClientRect();
      const anchor={x:Math.round(initial.left+initial.width*.5),y:Math.round(initial.top+initial.height*.2)};
      const step=async(delta,x)=>{shell.dispatchEvent(new WheelEvent('wheel',{bubbles:true,clientX:x,clientY:anchor.y,deltaY:delta}));await new Promise(r=>setTimeout(r,20));};
      for(let i=0;i<12;i++)await step(-120,anchor.x);
      const start=new DOMMatrix(getComputedStyle(frame).transform);
      const rows=[];
      for(let i=0;i<13;i++){
        await step(120,anchor.x+15+i*7);
        const r=frame.getBoundingClientRect(),m=new DOMMatrix(getComputedStyle(frame).transform);
        const remaining=(m.a-1)/(start.a-1);
        rows.push({zoom:m.a,panX:m.e,panY:m.f,error:Math.hypot(m.e-start.e*remaining,m.f-start.f*remaining),left:r.left,top:r.top});
      }
      const final=rows.at(-1);
      if(Math.abs(final.left-initial.left)>.1||Math.abs(final.top-initial.top)>.1||final.zoom!==1)throw new Error('Image did not return to original position and size');
      return rows;
    })()`);
    console.log(JSON.stringify({cursorShift:15,rows:changedAnchor,passiveWarnings}));
    if(changedAnchor.some(r=>r.error>0.1))throw new Error('Zoom-out did not follow a linear path back to fit');
    if(passiveWarnings)throw new Error('Wheel scrolling was not canceled');
    console.log('PASS: cursor-anchored zoom-in and proportional return to fit, including native wheel input');
    await run('window.mountStrip()');
    await new Promise(resolve=>setTimeout(resolve,100));
    await run("document.querySelector('.output-image-strip').style.height='110px'");
    await new Promise(resolve=>setTimeout(resolve,40));
    const strip = await run(`(()=>{const buttons=[...document.querySelectorAll('.output-image-strip button')];const rects=buttons.map(b=>b.getBoundingClientRect());const selection=window.getSelection();const range=document.createRange();range.selectNodeContents(document.querySelector('#root'));selection.addRange(range);return {from:{x:rects[0].left+30,y:rects[0].top+30},to:{x:rects[2].left+30,y:rects[2].top+30},order:window.stripOrder()};})()`);
    win.webContents.debugger.attach('1.3');
    await win.webContents.debugger.sendCommand('Input.dispatchMouseEvent',{type:'mousePressed',...strip.from,button:'left',clickCount:1});
    await win.webContents.debugger.sendCommand('Input.dispatchMouseEvent',{type:'mouseMoved',...strip.to,buttons:1});
    await new Promise(resolve=>setTimeout(resolve,30));
    const preview = await run(`({count:document.querySelectorAll('.output-image-drag-preview').length,selection:window.getSelection().isCollapsed})`);
    if(preview.count!==1||!preview.selection)throw new Error('Thumbnail drag has missing/duplicate preview or selected content: '+JSON.stringify(preview));
    await win.webContents.debugger.sendCommand('Input.dispatchMouseEvent',{type:'mouseReleased',...strip.to,button:'left',clickCount:1});
    await new Promise(resolve=>setTimeout(resolve,30));
    const after = await run(`({order:window.stripOrder(),previews:document.querySelectorAll('.output-image-drag-preview').length})`);
    if(after.order===strip.order||after.previews)throw new Error('Thumbnail reorder failed or left a ghost preview');
    win.webContents.debugger.detach();
    console.log('PASS: native thumbnail reorder clears selection, shows one small preview, and removes it on release');
    clearTimeout(timeout);
    app.exit(0);
  } catch(error) {console.error(error);app.exit(1);}
});
