// Run after npm run build: node scripts/test-preset-image-directory.cjs
// Exercise the settings form with the production preload and directory IPC.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

if (!process.versions.electron) {
  (async () => {
    const { build } = await import('vite');
    const react = (await import('@vitejs/plugin-react')).default;
    const root = path.resolve(__dirname, '..').replaceAll('\\', '/');
    const entry = root + '/preset-directory-test.tsx';
    const result = await build({
      configFile: false, logLevel: 'error', define: { 'process.env.NODE_ENV': JSON.stringify('production') },
      plugins: [{ name: 'preset-directory-test', enforce: 'pre',
        resolveId(id) { if (id.endsWith('preset-directory-test.tsx')) return entry; },
        load(id) {
          if (id === root + '/src/app/App.tsx') return fs.readFileSync(id, 'utf8') + '\nexport { SettingsModal };';
          if (id !== entry) return;
          return `
            import React from 'react';
            import { createRoot } from 'react-dom/client';
            import { SettingsModal } from '${root}/src/app/App.tsx';
            import { useAppStore } from '${root}/src/app/store.ts';
            window.ready = (async () => {
              const settings = await window.naiDesktop.getSettings();
              useAppStore.setState({ settings });
              createRoot(document.getElementById('root')).render(<SettingsModal onClose={() => {}} />);
            })();
            window.runTests = async (target, referenceTarget) => {
              const check=(condition,message)=>{if(!condition)throw Error(message);};
              const wait=async(predicate,label)=>{for(let i=0;i<100;i++){if(predicate())return;await new Promise(r=>setTimeout(r,25));}throw Error('Settings update timed out: '+label);};
              const button=(label)=>[...document.querySelectorAll('button')].find(el=>el.textContent.trim()===label);
              await window.ready;
              await wait(()=>button('恢复默认'),'initial render');
              const sections=document.querySelectorAll('.settings-grid-section');
              check(sections[1].querySelector('.settings-grid-section-heading').textContent==='02预设资产','Missing preset asset section');
              const fields=[...sections[1].querySelectorAll('.settings-directory-group > label.field')];
              check(fields.map(el=>el.querySelector('span').textContent).join('|')==='风格预设-作品图目录|风格预设和提示词预设目录(除作品图)|参考预设目录','Preset folders are in the wrong position');
              check(fields.every(el=>el.nextElementSibling.querySelector('button').textContent.trim()==='修改目录'),'Missing change-folder buttons');
              const presetField=fields[1];
              const input=presetField.querySelector('input');
              const presetActions=presetField.nextElementSibling;
              const reset=[...presetActions.querySelectorAll('button')].find(el=>el.textContent.trim()==='恢复默认');
              const defaultPath=input.value;
              const outputInput=sections[0].querySelector('.settings-directory-group input');
              const outputPath=outputInput.value;
              const choose=async(copy)=>{
                await wait(()=>document.querySelector('.preset-directory-choice-dialog'),'copy choice');
                const dialog=document.querySelector('.preset-directory-choice-dialog');
                const labels=[...dialog.querySelectorAll('label')].map(el=>el.textContent.trim());
                check(labels.join('|')==='复制原目录文件，不删除原目录|不复制原目录文件，不删除原目录文件','Incorrect choice labels');
                check(dialog.querySelectorAll('input')[0].checked,'Copy should be the default choice');
                if(!copy)dialog.querySelectorAll('input')[1].click();
                await new Promise(r=>setTimeout(r,25));
                dialog.querySelector('[data-result="confirm"]').click();
                await wait(()=>!document.querySelector('.preset-directory-choice-dialog'),'choice closed');
              };
              presetActions.querySelector('button').click();
              await choose(false);
              await wait(()=>input.value===target,'browse');
              check(useAppStore.getState().settings.presetImageDir===target,'Browse did not persist directory');
              check(useAppStore.getState().settings.stylePromptPresets.length===0,'No-copy browse retained the old library');
              reset.click();
              await choose(false);
              await wait(()=>input.value===defaultPath&&!input.disabled&&!reset.disabled,'reset after browse');
              check(useAppStore.getState().settings.stylePromptPresets[0].previewImages.length===1,'No-copy reset did not load the existing library');
              input.focus();
              input.dispatchEvent(new FocusEvent('focusin',{bubbles:true}));
              Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,target);
              input.dispatchEvent(new Event('input',{bubbles:true}));
              await new Promise(r=>setTimeout(r,25));
              check(useAppStore.getState().settings.presetImageDir===defaultPath,'Half-typed directory was persisted');
              input.blur();
              input.dispatchEvent(new FocusEvent('focusout',{bubbles:true}));
              await wait(()=>document.querySelector('.preset-directory-choice-dialog'),'manual choice');
              document.querySelector('.preset-directory-choice-dialog [data-result="cancel"]').click();
              await wait(()=>input.value===defaultPath&&!input.disabled,'manual cancel');
              check(useAppStore.getState().settings.presetImageDir===defaultPath,'Canceled edit changed folder');
              input.focus();input.dispatchEvent(new FocusEvent('focusin',{bubbles:true}));
              Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,target);
              input.dispatchEvent(new Event('input',{bubbles:true}));
              await new Promise(r=>setTimeout(r,25));
              input.blur();input.dispatchEvent(new FocusEvent('focusout',{bubbles:true}));
              await choose(true);
              await wait(()=>useAppStore.getState().settings.presetImageDir===target,'manual commit');
              await wait(()=>!input.disabled,'manual completion');
              check(useAppStore.getState().settings.stylePromptPresets[0].previewImages.length===1,'Copy choice did not preserve previews');
              button('打开提示词预设目录').click();
              await new Promise(r=>setTimeout(r,50));
              reset.click();
              await choose(true);
              await wait(()=>input.value===defaultPath&&!input.disabled&&!reset.disabled,'reset after manual commit');
              check(outputInput.value===outputPath,'Preset directory change modified output directory');

              const referenceInput = fields[2].querySelector('input');
              const referenceDefault = referenceInput.value;
              const [referenceBrowse, referenceOpen, referenceReset] = fields[2].nextElementSibling.querySelectorAll('button');
              check(referenceOpen.textContent.trim()==='打开参考预设目录','Missing reference preset open button');
              const desktop = window.naiDesktop;
              const image = btoa('reference image');
              const saved = await desktop.saveReferencePreset({name:'Original reference',kind:'vibe',base64:image,strength:0.7});
              check(saved.ok,'Could not save the original reference');
              referenceBrowse.click();
              await choose(true);
              await wait(()=>referenceInput.value===referenceTarget&&!referenceInput.disabled,'reference browse');
              check(useAppStore.getState().settings.referencePresetDir===referenceTarget,'Browse did not persist reference folder');
              const copied = await desktop.readReferencePreset(saved.preset.id);
              check(copied.ok&&copied.base64===image&&copied.preset.strength===0.7,'Reference parameters or image did not copy');
              check(copied.preset.filePath.startsWith(referenceTarget),'Reference image still points to the original folder');
              check((await desktop.saveReferencePreset({name:'New reference',base64:image})).ok,'Could not save in the selected folder');
              referenceOpen.click();
              referenceReset.click();
              await choose(false);
              await wait(()=>referenceInput.value===referenceDefault&&!referenceInput.disabled,'reference reset');
              check((await desktop.listReferencePresets()).presets.length===1,'Reset changed the original reference library');
              referenceBrowse.click();
              await choose(false);
              await wait(()=>referenceInput.value===referenceTarget&&!referenceInput.disabled,'return to reference folder');
              check((await desktop.listReferencePresets()).presets.length===2,'Selected reference library was not retained');

              return 'PASS: copy/no-copy choices for browse, manual input and reset; cancellation preserves the folder';
            };
            window.showChoice = () => document.querySelectorAll('.settings-grid-section')[1].querySelectorAll('.settings-directory-group')[2].querySelector('button').click();
          `;
        },
      }, react()],
      build: { write: false, lib: { entry, formats: ['iife'], name: 'PresetDirectoryTest' }, minify: false },
    });
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'nai-preset-directory-ui-'));
    const html = path.join(directory, 'test.html');
    fs.writeFileSync(html, '<!doctype html><html lang="zh-CN" class="theme-mist"><meta charset="utf-8"><div id="root"></div><script>' + (Array.isArray(result) ? result[0] : result).output[0].code + '</script></html>');
    try {
      const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE;
      const run = require('node:child_process').spawnSync(require('electron'), [__filename, html, directory], { stdio: 'inherit', env, windowsHide: true });
      process.exitCode = run.status ?? 1;
    } finally {
      const resolved = path.resolve(directory);
      if (path.dirname(resolved) !== path.resolve(os.tmpdir()) || !path.basename(resolved).startsWith('nai-preset-directory-ui-')) throw Error('Unexpected test directory');
      fs.rmSync(resolved, { recursive: true, force: true });
    }
  })().catch(error => { console.error(error); process.exitCode = 1; });
} else {
  const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
  app.setPath('userData', process.argv[3]);
  app.whenReady().then(async () => {
    const store = require('../dist-electron/electron/ipc/store');
    const previews = require('../dist-electron/electron/ipc/style-preset-images');
    const { registerReferencePresetIpc } = require('../dist-electron/electron/ipc/reference-preset-ipc');
    const target = path.join(process.argv[3], 'selected-folder');
    const referenceTarget = path.join(process.argv[3], 'selected-references');
    const source = path.join(process.argv[3], 'test-preview.png');
    fs.writeFileSync(source, 'preview bytes');
    const images = previews.copyStylePromptPreviewImages([source], 'style', 3);
    store.setSetting('stylePromptPresets', [{ id: 'style', name: 'Style', prompt: 'artist', group: 'Default', createdAt: new Date(0).toISOString(), previewImages: images }]);
    dialog.showOpenDialog = async options => ({ canceled: false, filePaths: [options.title === '选择参考预设目录' ? referenceTarget : target] });
    const opened = [];
    shell.openPath = async file => { opened.push(file); return ''; };
    ipcMain.handle('settings:getAll', () => store.getSettings());
    ipcMain.handle('settings:set', (_event, key, value) => store.setSetting(key, value));
    ipcMain.handle('nai:storedToken', () => '');
    ipcMain.handle('stylePreset:selectDir', (_event, copy) => previews.selectPresetImageDir(copy));
    ipcMain.handle('stylePreset:resetDir', (_event, copy) => previews.resetPresetImageDir(copy));
    ipcMain.handle('stylePreset:setDir', (_event, directory, copy) => previews.setPresetImageDir(directory, copy));
    ipcMain.handle('stylePreset:openDir', () => previews.openPresetImageDir());
    registerReferencePresetIpc();
    ipcMain.handle('aitag:cache-stats', () => ({ files: 0, bytes: 0 }));
    ipcMain.handle('log:getInfo', () => ({ path: path.join(process.argv[3], 'app.log'), exists: false, sizeBytes: 0 }));
    ipcMain.handle('resource-database:overview', () => ({ resources: [], dataDirectory: process.argv[3], cache: { memoryEntries: 0, memoryHitRate: 0 } }));
    ipcMain.handle('nai:danbooruStatus', () => ({ bilingualDownloaded: false, bilingualCount: 0 }));
    ipcMain.handle('localData:availableSources', () => []);
    ipcMain.handle('localGallery:status', () => ({ databaseDirectory: null, progress: null }));
    ipcMain.handle('imageToTextPrompts:list', () => []);
    const win = new BrowserWindow({ show: false, width: 1163, height: 727,
      webPreferences: { preload: path.join(__dirname, '../dist-electron/electron/preload.js'), sandbox: false, backgroundThrottling: false, offscreen: true } });
    const timeout = setTimeout(() => app.exit(1), 30000);
    win.webContents.on('console-message', event => { if (event.level === 'error') console.error('Renderer: ' + event.message); });
    let code = 0;
    try {
      await win.loadFile(process.argv[2], { query: { uiSettingsSection: 'storage' } });
      await win.webContents.insertCSS(fs.readFileSync(path.join(__dirname, '../src/styles/styles.css'), 'utf8'));
      await win.webContents.insertCSS(fs.readFileSync(path.join(__dirname, '../src/features/settings/settings-layout.css'), 'utf8'));
      console.log(await win.webContents.executeJavaScript(`window.runTests(${JSON.stringify(target)}, ${JSON.stringify(referenceTarget)})`));
      if (opened.length !== 2 || opened[0] !== target || opened[1] !== referenceTarget) throw Error('Open-folder IPC did not use the selected folders');
      if (!fs.existsSync(images[0].filePath)) throw Error('Original preview was removed');
      await win.webContents.executeJavaScript("document.querySelectorAll('.settings-grid-section')[1].scrollIntoView({ block: 'center' })");
      await new Promise(resolve => setTimeout(resolve, 150));
      const screenshot = path.join(__dirname, '../.tmp/preset-image-directory/settings.png');
      fs.mkdirSync(path.dirname(screenshot), { recursive: true });
      fs.writeFileSync(screenshot, (await win.webContents.capturePage()).toPNG());
      console.log('Screenshot: ' + screenshot);
      await win.webContents.executeJavaScript('window.showChoice()');
      await new Promise(resolve => setTimeout(resolve, 200));
      fs.writeFileSync(path.join(path.dirname(screenshot), 'copy-choice.png'), (await win.webContents.capturePage()).toPNG());
    } catch (error) {
      console.error(error); code = 1;
      console.log(await win.webContents.executeJavaScript('({inputs:[...document.querySelectorAll("input")].map(el=>({value:el.value,disabled:el.disabled,readOnly:el.readOnly})),errors:[...document.querySelectorAll("[role=alert]")].map(el=>el.textContent)})'));
      const screenshot = path.join(__dirname, '../.tmp/preset-image-directory/failure.png');
      fs.mkdirSync(path.dirname(screenshot), { recursive: true });
      fs.writeFileSync(screenshot, (await win.webContents.capturePage()).toPNG());
    }
    finally { clearTimeout(timeout); win.destroy(); app.exit(code); }
  });
}
