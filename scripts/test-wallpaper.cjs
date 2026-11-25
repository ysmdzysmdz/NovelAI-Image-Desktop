// Run after npm run build. Exercises the production strip, settings, preload and wallpaper IPC in a temporary profile.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

if (!process.versions.electron) {
  (async () => {
    const { build } = await import('vite');
    const react = (await import('@vitejs/plugin-react')).default;
    const root = path.resolve(__dirname, '..').replaceAll('\\', '/');
    const entry = root + '/wallpaper-fixture.tsx';
    const result = await build({ configFile: false, logLevel: 'error', define: { 'process.env.NODE_ENV': JSON.stringify('production') },
      plugins: [{ name: 'wallpaper-fixture', enforce: 'pre', resolveId(id) { if (id.endsWith('wallpaper-fixture.tsx')) return entry; }, load(id) {
        if (id === root + '/src/app/App.tsx') return fs.readFileSync(id, 'utf8') + '\nexport {OutputImageStrip,SettingsModal};';
        if (id !== entry) return;
        return `
          import React from 'react';
          import {createRoot} from 'react-dom/client';
          import {flushSync} from 'react-dom';
          import {OutputImageStrip,SettingsModal} from '${root}/src/app/App.tsx';
          import {useAppStore} from '${root}/src/app/store.ts';
          const root=createRoot(document.getElementById('root'));
          const check=(value,message)=>{if(!value)throw new Error(message);};
          const wait=()=>new Promise(resolve=>setTimeout(resolve,30));
          const until=async(fn,label)=>{for(let i=0;i<150;i++){if(fn())return;await wait();}throw new Error('Timeout: '+label);};
          window.ready=(async()=>{
            const settings=await window.naiDesktop.getSettings(),history=await window.naiDesktop.getHistory();
            useAppStore.setState({settings,history,currentImage:history[0],activeTab:'generate',bootDone:false});
            flushSync(()=>root.render(<div style={{position:'absolute',left:20,right:20,bottom:20,height:105,display:'grid'}}><OutputImageStrip/></div>));
          })();
          const openMenu=()=>{
            const image=document.querySelector('.output-image-strip button');
            flushSync(()=>image.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:100,clientY:window.innerHeight-15})));
          };
          window.testMenu=async()=>{
            await window.ready;await until(()=>document.querySelector('.output-image-strip button'),'thumbnail');openMenu();
            const menu=document.querySelector('.output-image-menu');
            check(menu.querySelector('button').textContent==='收藏到壁纸','Wallpaper command must be first');
            check([...menu.querySelectorAll('button')].map(button=>button.textContent).join('|')==='收藏到壁纸|在资源管理器中查看|复制|重命名|删除|刷新','Thumbnail menu actions are incorrect');
            check(menu.getBoundingClientRect().right<=window.innerWidth-7&&menu.getBoundingClientRect().bottom<=window.innerHeight-7,'Expanded menu overflows the viewport');
            return 'PASS: six-item thumbnail menu includes Copy and fits near the screen edge';
          };
          window.testFavorites=async()=>{
            document.querySelector('.output-image-menu button').click();
            await until(()=>useAppStore.getState().toast==='已收藏到壁纸。','favorite saved');
            check(!document.querySelector('.output-image-menu'),'Menu remained open after saving');
            openMenu();document.querySelector('.output-image-menu button').click();
            await until(()=>useAppStore.getState().toast==='这张图片已收藏到壁纸。','duplicate feedback');
            return 'PASS: menu favorites the original image and reports repeated favorites';
          };
          window.testCopy=async()=>{
            openMenu();flushSync(()=>[...document.querySelectorAll('.output-image-menu button')].find(button=>button.textContent==='复制').click());
            await until(()=>useAppStore.getState().toast==='图片已复制到剪贴板。','copy feedback');
            check(!document.querySelector('.output-image-menu'),'Copy did not close menu');
            return 'PASS: Copy sends original image pixels through the clipboard IPC';
          };
          window.testDelete=async()=>{
            flushSync(()=>root.render(<div style={{position:'absolute',left:20,right:20,bottom:20,height:105,display:'grid'}}><OutputImageStrip/></div>));
            await until(()=>document.querySelector('.output-image-strip button'),'restored thumbnail');
            const chooseDelete=()=>flushSync(()=>[...document.querySelectorAll('.output-image-menu button')].find(button=>button.textContent==='删除').click());
            const confirmation=()=>document.querySelector('.app-confirm-backdrop:not(.is-leaving)');
            openMenu();chooseDelete();await until(confirmation,'delete confirmation');
            check(useAppStore.getState().history.length===1,'Thumbnail deleted before confirmation');
            confirmation().querySelector('[data-result=cancel]').click();await wait();
            check(useAppStore.getState().history.length===1,'Cancel removed the thumbnail');
            openMenu();chooseDelete();await until(confirmation,'second delete confirmation');
            confirmation().querySelector('[data-result=confirm]').click();
            await until(()=>useAppStore.getState().history.length===0,'confirmed deletion');
            return 'PASS: thumbnail deletion waits for confirmation and cancellation preserves the image';
          };
          window.testSettings=async(custom,manual)=>{
            flushSync(()=>root.render(<SettingsModal onClose={()=>{}}/>));
            const field=()=>[...document.querySelectorAll('.settings-directory-group')].find(el=>el.querySelector('label > span')?.textContent==='壁纸目录');
            await until(field,'wallpaper directory setting');
            [...field().querySelectorAll('button')].find(button=>button.textContent.trim().startsWith('浏览')).click();
            await until(()=>useAppStore.getState().settings.wallpaperDir===custom,'browse');
            await until(()=>field().querySelector('input').value===custom,'browse input refresh');
            [...field().querySelectorAll('button')].find(button=>button.textContent.trim()==='打开壁纸目录').click();
            const input=field().querySelector('input');input.focus();input.dispatchEvent(new FocusEvent('focusin',{bubbles:true}));
            flushSync(()=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,useAppStore.getState().settings.outputDir);input.dispatchEvent(new Event('input',{bubbles:true}));});
            input.blur();input.dispatchEvent(new FocusEvent('focusout',{bubbles:true}));
            await until(()=>field().querySelector('[role=alert]')?.textContent.includes('输出目录'),'duplicate folder error');
            check(useAppStore.getState().settings.wallpaperDir===custom,'Conflicting folder was committed');
            input.focus();input.dispatchEvent(new FocusEvent('focusin',{bubbles:true}));
            flushSync(()=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,manual);input.dispatchEvent(new Event('input',{bubbles:true}));});
            input.blur();input.dispatchEvent(new FocusEvent('focusout',{bubbles:true}));await until(()=>useAppStore.getState().settings.wallpaperDir===manual,'manual path commit');
            const content=document.querySelector('.settings-content');
            content.scrollTop+=field().getBoundingClientRect().top-content.getBoundingClientRect().top-30;
            return 'PASS: wallpaper settings browse, open, reject a duplicate folder and accept a corrected manual path';
          };
        `;
      } }, react()], build: { write: false, lib: { entry, formats: ['iife'], name: 'WallpaperFixture' }, minify: false } });
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'nai-wallpaper-ui-'));
    const html = path.join(directory, 'test.html');
    fs.writeFileSync(html, '<!doctype html><html lang="zh-CN" class="theme-mist"><meta charset="utf-8"><div id="root"></div><script>' + (Array.isArray(result) ? result[0] : result).output[0].code + '</script></html>');
    try {
      const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE;
      const run = require('node:child_process').spawnSync(require('electron'), [__filename, html, directory], { stdio: 'inherit', env, windowsHide: true });
      process.exitCode = run.status ?? 1;
    } finally {
      const resolved = path.resolve(directory);
      if (path.dirname(resolved) !== path.resolve(os.tmpdir()) || !path.basename(resolved).startsWith('nai-wallpaper-ui-')) throw new Error('Unexpected fixture directory');
      fs.rmSync(resolved, { recursive: true, force: true });
    }
  })().catch(error => { console.error(error); process.exitCode = 1; });
} else {
  const { app, BrowserWindow, ipcMain, dialog, shell, nativeImage } = require('electron');
  app.setPath('userData', process.argv[3]);
  const media = require('../dist-electron/electron/ipc/local-media-protocol');
  media.registerLocalMediaScheme();
  app.whenReady().then(async () => {
    const store = require('../dist-electron/electron/ipc/store');
    const wallpaper = require('../dist-electron/electron/ipc/wallpaper');
    const { DEFAULT_PARAMS } = require('../dist-electron/src/shared/types');
    const outputDir = path.join(process.argv[3], 'outputs'), directory = path.join(process.argv[3], 'wallpapers');
    store.setSetting('outputDir', outputDir);store.setSetting('wallpaperDir', directory);
    fs.mkdirSync(outputDir, { recursive: true });
    const filePath = path.join(outputDir, 'test-image.png');
    fs.writeFileSync(filePath, nativeImage.createFromBitmap(Buffer.alloc(240 * 160 * 4, 190), { width: 240, height: 160 }).toPNG());
    store.addHistory([{ id: 'image', filePath, fileUrl: media.toLocalMediaUrl(filePath), date: '2026-10-18', createdAt: new Date(0).toISOString(), params: DEFAULT_PARAMS, model: DEFAULT_PARAMS.model, actualSeed: 1, width: 240, height: 160 }]);
    await media.installLocalMediaProtocol();
    const custom = path.join(process.argv[3], 'chosen'), manual = path.join(process.argv[3], 'manual');
    let opened;
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [custom] });
    shell.openPath = async file => { opened = file; return ''; };
    ipcMain.handle('settings:getAll', () => store.getSettings());
    ipcMain.handle('settings:set', (_event, key, value) => store.setSetting(key, value));
    ipcMain.handle('storage:getHistory', () => store.getHistory());
    ipcMain.handle('wallpaper:favorite', (_event, id) => wallpaper.favoriteWallpaper(id));
    const clipboardImages = [];
    const { clipboard } = require('electron');
    clipboard.writeImage = image => { clipboardImages.push(image.getSize()); };
    const recordPng = bytes => { clipboardImages.push(nativeImage.createFromBuffer(bytes).getSize()); };
    clipboard.writeBuffer = (_format, bytes) => recordPng(bytes);
    require('../dist-electron/electron/ipc/windows-png-clipboard').copyPngToWindowsClipboard = async bytes => recordPng(bytes);
    ipcMain.handle('image:copyToClipboard', (_event, file) => require('../dist-electron/electron/ipc/image-clipboard').copyImageToClipboard(file));
    const deleted = [];
    ipcMain.handle('storage:delete', (_event, id) => { deleted.push(id);return {ok:true}; });
    ipcMain.handle('wallpaper:selectDir', () => wallpaper.selectWallpaperDir());
    ipcMain.handle('wallpaper:openDir', () => wallpaper.openWallpaperDir());
    ipcMain.handle('nai:storedToken', () => '');
    ipcMain.handle('aitag:cache-stats', () => ({ files: 0, bytes: 0 }));
    ipcMain.handle('log:getInfo', () => ({ path: path.join(process.argv[3], 'app.log'), exists: false, sizeBytes: 0 }));
    ipcMain.handle('resource-database:overview', () => ({ resources: [], dataDirectory: process.argv[3], cache: { memoryEntries: 0, memoryHitRate: 0 } }));
    ipcMain.handle('nai:danbooruStatus', () => ({ bilingualDownloaded: false, bilingualCount: 0 }));
    const win = new BrowserWindow({ show: false, width: 1163, height: 850, webPreferences: { preload: path.join(__dirname, '../dist-electron/electron/preload.js'), sandbox: false, backgroundThrottling: false, offscreen: true } });
    const timeout = setTimeout(() => app.exit(1), 45000);
    const output = path.join(__dirname, '../.tmp/wallpaper');fs.mkdirSync(output, { recursive: true });
    const capture = async name => fs.writeFileSync(path.join(output, name + '.png'), (await win.webContents.capturePage()).toPNG());
    let code = 0;
    try {
      await win.loadFile(process.argv[2], { query: { uiSettingsSection: 'storage' } });
      await win.webContents.insertCSS(fs.readFileSync(path.join(__dirname, '../src/styles/styles.css'), 'utf8'));
      await win.webContents.insertCSS(fs.readFileSync(path.join(__dirname, '../src/features/settings/settings-layout.css'), 'utf8'));
      console.log(await win.webContents.executeJavaScript('window.testMenu()'));
      await new Promise(resolve => setTimeout(resolve, 180));await capture('menu');
      console.log(await win.webContents.executeJavaScript('window.testFavorites()'));
      console.log(await win.webContents.executeJavaScript('window.testCopy()'));
      if (JSON.stringify(clipboardImages) !== JSON.stringify([{width:240,height:160}])) throw new Error('Copy did not decode the original image');
      if (fs.readdirSync(directory).length !== 1 || !fs.readFileSync(path.join(directory, 'test-image.png')).equals(fs.readFileSync(filePath))) throw new Error('Copy changed bytes or duplicated the favorite');
      console.log(await win.webContents.executeJavaScript(`window.testSettings(${JSON.stringify(custom)},${JSON.stringify(manual)})`));
      if (opened !== custom) throw new Error('Open-folder action ignored wallpaper setting');
      await wallpaper.favoriteWallpaper('image');
      if (!fs.existsSync(path.join(manual, 'test-image.png')) || !fs.existsSync(filePath)) throw new Error('Changed folder was ignored or the source was removed');
      await new Promise(resolve => setTimeout(resolve, 180));await capture('settings');
      console.log(await win.webContents.executeJavaScript('window.testDelete()'));
      if (JSON.stringify(deleted) !== JSON.stringify(['image'])) throw new Error('Delete was called before confirmation or with the wrong image');
      console.log('Screenshots: ' + output);
    } catch (error) { console.error(error);code = 1;console.error(await win.webContents.executeJavaScript('document.body.innerText'));await capture('failure'); }
    finally { clearTimeout(timeout);win.destroy();app.exit(code); }
  }).catch(error => { console.error(error);app.exit(1); });
}
