// Run with: node scripts/test-prompt-undo.cjs
// Exercise the actual React/CodeMirror adapter in Electron's Chromium.
const fs = require('node:fs');
const path = require('node:path');

if (!process.versions.electron) {
  (async () => {
    const { build } = await import('vite');
    const root = path.resolve(__dirname, '..').replaceAll('\\', '/');
    const result = await build({
      configFile: false, logLevel: 'error', define: {'process.env.NODE_ENV': JSON.stringify('production')},
      plugins: [{ name: 'prompt-test', resolveId(id) { if (id.endsWith('prompt-test.js')) return root + '/prompt-test.js'; },
        load(id) { if (id === root + '/prompt-test.js') return `
          import React from 'react';
          import {createRoot} from 'react-dom/client';
          import {flushSync} from 'react-dom';
          import {EditorSelection} from '@codemirror/state';
          import {undo, redo} from '@codemirror/commands';
          import {PromptEditor, replacePrompt} from '${root}/src/features/prompt-editor/PromptEditor.tsx';
          import {rememberPromptTarget, registerPromptInsertion, insertIntoPrompt} from '${root}/src/features/prompt-editor/prompt-insertion-target.ts';
          import {completePromptTag, insertPromptTag} from '${root}/src/features/prompt-editor/text-utils.ts';
          window.runTests = async () => {
            let view, value = '', changes = 0;
            const root = createRoot(document.getElementById('root'));
            const noop = () => {};
            const render = () => flushSync(() => root.render(React.createElement(PromptEditor, {
              value, placeholder: 'Prompt', capsuleTarget: 'test:positive', onReady: v => view = v,
              onChange: v => {value = v; changes++;}, onSelection: noop,
              onKeyDown: noop, onCompositionStart: noop, onCompositionEnd: noop, onBlur: noop,
            })));
            const check = (expected) => {
              if (value !== expected || view.state.doc.toString() !== expected)
                throw new Error(JSON.stringify({expected, value, doc: view.state.doc.toString()}));
            };
            render(); view.focus();
            view.contentDOM.dispatchEvent(new FocusEvent("focus"));
            const host = document.querySelector('.prompt-cm');
            const scope = host.closest('.persistent-workbench-view');
            if (!host.classList.contains('is-insertion-target')) throw new Error('Focus did not remember target');
            const other = document.createElement('button'); document.body.append(other); other.focus();
            if (!host.classList.contains('is-insertion-target')) throw new Error('Blur lost insertion marker');
            let inserted = '';
            const disposePositive = registerPromptInsertion(host, tag => inserted = 'positive:' + tag);
            const negative = document.createElement('div');
            negative.className = 'prompt-cm'; negative.dataset.capsulePrompt = 'negative';
            negative.style.height = '30px'; host.parentElement.append(negative);
            const disposeNegative = registerPromptInsertion(negative, tag => inserted = 'negative:' + tag);
            rememberPromptTarget(negative); other.focus();
            if (!insertIntoPrompt(scope, 'solo') || inserted !== 'negative:solo') throw new Error('Wrong negative target');
            if (host.classList.contains('is-insertion-target')) throw new Error('Multiple insertion markers');
            const character = document.createElement('div');
            character.className = 'prompt-cm'; character.dataset.capsulePrompt = 'character:negative';
            character.style.height = '30px'; host.parentElement.append(character);
            const disposeCharacter = registerPromptInsertion(character, tag => inserted = 'character:' + tag);
            rememberPromptTarget(character); other.focus();
            insertIntoPrompt(scope, 'blue eyes');
            if (inserted !== 'character:blue eyes') throw new Error('Wrong character target');
            character.remove(); disposeCharacter();
            insertIntoPrompt(scope, 'fallback');
            if (inserted !== 'positive:fallback') throw new Error('Stale removed target');
            negative.remove(); disposeNegative(); disposePositive(); other.remove(); view.focus();
            view.dispatch({changes: {from: 0, insert: '1girl, fem'}, selection: {anchor: 10}, userEvent: 'input.type'});
            render();
            const completed = completePromptTag(value, 10, 'female');
            replacePrompt(view, completed.value, completed.cursor); render(); check(completed.value);
            undo(view); render(); check('1girl, fem');
            redo(view); render(); check(completed.value);
            const capsule = insertPromptTag(value, 'solo');
            replacePrompt(view, capsule.value, capsule.cursor); render(); check(capsule.value);
            undo(view); render(); check(completed.value);
            undo(view); render(); check('1girl, fem');
            undo(view); render(); check('');
            redo(view); render(); check('1girl, fem');
            // Presets, normalization and weight tools update controlled props.
            const before = changes;
            value = '1girl, female, solo'; render(); check(value);
            if (changes !== before) throw new Error('External sync echoed onChange');
            undo(view); render(); check('1girl, fem');
            redo(view); render(); check('1girl, female, solo');
            undo(view); render();
            view.dispatch({changes: {from: view.state.doc.length, insert: ', blue eyes'}, userEvent: 'input.type'});
            render(); const branch = value; redo(view); render(); check(branch);
            // Selection orientation is restored by CodeMirror history.
            value = 'blue eyes, long hair, solo'; render();
            view.dispatch({selection: EditorSelection.single(9, 0)});
            const tag = insertPromptTag(value, 'green eyes', {start: 0, end: 9});
            replacePrompt(view, tag.value, tag.cursor); render();
            undo(view); render(); check('blue eyes, long hair, solo');
            if (view.state.selection.main.anchor !== 9 || view.state.selection.main.head !== 0)
              throw new Error('Selection direction was lost');
            value = '中文提示词\\nartist:foo, 1.2::blue eyes::'; render(); check(value);
            value = '  blue eyes  \\n\\nlong hair'; render();
            const marks = Array.from(document.querySelectorAll('.cm-prompt-line-text'));
            if (marks.length !== 2 || marks[0].textContent !== 'blue eyes' || marks[1].textContent !== 'long hair')
              throw new Error('Line backgrounds must exclude empty lines and surrounding whitespace');
            if (getComputedStyle(marks[0]).backgroundColor === getComputedStyle(marks[1]).backgroundColor)
              throw new Error('Lines should use different background colors');
            document.getElementById('root').classList.add('field');
            const lineStyle = getComputedStyle(marks[0].parentElement);
            const markStyle = getComputedStyle(marks[0]);
            if (markStyle.fontSize !== lineStyle.fontSize || markStyle.fontWeight !== lineStyle.fontWeight || markStyle.cursor !== 'text')
              throw new Error('Field label styles leaked into text marks');
            document.documentElement.style.setProperty('--prompt-selection-color', '#ABCDEF');
            view.dispatch({selection: EditorSelection.single(4, 21)});
            const selectedMarks = Array.from(document.querySelectorAll('.cm-prompt-selected'));
            if (selectedMarks.length !== 2 || selectedMarks[0].textContent !== 'ue eyes' || selectedMarks[1].textContent !== 'long h')
              throw new Error('Partial multiline selection did not override line backgrounds');
            if (selectedMarks.some(mark => getComputedStyle(mark).backgroundColor !== 'rgb(171, 205, 239)'))
              throw new Error('Custom selection background did not cover line color');
            // Match the focused selection layer, whose CM theme has higher specificity.
            view.dom.classList.add('cm-focused');
            const layer = view.scrollDOM.querySelector('.cm-selectionLayer');
            const selectionProbe = document.createElement('div');
            selectionProbe.className = 'cm-selectionBackground';
            layer.append(selectionProbe);
            if (getComputedStyle(selectionProbe).backgroundColor !== getComputedStyle(selectedMarks[0]).backgroundColor)
              throw new Error('Focused line-end selection differs from selected text background');
            selectionProbe.remove();
            view.dom.classList.remove('cm-focused');
            view.dispatch({selection: {anchor: 0}});
            if (document.querySelector('.cm-prompt-selected')) throw new Error('Selection background was not cleared');
            const editorHost = document.querySelector('.prompt-cm');
            const basicHeight = getComputedStyle(editorHost).height;
            editorHost.classList.add('char-prompt');
            if (getComputedStyle(editorHost).height !== basicHeight) throw new Error('Character height differs');
            if (!document.querySelector('.cm-content[contenteditable=true]')) throw new Error('Missing editor');
            flushSync(() => root.unmount());
            if (document.querySelector('.cm-editor')) throw new Error('Editor not destroyed');
            return 'PASS: typing, completion, capsule, controlled tools, undo/redo, redo branching, selection, Unicode, insertion targets, line backgrounds, typography, height and cleanup';
          };
        `; } }],
      build: { write: false, lib: { entry: root + '/prompt-test.js', formats: ['iife'], name: 'PromptTest' }, minify: false },
    });
    const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'prompt-cm-'));
    const html = path.join(dir, 'test.html');
    fs.writeFileSync(html, '<meta charset="utf-8"><div class="persistent-workbench-view is-active"><div id="root" class="left-panel"></div></div><script>' + (Array.isArray(result) ? result[0] : result).output[0].code + '</script>');
    try {
      const env = {...process.env}; delete env.ELECTRON_RUN_AS_NODE;
      const run = require('node:child_process').spawnSync(require('electron'), [__filename, html], {stdio: 'inherit', env});
      process.exitCode = run.status ?? 1;
    } finally { fs.rmSync(dir, {recursive: true, force: true}); }
  })().catch(error => { console.error(error); process.exitCode = 1; });
} else {
  const {app, BrowserWindow} = require('electron');
  app.whenReady().then(async () => {
    const window = new BrowserWindow({show: false, webPreferences: {sandbox: true}});
    window.webContents.on('console-message', event => { if (event.level === 'error') console.error(event.message); });
    let code = 0;
    try {
      await window.loadFile(process.argv[2]);
      await window.webContents.insertCSS(fs.readFileSync(path.resolve(__dirname, '../src/styles/styles.css'), 'utf8'));
      const result = await window.webContents.executeJavaScript('window.runTests().catch(e => ({error: e.stack}))');
      if (result.error) throw new Error(result.error);
      console.log(result);
    } catch (error) { console.error(error); code = 1; }
    finally { window.destroy(); app.exit(code); }
  });
}
