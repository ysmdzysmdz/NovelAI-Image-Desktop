// node scripts/test-output-image-drag.cjs — production strip in a hidden Electron window.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

if (!process.versions.electron) {
  (async () => {
    const { build } = await import('vite');
    const react = (await import('@vitejs/plugin-react')).default;
    const root = path.resolve(__dirname, '..').replaceAll('\\', '/');
    const entry = root + '/output-drag-fixture.tsx';
    const result = await build({ configFile: false, logLevel: 'error', define: { 'process.env.NODE_ENV': JSON.stringify('production') },
      plugins: [{ name: 'output-drag-fixture', enforce: 'pre', resolveId(id) { if (id.endsWith('output-drag-fixture.tsx')) return entry; }, load(id) {
        if (id === root + '/src/app/App.tsx') return fs.readFileSync(id, 'utf8') + '\nexport {OutputImageStrip};';
        if (id !== entry) return;
        return `
          import React from 'react';
          import {createRoot} from 'react-dom/client';
          import {flushSync} from 'react-dom';
          import {OutputImageStrip} from '${root}/src/app/App.tsx';
          import {useAppStore} from '${root}/src/app/store.ts';
          const wait=()=>new Promise(resolve=>setTimeout(resolve,60));
          const check=(ok,message)=>{if(!ok)throw new Error(message);};
          const image=id=>({id,filePath:id+'.png',fileUrl:'data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="100" height="60"><rect width="100" height="60" fill="#afc2a6"/><text x="10" y="35">'+id+'</text></svg>')});
          const root=createRoot(document.getElementById('root'));
          window.resetStrip=async(count=5,generating=false)=>{
            const history=Array.from({length:count},(_,i)=>image('image-'+i));
            flushSync(()=>useAppStore.setState({settings:{language:'zh-CN'},history,currentImage:history[count-1],activeTab:'generate',bootDone:false,isGenerating:generating,generationSlotId:generating?'slot':null}));
            flushSync(()=>root.render(<div style={{position:'absolute',left:20,top:100,width:600,height:105,display:'grid'}}><OutputImageStrip/></div>));
            await wait();document.querySelector('.output-image-strip').scrollLeft=0;await wait();
          };
          const order=()=>useAppStore.getState().history.map(item=>item.id).join(',');
          const item=id=>document.querySelector('button[title="'+id+'.png"]');
          const point=node=>{const r=node.getBoundingClientRect();return {x:Math.round(r.left+30),y:Math.round(r.top+30)};};
          const pointer=(node,type,p)=>flushSync(()=>node.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerId:1,isPrimary:true,pointerType:'mouse',button:0,clientX:p.x,clientY:p.y})));
          const start=id=>pointer(item(id),'pointerdown',point(item(id)));
          const move=p=>pointer(window,'pointermove',p);
          const finish=p=>pointer(window,'pointerup',p);
          const clean=()=>check(!document.querySelector('.output-image-drag-preview,.output-image-strip .is-dragging,.output-drop-before,.output-drop-after'),'Drag feedback survived cancellation/release');
          window.testFeedback=()=>{
            const source=item('image-4'),preview=document.querySelector('.output-image-drag-preview');
            check(preview&&source.classList.contains('is-dragging'),'Missing preview or faded source');
            check(getComputedStyle(source).opacity==='0.4'&&getComputedStyle(preview).opacity==='0.8','Incorrect drag opacity');
            check(preview.querySelector('img').src===source.querySelector('img').src,'Preview shows the wrong image');
            check(item('image-2').classList.contains('output-drop-after'),'Missing rightward insertion marker');
          };
          window.runStripTests=async()=>{
            await window.resetStrip();const before=order();
            start('image-4');const from=point(item('image-4'));move({x:from.x+3,y:from.y});clean();finish(from);check(order()===before,'Small movement reordered images');
            start('image-4');move(point(item('image-2')));window.testFeedback();finish(point(item('image-2')));await wait();clean();
            check(order()==='image-0,image-1,image-4,image-2,image-3','Rightward drop disagrees with the marker');
            check(useAppStore.getState().currentImage.id==='image-4','Drop selected the wrong image');
            start('image-4');move(point(item('image-3')));check(item('image-3').classList.contains('output-drop-before'),'Missing leftward insertion marker');finish(point(item('image-3')));await wait();clean();check(order()===before,'Leftward drop disagrees with the marker');
            for(const cancel of ['Escape','blur','pointercancel','outside']){
              start('image-4');move(point(item('image-2')));
              if(cancel==='Escape')flushSync(()=>window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'})));
              else if(cancel==='outside')finish({x:900,y:500});
              else flushSync(()=>window.dispatchEvent(cancel==='blur'?new Event(cancel):new PointerEvent(cancel,{pointerId:1})));
              await wait();clean();check(order()===before,cancel+' committed the drag');
            }
            await window.resetStrip(5,true);start('image-4');move(point(item('image-2')));window.testFeedback();finish(point(item('image-2')));await wait();clean();
            check(order()==='image-0,image-1,image-4,image-2,image-3'&&document.querySelector('.output-generation-slot'),'Generation slot shifted the destination');
            await window.resetStrip(80);const list=document.querySelector('.output-image-strip'),bounds=list.getBoundingClientRect();
            start('image-79');move({x:bounds.right-8,y:bounds.top+30});await new Promise(resolve=>setTimeout(resolve,220));
            check(list.scrollLeft>0,'Edge drag did not scroll');check(document.querySelector('.output-drop-after'),'Scroll lost the insertion marker');
            flushSync(()=>window.dispatchEvent(new Event('blur')));await wait();clean();
            await window.resetStrip();return {from:point(item('image-4')),to:point(item('image-2'))};
          };
          window.checkNativeDrop=()=>{clean();check(order()==='image-0,image-1,image-4,image-2,image-3','Native mouse reorder failed');check(useAppStore.getState().currentImage.id==='image-4','Drop click changed the selected image');};
        `;
      } }, react()], build: { write: false, lib: { entry, formats: ['iife'], name: 'OutputDragFixture' }, minify: false } });
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'nai-output-drag-'));
    try {
      const html = path.join(directory, 'test.html');
      fs.writeFileSync(html, '<!doctype html><html class="theme-mist"><meta charset="utf-8"><div id="root"></div><script>' + (Array.isArray(result) ? result[0] : result).output[0].code + '</script></html>');
      const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE;
      const run = require('node:child_process').spawnSync(require('electron'), [__filename, html, directory], { stdio: 'inherit', env, windowsHide: true });
      process.exitCode = run.status ?? 1;
    } finally {
      if (path.dirname(path.resolve(directory)) !== path.resolve(os.tmpdir()) || !path.basename(directory).startsWith('nai-output-drag-')) throw new Error('Unexpected fixture directory');
      fs.rmSync(directory, { recursive: true, force: true });
    }
  })().catch(error => { console.error(error); process.exitCode = 1; });
} else {
  const { app, BrowserWindow } = require('electron');
  app.setPath('userData', process.argv[3]);
  app.whenReady().then(async () => {
    const win = new BrowserWindow({ show: false, width: 1000, height: 600, webPreferences: { sandbox: true, backgroundThrottling: false, offscreen: true } });
    const timeout = setTimeout(() => app.exit(1), 30000);
    let code = 0;
    try {
      await win.loadFile(process.argv[2]);
      await win.webContents.insertCSS(fs.readFileSync(path.join(__dirname, '../src/styles/styles.css'), 'utf8'));
      const { from, to } = await win.webContents.executeJavaScript('window.runStripTests()');
      console.log('PASS: source opacity, preview, insertion markers, both reorder directions, cancellation, generation slot and auto-scroll');
      win.webContents.sendInputEvent({ type: 'mouseMove', ...from });
      win.webContents.sendInputEvent({ type: 'mouseDown', button: 'left', clickCount: 1, ...from });
      win.webContents.sendInputEvent({ type: 'mouseMove', ...to });
      await new Promise(resolve => setTimeout(resolve, 100));
      await win.webContents.executeJavaScript('window.testFeedback()');
      const screenshot = path.join(__dirname, '../.tmp/output-image-drag/drag.png');
      fs.mkdirSync(path.dirname(screenshot), { recursive: true });
      fs.writeFileSync(screenshot, (await win.webContents.capturePage()).toPNG());
      win.webContents.sendInputEvent({ type: 'mouseUp', button: 'left', clickCount: 1, ...to });
      await new Promise(resolve => setTimeout(resolve, 100));
      await win.webContents.executeJavaScript('window.checkNativeDrop()');
      console.log('PASS: native mouse feedback, reorder and drop-click suppression');
    } catch (error) { console.error(error); code = 1; }
    finally { clearTimeout(timeout); win.destroy(); app.exit(code); }
  }).catch(error => { console.error(error); app.exit(1); });
}
