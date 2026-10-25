// Run after npm run build: node scripts/test-generation-logs.cjs
// Production title bar, dialog, preload and log reader; no paid API requests.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

if (!process.versions.electron) {
  (async () => {
    const { build } = await import('vite');
    const react = (await import('@vitejs/plugin-react')).default;
    const root = path.resolve(__dirname, '..').replaceAll('\\', '/');
    const entry = root + '/generation-log-test.tsx';
    const result = await build({
      configFile: false, logLevel: 'error', define: { 'process.env.NODE_ENV': JSON.stringify('production') },
      plugins: [{ name: 'generation-log-test', enforce: 'pre',
        resolveId(id) { if (id.endsWith('generation-log-test.tsx')) return entry; },
        load(id) {
          if (id !== entry) return;
          return `
            import React from 'react';
            import { createRoot } from 'react-dom/client';
            import { AppTitleBar } from '${root}/src/app/AppChrome.tsx';
            import { useAppStore } from '${root}/src/app/store.ts';
            window.ready = (async () => {
              useAppStore.setState({ settings: await window.naiDesktop.getSettings() });
              createRoot(document.getElementById('root')).render(<AppTitleBar openSettings={() => {}} />);
            })();
            window.waitFor = async (predicate) => {
              for (let i = 0; i < 100; i++) { if (predicate()) return; await new Promise(r => setTimeout(r, 25)); }
              throw Error('UI wait timed out');
            };
            window.button = label => [...document.querySelectorAll('button')].find(el => el.textContent.trim() === label);
            window.check = (ok, message) => { if (!ok) throw Error(message); };
            window.openLogs = async () => {
              await window.ready;
              await window.waitFor(() => window.button('生成日志'));
              window.check(!window.button('输出目录'), 'Old output-folder button remains');
              window.button('生成日志').click();
              await window.waitFor(() => document.querySelectorAll('tbody tr').length === 10);
              const rows = [...document.querySelectorAll('tbody tr')];
              window.check(rows[0].children[2].textContent === '11', 'Records are not newest first');
              window.check(rows.every(row => ['成功', '失败'].includes(row.children[0].textContent)), 'Missing terminal status');
              window.check(rows[0].textContent.includes('artist:test') && rows[0].textContent.includes('image-11.png'), 'Prompt or image path missing');
              window.check(rows[0].querySelector('.generation-log-anlas').textContent === '6', 'Actual Anlas spend is missing');
              window.check(rows[1].querySelector('.generation-log-anlas').textContent === '未获取', 'Unavailable spend was shown as zero');
              window.check(rows[2].querySelector('.generation-log-anlas').textContent === '0', 'A confirmed zero charge is missing');
              window.check(getComputedStyle(rows[0].children[0]).position === 'sticky', 'Status column is not fixed');
            };
            window.refreshLogs = async () => {
              window.button('刷新').click();
              await window.waitFor(() => document.querySelector('tbody tr').children[2].textContent === '99');
              window.check(document.querySelectorAll('tbody tr').length === 10, 'Refresh exceeded ten records');
            };
            window.checkNarrow = async () => {
              const box = document.querySelector('[role=dialog]').getBoundingClientRect();
              window.check(box.left >= 0 && box.right <= innerWidth && box.bottom <= innerHeight, 'Dialog exceeds viewport');
              const scroll = document.querySelector('.generation-log-table-scroll');
              scroll.scrollLeft = scroll.scrollWidth;
              await new Promise(r => requestAnimationFrame(r));
              const cell = document.querySelector('tbody td').getBoundingClientRect();
              window.check(cell.left >= box.left && cell.right <= box.right, 'Status column scrolled out of view');
            };
          `;
        },
      }, react()],
      build: { write: false, lib: { entry, formats: ['iife'], name: 'GenerationLogTest' }, minify: false },
    });
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'nai-generation-log-ui-'));
    const html = path.join(directory, 'test.html');
    fs.writeFileSync(html, '<!doctype html><html lang="zh-CN" class="theme-mist"><meta charset="utf-8"><div id="root"></div><script>' + (Array.isArray(result) ? result[0] : result).output[0].code + '</script></html>');
    try {
      const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE;
      const run = require('node:child_process').spawnSync(require('electron'), [__filename, html, directory], { stdio: 'inherit', env, windowsHide: true });
      process.exitCode = run.status ?? 1;
    } finally {
      const resolved = path.resolve(directory);
      if (path.dirname(resolved) !== path.resolve(os.tmpdir()) || !path.basename(resolved).startsWith('nai-generation-log-ui-')) throw Error('Unexpected test directory');
      fs.rmSync(resolved, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
    }
  })().catch(error => { console.error(error); process.exitCode = 1; });
} else {
  const { app, BrowserWindow, ipcMain } = require('electron');
  app.setPath('userData', process.argv[3]);
  app.whenReady().then(async () => {
    const store = require('../dist-electron/electron/ipc/store');
    const logger = require('../dist-electron/electron/ipc/logger');
    store.setSetting('loggingEnabled', true);
    store.setSetting('language', 'zh-CN');
    const record = index => ({
      id: String(index), timestamp: '2026-10-25T12:00:00.000Z', status: index % 2 ? 'success' : 'failure',
      seed: index, stylePrompt: 'artist:test\n金羽, detailed illustration', model: 'nai-diffusion-4-5-full',
      width: 832, height: 1216, steps: 28, durationMs: 12450,
      anlasSpent: index % 3 === 0 ? 0 : index % 2 ? 6 : null,
      imagePaths: index % 2 ? ['C:\\作品\\NovelAI\\image-' + index + '.png'] : [],
      message: index % 2 ? '生成完成，图片已保存。' : '图片生成失败：连接超时。',
    });
    for (let i = 0; i < 12; i++) logger.logGeneration(record(i));
    ipcMain.handle('settings:getAll', () => store.getSettings());
    ipcMain.handle('log:generations', () => logger.readRecentGenerationLogs());
    ipcMain.handle('window:setTitleBarOverlay', () => undefined);
    const win = new BrowserWindow({ show: false, width: 1440, height: 900,
      webPreferences: { preload: path.join(__dirname, '../dist-electron/electron/preload.js'), sandbox: false, offscreen: true, backgroundThrottling: false } });
    const timeout = setTimeout(() => app.exit(1), 30000);
    let code = 0;
    try {
      await win.loadFile(process.argv[2]);
      await win.webContents.insertCSS(fs.readFileSync(path.join(__dirname, '../src/styles/styles.css'), 'utf8'));
      await win.webContents.executeJavaScript('window.openLogs()');
      logger.logGeneration(record(99));
      await win.webContents.executeJavaScript('window.refreshLogs()');
      await new Promise(resolve => setTimeout(resolve, 250));
      const directory = path.join(__dirname, '../.tmp/generation-logs');
      fs.mkdirSync(directory, { recursive: true });
      fs.writeFileSync(path.join(directory, 'desktop.png'), (await win.webContents.capturePage()).toPNG());
      win.setSize(900, 640);
      await new Promise(resolve => setTimeout(resolve, 150));
      await win.webContents.executeJavaScript('window.checkNarrow()');
      fs.writeFileSync(path.join(directory, 'narrow.png'), (await win.webContents.capturePage()).toPNG());
      await win.webContents.executeJavaScript(`document.dispatchEvent(new KeyboardEvent('keydown', {key:'Escape',bubbles:true}));`);
      await win.webContents.executeJavaScript(`window.waitFor(() => !document.querySelector('[role=dialog]'))`);
      console.log('PASS: title-bar replacement, real log IPC, newest ten, success/failure, refresh, narrow layout, sticky status and Escape close.');
      console.log('Screenshots: ' + directory);
    } catch (error) { console.error(error); code = 1; }
    finally { clearTimeout(timeout); win.destroy(); app.exit(code); }
  });
}
