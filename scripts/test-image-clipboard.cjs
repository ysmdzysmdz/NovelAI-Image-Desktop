// npm run build:electron && node scripts/test-image-clipboard.cjs [source.png]
// Exercises the real Windows clipboard, restoring its previous image/text data.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');

if (!process.versions.electron) {
  (async () => {
    const { build } = await import('vite');
    const root = path.resolve(__dirname, '..').replaceAll('\\', '/');
    const entry = root + '/image-clipboard-test.js';
    const result = await build({
      configFile: false, logLevel: 'error', define: { 'process.env.NODE_ENV': JSON.stringify('production') },
      plugins: [{ name: 'image-clipboard-test', resolveId(id) { if (id.endsWith('image-clipboard-test.js')) return entry; }, load(id) {
        if (id !== entry) return;
        return `
          import { installImagePasteRouter } from '${root}/src/shared/images/image-paste.tsx';
          import { parseImageMeta } from '${root}/src/features/metadata/png-meta.ts';
          installImagePasteRouter();
          window.runPasteTest = async () => {
            const input = document.querySelector('input');
            input.focus();
            input.dispatchEvent(new FocusEvent('focusin',{bubbles:true}));
            const changed = new Promise((resolve,reject) => {
              const timer = setTimeout(()=>reject(new Error('Paste timed out')),5000);
              input.addEventListener('change',()=>{ clearTimeout(timer); resolve(); },{once:true});
            });
            const transfer = new DataTransfer();
            // Simulate a paste event whose browser PNG has lost the metadata.
            transfer.items.add(new File(['sanitized browser data'],'image.png',{type:'image/png'}));
            input.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:transfer}));
            await changed;
            const bytes = await input.files[0].arrayBuffer();
            const digest = await crypto.subtle.digest('SHA-256',bytes);
            return { hash:Array.from(new Uint8Array(digest)).map(x=>x.toString(16).padStart(2,'0')).join(''),
              metadata:parseImageMeta(bytes) };
          };
        `;
      } }],
      build: { write: false, lib: { entry, formats: ['iife'], name: 'ImageClipboardTest' }, minify: false },
    });
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'nai-clipboard-test-'));
    try {
      fs.writeFileSync(path.join(directory, 'test.html'), '<!doctype html><meta charset="utf-8"><label>Image<input type="file" accept="image/png"></label><script>' + (Array.isArray(result) ? result[0] : result).output[0].code + '</script>');
      fs.writeFileSync(path.join(directory, 'preload.cjs'), `
        const { ipcRenderer } = require('electron');
        window.naiDesktop = {
          readClipboardImageFiles:()=>ipcRenderer.invoke('test:read'),
          savePastedImageFiles:files=>ipcRenderer.invoke('test:save',files),
          getPathForFile:()=>''
        };
      `);
      const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE;
      const run = require('node:child_process').spawnSync(require('electron'),
        [__filename, directory, process.argv[2] ? path.resolve(process.argv[2]) : ''], { stdio:'inherit',env });
      process.exitCode = run.status ?? 1;
    } finally {
      if (path.dirname(directory) !== path.resolve(os.tmpdir()) || !path.basename(directory).startsWith('nai-clipboard-test-')) throw new Error('Unexpected test directory');
      fs.rmSync(directory,{recursive:true,force:true});
    }
  })().catch(error=>{ console.error(error);process.exitCode=1; });
} else {
  const { app, BrowserWindow, clipboard, ipcMain } = require('electron');
  const directory = process.argv[2];
  app.setPath('userData',directory);
  app.whenReady().then(async () => {
    const { copyImageToClipboard, readClipboardImageFiles, savePastedImageFiles } = require('../dist-electron/electron/ipc/image-clipboard');
    const { copyPngToWindowsClipboard } = require('../dist-electron/electron/ipc/windows-png-clipboard');
    const { parseImageMeta } = require('../dist-electron/src/features/metadata/png-meta');
    const pngFormat = process.platform === 'win32' ? 'PNG' : process.platform === 'darwin' ? 'public.png' : 'image/png';
    const previousPng = clipboard.readBuffer(pngFormat);
    const previous = { image:clipboard.readImage(), text:clipboard.readText(), html:clipboard.readHTML(), rtf:clipboard.readRTF() };
    let win, code = 0;
    try {
      const source = process.argv[3];
      let bytes;
      if (source) bytes = fs.readFileSync(source);
      else {
        const { PNG } = require('pngjs');
        const png = new PNG({width:16,height:16});png.data.fill(255);
        const image = PNG.sync.write(png);
        const text = Buffer.from('Comment\0'+JSON.stringify({prompt:'watercolor, flowers',uc:'blur',seed:1991148808,steps:28,model_name:'NovelAI Diffusion V5'}));
        const chunk = Buffer.alloc(text.length+12);
        chunk.writeUInt32BE(text.length);chunk.write('tEXt',4);text.copy(chunk,8);
        let crc = 0xffffffff;
        for(const byte of chunk.subarray(4,-4)){ crc ^= byte;for(let bit=0;bit<8;bit++)crc=(crc>>>1)^((crc&1)?0xedb88320:0); }
        chunk.writeUInt32BE((crc^0xffffffff)>>>0,chunk.length-4);
        bytes = Buffer.concat([image.subarray(0,-12),chunk,image.subarray(-12)]);
      }
      const file = path.join(directory,'source.png');fs.writeFileSync(file,bytes);
      await copyImageToClipboard(file);
      assert.deepEqual(clipboard.readBuffer(pngFormat),bytes,'Encoded clipboard PNG changed');
      assert.equal(clipboard.readImage().isEmpty(),false,'Ordinary image paste is missing');
      const images = await readClipboardImageFiles();
      assert.deepEqual(Buffer.from(images[0].bytes),bytes,'Native paste changed the original PNG');
      const metadata = parseImageMeta(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
      assert.ok(metadata.Comment,'Test source must contain generation parameters');
      ipcMain.handle('test:read',()=>readClipboardImageFiles());
      ipcMain.handle('test:save',(_event,files)=>savePastedImageFiles(files));
      win = new BrowserWindow({show:false,webPreferences:{preload:path.join(directory,'preload.cjs'),sandbox:false,contextIsolation:false}});
      await win.loadFile(path.join(directory,'test.html'));
      const pasted = await win.webContents.executeJavaScript('window.runPasteTest()');
      assert.equal(pasted.hash,createHash('sha256').update(bytes).digest('hex'),'Renderer paste changed the PNG');
      assert.deepEqual(pasted.metadata,metadata,'Renderer paste lost generation parameters');
      console.log('PASS: real clipboard PNG and bitmap coexist; source bytes and all generation parameters survive native and browser-event paste');
    } catch(error) { console.error(error);code=1; }
    finally {
      try {
        if (previousPng.length && !previous.text && !previous.html && !previous.rtf) {
          if (process.platform === 'win32') await copyPngToWindowsClipboard(previousPng);
          else clipboard.writeBuffer(pngFormat,previousPng);
        } else clipboard.write(previous);
      } catch(error) { console.error('Clipboard restore failed',error);code=1; }
      win?.destroy();app.exit(code);
    }
  });
}
