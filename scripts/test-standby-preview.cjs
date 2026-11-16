// Real Windows DWM integration. --interactive keeps a disposable test window open
// for taskbar/Peek inspection; it never reads or writes the user's app settings.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
if (!process.versions.electron) {
  if (process.platform !== 'win32') { console.log('Windows DWM integration skipped on this platform'); process.exit(0); }
  const env = {...process.env}; delete env.ELECTRON_RUN_AS_NODE;
  const profile = fs.mkdtempSync(path.join(os.tmpdir(),'nai-dwm-profile-')); env.NAI_STANDBY_TEST_PROFILE = profile;
  const child = require('node:child_process').spawn(require('electron'), [__filename, ...process.argv.slice(2)], {stdio:'inherit',env,windowsHide:true});
  child.on('exit', code => { fs.rmSync(profile,{recursive:true,force:true,maxRetries:5,retryDelay:100}); process.exitCode = code ?? 1; });
} else {
  const {app,BrowserWindow,nativeImage} = require('electron');
  const userData=process.env.NAI_STANDBY_TEST_PROFILE || fs.mkdtempSync(path.join(os.tmpdir(),'nai-dwm-profile-'));
  app.setPath('userData',userData);
  app.setAppUserModelId('com.novelai.standby-preview-test');
  app.whenReady().then(async () => {
    const interactive = process.argv.includes('--interactive');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(),'nai-dwm-test-'));
    let win;
    try {
      const {attachStandbyPreview,createDwmBindings} = require(path.join(process.argv.includes('--app-root') ? process.argv[process.argv.indexOf('--app-root')+1] : path.resolve(__dirname,'..'), 'dist-electron/electron/ipc/standby-preview.js'));
      const pixels = Buffer.alloc(640*400*4);
      for (let y=0;y<400;y++) for(let x=0;x<640;x++) {
        const i=(y*640+x)*4;
        // Cyan/orange makes a protected preview unambiguous next to the red UI.
        const color=x<320?[200,170,30]:[30,150,245];
        pixels[i]=color[0];pixels[i+1]=color[1];pixels[i+2]=color[2];pixels[i+3]=255;
      }
      const background = path.join(dir,'standby.png');
      fs.writeFileSync(background,nativeImage.createFromBitmap(pixels,{width:640,height:400}).toPNG());
      win = new BrowserWindow({title:'Standby preview verification',width:800,height:560,show:false,backgroundColor:'#b51230'});
      const {watchTaskView} = require(path.resolve(__dirname, '../dist-electron/electron/ipc/standby-task-view.js'));
      const stopTaskView = watchTaskView(() => {});
      win.once('closed', stopTaskView);
      const api=createDwmBindings();
      if(process.argv.includes('--app-root')) {
        const root=path.resolve(process.argv[process.argv.indexOf('--app-root')+1]).toLowerCase();
        const addon=Object.keys(require.cache).find(file=>file.toLowerCase().startsWith(root)&&file.endsWith('koffi.node'));
        if(!addon) throw new Error('Native addon was not loaded from the packaged resources');
        console.log('Packaged Koffi native addon loaded from app resources');
      }

      const realBitmap=api.bitmap;
      let provided=0;
      let expectedAspect;
      let minimizedChecks=0;
      api.bitmap=(hwnd,width,height,pixels,live)=>{
        if(win.isMinimized() && expectedAspect) {
          const error=Math.abs(width/height-expectedAspect);
          if(error > 2/height) throw new Error(`Minimized preview aspect changed: ${width}x${height}, expected aspect ${expectedAspect}`);
          minimizedChecks++;
        }
        if(pixels.length!==width*height*4) throw new Error('Wrong native bitmap length');
        if(pixels[3]!==255) throw new Error('Non-opaque native preview');
        realBitmap(hwnd,width,height,pixels,live); provided++;
      };
      const preview=attachStandbyPreview(win,()=>background,api);
      if(preview.status().mode!=='background') throw new Error(JSON.stringify(preview.status()));
      await win.loadURL('data:text/html;charset=utf-8,'+encodeURIComponent(`<title>Standby preview verification</title><body style="margin:0;background:#b51230;color:white;font:28px sans-serif"><main style="padding:60px"><h1>PRIVATE WORKSPACE</h1><p>System previews must show CYAN / ORANGE, never this red page.</p><p>This is a disposable test window.</p></main></body>`));
      win.showInactive();
      await new Promise(resolve=>setTimeout(resolve,300));
      // Exercise actual DWM setters through Electron's real native message hook.
      const koffi=require('koffi');
      const user=koffi.load('user32.dll');
      const post=user.func('int __stdcall PostMessageW(void *hwnd, uint32_t message, uintptr_t wParam, intptr_t lParam)');
      const send=async (...args)=>{ const before=provided;post(...args);for(let i=0;i<50&&provided===before;i++)await new Promise(resolve=>setTimeout(resolve,20)); };
      const handle=win.getNativeWindowHandle();const hwnd=handle.length===8?handle.readBigUInt64LE():BigInt(handle.readUInt32LE());
      if (!interactive) {
      await send(hwnd,0x0323,0,(120<<16)|80);
      await send(hwnd,0x0326,0,0);
      if(preview.status().mode!=='background'||provided<2) throw new Error(JSON.stringify({status:preview.status(),provided}));
      const visibleSize=api.clientSize(hwnd);
      expectedAspect=visibleSize.width/visibleSize.height;
      win.minimize();
      await send(hwnd,0x0323,0,(100<<16)|70);
      if(!win.isMinimized()||preview.status().mode!=='background'||provided<3) throw new Error('Minimized DWM submission failed');
      await send(hwnd,0x0326,0,0);
      if(minimizedChecks<2 || preview.status().mode!=='background') throw new Error('Minimized thumbnail/Peek aspect checks did not complete');
      win.restore(); win.maximize();
      await new Promise(resolve=>setTimeout(resolve,100));
      const maximizedSize=api.clientSize(hwnd);
      expectedAspect=maximizedSize.width/maximizedSize.height;
      win.minimize();
      await send(hwnd,0x0323,0,(120<<16)|80);
      await send(hwnd,0x0326,0,0);
      if(minimizedChecks<4 || preview.status().mode!=='background') throw new Error('Maximized-to-minimized preview checks did not complete');
      console.log('DWM integration: normal and maximized windows retain their thumbnail/Peek aspect after minimizing');
      console.log(preview.diagnostics());
      }
      if(interactive) {
        win.restore();win.show();
        console.log('Inspect the CYAN / ORANGE taskbar preview for Standby preview verification');
        const interval=setInterval(()=>console.log('DWM requests',preview.diagnostics()),10000);
        win.on('closed',()=>{clearInterval(interval);fs.rmSync(dir,{recursive:true,force:true});app.quit();});
      } else { win.destroy();fs.rmSync(dir,{recursive:true,force:true});app.exit(0); }
    } catch(error) { console.error(error);if(win&&!win.isDestroyed())win.destroy();fs.rmSync(dir,{recursive:true,force:true});app.exit(1); }
  });
}
