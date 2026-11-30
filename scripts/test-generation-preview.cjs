// Run with Vite listening on 127.0.0.1:5173:
// npx electron scripts/test-generation-preview.cjs
// Execute the production canvas, output strip, store and CSS with mocked IPC.
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const root = path.resolve(__dirname, '..');
const fixtureName = `generation-preview-test-${process.pid}`;
const fixture = path.join(root, '.tmp', fixtureName);
fs.mkdirSync(fixture, { recursive: true });
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'nai-preview-test-')));
const source = fs.readFileSync(path.join(root, 'src/app/App.tsx'), 'utf8');
const canvas = source.slice(source.indexOf('type ViewableImage ='), source.indexOf('type ProxyPreset'));
const strip = source.slice(source.indexOf('const OUTPUT_THUMBNAIL_STEP'), source.indexOf('// ── Settings modal'));
fs.writeFileSync(path.join(fixture, 'index.html'), '<div id="root"></div><script type="module" src="./fixture.tsx"></script>');
fs.writeFileSync(path.join(fixture, 'fixture.tsx'), `
import React, {useRef,useState,useMemo,useEffect,useLayoutEffect,useCallback} from 'react';
import {createRoot} from 'react-dom/client';
import {useVirtualizer} from '@tanstack/react-virtual';
import {useAppStore} from '/src/app/store';
import {adjacentPreviewImage,movePreviewImage,compareOutputFilenames} from '/src/shared/images/image-order';
import {zoomImageAt,type ImageView} from '/src/shared/images/image-zoom';
import {desktopUiText,desktopUiFormat} from '/src/shared/i18n';
import {wallpaperText} from '/src/shared/wallpaper';
import {droppedImagePath,hasDraggedFiles} from '/src/shared/images/drag-drop';
import {AppPortal,Button} from '/src/components/ui';
import {Icon} from '/src/components/icons';
import clsx from 'clsx';
import '/src/styles/styles.css';
${canvas}
${strip}
const url=(color:string)=>'data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="832" height="1216"><rect width="832" height="1216" fill="'+color+'"/></svg>');
const image=(id:string,color:string)=>({id,date:'2026-10-06',createdAt:'2026-10-06T00:00:00Z',filePath:id+'.png',fileUrl:url(color),params:{...useAppStore.getState().params},actualSeed:7,model:'nai-diffusion-5-full',width:832,height:1216});
const oldA=image('old-a','green'),oldB=image('old-b','blue');
let saved=[oldA,oldB],resolveRequest:any,running:any;
window.naiDesktop={
  quoteAnlas:async()=>({ok:true,amount:0,balance:100}),
  hasToken:async()=>({hasToken:true,anlasBalance:100}),
  generate:()=>new Promise(resolve=>{resolveRequest=resolve;}),
  getHistoryDates:async()=>['2026-10-06'],getHistoryGroups:async()=>[],getHistory:async()=>saved,
  loadImageFromPath:async(filePath:string)=>({ok:true,image:saved.find(item=>item.filePath===filePath)}),
  cancel:async()=>{},
} as any;
useAppStore.setState(state=>({settings:{language:'zh-CN'} as any,account:{hasToken:true,anlasBalance:100},params:{...state.params,positivePrompt:'landscape'},history:saved,currentImage:oldB,batchCount:1}));
createRoot(document.getElementById('root')!).render(<div style={{position:'absolute',inset:20,display:'grid',gridTemplateRows:'40px 1fr 105px',gap:12}}><input id="prompt" defaultValue="landscape"/><ImageCanvas/><OutputImageStrip/></div>);
window.previewTest={
  start:()=>{resolveRequest=null;running=useAppStore.getState().generate();},
  frame:()=>useAppStore.setState({generationPhase:'streaming',generationPreview:{requestId:useAppStore.getState().activeGenerationRunId!,imageDataUrl:url('red'),progress:.5,currentStep:14,totalSteps:28,sampleIndex:0}}),
  finish:async()=>{const result=image('result-'+saved.length,'orange');saved=[...saved,result];resolveRequest({ok:true,message:'ok',items:[result]});await running;await useAppStore.getState().refreshHistory();},
  ready:()=>Boolean(resolveRequest),
  selected:()=>useAppStore.getState().currentImage?.id,
  expectedA:oldA.fileUrl,expectedB:oldB.fileUrl,
};
`);

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, width: 1000, height: 800, webPreferences: { sandbox: true, backgroundThrottling: false, offscreen: true } });
  const timeout = setTimeout(() => { console.error('Generation preview test timed out'); app.exit(1); }, 45000);
  try {
    win.webContents.on('console-message', event => { if (event.level === 'error') console.error('renderer:', event.message); });
    await win.loadURL(`http://127.0.0.1:5173/.tmp/${fixtureName}/index.html`);
    const run = code => win.webContents.executeJavaScript(code);
    const waitFor = expression => run(`new Promise((resolve,reject)=>{let n=0;const timer=setInterval(()=>{if(${expression}){clearInterval(timer);resolve(true);}else if(n++>100){clearInterval(timer);reject(new Error('Timed out: '+${JSON.stringify(expression)}));}},25);})`);
    await waitFor("document.querySelector('.zoom-image')?.complete && document.querySelectorAll('.output-image-strip button').length===2");
    win.webContents.debugger.attach('1.3');
    const click = async selector => {
      const point = await run(`(()=>{const element=document.querySelector(${JSON.stringify(selector)});if(!element)throw new Error('Missing click target');const rect=element.getBoundingClientRect();return {x:Math.round(rect.left+rect.width/2),y:Math.round(rect.top+rect.height/2)};})()`);
      await win.webContents.debugger.sendCommand('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount: 1 });
      await win.webContents.debugger.sendCommand('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', clickCount: 1 });
    };
    for (const stream of [false, true]) {
      await run(`document.getElementById('prompt').focus();window.previewTest.start();`);
      await waitFor("window.previewTest.ready() && document.querySelector('.output-generation-slot')");
      await run(`(()=>{if(document.activeElement.id!=='prompt')throw new Error('Start stole input focus');if(document.querySelector('.generating-overlay'))throw new Error('Start blocked large preview');if(document.querySelector('.output-generation-slot').getAttribute('aria-current')!=='false')throw new Error('Start selected slot');})()`);
      if (stream) {
        await run('window.previewTest.frame()');
        await waitFor("document.querySelector('.output-generation-slot img')");
        await run("if(document.querySelector('.generating-overlay'))throw new Error('Stream stole canvas');");
      }
      await click('button[title="old-a.png"]');
      await waitFor("document.querySelector('.zoom-image')?.src===window.previewTest.expectedA");
      await click('.output-generation-slot');
      await waitFor("document.querySelector('.generating-overlay')");
      await click('button[title="old-b.png"]');
      await waitFor("!document.querySelector('.generating-overlay') && document.querySelector('.zoom-image')?.src===window.previewTest.expectedB");
      await run("document.getElementById('prompt').focus();window.previewTest.finish()");
      await waitFor("!document.querySelector('.output-generation-slot')");
      await run(`(()=>{if(window.previewTest.selected()!=='old-b')throw new Error('Completion selected new image');if(document.activeElement.id!=='prompt')throw new Error('Completion stole input focus');if(document.querySelector('.zoom-image')?.src!==window.previewTest.expectedB)throw new Error('Completion replaced large preview');})()`);
      console.log('PASS: '+(stream?'stream':'non-stream')+' placeholder, manual selection, unblocked canvas, stable completion and input focus');
    }
    await click('button[title="old-a.png"]');
    await waitFor("window.previewTest.selected()==='old-a'");
    await run('window.previewTest.start()');
    await waitFor("window.previewTest.ready() && document.querySelector('.output-generation-slot')");
    await run(`(()=>{if(document.activeElement.title!=='old-a.png')throw new Error('Start changed thumbnail focus');window.previewTest.frame();})()`);
    await run('window.previewTest.finish()');
    await waitFor("!document.querySelector('.output-generation-slot')");
    await run("if(document.activeElement.title!=='old-a.png')throw new Error('Completion changed thumbnail focus');");
    console.log('PASS: thumbnail keyboard focus stays on the manually selected historical image');
    clearTimeout(timeout);
    win.destroy();
    app.exit(0);
  } catch (error) { console.error(error); app.exit(1); }
});
