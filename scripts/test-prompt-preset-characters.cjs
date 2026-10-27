// Run with: node scripts/test-prompt-preset-characters.cjs
// Exercise character preset editing and application in Electron's Chromium.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

if (!process.versions.electron) {
  (async () => {
    const { build } = await import('vite');
    const projectRoot = path.resolve(__dirname, '..').replaceAll('\\', '/');
    const entry = projectRoot + '/prompt-preset-characters-test.js';
    const result = await build({
      configFile: false,
      logLevel: 'error',
      define: { 'process.env.NODE_ENV': JSON.stringify('production') },
      plugins: [{
        name: 'prompt-preset-characters-test',
        resolveId(id) { if (id.endsWith('prompt-preset-characters-test.js')) return entry; },
        load(id) {
          if (id !== entry) return;
          return `
            import React from 'react';
            import { createRoot } from 'react-dom/client';
            import { flushSync } from 'react-dom';
            import { EditorView } from '@codemirror/view';
            import { PositivePromptPresetControl } from '${projectRoot}/src/features/presets/PositivePromptPresets.tsx';
            import { useAppStore } from '${projectRoot}/src/app/store.ts';
            import { usePresetManagerNavigation } from '${projectRoot}/src/features/presets/preset-manager-navigation.ts';
            import { DEFAULT_PARAMS } from '${projectRoot}/src/shared/types.ts';

            let settings;
            let mode = 'main';
            let localApplied;
            const originalCharacters = [
              {prompt:'  1girl, blue hair\\nsoft smile  ',negativePrompt:'red hair',useCoords:true,x:0,y:1},
              {prompt:'1boy, black coat',negativePrompt:'white coat',useCoords:true,x:0.75,y:0.25},
            ];
            const serializeCharacters = entries => entries.map(({prompt,negativePrompt,useCoords,x,y}) => ({prompt,negativePrompt:negativePrompt??'',useCoords,x,y}));
            const check = (ok, message) => { if (!ok) throw new Error(message); };
            const same = (actual, expected, message) => check(JSON.stringify(actual)===JSON.stringify(expected),message+'; actual='+JSON.stringify(actual));
            const wait = () => new Promise(resolve=>setTimeout(resolve,40));
            window.naiDesktop = {
              getSettings:async()=>settings,
              setSetting:async(key,value)=>{settings={...settings,[key]:value};},
              reconcileStylePromptPresetImages:async(_id,images)=>images,
              readPresetGallery:async()=>({rows:[]}),
            };
            const root = createRoot(document.getElementById('root'));
            function Fixture() {
              const params=useAppStore(state=>state.params);
              return React.createElement(PositivePromptPresetControl,{
                value:mode==='main'?params.positivePrompt:'local positive',
                negativeValue:mode==='main'?params.negativePrompt:'local negative',
                variant:'field',
                includeCharacters:mode==='main',
                onApply:(positive,negative)=>{
                  if(mode==='local'){localApplied={positive,negative};return;}
                  useAppStore.getState().setParam('positivePrompt',positive);
                  useAppStore.getState().setParam('negativePrompt',negative);
                },
              });
            }
            const reset = async (presets=[], characters=originalCharacters, params={}, nextMode='main') => {
              flushSync(()=>root.render(null));
              settings={language:'zh-CN',persistGenerateParams:false,positivePromptPresets:presets,stylePromptPresets:[],stylePromptPresetGroups:['Default']};
              mode=nextMode;
              localApplied=undefined;
              flushSync(()=>{
                usePresetManagerNavigation.setState(usePresetManagerNavigation.getInitialState(),true);
                useAppStore.setState({settings,params:{...DEFAULT_PARAMS,positivePrompt:'main positive',negativePrompt:'main negative',stylePrompt:'main style',...params},charCaptions:characters.map((item,index)=>({...item,id:'current-'+index}))});
                root.render(React.createElement(Fixture));
              });
              await wait();
            };
            const click = (text, scope=document) => {
              if(text==='编辑') {
                flushSync(()=>document.querySelector('.preset-manager-list-item.active').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:400,clientY:250})));
                scope=document.querySelector('.preset-context-menu');
              }
              const button=[...scope.querySelectorAll('button')].find(item=>item.textContent.trim()===text);
              check(button&&!button.disabled,'Missing enabled button: '+text);
              flushSync(()=>button.click());
            };
            const open = async () => {click('提示词预设');await wait();};
            const editView = label => {
              const content=document.querySelector('.positive-preset-editor [aria-label="'+label+'"]');
              check(content,'Missing prompt editor: '+label);
              return EditorView.findFromDOM(content.closest('.cm-editor'));
            };
            const read = label => editView(label).state.doc.toString();
            const write = (label,text) => flushSync(()=>{const view=editView(label);view.dispatch({changes:{from:0,to:view.state.doc.length,insert:text}});});
            const setInput = (input,value) => flushSync(()=>{
              check(input,'Missing input');
              Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,value);
              input.dispatchEvent(new Event('input',{bubbles:true}));
            });
            const name = value => setInput(document.querySelector('.positive-preset-editor-fields > label input'),value);
            const characters = () => serializeCharacters(useAppStore.getState().charCaptions);
            const preset = (patch={}) => ({id:'saved',name:'角色预设',prompt:'saved positive',negativePrompt:'saved negative',stylePrompt:'saved style',createdAt:'2026-10-24T00:00:00Z',previewImages:[],...patch});
            const selectPreset = async id => {
              const button=[...document.querySelectorAll('.preset-manager-list-item')].find(item=>item.dataset.presetDragId===id);
              check(button&&!button.disabled,'Missing enabled preset: '+id);
              flushSync(()=>button.click());await wait();
            };

            window.runCaptureTest = async () => {
              await reset();await open();click('保存当前提示词');await wait();
              check(read('正面提示词')==='main positive'&&read('负面提示词')==='main negative','Base prompts were not captured');
              const labels=[...document.querySelectorAll('.positive-preset-editor .cm-content')].map(item=>item.getAttribute('aria-label'));
              check(labels.length===7,'Expected base/style editors and two positive/negative character pairs: '+labels.join(','));
              check(document.querySelector('.positive-preset-editor').textContent.includes('角色'),'Character edit section is missing');
              name('双角色');click('保存');await wait();
              check(settings.positivePromptPresets.length===1,'Save current did not create a preset');
              same(serializeCharacters(settings.positivePromptPresets[0].charCaptions),originalCharacters,'Save current lost character text, order or coordinates');
              check(settings.positivePromptPresets[0].charCaptions.every(item=>!('id' in item)),'Saved character data contains renderer ids');
              click('提示词');await wait();
              check(document.querySelectorAll('.preset-manager-card-panel .cm-editor').length===7,'Preset detail omitted character prompt editors');
              check(document.querySelector('.preset-manager-card-panel').textContent.includes('black coat'),'Preset detail omitted character text');
              const search=document.querySelector('.positive-preset-toolbar input');
              setInput(search,'white coat');await wait();
              check(document.querySelectorAll('.preset-manager-list-item').length===1,'Search omitted character negative prompt');
              setInput(search,'unrelated missing character');await wait();
              check(document.querySelectorAll('.preset-manager-list-item').length===0,'Character search returned unrelated result');
              setInput(search,'');await wait();
              window.capturedPreset=settings.positivePromptPresets[0];
              return 'PASS: current preset captures both characters with positive/negative text, exact whitespace, order and zero coordinates; character previews and search';
            };

            window.runApplyTest = async () => {
              await reset([window.capturedPreset],[{prompt:'stale third character',negativePrompt:'stale',useCoords:false,x:0.5,y:0.5}]);
              await open();click('应用提示词预设');await wait();
              same(characters(),originalCharacters,'Applying a preset did not replace character list exactly');
              check(useAppStore.getState().params.positivePrompt==='main positive'&&useAppStore.getState().params.negativePrompt==='main negative','Applying a preset lost base prompts');
              check(useAppStore.getState().params.stylePrompt==='main style','Default apply unexpectedly changed style');
              const ids=useAppStore.getState().charCaptions.map(item=>item.id);
              check(ids.every(Boolean)&&new Set(ids).size===ids.length,'Applied characters require unique renderer ids');
              for(const replaceStyle of [false,true]){
                for(const characterFields of [{},{charCaptions:[]}]){
                  const empty=preset(characterFields);
                  await reset([window.capturedPreset,empty],[]);await open();click('应用提示词预设');await wait();
                  same(characters(),originalCharacters,'Character preset did not restore characters before switching presets');
                  await open();await selectPreset(empty.id);
                  if(replaceStyle){
                    flushSync(()=>document.querySelector('.preset-manager-replace-style').click());await wait();
                  }
                  click('应用提示词预设');await wait();
                  same(characters(),[],'Switching to a preset without characters did not clear current characters; replaceStyle='+replaceStyle+'; fields='+JSON.stringify(characterFields));
                  const state=useAppStore.getState();
                  check(state.params.positivePrompt===empty.prompt&&state.params.negativePrompt===empty.negativePrompt,'Empty-character preset did not replace base prompts');
                  check(state.params.stylePrompt===(replaceStyle?empty.stylePrompt:'main style'),'Empty-character preset ignored replace-style setting');
                  check(state.toast.includes('0 个角色'),'Application notice did not report the empty character list');
                  await open();await selectPreset(window.capturedPreset.id);
                  click('应用提示词预设');await wait();
                  same(characters(),originalCharacters,'Switching back to a character preset did not restore character prompts');
                }
              }
              return 'PASS: switching presets replaces characters with unique ids; missing and empty character lists clear old characters with replace-style on or off; switching back restores characters';
            };

            window.runEditingTest = async () => {
              await reset([window.capturedPreset]);await open();click('编辑');await wait();
              const editableViews=[...document.querySelectorAll('.positive-preset-editor .cm-editor')].map(item=>EditorView.findFromDOM(item));
              check(editableViews.length===7,'Edit did not load saved character prompts');
              const target=editableViews.find(view=>view.state.doc.toString()==='red hair');
              check(target,'Missing first character negative editor');
              flushSync(()=>target.dispatch({changes:{from:0,to:target.state.doc.length,insert:'updated character negative'}}));
              click('保存');await wait();
              check(settings.positivePromptPresets.length===1,'Editing duplicated the preset');
              check(settings.positivePromptPresets[0].charCaptions[0].negativePrompt==='updated character negative','Edited character negative prompt was lost');
              same(settings.positivePromptPresets[0].charCaptions[1],originalCharacters[1],'Editing one character changed another');
              click('保存当前提示词');await wait();name('双角色');click('保存');await wait();
              check(settings.positivePromptPresets.length===2,'Distinct character prompts were incorrectly deduplicated');
              window.editedPreset=settings.positivePromptPresets.find(item=>item.charCaptions[0].negativePrompt==='updated character negative');
              return 'PASS: editing character negatives persists independently; presets with different character prompts are kept separately';
            };

            window.runEmptySnapshotDuplicateTest = async () => {
              const legacy=preset({name:'无角色快照',prompt:'main positive',negativePrompt:'main negative',stylePrompt:'main style'});
              await reset([legacy],[]);await open();click('保存当前提示词');await wait();name(legacy.name);click('保存');await wait();
              check(settings.positivePromptPresets.length===2,'New empty character snapshot was incorrectly deduplicated with a legacy preset');
              const snapshot=settings.positivePromptPresets.find(item=>Array.isArray(item.charCaptions));
              check(snapshot&&snapshot.charCaptions.length===0,'New whole preset did not store an explicit empty character list');
              check(settings.positivePromptPresets.find(item=>item.id===legacy.id).charCaptions===undefined,'Saving a new whole preset changed the stored legacy preset');
              flushSync(()=>useAppStore.setState({charCaptions:originalCharacters.map((item,index)=>({...item,id:'replacement-'+index}))}));
              click('应用提示词预设');await wait();
              check(useAppStore.getState().charCaptions.length===0,'New empty character snapshot did not clear existing characters when applied');
              return 'PASS: explicit empty character snapshots remain distinct from legacy presets and clear existing characters when applied';
            };

            window.runCharacterOnlyTest = async () => {
              await reset([],originalCharacters,{positivePrompt:'',negativePrompt:'',stylePrompt:''});
              await open();click('保存当前提示词');await wait();name('仅角色');click('保存');await wait();
              check(settings.positivePromptPresets.length===1,'Character-only preset was rejected');
              same(serializeCharacters(settings.positivePromptPresets[0].charCaptions),originalCharacters,'Character-only preset lost data');
              const negativeOnly=[{prompt:'',negativePrompt:'character negative only',useCoords:false,x:0.5,y:0.5}];
              await reset([],negativeOnly,{positivePrompt:'',negativePrompt:'',stylePrompt:''});
              await open();click('保存当前提示词');await wait();name('仅角色负面');click('保存');await wait();
              same(serializeCharacters(settings.positivePromptPresets[0].charCaptions),negativeOnly,'Character-negative-only preset was rejected');
              return 'PASS: presets containing only character positive or negative prompts can be saved';
            };

            window.runManualCharacterTest = async () => {
              await reset([],[],{positivePrompt:'',negativePrompt:'',stylePrompt:''});
              await open();click('手动新建');await wait();name('手动角色');
              click('添加角色');await wait();click('添加角色');await wait();
              write('角色 1 正面提示词','manual first');write('角色 1 负面提示词','manual negative');
              write('角色 2 正面提示词','manual second');
              const checkbox=document.querySelector('.positive-preset-character input[type="checkbox"]');
              check(checkbox,'Missing coordinate checkbox');
              flushSync(()=>checkbox.click());await wait();
              const coordinates=document.querySelectorAll('.positive-preset-character input[type="number"]');
              check(coordinates.length===2,'Coordinate inputs were not shown');
              setInput(coordinates[0],'0');setInput(coordinates[1],'1');
              const move=document.querySelector('button[aria-label="角色 1 下移"]');
              check(move&&!move.disabled,'Missing enabled character reorder button');
              flushSync(()=>move.click());await wait();
              check(read('角色 1 正面提示词')==='manual second'&&read('角色 2 正面提示词')==='manual first','Reordering lost character prompts');
              const remove=document.querySelector('button[aria-label="角色 1 删除"]');
              check(remove,'Missing character delete button');
              flushSync(()=>remove.click());await wait();
              check(document.querySelectorAll('.positive-preset-character').length===1,'Removing a character did not update editor');
              check(read('角色 1 正面提示词')==='manual first','Removing one character changed another');
              check(useAppStore.getState().charCaptions.length===0,'Draft edits changed current global character prompts');
              click('保存');await wait();
              same(serializeCharacters(settings.positivePromptPresets[0].charCaptions),[{prompt:'manual first',negativePrompt:'manual negative',useCoords:true,x:0,y:1}],'Manual character editing lost order, coordinates or texts');
              return 'PASS: manual character addition, coordinate editing, reordering and removal preserve draft isolation';
            };

            window.runLocalIsolationTest = async () => {
              await reset([window.editedPreset],originalCharacters,{},'local');await open();
              click('应用提示词预设');await wait();
              check(localApplied?.positive===window.editedPreset.prompt&&localApplied?.negative===window.editedPreset.negativePrompt,'Local control failed to apply prompt text');
              same(characters(),originalCharacters,'Local control changed global characters');
              await open();click('保存当前提示词');await wait();name('局部预设');click('保存');await wait();
              check(!settings.positivePromptPresets[0].charCaptions?.length,'Local control captured unrelated global characters');
              for(const characterFields of [{},{charCaptions:[]}]){
                await reset([preset(characterFields)],originalCharacters,{},'local');await open();
                click('应用提示词预设');await wait();
                check(localApplied?.positive==='saved positive'&&localApplied?.negative==='saved negative','Local control failed to apply preset without characters');
                same(characters(),originalCharacters,'Local preset without characters cleared global characters');
              }
              await reset([preset({prompt:'',negativePrompt:'',charCaptions:originalCharacters})],originalCharacters,{},'local');await open();
              const apply=document.querySelector('.positive-preset-apply');
              check(apply&&apply.disabled,'Local character-only preset must disable application to avoid clearing local text');
              check(document.querySelector('.preset-manager-apply-bar').textContent.includes('请从基本提示词区域应用完整角色预设'),'Local character-only preset does not explain where to apply all characters');
              flushSync(()=>apply.click());await wait();
              check(localApplied===undefined,'Disabled local character-only preset unexpectedly applied empty text');
              same(characters(),originalCharacters,'Disabled local character-only preset changed global characters');
              return 'PASS: local prompt control applies its texts, excludes global character data and disables character-only preset application';
            };

            window.runStyleIsolationTest = async () => {
              await reset();
              settings={...settings,stylePromptPresets:[{id:'style',name:'风格测试',prompt:'new style',group:'Default',createdAt:'2026-10-24T00:00:00Z'}]};
              flushSync(()=>useAppStore.setState({settings}));await open();
              click('风格预设',document.querySelector('.preset-manager-tabs'));await wait();click('应用风格');await wait();
              same(characters(),originalCharacters,'Applying a style preset cleared global characters');
              const params=useAppStore.getState().params;
              check(params.positivePrompt==='main positive'&&params.negativePrompt==='main negative'&&params.stylePrompt==='new style','Style preset application changed unrelated base prompts');
              return 'PASS: style preset application preserves character and base prompts';
            };

            window.showCharactersForScreenshot = async (editing) => {
              await reset([window.capturedPreset]);await open();
              click(editing?'编辑':'提示词');await wait();
              document.querySelector('.positive-preset-characters').scrollIntoView({block:'start'});
              await wait();
            };
          `;
        },
      }],
      build: { write: false, lib: { entry, formats: ['iife'], name: 'PresetCharactersTest' }, minify: false },
    });
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'nai-preset-characters-ui-'));
    const html = path.join(directory, 'test.html');
    fs.writeFileSync(html, '<!doctype html><html lang="zh-CN" class="theme-mist"><meta charset="utf-8"><div id="root"></div><script>' + (Array.isArray(result) ? result[0] : result).output[0].code + '</script></html>');
    try {
      const env = { ...process.env };
      delete env.ELECTRON_RUN_AS_NODE;
      const run = require('node:child_process').spawnSync(require('electron'), [__filename, html, directory, ...process.argv.slice(2)], { stdio: 'inherit', env });
      process.exitCode = run.status ?? 1;
    } finally {
      fs.rmSync(directory, { recursive: true, force: true });
    }
  })().catch(error => { console.error(error); process.exitCode = 1; });
} else {
  const { app, BrowserWindow } = require('electron');
  app.setPath('userData', process.argv[3]);
  app.whenReady().then(async () => {
    const window = new BrowserWindow({ show: false, width: 1385, height: 900, webPreferences: { sandbox: true, backgroundThrottling: false, offscreen: true } });
    const timeout = setTimeout(() => app.exit(1), 60000);
    let code = 0;
    try {
      await window.loadFile(process.argv[2]);
      await window.webContents.insertCSS(fs.readFileSync(path.join(__dirname, '../src/styles/styles.css'), 'utf8'));
      await window.webContents.insertCSS(fs.readFileSync(path.join(__dirname, '../src/features/presets/preset-character-prompts.css'), 'utf8'));
      for (const test of ['runCaptureTest', 'runApplyTest', 'runEditingTest', 'runEmptySnapshotDuplicateTest', 'runCharacterOnlyTest', 'runManualCharacterTest', 'runLocalIsolationTest', 'runStyleIsolationTest']) {
        console.log(await window.webContents.executeJavaScript('window.' + test + '().catch(error=>{throw new Error(error.stack);})'));
      }
      if (process.argv.includes('--screenshots')) {
        const screenshots = path.join(__dirname, '../.tmp/prompt-preset-characters');
        fs.mkdirSync(screenshots, { recursive: true });
        for (const editing of [false, true]) {
          await window.webContents.executeJavaScript('window.showCharactersForScreenshot(' + editing + ')');
          fs.writeFileSync(path.join(screenshots, editing ? 'editor.png' : 'preview.png'), (await window.webContents.capturePage()).toPNG());
        }
      }
    } catch (error) {
      console.error(error);
      code = 1;
    } finally {
      clearTimeout(timeout);
      window.destroy();
      app.exit(code);
    }
  });
}
