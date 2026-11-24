// Run with: node scripts/test-workspace-sidebar.cjs
// Check overlay layout, retained inputs, CSV search, and the optional local gallery in Electron.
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
  const media = require('../dist-electron/electron/ipc/local-media-protocol.js');
  media.registerLocalMediaScheme();
  app.setPath('userData', process.argv[3]);
  app.whenReady().then(async () => {
    await media.installLocalMediaProtocol();
    const galleryDirectory = path.join(__dirname, '../ai-pose-gallery-zh');
    const {setSetting} = require('../dist-electron/electron/ipc/store.js');
    const {registerLocalGalleryIpc} = require('../dist-electron/electron/ipc/local-gallery.js');
    setSetting('localGalleryDir', galleryDirectory);
    registerLocalGalleryIpc();
    const inspirationDirectory = path.join(app.getPath('userData'), 'inspiration-fixture');
    fs.mkdirSync(inspirationDirectory);
    const csvs = {
      artist: 'tag,zh\nsample_artist,示例画师\n',
      general: 'tag,zh,category_l1\nblue_hair,蓝发,外观\n',
      character: 'tag,zh,looks\nsample_character,示例角色,twintails\nother_character,其他角色,twintails\n',
    };
    for (const [source, text] of Object.entries(csvs)) fs.writeFileSync(path.join(inspirationDirectory, source+'-done.csv'), text);
    setSetting('localDataDir', inspirationDirectory);
    require('../dist-electron/electron/ipc/local-data-ipc.js').registerLocalDataIpc();
    const settings = {language:'zh-CN', localGalleryDir:galleryDirectory, localDataDir:inspirationDirectory, promptDataSources:['artist','general','character']};
    ipcMain.handle('settings:getAll', () => settings);
    ipcMain.handle('settings:set', (_event, key, value) => { settings[key] = value; return value; });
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
    const testGalleryPanels = async () => {
      if (!fs.existsSync(galleryDirectory)) {
        await evaluate(`document.querySelectorAll('.translation-toggle')[2].click();`);
        for(let i=0;i<100;i++) {
          if(await evaluate(`return document.querySelector('#portrait-overlay .portrait-status')?.textContent.includes('无法读取本地数据库');`))break;
          await wait();
        }
        await evaluate(`check(document.querySelector('#portrait-overlay .portrait-status')?.textContent.includes('无法读取本地数据库'),'Missing gallery message was not shown');`);
        return;
      }
      const {loadLocalPortraits} = require('../dist-electron/electron/ipc/local-portraits.js');
      const portraits = await loadLocalPortraits(galleryDirectory);
      const {loadLocalPoses} = require('../dist-electron/electron/ipc/local-poses.js');
      const poses = await loadLocalPoses(galleryDirectory);
      await evaluate(`
        document.querySelectorAll('.translation-toggle')[2].click();
      `); await wait();
      for(let i=0;i<100;i++) {
        if(await evaluate(`return document.querySelector('.portrait-card img')?.naturalWidth>0;`))break;
        await wait();
      }
      await evaluate(`
        check(document.querySelector('.portrait-card img')?.naturalWidth>0,'Local portrait thumbnail did not load');
        const reset=document.querySelector('#portrait-overlay .portrait-search .btn');
        check(reset.textContent==='重置' && reset.disabled,'Unexpected initial portrait reset state');
        document.querySelectorAll('#portrait-overlay .portrait-chips button')[1].click();
      `); await wait();
      await evaluate(`
        const reset=document.querySelector('#portrait-overlay .portrait-search .btn');
        check(!reset.disabled,'Portrait reset did not enable for a filter');
        reset.click();
      `); await wait();
      await evaluate(`
        check(document.querySelector('#portrait-overlay .portrait-chips button').getAttribute('aria-pressed')==='true','Portrait reset did not restore all sections');
        check(document.querySelector('.portrait-search .select-menu-value')?.textContent.includes('${new Set(portraits.map(row => row.style)).size}'),'Missing hairstyle menu');
        document.querySelector('.portrait-card').click();
      `); await wait();
      await evaluate(`
        check(document.querySelector('dialog[open] .portrait-detail h2')?.textContent===${JSON.stringify(portraits[0].title)},'Portrait detail missing');
        document.querySelector('.portrait-detail-info button').click();
        document.querySelectorAll('.translation-toggle')[3].click();
      `); await wait();
      for(let i=0;i<100;i++) {
        if(await evaluate(`return document.querySelector('.pose-card img')?.naturalWidth>0;`))break;
        await wait();
      }
      await evaluate(`
        const first=document.querySelector('.pose-card img');
        check(document.querySelector('#pose-overlay .portrait-search .btn').textContent==='重置','Unexpected pose reset label');
        check(first?.naturalWidth>0 && first.src.includes('_front.jpg'),'Pose card did not load a front thumbnail');
        check(document.querySelector('#pose-overlay .portrait-chips button').textContent.includes('(${poses.length})'),'Pose count includes extra views');
        const input=document.querySelector('#pose-overlay input[type=search]');
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'full_sexy_P018_side');
        input.dispatchEvent(new Event('input',{bubbles:true}));
      `); await wait();
      await evaluate(`
        check(document.querySelectorAll('.pose-card').length===1,'Pose view ID search did not select one pose');
        document.querySelector('.pose-card').click();
      `); await wait();
      await evaluate(`
        check(document.querySelectorAll('.pose-angles button').length===4,'Unexpected angle for a four-view pose');
        check(document.querySelector('.pose-angles [aria-pressed=true]').textContent==='侧面','Matched angle was not selected');
        document.querySelector('.pose-modes button:last-child').click();
      `); await wait();
      for(let i=0;i<100;i++) {
        if(await evaluate(`return document.querySelector('.pose-dialog dd:last-child')?.textContent.includes('WebP');`))break;
        await wait();
      }
      await evaluate(`
        check(document.querySelector('.pose-dialog dd:last-child')?.textContent.includes('WebP'),'Depth image size missing');
        check(document.querySelector('.pose-dialog .image-preview-stage img').src.includes('_side.webp'),'Wrong depth view');
        document.querySelector('.pose-dialog .btn-ghost').click();
        document.querySelectorAll('.translation-toggle')[4].click();
      `); await wait();
      await evaluate(`
        const buttons = [...document.querySelectorAll('#outfit-overlay .outfit-collections button')];
        check(buttons.map(b=>b.textContent).join('|')==='全部|costume-zh.json|costume-shisei-zh.json|costume-anime-zh.json|costume-gia-anime-zh.json','Unexpected outfit collections');
        check(buttons[0].getAttribute('aria-pressed')==='true','Combined outfit library is not the default');
      `); await wait();
      for(let i=0;i<100;i++) {
        if(await evaluate(`return !!document.querySelector('.outfit-categories button');`))break;
        await wait();
      }
      await evaluate(`
        check(document.querySelector('.outfit-categories button').textContent==='全部穿搭 (3224)','Wrong combined outfit count');
        check([...document.querySelectorAll('.outfit-categories button')].some(b=>b.textContent==='春季穿搭 (412)'),'Shared categories were not merged');
        [...document.querySelectorAll('.outfit-categories button')].find(b=>b.textContent.startsWith('春季穿搭')).click();
        document.querySelector('#outfit-overlay .select-menu-trigger').click();
      `); await wait();
      await evaluate(`
        [...document.querySelectorAll('.select-menu-option')].find(b=>b.textContent==='象牙白').click();
        const input=document.querySelector('#outfit-overlay input[type=search]');
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'DENIM 针织');
        input.dispatchEvent(new Event('input',{bubbles:true}));
      `); await wait();
      await evaluate(`
        check(document.querySelectorAll('.outfit-card').length===4,'Combined category, tag and keywords returned the wrong outfits');
        document.querySelector('#outfit-overlay .portrait-search .btn').click();
      `); await wait();
      await evaluate(`
        check(document.querySelector('.outfit-categories button').textContent==='全部穿搭 (3224)','Reset did not restore all outfits');
        document.querySelectorAll('.outfit-collections button')[2].click();
      `); await wait();
      for(let i=0;i<100;i++) {
        if(await evaluate(`return !!document.querySelector('.outfit-card img[src*="C034_front"]');`))break;
        await wait();
      }
      await evaluate(`
        document.querySelector('.outfit-card img[src*="C034_front"]').closest('button').click();
      `); await wait();
      await evaluate(`
        const angles=[...document.querySelectorAll('.outfit-angles button')];
        check(angles.length===4 && angles[2].disabled,'Missing side view must be disabled');
        angles[3].click();
      `); await wait();
      await evaluate(`
        check(document.querySelector('.outfit-dialog .image-preview-stage img').src.includes('C034_back.webp'),'Wrong historical outfit view');
        check(document.querySelector('.outfit-prompt').textContent.trim().length>0,'Missing outfit prompt');
        document.querySelector('.outfit-info header button').click();
      `); await wait();
    };
    let code=0;
    try {
      await win.loadFile(process.argv[2]);
      await win.webContents.insertCSS(fs.readFileSync(path.join(__dirname,'../src/styles/styles.css'),'utf8'));
      await wait();
      await evaluate(`
        check(!document.querySelector('.ws-resizer.right'),'Right resizer still present');
        check(document.querySelectorAll('.translation-toggle').length===5,'Missing action buttons');
      `);
      await testGalleryPanels();
      await evaluate(`document.querySelectorAll('.translation-toggle')[1].click();`); await wait();
      await evaluate(`
        check(!document.querySelector('#inspiration-overlay').hidden,'Capsule did not open');
        const checks=[...document.querySelectorAll('.inspiration-sources input')];
        check(checks.length===3&&checks.every(input=>input.checked),'Incorrect source defaults');
        const input=document.querySelector('.inspiration-search-controls input');
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'示例角色 twintails');
        input.dispatchEvent(new Event('input',{bubbles:true}));
      `);
      for(let i=0;i<100;i++) {
        if(await evaluate(`return !!document.querySelector('.inspiration-result-card');`))break;
        await wait();
      }
      await evaluate(`
        check(document.querySelector('.inspiration-result-card')?.textContent.includes('sample_character'),'CSV intersection search failed');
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
        check(document.querySelector('.inspiration-search-controls input').value==='示例角色 twintails','Switching panels lost query');
        check(document.querySelector('webview')===originalWebview,'Switching remounted translation');
        document.querySelector('#inspiration-overlay .translation-toolbar button').click();
      `); await wait();
      await evaluate(`check(document.querySelector('#inspiration-overlay').hidden,'Close button failed');check(!document.querySelector('.translation-preview-images').inert,'Preview remained inert');document.querySelectorAll('.translation-toggle')[1].click();`);await wait();
      for (const index of [0,1,2]) {
        await evaluate(`document.querySelectorAll('.inspiration-sources input')[${index}].click();`);await wait();
      }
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
      console.log('PASS: local gallery behavior, overlay bounds, CSV intersection search, source filters, retained query/webview, and narrow layouts');
    } catch(error) { console.error(error);code=1; }
    finally {clearTimeout(timeout);win.destroy();app.exit(code);}
  });
}
