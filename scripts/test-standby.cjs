// Exercise the actual cover in Electron's Chromium without opening a visible window.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
if (!process.versions.electron) {
  (async () => {
    const { build } = await import('vite');
    const root = path.resolve(__dirname, '..').replaceAll('\\', '/');
    const entry = root + '/standby-test.js';
    const result = await build({
      configFile: false, logLevel: 'error', define: { 'process.env.NODE_ENV': JSON.stringify('production') },
      plugins: [{ name: 'standby-test', resolveId(id) { if (id.endsWith('standby-test.js')) return entry; }, load(id) {
        if (id !== entry) return;
        return `
          import React from 'react';
          import { createRoot } from 'react-dom/client';
          import { flushSync } from 'react-dom';
          import { StandbyDisplay, enterStandby } from '${root}/src/app/StandbyDisplay.tsx';
          let notify, unsubscribed = false, nativeActive = false, resolveState;
          window.naiDesktop = { getStandbyBackground: async () => '', getStandbyState: () => Promise.resolve(nativeActive), dismissStandby: async () => { nativeActive = false; }, onStandby: callback => { notify = callback; return () => { unsubscribed = true; }; } };
          const root = createRoot(document.getElementById('root'));
          flushSync(() => root.render(React.createElement(StandbyDisplay)));
          const check = (condition, message) => { if (!condition) throw new Error(message); };
          window.runTests = async () => {
            const dialog = document.querySelector('.standby-display');
            check(!dialog.open, 'Cover should start closed');
            enterStandby();
            check(dialog.matches(':modal'), 'Manual action must enter the top layer');
            const rect = dialog.getBoundingClientRect();
            check(rect.x === 0 && rect.y === 0 && Math.abs(rect.width - innerWidth) < 1 && Math.abs(rect.height - innerHeight) < 1, 'Cover must fill viewport: ' + JSON.stringify({x:rect.x,y:rect.y,width:rect.width,height:rect.height,innerWidth,innerHeight}));
            const top = document.elementFromPoint(innerWidth / 2, 20);
            check(top === dialog || dialog.contains(top), 'Underlying high-z-index modal is visible');
            document.getElementById('underlying').focus();
            check(document.activeElement !== document.getElementById('underlying'), 'Underlying UI is not inert');
            let leaked = false;
            const shortcut = () => { leaked = true; };
            window.addEventListener('keydown', shortcut);
            dialog.querySelector('button').dispatchEvent(new KeyboardEvent('keydown', {key:'Enter', bubbles:true}));
            check(!leaked, 'Keyboard reached an underlying shortcut');
            window.removeEventListener('keydown', shortcut);
            const cancel = new Event('cancel', {cancelable:true});
            dialog.dispatchEvent(cancel);
            check(cancel.defaultPrevented && dialog.open, 'Escape must not accidentally expose app');
            dialog.querySelector('button').click();
            check(!dialog.open, 'Return button should close the cover');
            window.dispatchEvent(new Event('blur'));
            await Promise.resolve();
            check(!dialog.open, 'DOM blur must not bypass native internal-focus filtering');
            dialog.querySelector('button').click();
            nativeActive = true;
            window.dispatchEvent(new Event('focus'));
            await Promise.resolve();
            check(dialog.open, 'Restore must recover a missed native notification');
            dialog.querySelector('button').click();
            check(!nativeActive, 'Return must clear native pending state');
            const originalState = window.naiDesktop.getStandbyState;
            window.naiDesktop.getStandbyState = () => new Promise(resolve => { resolveState = resolve; });
            window.dispatchEvent(new Event('focus'));
            enterStandby(); dialog.querySelector('button').click();
            resolveState(true); await Promise.resolve();
            check(!dialog.open, 'Stale state response must not reopen a dismissed cover');
            window.naiDesktop.getStandbyState = originalState;
            notify();
            check(dialog.open, 'Native event must show the cover');
            window.dispatchEvent(new Event('focus'));
            check(dialog.open, 'Focus must not reveal application');
            notify();
            check(dialog.matches(':modal'), 'Repeated events must be safe');
            flushSync(() => root.unmount());
            check(unsubscribed && !document.querySelector('.standby-display'), 'Listener cleanup failed');
            return 'Standby UI: 15 checks passed';
          };
        `;
      } }],
      build: { write: false, minify: false, lib: { entry, formats: ['iife'], name: 'StandbyTest' } },
    });
    const output = (Array.isArray(result) ? result[0] : result).output;
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nai-standby-test-'));
    const html = path.join(dir, 'test.html');
    const css = output.filter(item => item.type === 'asset' && item.fileName.endsWith('.css')).map(item => item.source).join('\n');
    fs.writeFileSync(html, '<meta charset="utf-8"><style>' + css + '</style><div id="root"></div><div style="position:fixed;inset:0;z-index:2147483647;background:red"><button id="underlying">Underlying modal</button></div><script>' + output.find(item => item.type === 'chunk').code + '</script>');
    try {
      const env = {...process.env}; delete env.ELECTRON_RUN_AS_NODE;
      const run = require('node:child_process').spawnSync(require('electron'), [__filename, html], {stdio:'inherit', env, windowsHide:true, timeout:60000});
      process.exitCode = run.status ?? 1;
    } finally { fs.rmSync(dir, {recursive:true, force:true}); }
  })().catch(error => { console.error(error); process.exitCode = 1; });
} else {
  const { app, BrowserWindow } = require('electron');
  app.whenReady().then(async () => {
    const win = new BrowserWindow({show:false, width:1385, height:900, webPreferences:{sandbox:true,backgroundThrottling:false}});
    let code = 0;
    try {
      await win.loadFile(process.argv[2]);
      console.log(await win.webContents.executeJavaScript('window.runTests().catch(e => { throw new Error(e.stack); })'));
    } catch (error) { console.error(error); code = 1; }
    finally { win.destroy(); app.exit(code); }
  });
}
