// Run after npm run build: production preset UI, preload and storage in an isolated Electron profile.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

if (!process.versions.electron) {
  (async () => {
    const { build } = await import('vite');
    const root = path.resolve(__dirname, '..').replaceAll('\\', '/');
    const entry = root + '/preset-image-drag-fixture.js';
    const result = await build({ configFile: false, logLevel: 'error', define: { 'process.env.NODE_ENV': JSON.stringify('production') },
      plugins: [{ name: 'preset-image-drag-fixture', resolveId(id) { if (id.endsWith('preset-image-drag-fixture.js')) return entry; }, load(id) {
        if (id !== entry) return;
        return `
          import React from 'react';
          import {createRoot} from 'react-dom/client';
          import {flushSync} from 'react-dom';
          import {PositivePromptPresetControl} from '${root}/src/features/presets/PositivePromptPresets.tsx';
          import {useAppStore} from '${root}/src/app/store.ts';
          const root=createRoot(document.getElementById('root'));
          const wait=()=>new Promise(resolve=>setTimeout(resolve,50));
          const check=(ok,message)=>{if(!ok)throw new Error(message);};
          const until=async(fn,label)=>{for(let i=0;i<100;i++){if(fn())return;await wait();}throw new Error('Timeout: '+label);};
          const click=text=>{const button=[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===text);check(button&&!button.disabled,'Missing enabled button: '+text);flushSync(()=>button.click());};
          const tab=name=>flushSync(()=>document.querySelector('.preset-manager-card-switch [id$="-'+name+'"]').click());
          const row=(index=0)=>document.querySelectorAll('.preset-manager-card-panel .positive-preset-image-row')[index];
          const cards=(index=0)=>[...row(index).querySelectorAll('.positive-preset-image-card')];
          const ids=(index=0)=>cards(index).map(card=>card.dataset.presetDragId);
          const button=card=>card.querySelector('button');
          const point=(node,edge='after')=>{const r=node.getBoundingClientRect();return {x:Math.round(edge==='before'?r.left+12:r.right-12),y:Math.round(r.top+r.height/2)};};
          const pointer=(node,type,p)=>flushSync(()=>node.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerId:1,isPrimary:true,pointerType:'mouse',button:0,clientX:p.x,clientY:p.y})));
          const start=(index=0)=>{const node=button(cards()[index]),p=point(node);pointer(node,'pointerdown',p);return p;};
          const move=p=>pointer(window,'pointermove',p);
          const finish=p=>pointer(window,'pointerup',p);
          const clean=()=>check(!document.querySelector('.preset-image-drag-preview,.preset-image-reorderable.is-dragging,.preset-image-drop-before,.preset-image-drop-after'),'Drag feedback survived drop/cancel');
          const ready=async()=>{await until(()=>row()&&cards().length===3,'three reference images');await until(()=>!document.querySelector('.positive-preset-apply').disabled,'preset saved');await wait();};
          const feedback=(source,target,edge)=>{
            const preview=document.querySelector('.preset-image-drag-preview');
            check(preview&&source.classList.contains('is-dragging'),'Missing preview or faded original');
            check(getComputedStyle(source).opacity==='0.4'&&getComputedStyle(preview).opacity==='0.8','Wrong preview/source opacity');
            check(preview.querySelector('img').src===source.querySelector('img').src,'Wrong preview image');
            check(getComputedStyle(preview).pointerEvents==='none','Preview intercepts drop target');
            const thumb=preview.getBoundingClientRect(),original=button(source).getBoundingClientRect();
            check(thumb.width<=160.1&&thumb.height<=120.1,'Drag thumbnail is too large');
            check(thumb.width<=original.width/4+0.1&&thumb.height<=original.height/4+0.1,'Drag thumbnail did not shrink enough');
            check(Math.abs(thumb.width/thumb.height-original.width/original.height)<0.01,'Thumbnail aspect ratio changed');
            check(target.classList.contains('preset-image-drop-'+edge),'Missing insertion marker');
          };
          async function reorderAndCheck(key){
            const original=ids();
            // A short click must remain a click and must not activate drag feedback.
            const p=start();move({x:p.x+3,y:p.y});clean();finish(p);
            check(ids().join()===original.join(),'Small movement changed order');
            const source=cards()[0],target=cards()[2],to=point(target);
            start();move(to);feedback(source,target,'after');finish(to);
            await until(()=>ids().join()===[original[1],original[2],original[0]].join(),'rightward reorder');await ready();clean();
            const saved=(await window.naiDesktop.getSettings())[key][0].previewImages;
            check(saved.map(image=>image.id).join()===ids().join(),'Order was not persisted');
            check((await window.naiDesktop.reconcileStylePromptPresetImages(key==='stylePromptPresets'?'style-a':'positive-prompt-prompt-a',saved)).map(image=>image.id).join()===ids().join(),'Reconcile reset manual order');
            flushSync(()=>button(cards()[2]).dispatchEvent(new MouseEvent('click',{bubbles:true,detail:1})));
            start(2);const back=point(cards()[0],'before');move(back);feedback(cards()[2],cards()[0],'before');finish(back);
            await until(()=>ids().join()===original.join(),'leftward reorder');await ready();
            for(const cancel of ['Escape','blur','pointercancel','outside']){
              start();move(point(cards()[2]));
              if(cancel==='Escape')flushSync(()=>document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true})));
              else if(cancel==='outside')finish({x:innerWidth-1,y:innerHeight-1});
              else flushSync(()=>window.dispatchEvent(cancel==='blur'?new Event('blur'):new PointerEvent('pointercancel',{pointerId:1})));
              await wait();clean();check(row(),cancel+' closed or switched the preset manager');
              check(ids().join()===original.join(),cancel+' saved a drag');
            }
            // Normal clicks still open the preview after the next pointer-down.
            const clickPoint=start();finish(clickPoint);
            flushSync(()=>button(cards()[0]).dispatchEvent(new MouseEvent('click',{bubbles:true,detail:1})));
            document.querySelector('.positive-preset-modal-header > button').click();await wait();
            click('风格预设');
            if(key==='positivePromptPresets')flushSync(()=>[...document.querySelectorAll('.preset-manager-tabs button')].find(b=>b.textContent==='提示词预设').click());
            await ready();
            check(ids().join()===original.join(),'Reopening changed saved order');
          }
          window.runImageDragTests=async()=>{
            await useAppStore.getState().refreshSettings();
            flushSync(()=>root.render(React.createElement(PositivePromptPresetControl,{initialTab:'style',variant:'field',value:'',onApply:()=>{}})));
            click('风格预设');await ready();await reorderAndCheck('stylePromptPresets');
            flushSync(()=>[...document.querySelectorAll('.preset-manager-tabs button')].find(b=>b.textContent==='提示词预设').click());
            await ready();await reorderAndCheck('positivePromptPresets');
            flushSync(()=>[...document.querySelectorAll('.preset-manager-tabs button')].find(b=>b.textContent==='风格预设').click());
            tab('gallery');await until(()=>document.querySelector('.preset-gallery-card')?.getAttribute('aria-busy')==='false','gallery ready');
            const original=ids(),other=ids(1);
            start();move(point(cards(1)[1]));check(!document.querySelector('.preset-image-drop-before,.preset-image-drop-after'),'Cross-row drop marker');finish(point(cards(1)[1]));await wait();clean();
            check(ids().join()===original.join()&&ids(1).join()===other.join(),'Cross-row drag moved an image');
            start();const to=point(cards()[2]);move(to);feedback(cards()[0],cards()[2],'after');finish(to);
            await until(()=>ids().join()===[original[1],original[2],original[0]].join(),'gallery reorder');
            const gallery=await window.naiDesktop.readPresetGallery('style-a');
            check(gallery.rows[0].images.map(image=>image.id).join()===ids().join(),'Gallery order was not persisted');
            check(gallery.rows[1].images.map(image=>image.id).join()===other.join(),'Gallery reorder changed another row');
            tab('reference');await ready();
            window.nativeOriginal=ids();
            return {from:point(button(cards()[0])),to:point(button(cards()[2]))};
          };
          window.checkNativeFeedback=()=>feedback(cards()[0],cards()[2],'after');
          window.checkNativeDrop=async()=>{
            await until(()=>ids().join()===[window.nativeOriginal[1],window.nativeOriginal[2],window.nativeOriginal[0]].join(),'native drop');await ready();clean();
            check((await window.naiDesktop.getSettings()).stylePromptPresets[0].previewImages.map(image=>image.id).join()===ids().join(),'Native drop order not saved');
          };
        `;
      } }], build: { write: false, lib: { entry, formats: ['iife'], name: 'PresetImageDragFixture' }, minify: false } });
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'nai-preset-image-drag-'));
    try {
      const html = path.join(directory, 'test.html');
      fs.writeFileSync(html, '<!doctype html><html lang="zh-CN" class="theme-mist"><meta charset="utf-8"><div id="root"></div><script>' + (Array.isArray(result) ? result[0] : result).output[0].code + '</script></html>');
      const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE;
      const run = require('node:child_process').spawnSync(require('electron'), [__filename, html, directory], { stdio: 'inherit', env, windowsHide: true });
      process.exitCode = run.status ?? 1;
    } finally {
      if (path.dirname(path.resolve(directory)) !== path.resolve(os.tmpdir()) || !path.basename(directory).startsWith('nai-preset-image-drag-')) throw new Error('Unexpected fixture directory');
      fs.rmSync(directory, { recursive: true, force: true });
    }
  })().catch(error => { console.error(error); process.exitCode = 1; });
} else {
  const { app, BrowserWindow, ipcMain, nativeImage } = require('electron');
  app.setPath('userData', process.argv[3]);
  const media = require('../dist-electron/electron/ipc/local-media-protocol');
  media.registerLocalMediaScheme();
  app.whenReady().then(async () => {
    const store = require('../dist-electron/electron/ipc/store');
    const images = require('../dist-electron/electron/ipc/style-preset-images');
    const gallery = require('../dist-electron/electron/ipc/preset-gallery-storage');
    require('../dist-electron/electron/ipc/preset-gallery').registerPresetGallery();
    await media.installLocalMediaProtocol();
    const sources = [0xffadc7dd, 0xffc9d9a8, 0xffe5bad2].map((color, index) => {
      const bytes = Buffer.alloc(240 * 360 * 4);
      for (let offset = 0; offset < bytes.length; offset += 4) bytes.writeUInt32LE(color, offset);
      const file = path.join(process.argv[3], ['A', 'B', 'C'][index] + '.png');
      fs.writeFileSync(file, nativeImage.createFromBitmap(bytes, { width: 240, height: 360 }).toPNG());
      return file;
    });
    store.setSetting('stylePromptPresets', [{ id: 'style-a', name: 'Drag style references', prompt: 'artist:test', group: 'Default', createdAt: new Date(0).toISOString(), previewImages: images.copyStylePromptPreviewImages(sources, 'style-a', 3) }]);
    store.setSetting('positivePromptPresets', [{ id: 'prompt-a', name: 'Drag prompt references', prompt: 'test', createdAt: new Date(0).toISOString(), previewImages: images.copyStylePromptPreviewImages(sources, 'positive-prompt-prompt-a', 3) }]);
    for (let i = 0; i < 2; i++) {
      const rowId = gallery.addPresetGalleryRow(store.getSetting('presetGalleryDir'), 'style-a').rows[i].id;
      gallery.copyPresetGalleryImages(store.getSetting('presetGalleryDir'), 'style-a', rowId, sources);
    }
    let previewOpens = 0;
    ipcMain.handle('settings:getAll', () => store.getSettings());
    ipcMain.handle('settings:set', (_event, key, value) => store.setSetting(key, value));
    ipcMain.handle('stylePreset:reconcileImages', (_event, id, known) => images.reconcileStylePromptPreviewImages(id, known));
    ipcMain.handle('presetImagePreview:open', () => { previewOpens++; });
    const win = new BrowserWindow({ show: false, width: 1500, height: 950, webPreferences: {
      preload: path.join(__dirname, '../dist-electron/electron/preload.js'), sandbox: false, backgroundThrottling: false, offscreen: true,
    } });
    const timeout = setTimeout(() => app.exit(1), 60000);
    let code = 0;
    try {
      await win.loadFile(process.argv[2]);
      await win.webContents.insertCSS(fs.readFileSync(path.join(__dirname, '../src/styles/styles.css'), 'utf8'));
      const { from, to } = await win.webContents.executeJavaScript('window.runImageDragTests().catch(error=>{throw new Error(error.stack);})');
      if (previewOpens !== 2) throw new Error('Drag opened a preview or normal click was blocked: ' + previewOpens);
      console.log('PASS: compact proportional thumbnail, style/prompt reference drag, saved order, reopening, cancellation, gallery row isolation, normal clicks');
      win.webContents.sendInputEvent({ type: 'mouseMove', ...from });
      win.webContents.sendInputEvent({ type: 'mouseDown', button: 'left', clickCount: 1, ...from });
      win.webContents.sendInputEvent({ type: 'mouseMove', ...to });
      await new Promise(resolve => setTimeout(resolve, 100));
      await win.webContents.executeJavaScript('window.checkNativeFeedback()');
      const screenshot = path.join(__dirname, '../.tmp/preset-image-drag/drag.png');
      fs.mkdirSync(path.dirname(screenshot), { recursive: true });
      fs.writeFileSync(screenshot, (await win.webContents.capturePage()).toPNG());
      win.webContents.sendInputEvent({ type: 'mouseUp', button: 'left', clickCount: 1, ...to });
      await win.webContents.executeJavaScript('window.checkNativeDrop()');
      if (previewOpens !== 2) throw new Error('Native drop opened image preview');
      console.log('PASS: native mouse preview, opacity, insertion marker, reorder and drop-click suppression');
    } catch (error) {
      console.error(error);
      const line = [...error.message.matchAll(/test.html:(\d+):/g)].at(-2)?.[1];
      if (line) console.error(fs.readFileSync(process.argv[2], 'utf8').split('\n').slice(Number(line) - 3, Number(line) + 2).join('\n'));
      code = 1;
    }
    finally { clearTimeout(timeout); win.destroy(); app.exit(code); }
  }).catch(error => { console.error(error); app.exit(1); });
}
