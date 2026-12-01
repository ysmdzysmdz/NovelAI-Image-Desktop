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
          import {addToTemporaryDisplay,useTemporaryDisplay} from '${root}/src/app/temporary-display-store.ts';
          const wait=()=>new Promise(resolve=>setTimeout(resolve,60));
          const check=(ok,message)=>{if(!ok)throw new Error(message);};
          const image=id=>({id,width:id==='image-3'?50:100,height:60,filePath:id+'.png',fileUrl:'data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="100" height="60"><rect width="100" height="60" fill="#afc2a6"/><text x="10" y="35">'+id+'</text></svg>')});
          const root=createRoot(document.getElementById('root'));
          window.resetStrip=async(count=5,generating=false)=>{
            const history=Array.from({length:count},(_,i)=>image('image-'+i));
            flushSync(()=>useAppStore.setState({settings:{language:'zh-CN'},history,currentImage:history[count-1],activeTab:'generate',bootDone:false,isGenerating:generating,generationSlotId:generating?'slot':null}));
            flushSync(()=>root.render(<><div style={{position:'absolute',left:20,top:100,width:600,height:105,display:'grid'}}><OutputImageStrip/></div></>));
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
            check(!document.querySelector('.output-drop-before,.output-drop-after'),'Unexpected insertion marker');
          };
          window.testTemporaryDisplay=async()=>{
            await window.resetStrip(80);
            const box=document.querySelector('.temporary-display-box');
            const list=document.querySelector('.output-image-strip');
            const before=box.getBoundingClientRect().left;
            list.scrollLeft=200;
            await wait();
            check(list.scrollLeft>0 && box.getBoundingClientRect().left===before,'Display box scrolled with history');
            await window.resetStrip();
            const originalOrder=order();
            start('image-4');move(point(box));finish(point(box));await wait();
            check(order()===originalOrder,'Adding to display reordered history');
            item('image-3').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,clientX:200,clientY:120}));
            await wait();
            const add=[...document.querySelectorAll('[role=menuitem]')].find(button=>button.textContent==='添加进临时展示框');
            check(add,'Missing display action');add.click();await wait();
            box.click();await wait();
            const panel=document.querySelector('.temporary-display-panel');
            list.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,button:0,isPrimary:true}));
            list.click();await wait();
            check(panel.isConnected && box.getAttribute('aria-expanded')==='true','Outside click collapsed the tray');
            const listStyle=getComputedStyle(panel.querySelector('.temporary-display-items'));
            check(listStyle.overflowY==='auto' && listStyle.overflowX==='hidden','Unexpected tray scroll axes');
            const style=getComputedStyle(panel);
            check(style.backgroundColor===getComputedStyle(list).backgroundColor && style.backgroundColor!=='rgba(0, 0, 0, 0)','Tray needs an opaque background');
            check(panel.offsetWidth<panel.parentElement.offsetWidth,'Short tray should fit its contents');
            check(style.paddingTop==='24px' && style.paddingBottom==='24px','Tray lost workbench image spacing');
            const montage=()=>[...box.querySelectorAll('.temporary-display-montage img')];
            check(montage().length===2 && !panel.querySelector('[role=switch]'),'Missing vertical tray preview');
            check(Math.abs(montage()[1].getBoundingClientRect().top-montage()[0].getBoundingClientRect().bottom-2)<0.1,'Preview gap must be 2px');
            check(useAppStore.getState().currentImage.id==='image-4','Opening the tray changed the selected image');
            const tiles=()=>[...document.querySelectorAll('.temporary-display-items button[draggable=true]')];
            check(tiles()[0].querySelector('img').alt==='image-3.png' && tiles()[1].querySelector('img').alt==='image-4.png','Most recent manual addition must be first');
            const transfer=new DataTransfer();
            tiles()[1].dispatchEvent(new DragEvent('dragstart',{bubbles:true,dataTransfer:transfer}));
            tiles()[0].dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:transfer}));
            await wait();
            check(tiles()[0].querySelector('img').alt==='image-4.png' && montage()[0].src===tiles()[0].querySelector('img').src,'Reordering did not update the preview');
            start('image-1');finish(point(item('image-1')));item('image-1').click();await wait();
            tiles()[0].click();await wait();
            check(document.activeElement===item('image-4') && item('image-4').getAttribute('aria-current')==='true','Tray click did not focus and select the source thumbnail');
            const lastButton=panel.querySelector('.tray-last-browsed');
            const separatorTop=lastButton.getBoundingClientRect().top;
            check(separatorTop-tiles().at(-1).getBoundingClientRect().bottom===1 && lastButton.firstElementChild.getBoundingClientRect().top-separatorTop===2,'Expected 1px above and below the dashed border');
            check(listStyle.scrollbarWidth==='none' && listStyle.overflowY==='auto','Tray should scroll without a visible scrollbar');
            tiles()[0].dispatchEvent(new MouseEvent('dblclick',{bubbles:true}));await wait();
            check(tiles().length===1,'Double-click did not remove the intended tile');
            tiles()[0].dispatchEvent(new MouseEvent('dblclick',{bubbles:true}));await wait();
            const recent=()=>panel.querySelector('.tray-last-browsed img');
            check(!tiles().length && recent()?.alt==='image-1.png','Last browsed image should survive removal of tray entries');
            start('image-2');finish(point(item('image-2')));item('image-2').click();await wait();
            check(recent()?.alt==='image-2.png' && montage().at(-1).src===recent().src,'Browsing did not update the bottom image');
            check(getComputedStyle(recent().parentElement).borderTopStyle==='dashed' && style.borderTopStyle==='solid','Missing tray borders');
            start('image-4');move(point(box));finish(point(box));await wait();
            box.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:100,clientY:100}));
            await wait();
            const clear=document.querySelector('.temporary-display-menu:popover-open [role=menuitem]');
            check(clear?.textContent==='清空','Missing clear action');
            clear.click();await wait();
            check(box.getAttribute('aria-expanded')==='false' && order()===originalOrder,'Clearing the tray affected output history or left tray entries');
          };
          window.testGenerationTray=async()=>{
            await window.resetStrip();
            useTemporaryDisplay.setState({entries:[],lastBrowsedId:null});
            const box=document.querySelector('.temporary-display-box');
            const first=()=>document.querySelector('.temporary-display-items > :first-child');
            const montageFirst=()=>box.querySelector('.temporary-display-montage > :first-child');
            const result={...image('generated'),date:'2026-01-01'};
            let finishRequest;
            let saved=useAppStore.getState().history;
            window.naiDesktop={
              hasToken:async()=>({hasToken:true,anlasBalance:100}),
              quoteAnlas:async()=>({ok:true,amount:0,balance:100}),
              generate:()=>new Promise(resolve=>{finishRequest=resolve;}),
              getHistoryDates:async()=>['2026-01-01'],
              getHistoryGroups:async()=>[],
              getHistory:async()=>saved,
              cancel:async()=>{},
            };
            const startRun=()=>{
              finishRequest=undefined;
              useAppStore.setState(state=>({
                account:{hasToken:true,anlasBalance:100},
                params:{...state.params,positivePrompt:'landscape'},
              }));
              return useAppStore.getState().generate();
            };
            const running=startRun();
            await wait();
            check(finishRequest && montageFirst()?.querySelector('.spinner'),'Pending-only tray must show its spinner before completion');
            box.click();await wait();
            check(first()?.className==='temporary-display-pending','Pending-only tray should open');
            addToTemporaryDisplay('image-4');
            useAppStore.setState({generationPhase:'streaming',generationPreview:{
              requestId:useAppStore.getState().activeGenerationRunId,imageDataUrl:result.fileUrl,progress:.5,sampleIndex:0,
            }});
            await wait();
            check(first()?.className==='temporary-display-pending' && first().querySelector('progress')?.value===.5,'Streaming preview must stay above existing entries');
            check(montageFirst()?.querySelector('img')?.src===result.fileUrl,'Montage did not show the streaming preview first');
            first().click();await wait();
            check(useAppStore.getState().selectedGenerationSlotId===useAppStore.getState().generationSlotId,'Tray slot did not select the generation preview');
            saved=[...saved,result];
            finishRequest({ok:true,message:'ok',items:[result]});await running;await wait();
            check(first()?.querySelector('img')?.alt==='generated.png' && first().nextElementSibling.querySelector('img')?.alt==='image-4.png','Completed result must replace the top placeholder once');
            check(montageFirst()?.src===result.fileUrl && !document.querySelector('.temporary-display-pending'),'Placeholder remained after completion');
            const cancelled=startRun();await wait();
            check(finishRequest && first()?.className==='temporary-display-pending','Next generation did not prepend its placeholder');
            await useAppStore.getState().cancel();
            finishRequest({ok:false,message:'cancelled',items:[]});await cancelled;await wait();
            check(first()?.querySelector('img')?.alt==='generated.png' && !document.querySelector('.temporary-display-pending'),'Cancellation should remove only the placeholder');
          };
          window.runStripTests=async()=>{
            await window.testTemporaryDisplay();
            await window.resetStrip();const before=order();
            start('image-4');const from=point(item('image-4'));move({x:from.x+3,y:from.y});clean();finish(from);check(order()===before,'Small movement reordered images');
            start('image-4');move(point(item('image-2')));window.testFeedback();finish(point(item('image-2')));await wait();clean();
            check(order()===before,'Dragging within the output strip reordered images');
            await window.resetStrip();return {from:point(item('image-4')),to:point(item('image-2'))};
          };
          window.checkNativeDrop=()=>{clean();check(order()==='image-0,image-1,image-2,image-3,image-4','Native mouse reordered output images');check(useAppStore.getState().currentImage.id==='image-4','Drop click changed the selected image');};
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
      console.log('PASS: display tray, drag and menu additions, thumbnail-only display, reordering, removal, source opacity, preview, fixed output order');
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
      console.log('PASS: native mouse feedback, fixed order and drop-click suppression');
      await win.webContents.executeJavaScript('window.testGenerationTray()');
      console.log('PASS: temporary display placeholder, streaming, selection, completion and cancellation');
    } catch (error) { console.error(error); code = 1; }
    finally { clearTimeout(timeout); win.destroy(); app.exit(code); }
  }).catch(error => { console.error(error); app.exit(1); });
}
