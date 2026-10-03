// Run with: npx electron scripts/test-responsive-layout.cjs
// Exercise the shared retained-tab structure with the production CSS in Chromium.
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'nai-layout-test-')));

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true, backgroundThrottling: false } });
  try {
    await win.loadURL('data:text/html,<html><body><div id="root"></div></body></html>');
    await win.webContents.insertCSS(fs.readFileSync(path.join(__dirname, '../src/styles/styles.css'), 'utf8'));
    await win.webContents.executeJavaScript(`
      document.body.className = 'theme-mist';
      document.querySelector('#root').innerHTML = \
        '<div class="app-shell"><header class="title-bar"></header>' +
        '<div class="app-notice-slot"></div><div class="tab-bar"></div>' +
        '<div class="workspace">' +
          '<div id="workbench" class="persistent-tools-view persistent-workbench-view">' +
            '<section class="left-panel"><div class="panel-scroll">Editor</div></section>' +
            '<div class="ws-resizer left"></div>' +
            '<div class="preview-with-strip"><div class="persistent-canvas-host"></div><div class="output-image-strip">Images</div></div>' +
            '<div class="ws-resizer right"></div>' +
            '<aside class="preview-sidebar"><div class="preview-sidebar-tabs">Assistant</div><div role="tabpanel">Tags</div></aside>' +
          '</div>' +
          '<div id="page" class="persistent-tools-view is-hidden"><section class="metadata-inspector">' +
            '<header class="info-card">IMAGE METADATA</header>' +
            '<div class="metadata-drop info-card"><div class="metadata-drop-icon"></div><div class="metadata-drop-copy">Import image</div></div>' +
          '</section></div>' +
        '</div><footer class="status-bar"></footer></div>';
    `);
    let cases = 0;
    for (const width of [1920, 1440, 1280, 1024, 800, 640, 480]) {
      win.setContentSize(width, 900);
      for (const zoom of [1, 1.25]) {
        win.webContents.setZoomFactor(zoom);
        for (const rails of [[380, 340], [560, 480]]) {
          for (const active of ['workbench', 'page']) {
            await win.webContents.executeJavaScript(`(async () => {
              const workspace = document.querySelector('.workspace');
              workspace.style.setProperty('--ws-left', '${rails[0]}px');
              workspace.style.setProperty('--ws-right', '${rails[1]}px');
              for (const id of ['workbench', 'page']) {
                document.getElementById(id).classList.toggle('is-hidden', id !== '${active}');
              }
              // Hidden windows need not receive animation frames. Geometry reads
              // below force layout after resize/zoom events have been delivered.
              await new Promise(resolve => setTimeout(resolve, 30));
              const view = document.getElementById('${active}');
              const rect = view.getBoundingClientRect();
              const fail = message => { throw new Error(JSON.stringify({message, width: innerWidth, active: '${active}', rails: ${JSON.stringify(rails)}})); };
              if (rect.right > innerWidth + 1 || rect.left < 0) fail('Tab extends beyond viewport');
              if (view.scrollWidth > view.clientWidth + 1) fail('Tab overflows horizontally');
              if (workspace.scrollWidth > workspace.clientWidth + 1) fail('Workspace overflows horizontally');
              if ('${active}' === 'workbench') {
                const sidebar = view.querySelector('.preview-sidebar');
                const preview = view.querySelector('.preview-with-strip');
                if (preview.clientWidth < 120 || preview.clientHeight < 100) fail('Preview collapsed');
                if (sidebar.clientWidth < 120 || sidebar.clientHeight < 100) fail('Assistant collapsed');
                view.scrollTop = view.scrollHeight;
                if (sidebar.getBoundingClientRect().bottom > rect.bottom + 1) fail('Assistant cannot be reached by scrolling');
                view.scrollTop = 0;
              }
            })()`);
            cases++;
          }
        }
      }
    }
    console.log(`PASS: ${cases} responsive layout cases (width, zoom, saved rails, retained tabs)`);
    app.exit(0);
  } catch (error) {
    console.error(error);
    app.exit(1);
  }
});
