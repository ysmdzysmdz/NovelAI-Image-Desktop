// Run with: node scripts/test-prompt-data.cjs
// Exercise the actual React/CodeMirror adapter in Electron's Chromium.
const fs = require('node:fs');
const path = require('node:path');

if (!process.versions.electron) {
  (async () => {
    const { build } = await import('vite');
    const root = path.resolve(__dirname, '..').replaceAll('\\', '/');
    const result = await build({
      configFile: false, logLevel: 'error', define: {'process.env.NODE_ENV': JSON.stringify('production')},
      plugins: [{ name: 'prompt-test', resolveId(id) { if (id.endsWith('prompt-test.js')) return root + '/prompt-test.js'; },
        load(id) { if (id === root + '/prompt-test.js') return `
          import React from 'react';
          import {createRoot} from 'react-dom/client';
          import {flushSync} from 'react-dom';
          import {EditorView} from '@codemirror/view';
          import {undo} from '@codemirror/commands';
          import {PromptTextarea} from '${root}/src/features/prompt-editor/PromptTextarea.tsx';
          import {useAppStore} from '${root}/src/app/store.ts';
          window.runTests = async () => {
            let value = '', request, resolveRemote, autocomplete = true;
            window.naiDesktop = {
              searchInspiration: async r => {request = r; return {pageSize:60,groups:r.sources.includes('general') ? [{source:'general',page:0,total:2,entries:[
                {tag:'blue_eyes',fields:{notes:'蓝色眼睛',zh:'不显示这一列',count:'999'}},
                {tag:'blue_hair',fields:{notes:'蓝色头发'}}]}] : []};},
              searchExternalPromptSource: () => new Promise(resolve => resolveRemote = resolve),
            };
            const external = [{id:'remote',name:'Remote',type:'http',url:'https://test.example',apiKey:'',tool:'search_tags',args:'',command:'',proxyEnabled:false,autocomplete:true,capsules:false}];
            useAppStore.setState({settings:{autoComplete:false,promptDataSources:['general'],externalPromptSources:external}});
            const root = createRoot(document.getElementById('root'));
            const render = () => flushSync(() => root.render(React.createElement(PromptTextarea, {value,autocomplete,onChange:v=>{value=v;render();}})));
            const wait = ms => new Promise(r=>setTimeout(r,ms));
            const check = (ok,msg) => {if(!ok)throw new Error(msg);};
            render(); await wait(20);
            const view = EditorView.findFromDOM(document.querySelector('.cm-editor'));
            view.focus();
            const type = text => {view.dispatch({changes:{from:0,to:view.state.doc.length,insert:text},selection:{anchor:text.length},userEvent:'input.type'});};
            const key = key => view.contentDOM.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}));
            type('solo, 蓝'); await wait(240);
            check(request.sources.join() === 'general','Wrong selected sources');
            check(document.querySelectorAll('.ac-item').length===2,'Local results blocked by external service');
            check(document.querySelector('.ac-dropdown').textContent.includes('蓝色眼睛'),'Missing notes');
            check(!document.querySelector('.ac-dropdown').textContent.includes('不显示这一列'),'Unexpected CSV columns');
            key('ArrowDown'); await wait(20); check(document.querySelector('.ac-active .ac-tag').textContent==='blue_hair','ArrowDown');
            key('ArrowUp'); await wait(20); check(document.querySelector('.ac-active .ac-tag').textContent==='blue_eyes','ArrowUp');
            key('ArrowDown'); await wait(20); key('Enter'); await wait(20);
            check(value==='solo, blue_hair, ','Enter insertion or comma incorrect: '+value);
            undo(view); await wait(20); check(value==='solo, 蓝','Completion undo failed');
            resolveRemote([{tag:'stale',description:'old',count:0,category:0}]); await wait(20);
            check(!document.querySelector('.ac-dropdown'),'Stale request reopened completion');
            flushSync(()=>useAppStore.setState({settings:{autoComplete:true,promptDataSources:[]}}));
            type('solo, red'); await wait(240); check(!document.querySelector('.ac-dropdown'),'Deselected sources returned data');
            flushSync(()=>useAppStore.setState({settings:{autoComplete:false,promptDataSources:['general']}}));
            type('solo, blue'); await wait(240); check(document.querySelector('.ac-dropdown'),'Retired master switch disabled completion');
            key('Escape'); await wait(20);
            flushSync(()=>useAppStore.setState({settings:{autoComplete:true,promptDataSources:['general']}}));
            view.contentDOM.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true}));
            type('solo, 蓝'); await wait(240); check(!document.querySelector('.ac-dropdown'),'IME interrupted');
            view.contentDOM.dispatchEvent(new CompositionEvent('compositionend',{bubbles:true}));
            await wait(240); check(document.querySelectorAll('.ac-item').length===2,'IME completion failed');
            key('Escape'); await wait(20); check(!document.querySelector('.ac-dropdown'),'Escape failed');
            autocomplete=false;render();request=undefined;resolveRemote=undefined;
            type('solo, green');await wait(240);
            check(value==='solo, green','Disabling completion blocked editing');
            check(!request&&!resolveRemote&&!document.querySelector('.ac-dropdown'),'Disabled completion still searched');
            flushSync(()=>root.unmount());
            return 'PASS: CSV selection, local results without waiting for external service, tag/notes display, arrows, Enter + comma, undo, stale results, disabled sources, retired master switch, IME and Escape';
          };
        `; } }],
      build: { write: false, lib: { entry: root + '/prompt-test.js', formats: ['iife'], name: 'PromptTest' }, minify: false },
    });
    const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'prompt-cm-'));
    const html = path.join(dir, 'test.html');
    fs.writeFileSync(html, '<meta charset="utf-8"><div class="persistent-workbench-view is-active"><div id="root" class="left-panel"></div></div><script>' + (Array.isArray(result) ? result[0] : result).output[0].code + '</script>');
    try {
      const env = {...process.env}; delete env.ELECTRON_RUN_AS_NODE;
      const run = require('node:child_process').spawnSync(require('electron'), [__filename, html], {stdio: 'inherit', env});
      process.exitCode = run.status ?? 1;
     } finally {
      const target = path.resolve(dir);
      if (path.dirname(target) !== path.resolve(require('node:os').tmpdir()) || !path.basename(target).startsWith('prompt-cm-')) throw new Error('Unexpected test directory');
      fs.rmSync(target, {recursive:true,force:true});
    }
  })().catch(error => { console.error(error); process.exitCode = 1; });
} else {
  const {app, BrowserWindow} = require('electron');
  app.whenReady().then(async () => {
    const window = new BrowserWindow({show: false, webPreferences: {sandbox: true, offscreen: true, backgroundThrottling: false}});
    window.webContents.on('console-message', event => { if (event.level === 'error') console.error(event.message); });
    let code = 0;
    try {
      await window.loadFile(process.argv[2]);
      await window.webContents.insertCSS(fs.readFileSync(path.resolve(__dirname, '../src/styles/styles.css'), 'utf8'));
      window.focus(); window.webContents.focus();
      const result = await window.webContents.executeJavaScript('window.runTests().catch(e => ({error: e.stack}))');
      if (result.error) throw new Error(result.error);
      console.log(result);
    } catch (error) { console.error(error); code = 1; }
    finally { window.destroy(); app.exit(code); }
  });
}
