// Run after npm run build: node scripts/test-settings-layout.cjs
// Render the real SettingsModal with the production preload and in-memory IPC.
// Browser windows remain hidden; no user settings or remote services are used.
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const output = path.join(root, '.tmp', 'settings-layout');

if (!process.versions.electron) {
  (async () => {
    const { build } = await import('vite');
    const react = (await import('@vitejs/plugin-react')).default;
    const base = root.replaceAll('\\', '/');
    const entry = base + '/settings-layout-test.tsx';
    const bundle = await build({
      configFile: false, logLevel: 'error', define: { 'process.env.NODE_ENV': JSON.stringify('production') },
      plugins: [{ name: 'settings-layout-fixture', enforce: 'pre',
        resolveId(id) { if (id.endsWith('settings-layout-test.tsx')) return entry; },
        load(id) {
          if (id === base + '/src/app/App.tsx') return fs.readFileSync(id, 'utf8') + '\nexport { SettingsModal };';
          if (id !== entry) return;
          return `
            import React from 'react';
            import {createRoot} from 'react-dom/client';
            import {SettingsModal} from '${base}/src/app/App.tsx';
            import {LocalOutfitGallery} from '${base}/src/features/local-outfits/LocalOutfitGallery.tsx';
            import {useAppStore} from '${base}/src/app/store.ts';
            window.settingsTest = {store:useAppStore,closed:false};
            window.settingsTest.mountOutfits = () => {
              const host = document.body.appendChild(document.createElement('div'));
              host.hidden = true;
              createRoot(host).render(<LocalOutfitGallery onClose={()=>{}} />);
            };
            window.ready = (async () => {
              const settings=await window.naiDesktop.getSettings();
              const account=await window.naiDesktop.accountCached();
              useAppStore.setState({settings,account});
              const modalRoot=createRoot(document.getElementById('root'));
              let revision=0;
              window.settingsTest.remount=()=>modalRoot.render(<SettingsModal key={++revision} onClose={()=>{window.settingsTest.closed=true;}} />);
              window.settingsTest.remount();
            })();
          `;
        },
      }, react()],
      build: { write: false, lib: { entry, formats: ['iife'], name: 'SettingsLayoutTest' }, minify: false },
    });
    const chunk = (Array.isArray(bundle) ? bundle[0] : bundle).output.find(item => item.type === 'chunk');
    fs.mkdirSync(output, { recursive: true });
    const html = path.join(output, 'fixture.html');
    fs.writeFileSync(html, '<!doctype html><html lang="zh-CN" class="theme-mist"><meta charset="utf-8"><div id="root"></div><script>' + chunk.code + '</script></html>');
    const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE;
    const run = require('node:child_process').spawnSync(require('electron'), [__filename, html], { stdio: 'inherit', env, windowsHide: true });
    process.exitCode = run.status ?? 1;
  })().catch(error => { console.error(error); process.exitCode = 1; });
} else {
  const { app, BrowserWindow, ipcMain } = require('electron');
  app.setPath('userData', path.join(output, 'profile'));
  app.whenReady().then(async () => {
    const { defaultSettings } = require('../dist-electron/electron/ipc/store');
    let settings = { ...defaultSettings(), outputDir: 'D:\\NovelAI\\Output', presetImageDir: 'D:\\NovelAI\\Presets', onlineGalleryDownloadDir: 'D:\\NovelAI\\Gallery', logDir: 'D:\\NovelAI\\Logs', backupDir: 'D:\\NovelAI\\Backups' };
    let account = { hasToken: true, tierName: 'Opus', anlasBalance: 10000 };
    const changes = [];
    let verified = 0, cleared = 0, chosen = 0;
    let openedDirectory;
    const chosenLocalData = 'D:\\Chosen\\Local data';
    const typedLocalData = 'D:\\Typed\\Local data';
    let inspirationDataDownloaded = false;
    const chosenPromptDir = 'D:\\Chosen\\Image-to-text prompts';
    const chosenGalleryDir = 'D:\\Chosen\\Local gallery';
    const galleryDatabase = chosenGalleryDir + '\\ai-pose-gallery-zh';
    let downloadedGallery = false;
    const promptFiles = new Map();
    let promptDownloads = 0;
    ipcMain.handle('settings:getAll', () => ({ ...settings }));
    ipcMain.handle('settings:set', (_event, key, value) => { changes.push(key); settings = { ...settings, [key]: value }; return value; });
    ipcMain.handle('nai:storedToken', () => 'layout-test-token');
    ipcMain.handle('nai:accountCached', () => account);
    ipcMain.handle('nai:hasToken', () => account);
    ipcMain.handle('nai:verify', () => { verified++; return { valid: true, message: 'Verified test account' }; });
    ipcMain.handle('nai:clearToken', () => { cleared++; account = { hasToken: false }; });
    ipcMain.handle('aitag:cache-stats', () => ({ files: 12, bytes: 512000 }));
    ipcMain.handle('log:getInfo', () => ({ path: settings.logDir + '\\app.log', exists: true, sizeBytes: 512 }));
    ipcMain.handle('standby:previewStatus', () => ({ mode: 'unsupported' }));
    ipcMain.handle('standby:background', () => '');
    ipcMain.handle('resource-database:overview', () => ({ resources: [], dataDirectory: 'D:\\NovelAI\\Resources', cache: { memoryEntries: 5, memoryHitRate: .8 } }));
    ipcMain.handle('nai:danbooruStatus', () => ({ bilingualDownloaded: true, bilingualCount: 500 }));
    ipcMain.handle('dataBackup:status', () => ({ directory: settings.backupDir, backupCount: 0, totalBytes: 0 }));
    ipcMain.handle('fonts:list', () => ['Microsoft YaHei UI', 'Segoe UI']);
    ipcMain.handle('storage:selectDir', () => { chosen++; settings = { ...settings, outputDir: 'D:\\Chosen\\Output' }; return settings.outputDir; });
    ipcMain.handle('localData:selectDirectory', () => { settings = { ...settings, localDataDir: chosenLocalData }; return chosenLocalData; });
    ipcMain.handle('localData:openDirectory', () => { openedDirectory = settings.localDataDir; });
    ipcMain.handle('localData:availableSources', () => inspirationDataDownloaded ? ['artist', 'general', 'character'] : []);
    ipcMain.handle('localData:download', (event, directory, repository) => {
      if (directory !== typedLocalData || repository !== 'https://github.com/ysmdzysmdz/inspiration.git') throw Error('Wrong inspiration download arguments');
      inspirationDataDownloaded = true;
      event.sender.send('localData:downloaded');
    });
    ipcMain.handle('localGallery:status', () => ({ databaseDirectory: downloadedGallery ? galleryDatabase : null, progress: null }));
    const outfitsByCollection = {
      realistic: [['realistic', '共享分类', '保留服饰', []]],
      shisei: [['shisei', '共享分类', '测试服饰', []], ['shisei-only', '古代分类', '专属服饰', ['古代标签']]],
      'gia-anime': [['gia-anime', '共享分类', '动画服饰样例', []]],
    };
    ipcMain.handle('localOutfits:list', (_event, collection) => (outfitsByCollection[collection] ?? []).map(([id, category, name, tags]) => ({
      id, category, name, tags, searchText: name,
      thumbnailUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a7J0AAAAASUVORK5CYII=',
    })));
    ipcMain.handle('localGallery:selectDir', () => {
      settings = { ...settings, localGalleryDir: chosenGalleryDir };
      return chosenGalleryDir;
    });
    ipcMain.handle('localGallery:download', (event, directory, repository) => {
      if (directory !== chosenGalleryDir || repository !== settings.localGalleryRepository) throw Error('Wrong gallery download arguments');
      event.sender.send('localGallery:progress', { loaded: 5120 });
      downloadedGallery = true;
      event.sender.send('localGallery:installed');
      event.sender.send('localGallery:progress', null);
    });
    ipcMain.handle('imageToTextPrompts:list', (_event, directory) => directory === chosenPromptDir ? [...promptFiles.keys()] : []);
    ipcMain.handle('imageToTextPrompts:selectDir', () => {
      settings = { ...settings, imageToTextPromptDir: chosenPromptDir };
      return chosenPromptDir;
    });
    ipcMain.handle('imageToTextPrompts:download', (_event, directory, repository) => {
      if (directory !== chosenPromptDir || repository !== settings.imageToTextPromptRepository) throw Error('Wrong prompt download arguments');
      promptDownloads++;
      promptFiles.set('示例.md', '# 下载的提示词');
      return 1;
    });
    ipcMain.handle('imageToTextPrompts:read', (_event, directory, file) => {
      if (directory !== chosenPromptDir) throw Error('Wrong prompt read directory');
      return promptFiles.get(file);
    });
    ipcMain.handle('imageToTextPrompts:save', (_event, directory, file, name, content) => {
      if (directory !== chosenPromptDir) throw Error('Wrong prompt save directory');
      if (file) promptFiles.delete(file);
      promptFiles.set(name, content);
    });
    ipcMain.handle('imageToTextPrompts:delete', (_event, directory, file) => {
      if (directory !== chosenPromptDir) throw Error('Wrong prompt delete directory');
      promptFiles.delete(file);
    });
    ipcMain.handle('storage:open', (_event, directory) => { openedDirectory = directory; return { ok: true }; });
    const win = new BrowserWindow({ show: false, width: 1200, height: 1000,
      webPreferences: { preload: path.join(root, 'dist-electron/electron/preload.js'), sandbox: false, backgroundThrottling: false, offscreen: true } });
    const timeout = setTimeout(() => { console.error('Settings layout test timed out'); app.exit(1); }, 90000);
    const errors = [];
    win.webContents.on('console-message', event => { if (event.level === 'error') errors.push(event.message); });
    const run = code => win.webContents.executeJavaScript(code);
    const waitFor = expression => run(`new Promise((resolve,reject)=>{let count=0;const timer=setInterval(()=>{if(${expression}){clearInterval(timer);resolve(true);}else if(count++>100){clearInterval(timer);reject(Error('Timed out: '+${JSON.stringify(expression)}));}},20);})`);
    const selectTab = async key => {
      await run(`document.getElementById('settings-tab-${key}').click()`);
      await waitFor(`document.querySelector('#settings-tab-${key}[aria-selected="true"]') && document.querySelector('#settings-panel').getAttribute('aria-labelledby')==='settings-tab-${key}'`);
    };
    let code = 0;
    try {
      await win.loadFile(process.argv[2]);
      await win.webContents.insertCSS(fs.readFileSync(path.join(root, 'src/styles/styles.css'), 'utf8') + '\n' + fs.readFileSync(path.join(root, 'src/features/settings/settings-layout.css'), 'utf8'));
      await waitFor('document.querySelector(".settings-grid-modal")');
      const languages = ['zh-CN', 'en-US', 'zh-TW', 'ja-JP', 'ko-KR'];
      const tabs = ['api', 'storage', 'backup', 'prompt', 'language', 'appearance', 'performance', 'about'];
      let cases = 0;
      for (const language of languages) {
        await run(`window.naiDesktop.setSetting('language','${language}').then(()=>window.settingsTest.store.getState().refreshSettings())`);
        for (const [width, height] of [[1440,1000],[1024,900],[800,800],[640,800],[390,844],[320,680],[640,420]]) {
          win.setContentSize(width, height);
          await run('new Promise(resolve=>setTimeout(resolve,30))');
          for (const tab of tabs) {
            await selectTab(tab);
            await run(`(() => {
              const fail=message=>{throw Error(JSON.stringify({language:'${language}',tab:'${tab}',width:innerWidth,height:innerHeight,message}));};
              const modal=document.querySelector('.settings-grid-modal');
              const content=document.querySelector('.settings-content');
              const r=modal.getBoundingClientRect();
              if(r.left<-.5||r.right>innerWidth+.5||r.top<-.5||r.bottom>innerHeight+.5)fail('Dialog outside viewport: '+JSON.stringify({left:r.left,right:r.right,top:r.top,bottom:r.bottom}));
              if(content.clientHeight<80)fail('No usable content height');
              if(content.scrollWidth>content.clientWidth+2)fail('Content overflows horizontally');
              const nav=document.querySelector('.settings-nav');
              if(nav.scrollWidth>nav.clientWidth+2)fail('Navigation overflows horizontally');
              if(nav.querySelectorAll('[aria-selected="true"]').length!==1)fail('Tab selection not unique');
              const bounds=content.getBoundingClientRect();
              for(const el of content.querySelectorAll('input,button,.select-menu-trigger,textarea,.settings-grid-section,.toggle-card')){
                const box=el.getBoundingClientRect();
                if(!box.width||!box.height)continue;
                if(box.left<bounds.left-2||box.right>bounds.right+2)fail('Control outside content: '+el.className);
              }
              content.scrollTop=content.scrollHeight;
              const last=content.lastElementChild;
              if(last.getBoundingClientRect().bottom>bounds.bottom+2)fail('Last content cannot be reached');
              content.scrollTop=0;
              if(document.querySelectorAll('.settings-grid-section').length<1)fail('Missing section content');
            })()`);
            cases++;
          }
        }
      }
      win.setContentSize(1200,1000);
      await run(`window.naiDesktop.setSetting('language','zh-CN').then(()=>window.settingsTest.store.getState().refreshSettings())`);
      await selectTab('api');
      await run(`document.querySelector('#settings-tab-api').focus()`);
      await run(`document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true}));`);
      await waitFor('document.querySelector("#settings-tab-storage[aria-selected=true]")');
      await run(`document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'End',bubbles:true}));`);
      await waitFor('document.querySelector("#settings-tab-about[aria-selected=true]")');
      await selectTab('api');
      await run(`document.querySelector('.settings-endpoint-options input').click()`);
      await waitFor('document.querySelectorAll(".settings-endpoint-options input").length===2');
      await run(`[...document.querySelectorAll('.proxy-scope label')].find(el=>el.textContent.includes('外部下载源(github)')).querySelector('input').click()`);
      await waitFor('window.settingsTest.store.getState().settings.proxyForGitHubDownloads===false');
      await run(`document.querySelector('.settings-proxy-connection .select-menu-trigger').click()`);
      await waitFor('document.querySelector(".select-menu-popover")');
      await run(`[...document.querySelectorAll('.select-menu-option')].find(el=>el.textContent.includes('直连')).click()`);
      await waitFor('document.querySelector(".proxy-scope").disabled');
      await run(`[...document.querySelectorAll('.settings-credentials button')].find(el=>el.textContent.includes('验证并保存')).click()`);
      await waitFor('document.querySelector(".settings-credentials .status-box.ok")');
      await selectTab('performance');
      await run('document.querySelector(".settings-toggle-grid input").click()');
      await waitFor('window.settingsTest.store.getState().settings.persistGenerateParams===false');
      await selectTab('storage');
      if (!await run(`(() => {
        const options = document.querySelector('.settings-image-options');
        return options.previousElementSibling.textContent.includes('输出目录')
          && options.nextElementSibling.textContent.includes('壁纸目录')
          && options.textContent.includes('保存输出图片元数据')
          && options.textContent.includes('图片命名模板');
      })()`)) {
        throw Error('Output image options must sit between the output and wallpaper directories');
      }
      if (await run(`[...document.querySelectorAll('#settings-panel .settings-directory-group .row-actions button, #settings-panel .settings-log-group button')]
        .filter(button => button.textContent.trim() === '修改目录').length`) !== 10) {
        throw Error('Storage directory buttons must all use the same label');
      }
      await run('document.querySelector(".settings-directory-group .row-actions button").click()');
      await waitFor('document.querySelector(".settings-directory-group input").value==="D:\\\\Chosen\\\\Output"');
      const presetAssetsSection = '#settings-panel .settings-grid-section:nth-child(2)';
      const inspirationSection = '#settings-panel .settings-grid-section:nth-child(3)';
      const inspirationDirectory = inspirationSection + ' .settings-directory-group:nth-child(2)';
      const gallerySection = '#settings-panel .settings-grid-section:nth-child(4)';
      const promptSection = '#settings-panel .settings-grid-section:nth-child(5)';
      const promptButton = (label, scope = promptSection) => run(`[...document.querySelectorAll(${JSON.stringify(scope + ' button')})]
        .find(button=>button.textContent.trim()===${JSON.stringify(label)}).click()`);
      if (!await run(`document.querySelector('${presetAssetsSection} .settings-grid-section-heading').textContent.includes('02预设资产')
        && document.querySelector('${inspirationSection} .settings-grid-section-heading').textContent.includes('03灵感胶囊数据库')
        && document.querySelector('${gallerySection} .settings-grid-section-heading').textContent.includes('04本地肖像、姿势、服饰数据库')
        && document.querySelector('${promptSection} .settings-grid-section-heading').textContent.includes('05图片转文本提示词')
        && document.querySelector('${promptSection} + section .settings-grid-section-heading').textContent.includes('06缓存与日志')`)) {
        throw Error('Wrong preset assets, database, gallery, prompt or cache section order');
      }
      await run(`document.querySelectorAll('${gallerySection} .settings-directory-group')[1].querySelector('button').click()`);
      await waitFor(`document.querySelectorAll('${gallerySection} input')[1].value===${JSON.stringify(chosenGalleryDir)}`);
      await promptButton('下载数据库', gallerySection);
      await waitFor(`document.querySelector('${gallerySection} .local-gallery-status')?.textContent.includes(${JSON.stringify(galleryDatabase)})`);
      const outfitFiles = ['costume-zh.json', 'costume-shisei-zh.json', 'costume-anime-zh.json', 'costume-gia-anime-zh.json'];
      const aliasSection = `${gallerySection} .local-outfit-aliases`;
      const aliasInputs = `Array.from(document.querySelectorAll('${aliasSection} input[type=text]'))`;
      const visibilitySwitches = `Array.from(document.querySelectorAll('${aliasSection} input[type=checkbox]'))`;
      const outfitButtons = `Array.from(document.querySelectorAll('.outfit-collections button'))`;
      const defaultLabels = JSON.stringify(['全部', ...outfitFiles]);
      const buttonLabels = `JSON.stringify(${outfitButtons}.map(button => button.textContent))`;
      const outfitCategories = `Array.from(document.querySelectorAll('.outfit-categories button'))`;
      const categoryLabels = `${outfitCategories}.map(button => button.textContent).join('|')`;
      const outfitNames = `Array.from(document.querySelectorAll('.outfit-card strong'), card => card.textContent).join('|')`;
      const allOutfits = `${outfitNames}==='保留服饰|测试服饰|专属服饰|动画服饰样例' && ${categoryLabels}==='全部穿搭 (4)|共享分类 (3)|古代分类 (1)'`;
      const tagMenu = `document.querySelector('.outfit-panel .select-menu-trigger')`;
      const tags = `Array.from(document.querySelectorAll('[role=listbox][aria-label="全部单品与颜色标签"] [role=option]'))`;
      await run('window.settingsTest.mountOutfits()');
      await waitFor(`${buttonLabels}===${JSON.stringify(defaultLabels)}`);
      await waitFor(allOutfits);
      const expectedFields = JSON.stringify(outfitFiles.map(file => [file, file]));
      if (!await run(`JSON.stringify(${aliasInputs}.map(input => [input.parentElement.querySelector('.toggle-copy').textContent.trim(), input.value]))===${JSON.stringify(expectedFields)}`)) {
        throw Error('Outfit alias fields do not show the four default filenames');
      }
      if (!await run(`${visibilitySwitches}.length===4 && ${visibilitySwitches}.every(input => input.checked)`)) {
        throw Error('All four outfit filter buttons should be enabled by default');
      }
      const editAlias = (index, value) => run(`(() => {
        const input = ${aliasInputs}[${index}];
        input.focus();
        input.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, ${JSON.stringify(value)});
        input.dispatchEvent(new Event('input', { bubbles: true }));
      })()`);
      const blurAlias = index => run(`(() => {
        const input = ${aliasInputs}[${index}];
        input.blur();
        input.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
      })()`);
      await run(`${outfitButtons}[2].dispatchEvent(new MouseEvent('click', { bubbles: true }))`);
      await waitFor(`${outfitButtons}[2].getAttribute('aria-pressed')==='true'`);
      await editAlias(1, ' 古代服饰 ');
      if (await run(`${aliasInputs}[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))`)) {
        throw Error('Enter was not handled by the outfit alias input');
      }
      await blurAlias(1);
      await waitFor(`${outfitButtons}[2].textContent==='古代服饰' && ${outfitButtons}[2].getAttribute('aria-pressed')==='true'`);
      await editAlias(3, '动画服饰');
      await blurAlias(3);
      await waitFor(`${outfitButtons}[2].textContent==='古代服饰' && ${outfitButtons}[4].textContent==='动画服饰'`);
      await run(`${outfitCategories}.find(button => button.textContent==='古代分类 (1)').click()`);
      await run(`${tagMenu}.click()`);
      await waitFor(`${tags}.some(option => option.textContent==='古代标签')`);
      await run(`${tags}.find(option => option.textContent==='古代标签').click()`);
      await waitFor(`${outfitNames}==='专属服饰' && ${tagMenu}.textContent==='古代标签'`);
      await run(`${visibilitySwitches}[1].click()`);
      await waitFor(`${outfitButtons}.length===4 && ${outfitButtons}[0].getAttribute('aria-pressed')==='true' && !${outfitButtons}.some(button => button.textContent==='古代服饰')`);
      await waitFor(`${outfitNames}==='保留服饰|动画服饰样例' && ${categoryLabels}==='全部穿搭 (2)|共享分类 (2)' && ${outfitCategories}[0].getAttribute('aria-pressed')==='true' && ${tagMenu}.textContent==='全部单品与颜色标签'`);
      await run(`${visibilitySwitches}[3].click()`);
      await waitFor(`${buttonLabels}===${JSON.stringify(JSON.stringify(['全部', outfitFiles[0], outfitFiles[2]]))}`);
      await waitFor(`${outfitNames}==='保留服饰' && ${categoryLabels}==='全部穿搭 (1)|共享分类 (1)'`);
      await selectTab('prompt');
      await selectTab('storage');
      await waitFor(`${aliasInputs}[1].value==='古代服饰' && ${aliasInputs}[3].value==='动画服饰'`);
      if (!await run(`JSON.stringify(${visibilitySwitches}.map(input => input.checked))==='[true,false,true,false]'`)) {
        throw Error('Outfit filter button visibility did not persist in settings');
      }
      await run(`${visibilitySwitches}[1].click()`);
      await waitFor(`${outfitButtons}[2].textContent==='古代服饰' && ${outfitButtons}[0].getAttribute('aria-pressed')==='true'`);
      await run(`${visibilitySwitches}[3].click()`);
      await waitFor(`${outfitButtons}[4]?.textContent==='动画服饰'`);
      await waitFor(allOutfits);
      await editAlias(1, '');
      await blurAlias(1);
      await waitFor(`${aliasInputs}[1].value==='costume-shisei-zh.json' && ${outfitButtons}[2].textContent==='costume-shisei-zh.json'`);
      await run(`document.querySelectorAll('${promptSection} .settings-directory-group')[1].querySelector('button').click()`);
      await waitFor(`document.querySelectorAll('${promptSection} input')[1].value===${JSON.stringify(chosenPromptDir)}`);
      await promptButton('下载');
      await waitFor('document.querySelector("dialog[open]")?.textContent.includes("会覆盖同名的 md 文件")');
      if (promptDownloads !== 0) throw Error('Download ran before confirming overwrite');
      await promptButton('下载', 'dialog[open]');
      await waitFor(`document.querySelector('${promptSection} ul')?.textContent.includes('示例.md')`);
      await promptButton('编辑内容');
      await waitFor('document.querySelector("dialog[open] textarea")?.value==="# 下载的提示词"');
      const editPrompt = (name, content) => run(`(() => {
        const dialog = document.querySelector('dialog[open]');
        const input = dialog.querySelector('input');
        const textarea = dialog.querySelector('textarea');
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, ${JSON.stringify(name)});
        input.dispatchEvent(new Event('input', { bubbles: true }));
        Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(textarea, ${JSON.stringify(content)});
        textarea.dispatchEvent(new Event('input', { bubbles: true }));
      })()`);
      await editPrompt('改名.md', '# 改过的内容');
      await promptButton('保存', 'dialog[open]');
      await waitFor(`document.querySelector('${promptSection} ul')?.textContent.includes('改名.md')`);
      await promptButton('编辑内容');
      await waitFor('document.querySelector("dialog[open] textarea")?.value==="# 改过的内容"');
      await promptButton('删除', 'dialog[open]');
      await waitFor('document.querySelector("dialog[open]")?.textContent.includes("回收站")');
      await promptButton('确定', 'dialog[open]');
      await waitFor(`document.querySelector('${promptSection}').textContent.includes('暂无提示词')`);
      await promptButton('新增提示词');
      await waitFor('document.querySelector("dialog[open] h3")?.textContent==="新增提示词"');
      await editPrompt('新建.md', '# 新建内容');
      await promptButton('保存', 'dialog[open]');
      await waitFor(`document.querySelector('${promptSection} ul')?.textContent.includes('新建.md')`);
      if (promptFiles.get('新建.md') !== '# 新建内容') throw Error('Prompt content did not persist');
      await run(`document.querySelector('${inspirationDirectory} .row-actions button').click()`);
      await waitFor(`document.querySelector('${inspirationDirectory} input').value===${JSON.stringify(chosenLocalData)}`);
      await run(`(() => {
        const input = document.querySelector('${inspirationDirectory} input');
        input.focus();
        input.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, ${JSON.stringify(typedLocalData)});
        input.dispatchEvent(new Event('input', { bubbles: true }));
      })()`);
      if (settings.localDataDir !== chosenLocalData) throw Error('Uncommitted directory was saved');
      await run(`(() => {
        const input = document.querySelector('${inspirationDirectory} input');
        input.blur();
        input.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
      })()`);
      await waitFor(`window.settingsTest.store.getState().settings.localDataDir===${JSON.stringify(typedLocalData)}`);
      await promptButton('打开本地数据目录', inspirationDirectory);
      await waitFor(`!document.querySelector('${inspirationDirectory} .row-actions button').disabled`);
      if (openedDirectory !== typedLocalData) throw Error('Opened the wrong local data folder');
      await promptButton('下载数据库', inspirationSection);
      await waitFor(`document.querySelector('${inspirationSection}').textContent.includes('数据库已就绪')`);
      await selectTab('prompt');
      if (await run(`document.querySelector('#settings-panel').textContent.includes('导出数据') || document.querySelector('#settings-panel .settings-directory-group')`)) throw Error('CSV directory was not moved to storage');
      const previousSources = JSON.stringify(settings.promptDataSources);
      await run('document.querySelector(".toggle-list input").click()');
      await waitFor(`JSON.stringify(window.settingsTest.store.getState().settings.promptDataSources)!==${JSON.stringify(previousSources)}`);
      await selectTab('backup');
      await run(`[...document.querySelectorAll('.data-selection-toolbar button')].find(el=>el.textContent==='清空').click()`);
      await waitFor('document.querySelectorAll(".data-category-checklist input:checked").length===0');
      await run(`[...document.querySelectorAll('.data-selection-toolbar button')].find(el=>el.textContent==='全选').click()`);
      await waitFor('document.querySelectorAll(".data-category-checklist input:checked").length===5');
      settings = { ...settings, allowCustomEndpoint: false, proxyMode: 'auto', persistGenerateParams: true };
      await run('window.settingsTest.store.getState().refreshSettings().then(()=>window.settingsTest.remount())');
      await waitFor('document.querySelector("#settings-tab-api[aria-selected=true]")');
      for (const tab of ['api','storage','prompt','appearance','backup']) {
        await selectTab(tab);
        await run('new Promise(resolve=>setTimeout(resolve,300))');
        fs.writeFileSync(path.join(output, tab + '-desktop.png'), (await win.webContents.capturePage()).toPNG());
      }
      win.setContentSize(390,844);
      await selectTab('api');
      await run('new Promise(resolve=>setTimeout(resolve,60))');
      fs.writeFileSync(path.join(output,'api-mobile.png'), (await win.webContents.capturePage()).toPNG());
      await run('document.querySelector(".settings-account-logout").click()');
      await waitFor('window.settingsTest.store.getState().account.hasToken===false');
      await run('document.querySelector(".settings-grid-modal > footer button").click()');
      await waitFor('window.settingsTest.closed');
      if (verified !== 1 || cleared !== 1 || chosen !== 1) throw Error('An account or directory handler did not run');
      for (const key of ['allowCustomEndpoint','proxyMode','persistGenerateParams','localDataDir','promptDataSources']) if(!changes.includes(key))throw Error('Setting not persisted: '+key);
      if (errors.length) throw Error('Renderer errors: ' + errors.join('\n'));
      console.log(`PASS: ${cases} settings layout cases, keyboard navigation, persistence, token, proxy, gallery, prompt, directory and backup interactions`);
      console.log('Screenshots: ' + output);
    } catch (error) {
      console.error(error);
      console.error('Renderer errors:', errors);
      fs.writeFileSync(path.join(output,'failure.png'), (await win.webContents.capturePage()).toPNG());
      code = 1;
    } finally { clearTimeout(timeout); win.destroy(); app.exit(code); }
  });
}
