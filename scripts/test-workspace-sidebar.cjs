// Run with: node scripts/test-workspace-sidebar.cjs
// Check the real splitter, retained sidebar, and saved layout in Chromium.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

if (!process.versions.electron) {
  (async () => {
    const { build } = await import('vite');
    const root = path.resolve(__dirname, '..').replaceAll('\\', '/');
    const entry = root + '/workspace-sidebar-test.js';
    const result = await build({
      configFile: false, logLevel: 'error', define: { 'process.env.NODE_ENV': JSON.stringify('production') },
      plugins: [{ name: 'workspace-sidebar-test', resolveId(id) { if (id.endsWith('workspace-sidebar-test.js')) return entry; }, load(id) {
        if (id !== entry) return;
        return `
          import React from 'react';
          import { createRoot } from 'react-dom/client';
          import { WorkspaceResizer } from '${root}/src/components/WorkspaceResizer.tsx';
          import { PreviewSidebar } from '${root}/src/components/PreviewSidebar.tsx';
          import { useAppStore, WS_RIGHT_COLLAPSED_WIDTH } from '${root}/src/app/store.ts';
          window.sidebarStore = useAppStore;
          window.initialCollapsed = useAppStore.getState().wsRightCollapsed;
          function Fixture() {
            const left = useAppStore(s => s.wsLeftWidth);
            const right = useAppStore(s => s.wsRightWidth);
            const collapsed = useAppStore(s => s.wsRightCollapsed);
            const expand = () => useAppStore.getState().setWsRightCollapsed(false);
            return React.createElement('div', {className:'app-shell'},
              React.createElement('header', {className:'title-bar'}),
              React.createElement('div', {className:'app-notice-slot'}),
              React.createElement('div', {className:'tab-bar'}),
              React.createElement('div', {className:'workspace', style:{'--ws-left':left+'px','--ws-right':(collapsed?WS_RIGHT_COLLAPSED_WIDTH:right)+'px'}},
                React.createElement('div', {className:'persistent-tools-view persistent-workbench-view'+(collapsed?' is-right-collapsed':'')},
                  React.createElement('section', {className:'left-panel'}, 'Editor'),
                  React.createElement(WorkspaceResizer, {edge:'left'}),
                  React.createElement('div', {className:'preview-with-strip'}, 'Image preview'),
                  React.createElement(WorkspaceResizer, {edge:'right'}),
                  React.createElement(PreviewSidebar, {collapsed,onExpand:expand}, React.createElement('textarea', {id:'capsule-draft',defaultValue:'Draft'})))),
              React.createElement('footer', {className:'status-bar'}));
          }
          createRoot(document.getElementById('root')).render(React.createElement(Fixture));
        `;
      } }],
      build: { write:false, lib:{entry,formats:['iife'],name:'WorkspaceSidebarTest'}, minify:false },
    });
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nai-sidebar-test-'));
    const html = path.join(dir, 'test.html');
    fs.writeFileSync(html, '<!doctype html><html class="theme-mist"><meta charset="utf-8"><div id="root"></div><script>' + (Array.isArray(result)?result[0]:result).output[0].code + '</script></html>');
    try {
      const env = {...process.env}; delete env.ELECTRON_RUN_AS_NODE;
      const run = require('node:child_process').spawnSync(require('electron'), [__filename,html,dir], {stdio:'inherit',env});
      process.exitCode = run.status ?? 1;
    } finally {
      const cleanupDir=path.resolve(dir);
      if(path.dirname(cleanupDir)!==path.resolve(os.tmpdir())||!path.basename(cleanupDir).startsWith('nai-sidebar-test-'))throw new Error('Unexpected test directory');
      fs.rmSync(cleanupDir, {recursive:true,force:true});
    }
  })().catch(error => { console.error(error); process.exitCode=1; });
} else {
  const { app, BrowserWindow } = require('electron');
  app.setPath('userData', process.argv[3]);
  app.whenReady().then(async () => {
    const win = new BrowserWindow({show:false,width:1600,height:900,webPreferences:{sandbox:true,backgroundThrottling:false,offscreen:true}});
    win.webContents.on('console-message',event=>{if(event.level==='error')console.error(event.message);});
    const timeout = setTimeout(() => app.exit(1), 30000);
    const wait = () => new Promise(resolve => setTimeout(resolve,40));
    const evaluate = async source => {
      const result=await win.webContents.executeJavaScript(`(() => {const check=(ok,message)=>{if(!ok)throw new Error(message);};try {${source}}catch(error){return {testError:String(error)};} })()`);
      if(result?.testError)throw new Error(result.testError);
      return result;
    };
    const point = () => evaluate(`const r=document.querySelector('.ws-resizer.right').getBoundingClientRect();return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2),width:document.querySelector('.preview-sidebar').getBoundingClientRect().width};`);
    const down = p => win.webContents.sendInputEvent({type:'mouseDown',button:'left',clickCount:1,x:p.x,y:p.y});
    const move = (p,width) => win.webContents.sendInputEvent({type:'mouseMove',x:Math.round(p.x+p.width-width),y:p.y});
    const up = (p,width) => win.webContents.sendInputEvent({type:'mouseUp',button:'left',clickCount:1,x:Math.round(p.x+p.width-width),y:p.y});
    const drag = async width => { const p=await point(); down(p);await wait();move(p,width);await wait();up(p,width);await wait(); };
    const screenshot = async name => {
      const file=path.join(__dirname,'../.tmp/workspace-sidebar',name+'.png');
      fs.mkdirSync(path.dirname(file),{recursive:true});
      fs.writeFileSync(file,(await win.webContents.capturePage()).toPNG());
    };
    let code=0;
    try {
      const load = async () => { await win.loadFile(process.argv[2]);await win.webContents.insertCSS(fs.readFileSync(path.join(__dirname,'../src/styles/styles.css'),'utf8'));await wait(); };
      await load();
      const expanded = await evaluate(`
        window.pointerLog=[];for(const type of ['pointerdown','pointermove','pointerup','pointercancel','lostpointercapture'])document.addEventListener(type,event=>pointerLog.push([type,event.target.className,event.clientX,event.pointerId]),true);
        document.querySelector('#assistant-tab-capsule').click();
        document.querySelector('#capsule-draft').value='Unsaved draft';
        window.originalWebview=document.querySelector('webview');
        return document.querySelector('.preview-with-strip').clientWidth;
      `);
      await wait();
      await drag(180);
      await evaluate(`
        check(sidebarStore.getState().wsRightCollapsed,'Shrinking the rail did not collapse it');
        check(document.querySelector('.preview-sidebar').clientWidth<=48,'Collapsed rail did not shrink');
        check(document.querySelector('.preview-with-strip').clientWidth>${expanded}+100,'Preview did not reclaim sidebar space');
        check(document.querySelector('#assistant-panel-capsule').hidden,'Collapsed content is still visible');
        check(localStorage.getItem('langbai.ws.rightCollapsed')==='true','Collapsed state was not saved: '+JSON.stringify({events:pointerLog,saved:localStorage.getItem('langbai.ws.rightCollapsed')}));
      `);
      await screenshot('collapsed');
      await evaluate(`document.querySelector('.preview-sidebar-expand').click();`);await wait();
      await evaluate(`
        check(!sidebarStore.getState().wsRightCollapsed,'Expand button failed');
        check(document.querySelector('.preview-sidebar').clientWidth>200,'Expanded rail is too narrow');
        check(document.querySelector('#assistant-tab-capsule').getAttribute('aria-selected')==='true','Expansion lost the active tab');
        check(document.querySelector('#capsule-draft').value==='Unsaved draft','Expansion lost the draft');
        check(document.querySelector('webview')===originalWebview,'Expansion remounted Google Translate');
        check(localStorage.getItem('langbai.ws.rightCollapsed')==='false','Expanded state was not saved');
      `);
      await screenshot('expanded');
      await drag(180);await drag(300);
      await evaluate(`check(!sidebarStore.getState().wsRightCollapsed&&Math.abs(sidebarStore.getState().wsRightWidth-300)<2,'Dragging out the collapsed rail failed');`);
      const p=await point();down(p);await wait();move(p,180);await wait();move(p,210);await wait();
      await evaluate(`check(sidebarStore.getState().wsRightCollapsed,'Small movement around the threshold reopened the rail');`);
      move(p,240);await wait();up(p,240);await wait();
      await evaluate(`check(!sidebarStore.getState().wsRightCollapsed,'Reversing a collapse drag failed');`);
      const cancelled=await point();down(cancelled);await wait();move(cancelled,280);await wait();
      await evaluate(`document.querySelector('.ws-resizer.right').dispatchEvent(new PointerEvent('pointercancel',{bubbles:true,pointerId:1}));`);
      up(cancelled,280);await wait();
      await evaluate(`check(Math.abs(Number(localStorage.getItem('langbai.ws.right'))-280)<2,'Cancelled drag was not saved');`);
      await drag(180);
      await load();
      await evaluate(`check(initialCollapsed&&sidebarStore.getState().wsRightCollapsed,'Reload lost the collapsed state');check(sidebarStore.getState().wsRightWidth>220,'Reload lost the expanded width');`);
      for(const width of [1280,1024,640]) {
        win.setContentSize(width,900);await wait();
        await evaluate(`
          const workspace=document.querySelector('.workspace'),view=document.querySelector('.persistent-workbench-view');
          check(workspace.scrollWidth<=workspace.clientWidth+1,'Collapsed workspace overflows');
          check(document.querySelector('.preview-sidebar-expand').getBoundingClientRect().height>0,'Expand button is hidden on a narrow screen');
          check(document.querySelector('.preview-with-strip').clientWidth>120,'Collapsed layout squeezed out the preview');
          view.scrollTop=view.scrollHeight;
          check(document.querySelector('.preview-sidebar-expand').getBoundingClientRect().bottom<=view.getBoundingClientRect().bottom+1,'Expand button cannot be reached');
        `);
      }
      console.log('PASS: drag-to-collapse; button/drag restoration; retained tabs, draft and webview; threshold stability; cancelled drag persistence; reload; narrow layouts');
    } catch(error) { console.error(error);code=1; }
    finally {clearTimeout(timeout);win.destroy();app.exit(code);}
  });
}
