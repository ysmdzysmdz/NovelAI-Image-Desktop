// Run with: npx electron scripts/test-prompt-undo.cjs
// A real Chromium textarea is required; DOM mocks cannot validate native undo.
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

app.whenReady().then(async () => {
  const window = new BrowserWindow({ show: false, webPreferences: { sandbox: true } });
  try {
    await window.loadURL('data:text/html,<textarea></textarea>');
    const source = ts.transpileModule(
      fs.readFileSync(path.join(__dirname, '../src/prompt-text-edit.ts'), 'utf8'),
      { compilerOptions: { module: ts.ModuleKind.CommonJS } },
    ).outputText;
    await window.webContents.executeJavaScript(`(async () => {
      const exports = {};
      ${source}
      const ta = document.querySelector('textarea');
      let state = '';
      ta.addEventListener('input', () => { state = ta.value; });
      const change = value => { state = value; ta.value = value; };
      const expect = expected => {
        if (ta.value !== expected || state !== expected)
          throw new Error(JSON.stringify({ expected, actual: ta.value, state }));
      };
      ta.focus();
      document.execCommand('insertText', false, '1girl, fem');
      exports.editPromptText(ta, { value: '1girl, female, ', cursor: 15 }, change);
      expect('1girl, female, ');
      document.execCommand('undo');
      expect('1girl, fem');
      document.execCommand('redo');
      expect('1girl, female, ');
      // Capsule click moves focus away before inserting.
      ta.blur();
      exports.editPromptText(ta, { value: '1girl, female, solo, ', cursor: 21 }, change);
      expect('1girl, female, solo, ');
      document.execCommand('undo');
      expect('1girl, female, ');
      document.execCommand('undo');
      expect('1girl, fem');
      document.execCommand('undo');
      expect('');
      document.execCommand('redo');
      expect('1girl, fem');
      document.execCommand('redo');
      expect('1girl, female, ');
      document.execCommand('redo');
      expect('1girl, female, solo, ');
      // New keyboard input after undo replaces the redo branch.
      document.execCommand('undo');
      ta.setSelectionRange(ta.value.length, ta.value.length);
      document.execCommand('insertText', false, 'blue eyes');
      expect('1girl, female, blue eyes');
      document.execCommand('redo');
      expect('1girl, female, blue eyes');
      // Long prompts must retain their original caret/selection and viewport,
      // both immediately and after Chromium's deferred selection scrolling.
      const frame = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      ta.style.cssText = 'width:240px;height:100px;font:16px monospace';
      for (const selected of [false, true]) {
        ta.value = Array.from({ length: 80 }, (_, i) => 'line ' + i + ', blue eyes, solo,').join('\\n');
        state = ta.value;
        const original = ta.value;
        const start = original.indexOf('line 50');
        const end = selected ? start + 7 : start;
        ta.setSelectionRange(start, end, selected ? 'backward' : 'none');
        ta.scrollTop = 700;
        const top = ta.scrollTop;
        const direction = ta.selectionDirection;
        ta.blur();
        const inserted = original.slice(0, start) + 'female, ' + original.slice(end);
        exports.editPromptText(ta, { value: inserted, cursor: start + 8 }, change);
        await frame();
        if (ta.scrollTop !== top) throw new Error('Insertion scrolled the textarea');
        document.execCommand('undo');
        expect(original);
        const checkUndo = () => {
          if (ta.selectionStart !== start || ta.selectionEnd !== end || ta.selectionDirection !== direction)
            throw new Error('Undo did not restore original selection');
          if (ta.scrollTop !== top) throw new Error('Undo did not restore scroll position');
        };
        checkUndo();
        await frame();
        checkUndo();
        document.execCommand('redo');
        expect(inserted);
        await frame();
        if (ta.selectionStart !== start + 8 || ta.selectionEnd !== start + 8 || ta.scrollTop !== top)
          throw new Error('Redo did not restore caret and scroll');
        document.execCommand('undo');
        document.execCommand('insertText', false, 'test');
        expect(original.slice(0, start) + 'test' + original.slice(end));
      }
    })()`);
    console.log('PASS: native typing, candidate/capsule edits, undo/redo, redo branching, selection and scroll restoration');
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  } finally {
    window.destroy();
    app.exit(process.exitCode || 0);
  }
});
