// Run after npm run build. Uses production IPC, preload, storage and React UI in an isolated profile.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

if (!process.versions.electron) {
  (async () => {
    const { build } = await import('vite');
    const root = path.resolve(__dirname, '..').replaceAll('\\', '/');
    const entry = root + '/preset-gallery-fixture.js';
    const result = await build({ configFile: false, logLevel: 'error', define: { 'process.env.NODE_ENV': JSON.stringify('production') },
      plugins: [{ name: 'gallery-fixture', resolveId(id) { if (id.endsWith('preset-gallery-fixture.js')) return entry; }, load(id) {
        if (id !== entry) return;
        return `
          import React from 'react';
          import {createRoot} from 'react-dom/client';
          import {flushSync} from 'react-dom';
          import {PositivePromptPresetControl} from '${root}/src/features/presets/PositivePromptPresets.tsx';
          import {PresetImageDirectorySettings} from '${root}/src/features/settings/PresetImageDirectorySettings.tsx';
          import {useAppStore} from '${root}/src/app/store.ts';
          import {DEFAULT_PARAMS} from '${root}/src/shared/types.ts';
          const root=createRoot(document.getElementById('root'));
          const wait=()=>new Promise(resolve=>setTimeout(resolve,25));
          const check=(ok,message)=>{if(!ok)throw new Error(message);};
          const until=async(fn,label)=>{for(let i=0;i<160;i++){if(fn())return;await wait();}throw new Error('Timeout: '+label);};
          const click=text=>{
            if(['编辑','删除'].includes(text)&&!document.querySelector('.output-image-menu')) {
              flushSync(()=>document.querySelector('.preset-manager-list-item.active').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:400,clientY:250})));
            }
            const b=[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===text);check(b&&!b.disabled,'Missing enabled button: '+text);flushSync(()=>b.click());};
          const input=(el,value)=>flushSync(()=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,value);el.dispatchEvent(new Event('input',{bubbles:true}));});
          const tab=name=>flushSync(()=>document.querySelector('.preset-manager-card-switch [id$="-'+name+'"]').click());
          const galleryReady=async()=>{await wait();await until(()=>document.querySelector('.preset-gallery-card')?.getAttribute('aria-busy')==='false','gallery loaded');};
          const cards=()=>[...document.querySelectorAll('.preset-gallery-row')];
          const addImages=row=>flushSync(()=>[...cards()[row].querySelectorAll('button')].find(b=>b.textContent.trim()==='添加图片').click());
          const openImageMenu=()=>flushSync(()=>cards()[0].querySelector('.positive-preset-large-preview').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:innerWidth-2,clientY:innerHeight-2})));
          const imageAction=async name=>{const button=[...document.querySelectorAll('.output-image-menu button')].find(button=>button.textContent===name);check(button,'Missing image action: '+name);flushSync(()=>button.click());await wait();};
          function Settings(){const settings=useAppStore(s=>s.settings);return React.createElement('div',{className:'settings-form',style:{padding:24,maxWidth:1000}},React.createElement(PresetImageDirectorySettings,{settings,gallery:true}));}
          window.ready=(async()=>{
            await useAppStore.getState().refreshSettings();
            useAppStore.setState({params:{...DEFAULT_PARAMS,stylePrompt:'artist:current'}});
            flushSync(()=>root.render(React.createElement(PositivePromptPresetControl,{initialTab:'style',variant:'field',value:'',onApply:()=>{}})));
          })();
          window.testCards=async()=>{
            await window.ready;click('风格预设');await until(()=>document.querySelector('.positive-preset-large-preview img')?.complete,'reference image');
            check(document.querySelector('.preset-manager-card-switch [aria-selected=true]').textContent==='参考查看图','Wrong default card');
            const key=(key,target=document.activeElement,options={})=>flushSync(()=>target.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true,...options})));
            const activeCard=()=>document.querySelector('.preset-manager-card-switch [aria-selected=true]').firstChild.textContent;
            check(document.activeElement===document.querySelector('.positive-preset-toolbar input'),'First open must focus search');
            key('ArrowRight');await wait();check(activeCard()==='风格提示词','Empty focused search blocked first-open card navigation');
            key('ArrowLeft');await wait();check(activeCard()==='参考查看图','Empty focused search blocked switching back');
            const selectedName=()=>document.querySelector('.preset-manager-detail-content h3').textContent;
            const original=(await window.naiDesktop.getSettings()).stylePromptPresets;
            const siblings=Array.from({length:20},(_,i)=>({...original[0],id:'sibling-'+i,name:'Sibling '+i,prompt:'test sibling',previewImages:[]}));
            await window.naiDesktop.setSetting('stylePromptPresets',[original[0],...siblings,original[1],{...original[0],id:'other-group',name:'Other group artist',group:'Other',previewImages:[]}]);
            await useAppStore.getState().refreshSettings();await wait();
            key('ArrowUp');await wait();check(selectedName()===original[0].name,'Up at group start crossed a boundary');
            input(document.querySelector('.positive-preset-toolbar input'),'artist');await wait();
            key('ArrowDown',document.querySelector('.positive-preset-toolbar input'));
            check(selectedName()===original[0].name,'Up/down interrupted search editing');
            input(document.querySelector('.positive-preset-toolbar input'),'');await wait();
            for(let i=0;i<21;i++){key('ArrowDown');await wait();}
            check(selectedName()==='Second artist','Down did not select consecutive siblings');
            const list=document.querySelector('.positive-preset-list');
            const item=document.querySelector('.preset-manager-list-item.active');
            check(list.scrollTop>0&&item.getBoundingClientRect().bottom<=list.getBoundingClientRect().bottom+1,'Keyboard selection did not scroll into view');
            const savedScroll=list.scrollTop;
            document.querySelector('.positive-preset-modal-header > button').click();await wait();
            click('风格预设');await wait();
            check(Math.abs(document.querySelector('.positive-preset-list').scrollTop-savedScroll)<1,'Reopening reset the list scroll position');
            const mainTab=name=>flushSync(()=>[...document.querySelectorAll('.preset-manager-tabs button')].find(button=>button.textContent===name).click());
            mainTab('提示词预设');await wait();
            check(document.querySelector('.positive-preset-list').scrollTop===0,'Prompt presets inherited style list position');
            mainTab('风格预设');await wait();
            check(Math.abs(document.querySelector('.positive-preset-list').scrollTop-savedScroll)<1,'Switching preset tabs reset style list scroll');
            click('编辑');await wait();click('取消');await wait();
            check(Math.abs(document.querySelector('.positive-preset-list').scrollTop-savedScroll)<1,'Returning from editing reset list scroll');
            [...document.querySelectorAll('.preset-manager-folder > header button')].find(button=>button.querySelector('strong').textContent==='Other').click();await wait();
            key('ArrowDown');await wait();check(selectedName()==='Second artist','Down crossed into another visible group');
            key('ArrowUp');await wait();check(selectedName()==='Sibling 19','Up did not select previous sibling');
            key('ArrowDown');await wait();
            input(document.querySelector('.positive-preset-toolbar input'),'artist');await wait();
            key('ArrowUp',document.body);await wait();check(selectedName()===original[0].name,'Keyboard navigation selected a filtered-out sibling');
            input(document.querySelector('.positive-preset-toolbar input'),'');
            await window.naiDesktop.setSetting('stylePromptPresets',original);
            await useAppStore.getState().refreshSettings();await wait();
            document.querySelector('.positive-preset-toolbar input').focus();
            key('ArrowRight');await wait();check(activeCard()==='风格提示词','Arrow shortcut failed on first open without clicking a preset');
            key('ArrowLeft');await wait();check(activeCard()==='参考查看图','First-open arrow shortcut did not switch back');
            input(document.querySelector('.positive-preset-toolbar input'),'artist');await wait();
            key('ArrowRight',document.querySelector('.positive-preset-toolbar input'));
            check(activeCard()==='参考查看图','Arrow keys interrupted search input');
            input(document.querySelector('.positive-preset-toolbar input'),'');await wait();
            key('ArrowRight',document.body,{ctrlKey:true});
            check(activeCard()==='参考查看图','Modified arrow triggered card shortcut');
            key('ArrowRight');await wait();check(activeCard()==='风格提示词','Global right arrow did not switch cards');
            key('ArrowRight');await galleryReady();check(activeCard()==='作品图','Right arrow did not wrap from last card');
            key('ArrowLeft');await wait();check(activeCard()==='风格提示词','Left arrow did not wrap from first card');
            key('ArrowLeft');await wait();check(activeCard()==='参考查看图','Left arrow did not switch back');
            key('ArrowRight',document.querySelector('.preset-manager-card-switch [aria-selected=true]'));
            await wait();check(activeCard()==='风格提示词','Focused switch handled arrow twice');
            tab('reference');await wait();
            check(!document.querySelector('.preset-manager-card-panel .prompt-cm'),'Old prompt remains below reference');
            tab('prompt');await wait();check(!document.querySelector('.preset-manager-card-panel img'),'Reference image was not unmounted');
            check(document.querySelector('.preset-manager-card-panel .cm-content').textContent.includes('artist:mushiro_'),'Style prompt missing');
            tab('gallery');await galleryReady();
            const links=[...document.querySelectorAll('.preset-gallery-link a')];
            const originalLink='https://danbooru.donmai.us/posts?tags=mushiro_(nijie728995)';
            check(links.map(a=>a.textContent).join('|')==='All|2月前|2月后','Wrong gallery link labels');
            check(links[0].getAttribute('href')===originalLink&&links[0].title===originalLink,'Wrong first artist URL or hover title');
            check(links[1].getAttribute('href')===originalLink+'+date%3A<20260201'&&links[2].getAttribute('href')===originalLink+'+date%3A>20260201','Wrong fixed date links');
            check(cards().length===1,'Missing initial row');
            check([...cards()[0].querySelectorAll('.preset-gallery-move-row')].every(button=>button.disabled),'Single row movement must be disabled');
            const changePrompt=async(prompt)=>{
              const settings=await window.naiDesktop.getSettings();
              await window.naiDesktop.setSetting('stylePromptPresets',settings.stylePromptPresets.map(p=>p.id==='style-a'?{...p,prompt}:p));
              await useAppStore.getState().refreshSettings();await galleryReady();
            };
            await changePrompt('artist:updated\\nartist:other');
            check(document.querySelector('.preset-gallery-link a').getAttribute('href').endsWith('tags=updated'),'Generated link did not follow edited style prompt');
            await changePrompt('soft lighting');
            check([...document.querySelectorAll('.preset-gallery-link a')].every(a=>a.getAttribute('href')==='https://danbooru.donmai.us/posts?tags='),'Empty tags received a date suffix');
            addImages(0);await galleryReady();check(cards()[0].querySelectorAll('img').length===3,'First row must stop at three');
            check([...cards()[0].querySelectorAll('button')].find(b=>b.textContent==='添加图片').disabled,'Full row still accepts images');
            click('添加一行');await galleryReady();check(cards().length===2,'Second row missing');
            addImages(1);await galleryReady();check(cards()[1].querySelectorAll('img').length===2,'Second row images missing');
            const editRowName=row=>flushSync(()=>cards()[row].querySelector('.preset-gallery-row-name').dispatchEvent(new MouseEvent('dblclick',{bubbles:true})));
            const rowNameInput=()=>document.querySelector('.preset-gallery-row-name-input');
            editRowName(0);input(rowNameInput(),'取消的名称');key('Escape',rowNameInput());
            check(cards()[0].querySelector('.preset-gallery-row-name').textContent==='第 1 行','Escape saved a row name');
            editRowName(0);input(rowNameInput(),'早期作品');key('ArrowRight',rowNameInput());
            check(activeCard()==='作品图'&&rowNameInput(),'Arrow key interrupted row name editing');
            key('Enter',rowNameInput());await galleryReady();
            check(cards()[0].querySelector('.preset-gallery-row-name').textContent==='早期作品','Enter did not save row name');
            editRowName(1);input(rowNameInput(),'近期作品');flushSync(()=>rowNameInput().dispatchEvent(new FocusEvent('focusout',{bubbles:true})));await galleryReady();
            check(cards()[1].querySelector('.preset-gallery-row-name').textContent==='近期作品','Blur did not save row name');
            editRowName(1);input(rowNameInput(),'');key('Enter',rowNameInput());await galleryReady();
            check(cards()[1].querySelector('.preset-gallery-row-name').textContent==='第 2 行','Clearing row name did not restore default title');
            check((await window.naiDesktop.readPresetGallery('style-a')).rows.map(row=>row.name).join('|')==='早期作品|','Row names were not persisted independently');
            const moveRow=(row,direction)=>flushSync(()=>cards()[row].querySelector('[aria-label="'+(direction<0?'上移此行':'下移此行')+'"]').click());
            check(cards()[0].querySelector('[aria-label="上移此行"]').disabled&&cards()[1].querySelector('[aria-label="下移此行"]').disabled,'Boundary row movement must be disabled');
            const beforeMove=await window.naiDesktop.readPresetGallery('style-a');
            moveRow(0,1);
            check([...document.querySelectorAll('.preset-gallery-move-row')].every(button=>button.disabled),'Movement must be disabled while saving');
            await galleryReady();
            check(cards().map(row=>row.querySelectorAll('img').length).join(',')==='2,3','Down arrow did not move the entire row');
            check(JSON.stringify((await window.naiDesktop.readPresetGallery('style-a')).rows)===JSON.stringify([...beforeMove.rows].reverse()),'Movement did not persist names and images together');
            tab('reference');await wait();tab('gallery');await galleryReady();
            check(cards()[1].querySelector('.preset-gallery-row-name').textContent==='早期作品','Reopening lost row order or name');
            moveRow(1,-1);await galleryReady();
            check(JSON.stringify((await window.naiDesktop.readPresetGallery('style-a')).rows)===JSON.stringify(beforeMove.rows),'Up arrow did not restore row order');
            click('修改');await wait();input(document.querySelector('.preset-gallery-link input'),'https://example.com/custom?artist=one');
            key('ArrowLeft',document.querySelector('.preset-gallery-link input'));
            check(activeCard()==='作品图'&&document.querySelector('.preset-gallery-link input'),'Arrow key interrupted link editing');
            document.querySelector('.preset-gallery-link').requestSubmit();await galleryReady();
            check(!document.querySelector('.preset-gallery-link input')&&document.querySelector('.preset-gallery-link a').href==='https://example.com/custom?artist=one','Submit did not save link');
            check([...document.querySelectorAll('.preset-gallery-link a')].every(a=>a.getAttribute('href')==='https://example.com/custom?artist=one'),'Link without tags received a date suffix');
            click('修改');await wait();input(document.querySelector('.preset-gallery-link input'),'javascript:alert(1)');click('完成');await wait();
            check(document.querySelector('[role=alert]')?.textContent.includes('http'),'Unsafe link accepted');
            input(document.querySelector('.preset-gallery-link input'),'https://example.com/edited');click('完成');await galleryReady();
            await changePrompt('artist:mushiro_(nijie728995)\\nartist:other');
            check(document.querySelector('.preset-gallery-link a').href==='https://example.com/edited','Prompt edit replaced custom link');
            document.querySelector('.preset-gallery-link a').click();
            const second=[...document.querySelectorAll('.preset-manager-list-item')].find(b=>b.textContent.includes('Second artist'));
            flushSync(()=>second.click());await galleryReady();
            check(document.querySelector('.preset-gallery-link a').getAttribute('href').endsWith('tags=second'),'Other preset reused custom link');
            check(!document.querySelector('.preset-gallery-row img'),'Other preset reused images');
            flushSync(()=>document.querySelector('.preset-manager-list-item').click());await galleryReady();
            check(cards().map(row=>row.querySelectorAll('img').length).join(',')==='3,2','Rows did not persist across selections');
            check(document.querySelector('.preset-gallery-link a').href==='https://example.com/edited','Custom link did not persist');
            tab('reference');await wait();check(!document.querySelector('.preset-gallery-card'),'Gallery remains mounted');
            check(document.querySelectorAll('.preset-manager-card-panel img').length===1,'Gallery replaced original reference images');
            document.querySelector('.positive-preset-modal-header > button').click();await wait();
            check(!document.querySelector('.positive-preset-modal'),'Manager did not unmount');
            click('风格预设');await wait();tab('gallery');await galleryReady();
            check(cards().map(row=>row.querySelectorAll('img').length).join(',')==='3,2','Close/reopen lost rows');
            check(cards()[0].querySelector('.preset-gallery-row-name').textContent==='早期作品','Close/reopen lost row name');
            return 'PASS: card navigation, gallery links, row renaming, row up/down moves and boundaries, per-row limits, preset isolation and close/reopen persistence';
          };
          window.showCard=async(name)=>{tab(name);if(name==='gallery')await galleryReady();await wait();};
          window.testImageActions=async()=>{
            tab('gallery');await galleryReady();
            check(!document.querySelector('.positive-preset-image-remove'),'Gallery still has a corner delete control');
            check(![...document.querySelectorAll('.preset-gallery-row header button')].some(button=>button.textContent==='打开文件夹'),'Gallery still has a folder control');
            openImageMenu();
            check([...document.querySelectorAll('.output-image-menu button')].map(button=>button.textContent).join('|')==='收藏到壁纸|在资源管理器中查看|复制|删除','Gallery image menu is incorrect');
            const menu=document.querySelector('.output-image-menu'),bounds=menu.getBoundingClientRect();
            check(bounds.right<=innerWidth-7&&bounds.bottom<=innerHeight-7,'Gallery image menu touches the viewport edge');
            check(document.elementFromPoint(bounds.left+10,bounds.top+10)?.closest('.output-image-menu')===menu,'Gallery menu is covered by the manager');
            await imageAction('在资源管理器中查看');
            openImageMenu();await imageAction('复制');await until(()=>useAppStore.getState().toast==='图片已复制到剪贴板。','gallery copy');
            openImageMenu();await imageAction('收藏到壁纸');await until(()=>useAppStore.getState().toast==='已收藏到壁纸。','gallery favorite');
            openImageMenu();
            return 'PASS: gallery image context menu reveals the file, copies pixels and saves the original wallpaper';
          };
          window.testDeletion=async()=>{
            tab('gallery');await galleryReady();
            const confirmation=()=>document.querySelector('.app-confirm-backdrop:not(.is-leaving)');
            openImageMenu();await imageAction('删除');await until(confirmation,'image confirmation');
            check(cards()[0].querySelectorAll('img').length===3,'Gallery image deleted before confirmation');
            confirmation().querySelector('[data-result=cancel]').click();await galleryReady();
            check(cards()[0].querySelectorAll('img').length===3,'Cancel deleted a gallery image');
            openImageMenu();await imageAction('删除');await until(confirmation,'image confirmation');
            confirmation().querySelector('[data-result=confirm]').click();await galleryReady();
            check(cards()[0].querySelectorAll('img').length===2,'Image recycle failed');
            cards()[1].querySelector('[aria-label="删除此行"]').click();await until(confirmation,'row confirmation');
            confirmation().querySelector('[data-result=confirm]').click();await galleryReady();check(cards().length===1,'Row recycle failed');
            click('删除');await until(()=>document.querySelector('.app-confirm-backdrop:not(.is-leaving) [data-result=confirm]'),'preset confirmation');
            document.querySelector('.app-confirm-backdrop:not(.is-leaving) [data-result=confirm]').click();await until(()=>!useAppStore.getState().settings.stylePromptPresets.some(p=>p.id==='style-a'),'preset deletion');
            return 'PASS: image, row and preset deletion through system-recycle APIs';
          };
          window.testDirectory=async(target)=>{
            flushSync(()=>root.render(React.createElement(Settings)));await wait();
            const original=useAppStore.getState().settings.presetGalleryDir;
            [...document.querySelectorAll('button')].find(b=>b.textContent.trim().startsWith('浏览')).click();await until(()=>document.querySelector('.preset-directory-choice-dialog'),'directory choice');
            document.querySelector('[data-result=confirm]').click();await until(()=>useAppStore.getState().settings.presetGalleryDir===target,'copied directory');
            await until(()=>!document.querySelector('input').disabled,'directory ready');
            check(document.querySelector('input').value===target,'Input did not update');
            click('恢复默认');await until(()=>document.querySelector('.preset-directory-choice-dialog'),'reset choice');
            document.querySelector('[data-result=confirm]').click();await until(()=>useAppStore.getState().settings.presetGalleryDir===original,'default directory');
            return 'PASS: separate settings directory can copy, reset and preserve the original';
          };
        `;
      } }], build: { write: false, lib: { entry, formats: ['iife'], name: 'GalleryFixture' }, minify: false } });
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'nai-gallery-ui-'));
    const html = path.join(directory, 'test.html');
    fs.writeFileSync(html, '<!doctype html><html lang="zh-CN" class="theme-mist"><meta charset="utf-8"><div id="root"></div><script>' + (Array.isArray(result) ? result[0] : result).output[0].code + '</script></html>');
    try {
      const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE;
      const child = require('node:child_process').spawnSync(require('electron'), [__filename, html, directory], { stdio: 'inherit', env, windowsHide: true });
      process.exitCode = child.status ?? 1;
    } finally {
      const resolved = path.resolve(directory);
      if (path.dirname(resolved) !== path.resolve(os.tmpdir()) || !path.basename(resolved).startsWith('nai-gallery-ui-')) throw Error('Unexpected test folder');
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
    const previews = require('../dist-electron/electron/ipc/style-preset-images');
    const gallery = require('../dist-electron/electron/ipc/preset-gallery-storage');
    require('../dist-electron/electron/ipc/preset-gallery').registerPresetGallery();
    await media.installLocalMediaProtocol();
    const original = path.join(process.argv[3], 'source.png');
    fs.writeFileSync(original, nativeImage.createFromBitmap(Buffer.alloc(600 * 900 * 4, 190), { width: 600, height: 900 }).toPNG());
    const images = previews.copyStylePromptPreviewImages([original], 'style-a', 3);
    store.setSetting('stylePromptPresets', [
      { id: 'style-a', name: 'artist:mushiro_(nijie728995)', prompt: 'artist:mushiro_(nijie728995)\nartist:other', group: 'Default', createdAt: new Date(0).toISOString(), previewImages: images },
      { id: 'style-b', name: 'Second artist', prompt: 'artist:second', group: 'Default', createdAt: new Date(0).toISOString(), previewImages: [] },
    ]);
    const target = path.join(process.argv[3], 'selected-examples');
    let imports = 0, external;
    dialog.showOpenDialog = async options => ({ canceled: false, filePaths: options.properties.includes('openDirectory') ? [target] : Array(++imports === 1 ? 4 : 2).fill(original) });
    shell.trashItem = async file => fs.renameSync(file, file + '.recycled');
    shell.openPath = async () => '';
    const imageActions = { copied: [], revealed: [] };
    const { clipboard } = require('electron');
    clipboard.writeImage = image => { imageActions.copied.push(image.getSize()); };
    require('../dist-electron/electron/ipc/windows-png-clipboard').copyPngToWindowsClipboard = async bytes => {
      imageActions.copied.push(nativeImage.createFromBuffer(bytes).getSize());
    };
    store.setSetting('wallpaperDir', path.join(process.argv[3], 'wallpapers'));
    ipcMain.handle('wallpaper:favoriteFile', (_event, file) => require('../dist-electron/electron/ipc/wallpaper').favoriteWallpaperFile(file));
    ipcMain.handle('image:copyToClipboard', (_event, file) => require('../dist-electron/electron/ipc/image-clipboard').copyImageToClipboard(file));
    ipcMain.handle('storage:open', (_event, file) => { imageActions.revealed.push(file);return {ok:true}; });
    ipcMain.handle('settings:getAll', () => store.getSettings());
    ipcMain.handle('settings:set', (_event, key, value) => store.setSetting(key, value));
    ipcMain.handle('stylePreset:reconcileImages', (_event, id, known) => previews.reconcileStylePromptPreviewImages(id, known));
    ipcMain.handle('stylePreset:deleteImages', (_event, id) => previews.deleteStylePromptPresetImages(id));
    ipcMain.handle('window:openExternal', (_event, url) => { external = url; });
    const win = new BrowserWindow({ show: false, width: 1680, height: 1000, webPreferences: {
      preload: path.join(__dirname, '../dist-electron/electron/preload.js'), sandbox: false, backgroundThrottling: false, offscreen: true,
    } });
    const output = path.join(__dirname, '../.tmp/preset-gallery');
    fs.mkdirSync(output, { recursive: true });
    const capture = async name => fs.writeFileSync(path.join(output, name + '.png'), (await win.webContents.capturePage()).toPNG());
    const timeout = setTimeout(() => app.exit(1), 60000);
    let code = 0;
    try {
      await win.loadFile(process.argv[2]);
      await win.webContents.insertCSS(fs.readFileSync(path.join(__dirname, '../src/styles/styles.css'), 'utf8'));
      console.log(await win.webContents.executeJavaScript('window.testCards()'));
      if (external !== 'https://example.com/edited') throw new Error('Link did not open edited URL');
      const data = gallery.readPresetGallery(store.getSetting('presetGalleryDir'), 'style-a');
      if (data.rows.map(row => row.images.length).join(',') !== '3,2') throw new Error('Images not persisted on disk');
      console.log(await win.webContents.executeJavaScript('window.testImageActions()'));
      await new Promise(resolve => setTimeout(resolve, 180));
      await capture('image-menu');
      if (imageActions.revealed[0] !== data.rows[0].images[0].filePath || JSON.stringify(imageActions.copied) !== JSON.stringify([{width:600,height:900}])) throw new Error('Gallery image action used the wrong file or pixels');
      const favorite = path.join(store.getSetting('wallpaperDir'), path.basename(data.rows[0].images[0].filePath));
      if (!fs.readFileSync(favorite).equals(fs.readFileSync(data.rows[0].images[0].filePath))) throw new Error('Gallery favorite changed the original bytes');
      for (const card of ['gallery', 'reference', 'prompt']) {
        await win.webContents.executeJavaScript(`window.showCard(${JSON.stringify(card)})`);
        await new Promise(resolve => setTimeout(resolve, 180));
        await capture(card);
      }
      win.setSize(860, 680);
      await win.webContents.executeJavaScript('window.showCard("gallery")');
      await new Promise(resolve => setTimeout(resolve, 180));
      const overflow = await win.webContents.executeJavaScript('(()=>{const card=document.querySelector(".preset-manager-card-panel").getBoundingClientRect(),modal=document.querySelector(".positive-preset-modal").getBoundingClientRect();return card.right>modal.right+1})()');
      if (overflow) throw new Error('Gallery overflows the narrow dialog');
      await capture('narrow');
      win.setSize(1680, 1000);
      console.log(await win.webContents.executeJavaScript(`window.testDirectory(${JSON.stringify(target)})`));
      await capture('settings');
      if (gallery.readPresetGallery(target, 'style-a').rows.length !== 2) throw new Error('Directory copy lost rows');
      if (!fs.existsSync(images[0].filePath)) throw new Error('Reference image was removed');
      // Re-open the manager by reloading the fixture: persistence is exercised across mounts.
      await new Promise(resolve => { win.webContents.once('did-finish-load', resolve); win.reload(); });
      await win.webContents.insertCSS(fs.readFileSync(path.join(__dirname, '../src/styles/styles.css'), 'utf8'));
      await win.webContents.executeJavaScript('window.ready');
      await win.webContents.executeJavaScript(`document.querySelector('button').click()`);
      await new Promise(resolve => setTimeout(resolve, 100));
      console.log(await win.webContents.executeJavaScript('window.testDeletion()'));
      if (!fs.existsSync(path.join(store.getSetting('presetGalleryDir'), 'style-a.recycled'))) throw new Error('Preset gallery was not recycled');
      if (!fs.existsSync(original)) throw new Error('Original source was removed');
      console.log('Screenshots: ' + output);
    } catch (error) {
      console.error(error); code = 1;
      console.error(await win.webContents.executeJavaScript('document.body.innerText'));
      await capture('failure');
    } finally { clearTimeout(timeout); win.destroy(); app.exit(code); }
  }).catch(error => { console.error(error); app.exit(1); });
}
