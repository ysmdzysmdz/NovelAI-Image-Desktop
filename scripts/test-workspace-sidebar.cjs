// Run with: node scripts/test-workspace-sidebar.cjs
// Check overlay layout, retained inputs, source filtering and real CSV search in Electron.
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
          import { TranslationPreview } from '${root}/src/components/PreviewSidebar.tsx';
          function Fixture() {
            return React.createElement('div', {className:'app-shell'},
              React.createElement('header', {className:'title-bar'}),
              React.createElement('div', {className:'app-notice-slot'}),
              React.createElement('div', {className:'tab-bar'}),
              React.createElement('div', {className:'workspace', style:{'--ws-left':'380px'}},
                React.createElement('div', {className:'persistent-tools-view persistent-workbench-view'},
                  React.createElement('section', {className:'left-panel'}, 'Editor'),
                  React.createElement(WorkspaceResizer, {edge:'left'}),
                  React.createElement(TranslationPreview, null,
                    React.createElement('div', {className:'preview-with-strip'},
                      React.createElement('div', {className:'canvas-area'}, 'Image preview'),
                      React.createElement('div', null, 'Thumbnails'))))),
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
  const { app, BrowserWindow, ipcMain } = require('electron');
  app.setPath('userData', process.argv[3]);
  app.whenReady().then(async () => {
    const catalog = await require('../dist-electron/electron/ipc/inspiration-catalog.js').loadInspirationCatalog(path.join(__dirname,'../resources/inspiration'));
    ipcMain.handle('inspiration:search', (_event, request) => catalog.search(request));
    const win = new BrowserWindow({show:false,width:1600,height:900,webPreferences:{preload:path.join(__dirname,'../dist-electron/electron/preload.js'),sandbox:false,backgroundThrottling:false,offscreen:true}});
    win.webContents.on('console-message',event=>{if(event.level==='error')console.error(event.message);});
    const timeout = setTimeout(() => app.exit(1), 30000);
    const wait = () => new Promise(resolve => setTimeout(resolve,40));
    const evaluate = async source => {
      const result=await win.webContents.executeJavaScript(`(() => {const check=(ok,message)=>{if(!ok)throw new Error(message);};try {${source}}catch(error){return {testError:String(error)};} })()`);
      if(result?.testError)throw new Error(result.testError);
      return result;
    };
    const screenshot = async name => {
      const file=path.join(__dirname,'../.tmp/workspace-sidebar',name+'.png');
      fs.mkdirSync(path.dirname(file),{recursive:true});
      fs.writeFileSync(file,(await win.webContents.capturePage()).toPNG());
    };
    let code=0;
    try {
      const load = async () => { await win.loadFile(process.argv[2]);await win.webContents.insertCSS(fs.readFileSync(path.join(__dirname,'../src/styles/styles.css'),'utf8'));await wait(); };
      await load();
      await evaluate(`
        check(!document.querySelector('.ws-resizer.right'),'Right resizer still present');
        check(document.querySelectorAll('.translation-toggle').length===2,'Missing action buttons');
        document.querySelectorAll('.translation-toggle')[1].click();
      `); await wait();
      await evaluate(`
        check(!document.querySelector('#inspiration-overlay').hidden,'Capsule did not open');
        const checks=[...document.querySelectorAll('.inspiration-sources input')];
        check(!checks[0].checked&&checks[1].checked&&checks[2].checked,'Incorrect source defaults');
        const input=document.querySelector('.inspiration-search-controls input');
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'初音 twintails');
        input.dispatchEvent(new Event('input',{bubbles:true}));
      `);
      for(let i=0;i<100;i++) {
        if(await evaluate(`return !!document.querySelector('.inspiration-result-card');`))break;
        await wait();
      }
      await evaluate(`
        check(document.querySelector('.inspiration-result-card')?.textContent.includes('hatsune_miku'),'Real CSV intersection search failed');
        check(document.querySelectorAll('.inspiration-result-group').length===1,'Empty source was displayed');
        const stage=document.querySelector('.translation-preview-images').getBoundingClientRect();
        const overlay=document.querySelector('#inspiration-overlay').getBoundingClientRect();
        check(Math.abs(stage.height-overlay.height)<2&&Math.abs(stage.width-overlay.width)<2,'Overlay does not cover both preview rows');
        document.querySelectorAll('.translation-toggle')[0].click();
      `); await wait();
      await evaluate(`
        check(document.querySelector('#inspiration-overlay').hidden&&!document.querySelector('#google-translate-overlay').hidden,'Panels overlap');
        window.originalWebview=document.querySelector('webview');
        document.querySelectorAll('.translation-toggle')[1].click();
      `); await wait();
      await screenshot('inspiration-results');
      await evaluate(`
        check(document.querySelector('.inspiration-search-controls input').value==='初音 twintails','Switching panels lost query');
        check(document.querySelector('webview')===originalWebview,'Switching remounted translation');
        document.querySelector('#inspiration-overlay .translation-toolbar button').click();
      `); await wait();
      await evaluate(`check(document.querySelector('#inspiration-overlay').hidden,'Close button failed');check(!document.querySelector('.translation-preview-images').inert,'Preview remained inert');document.querySelectorAll('.translation-toggle')[1].click();`);await wait();
      await evaluate(`document.querySelectorAll('.inspiration-sources input')[1].click();document.querySelectorAll('.inspiration-sources input')[2].click();`);await wait();
      await evaluate(`check(document.querySelectorAll('.inspiration-result-card').length===0,'Deselected sources still show results');check(document.querySelector('.inspiration-results').textContent.includes('请选择'),'No-source message missing');`);
      for(const width of [1280,1024,640]) {
        win.setContentSize(width,900);await wait();
        await evaluate(`
          const workspace=document.querySelector('.workspace'),view=document.querySelector('.persistent-workbench-view');
          check(workspace.scrollWidth<=workspace.clientWidth+1,'Workspace overflows');
          check(document.querySelector('.preview-with-strip').clientWidth>120,'Preview squeezed out');
          const overlay=document.querySelector('#inspiration-overlay');
          check(overlay.scrollWidth<=overlay.clientWidth+1,'Capsule content overflows');
          view.scrollTop=view.scrollHeight;
        `);
      }
      await screenshot('inspiration-narrow');
      await evaluate(`document.querySelectorAll('.translation-toggle')[1].click();`);await wait();
      await evaluate(`check(document.querySelector('#inspiration-overlay').hidden,'Toggle did not close panel');`);
      console.log('PASS: overlay bounds; default sources; real CSV intersection search; empty-source hiding; retained query/webview; close/toggle; deselection; narrow layouts');
    } catch(error) { console.error(error);code=1; }
    finally {clearTimeout(timeout);win.destroy();app.exit(code);}
  });
}
