// Run with: node scripts/test-external-prompt-sources.cjs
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
          import {useAppStore} from '${root}/src/app/store.ts';
          import {ExternalPromptSources} from '${root}/src/features/settings/ExternalPromptSources.tsx';
          import {InspirationCapsules} from '${root}/src/components/InspirationCapsules.tsx';
          window.runTests=async()=>{
            let active=true;
            const saved=[],searched=[],localSearched=[];
            window.naiDesktop={setSetting:async(key,value)=>{saved.push({key,value});return value;},
              listLocalData:async()=>({filterCounts:null}),
              searchExternalPromptSource:async(query,id,purpose)=>{searched.push({query,id,purpose});return [{tag:'blue_eyes',description:'蓝眼睛',count:0,category:0}];},
              searchInspiration:async(request)=>{localSearched.push(request);return {groups:[],pageSize:60};},testTagServer:async()=>({ok:true,message:'OK',tags:[]})};
            useAppStore.setState({settings:{language:'zh-CN',externalPromptSources:[],promptDataSources:[]}});
            const root=createRoot(document.getElementById('root'));
            const render=()=>flushSync(()=>root.render(React.createElement('div',null,React.createElement(ExternalPromptSources),React.createElement(InspirationCapsules,{active,onClose:()=>{}}))));
            const wait=ms=>new Promise(r=>setTimeout(r,ms));
            const check=(ok,msg)=>{if(!ok)throw Error(msg);};
            const click=text=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent===text);if(!b)throw Error('No button '+text);flushSync(()=>b.click());};
            const input=(el,value)=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,value);el.dispatchEvent(new Event('input',{bubbles:true}));};
            render();await wait(20);
            const search=()=>document.querySelector('.inspiration-search-controls input[type=search]');
            const advanced=document.querySelector('.inspiration-search-controls [role=switch]');
            check(advanced.getAttribute('aria-checked')==='false','Advanced search must default to off');
            check(advanced.getBoundingClientRect().right<=search().getBoundingClientRect().left,'Advanced switch must sit before the search field');
            check(advanced.title.includes('(蓝发 | 黑发) + -眼镜'),'Missing advanced search tooltip');
            check(document.activeElement===search(),'Capsule search did not focus on open');
            active=false;render();search().blur();active=true;render();await wait(20);
            check(document.activeElement===search(),'Capsule search did not focus on reopen');

            click('添加外部数据');await wait(20);click('添加外部数据');await wait(20);
            check(document.querySelectorAll('.external-prompt-source').length===2,'Add multiple sources');
            const first=()=>document.querySelector('.external-prompt-source');
            const name=[...first().querySelectorAll('label')].find(l=>l.textContent==='Name').querySelector('input');
            flushSync(()=>input(name,'My tags'));name.dispatchEvent(new FocusEvent('focusout',{bubbles:true}));await wait(30);
            check(useAppStore.getState().settings.externalPromptSources[0].name==='My tags','Rename not saved');
            check(document.querySelector('.inspiration-sources').textContent.includes('My tags'),'Name missing from capsules');
            const switches=first().querySelectorAll('.toggle input');
            check(switches.length===3,'Missing source switches');
            flushSync(()=>switches[1].click());await wait(20);
            check(!useAppStore.getState().settings.externalPromptSources[0].autocomplete,'Completion switch');
            flushSync(()=>switches[2].click());await wait(20);
            const choice=[...document.querySelectorAll('.inspiration-sources label')].find(l=>l.textContent.includes('My tags')).querySelector('input');
            check(!choice.checked,'Settings capsule switch not synced');
            flushSync(()=>choice.click());await wait(20);
            check(useAppStore.getState().settings.externalPromptSources[0].capsules,'Capsule checkbox not synced');
            const query=document.querySelector('.inspiration-search-controls input[type=search]');
            flushSync(()=>input(query,'blue'));await wait(250);
            check(searched.length===2&&searched.every(r=>r.purpose==='capsules'),'Wrong capsule sources');
            check(document.querySelector('.inspiration-results').textContent.includes('My tags'),'External result group missing name');
            check(document.querySelectorAll('.inspiration-result-card').length===2,'Missing external results');
            flushSync(()=>useAppStore.setState({settings:{...useAppStore.getState().settings,promptDataSources:['general']}}));
            await wait(250);
            searched.length=0;localSearched.length=0;
            // Start composing before the previous debounce fires; neither source may search.
            flushSync(()=>input(query,'pending'));
            flushSync(()=>query.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true})));
            for(const value of ['l','la','lan']) {
              flushSync(()=>input(query,value));await wait(250);
              check(searched.length===0&&localSearched.length===0,'IME preedit triggered a search');
              check(!document.querySelector('.inspiration-results').textContent.includes('加载'),'IME showed loading results');
            }
            flushSync(()=>input(query,'蓝'));
            flushSync(()=>query.dispatchEvent(new CompositionEvent('compositionend',{bubbles:true,data:'蓝'})));
            // Chromium may send one last input event after compositionend.
            flushSync(()=>input(query,'蓝'));await wait(250);
            check(localSearched.length===1&&localSearched[0].query==='蓝'&&!localSearched[0].advancedSearch,'IME must search committed text once in basic mode');
            check(searched.length===2&&searched.every(r=>r.query==='蓝'),'IME must search committed text once per external source');

            searched.length=0;localSearched.length=0;
            flushSync(()=>input(query,'blue black'));
            flushSync(()=>advanced.click());await wait(250);
            check(advanced.getAttribute('aria-checked')==='true','Advanced switch state did not update');
            check(!document.querySelector('.inspiration-search-controls').textContent.includes(advanced.title),'Tooltip text must stay out of the layout');
            check(query.getAttribute('aria-invalid')==='true','Advanced search must require explicit operators');
            check(searched.length===0&&localSearched.length===0,'Invalid expression triggered a search');
            const expression='(blue | black) + -red';
            flushSync(()=>input(query,expression));await wait(250);
            check(!query.hasAttribute('aria-invalid'),'Valid expression still marked invalid');
            check(localSearched.length===1&&localSearched[0].query===expression&&localSearched[0].advancedSearch,'Advanced expression did not reach the catalog');
            check(searched.length===0&&choice.disabled,'Advanced expression reached an external source');
            flushSync(()=>advanced.click());await wait(250);
            check(localSearched.length===2&&!localSearched[1].advancedSearch,'Switching off must rerun the same query in basic mode');
            check(searched.length===2&&!choice.disabled,'Switching off must resume external search');

            searched.length=0;localSearched.length=0;
            flushSync(()=>input(query,''));await wait(250);
            check(searched.length===0&&localSearched.length===0,'Clearing query triggered a search');
            flushSync(()=>first().querySelector('.external-source-heading button').click());await wait(30);
            check(useAppStore.getState().settings.externalPromptSources.length===1,'Delete source');
            check(!document.querySelector('.inspiration-sources').textContent.includes('My tags'),'Deleted source remains in capsules');
            check(saved.at(-1).value.length===1,'Deletion not persisted');
            flushSync(()=>first().querySelector('.select-menu-trigger').click());await wait(20);
            const stdio=[...document.querySelectorAll('[role=option]')].find(el=>el.textContent.includes('stdio'));
            check(stdio,'Missing stdio transport');flushSync(()=>stdio.click());await wait(20);
            check(first().querySelectorAll('.toggle input').length===2,'stdio must hide proxy switch');
            check(useAppStore.getState().settings.externalPromptSources[0].type==='stdio','Transport change not saved');
            root.unmount();
            return 'PASS: external source settings, grouped search, IME, advanced search toggle and syntax validation, clear query';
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
