// Run with: node scripts/test-preset-navigation.cjs
// Exercise preset selection, group expansion and scroll memory in Electron.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

if (!process.versions.electron) {
  (async () => {
    const { build } = await import('vite');
    const projectRoot = path.resolve(__dirname, '..').replaceAll('\\', '/');
    const entry = projectRoot + '/preset-navigation-test.js';
    const result = await build({
      configFile: false,
      logLevel: 'error',
      define: { 'process.env.NODE_ENV': JSON.stringify('production') },
      plugins: [{
        name: 'preset-navigation-test',
        resolveId(id) { if (id.endsWith('preset-navigation-test.js')) return entry; },
        load(id) {
          if (id !== entry) return;
          return `
            import React from 'react';
            import { createRoot } from 'react-dom/client';
            import { flushSync } from 'react-dom';
            import { PositivePromptPresetControl } from '${projectRoot}/src/features/presets/PositivePromptPresets.tsx';
            import { useAppStore } from '${projectRoot}/src/app/store.ts';
            import { DEFAULT_PARAMS } from '${projectRoot}/src/shared/types.ts';

            const makePreset = (id,name,group) => ({id,name,prompt:name,group,createdAt:'2026-10-24T00:00:00Z',previewImages:[],rating:0,aestheticRating:0,sunRating:0,ratingVersion:2});
            let settings = {
              language:'zh-CN',persistGenerateParams:false,
              stylePromptPresetGroups:['Default','Alpha','Beta','Other'],
              stylePromptPresets:[
                ...Array.from({length:80},(_,i)=>makePreset('alpha-'+i,'Alpha '+i,'Alpha')),
                ...Array.from({length:80},(_,i)=>makePreset('beta-'+i,'Beta '+i,'Beta')),
                ...Array.from({length:12},(_,i)=>makePreset('other-'+i,'Other '+i,'Other')),
              ],
              positivePromptPresets:Array.from({length:90},(_,i)=>makePreset('prompt-'+i,'Prompt '+i)),
            };
            let failNextSetting=false;
            let holdNextSetting=false;
            let releaseSetting=null;
            const wait = () => new Promise(resolve=>setTimeout(resolve,55));
            const check = (condition,message) => {if(!condition)throw new Error(message);};
            window.naiDesktop = {
              getSettings:async()=>settings,
              setSetting:async(key,value)=>{await wait();if(holdNextSetting){holdNextSetting=false;await new Promise(resolve=>{releaseSetting=resolve;});releaseSetting=null;}if(failNextSetting){failNextSetting=false;throw new Error('Save failed');}settings={...settings,[key]:value};},
              reconcileStylePromptPresetImages:async(_id,images)=>images,
              readPresetGallery:async()=>({rows:[]}),
              deleteStylePromptPresetImages:async()=>{},
              deletePresetGallery:async()=>{},
            };
            useAppStore.setState({settings,params:{...DEFAULT_PARAMS,positivePrompt:'main positive',negativePrompt:'main negative',stylePrompt:'main style'}});
            const root=createRoot(document.getElementById('root'));
            const apply=(positive,negative)=>{useAppStore.getState().setParam('positivePrompt',positive);useAppStore.getState().setParam('negativePrompt',negative);};
            function Fixture(){return React.createElement(React.Fragment,null,
              React.createElement('div',{id:'style-entry'},React.createElement(PositivePromptPresetControl,{initialTab:'style',variant:'field',value:'main positive',negativeValue:'main negative',onApply:apply,includeCharacters:true})),
              React.createElement('div',{id:'prompt-entry'},React.createElement(PositivePromptPresetControl,{initialTab:'prompt',variant:'field',value:'main positive',negativeValue:'main negative',onApply:apply,includeCharacters:true}))
            );}
            flushSync(()=>root.render(React.createElement(Fixture)));
            const modal=()=>document.querySelector('.preset-manager-modal');
            const click=(text,scope=modal()||document)=>{
              if(['编辑','删除'].includes(text)) {
                flushSync(()=>document.querySelector('.preset-manager-list-item.active').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:400,clientY:250})));
                scope=document.querySelector('.preset-context-menu');
              }
              const button=[...scope.querySelectorAll('button')].find(button=>button.textContent.trim()===text);check(button&&!button.disabled,'Missing enabled button: '+text);flushSync(()=>button.click());};
            const open=async kind=>{click(kind==='style'?'风格预设':'提示词预设',document.querySelector('#'+kind+'-entry'));await wait();};
            const close=async()=>{flushSync(()=>modal().querySelector('button[aria-label="关闭"]').click());await wait();};
            const tab=async kind=>{click(kind==='style'?'风格预设':'提示词预设',modal().querySelector('.preset-manager-tabs'));await wait();};
            const list=()=>modal().querySelector('.positive-preset-list');
            const item=id=>list().querySelector('.preset-manager-list-item[data-preset-drag-id="'+id+'"]');
            const active=()=>list().querySelector('.preset-manager-list-item.active')?.dataset.presetDragId??null;
            const detailName=()=>modal().querySelector('.preset-manager-detail-content > header h3')?.textContent??null;
            const header=group=>[...list().querySelectorAll('.preset-manager-folder > header > button')].find(button=>button.querySelector('strong').textContent===group);
            const expanded=group=>header(group).getAttribute('aria-expanded')==='true';
            const setExpanded=async(group,value)=>{if(expanded(group)!==value){flushSync(()=>header(group).click());await wait();}};
            const select=async id=>{check(item(id),'Missing preset '+id);flushSync(()=>item(id).click());await wait();};
            const setInput=(input,value)=>flushSync(()=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,value);input.dispatchEvent(new Event('input',{bubbles:true}));});
            const search=async value=>{setInput(modal().querySelector('.positive-preset-toolbar input'),value);await wait();};
            const refresh=async()=>{settings={...settings,stylePromptPresets:settings.stylePromptPresets.map(preset=>({...preset})),positivePromptPresets:settings.positivePromptPresets.map(preset=>({...preset}))};await useAppStore.getState().refreshSettings();await wait();};
            const visible=id=>{const node=item(id);check(node,'Selected preset is not rendered: '+id);const outer=list().getBoundingClientRect(),inner=node.getBoundingClientRect();check(inner.top>=outer.top-1&&inner.bottom<=outer.bottom+1,'Selected preset outside list viewport: '+id+' ['+inner.top+','+inner.bottom+'] / ['+outer.top+','+outer.bottom+']');};
            const scrollTo=async id=>{item(id).scrollIntoView({block:'center'});list().dispatchEvent(new Event('scroll'));await wait();};
            const checkEmpty=()=>{check(active()===null,'Deleting preset selected another list item');check(detailName()===null&&modal().querySelector('.positive-preset-detail-empty'),'Deleting preset retained stale detail');};
            const removeSelected=async()=>{click('删除',modal().querySelector('.preset-manager-detail-content > header'));await wait();const confirm=document.querySelector('.app-confirm-backdrop:not(.is-leaving) [data-result="confirm"]');check(confirm,'Missing delete confirmation');flushSync(()=>confirm.click());await wait();await wait();await wait();};
            const moveSelected=async group=>{flushSync(()=>modal().querySelector('.preset-manager-move button').click());await wait();const option=[...document.querySelectorAll('.select-menu-option')].find(option=>option.textContent.trim()===group);check(option,'Missing target group '+group);flushSync(()=>option.click());await wait();await wait();await wait();};
            const choose=async(selector,value)=>{const trigger=modal().querySelector(selector);check(trigger,'Missing select '+selector);flushSync(()=>trigger.click());await wait();const menu=document.getElementById(trigger.getAttribute('aria-controls'));const option=[...menu.querySelectorAll('[role="option"]')].find(option=>option.textContent.trim()===value);check(option,'Missing option '+value+' for '+selector);flushSync(()=>option.click());await wait();};

            window.runPromptGroups=async()=>{
              await open('prompt');
              check(expanded('默认分组') && active()==='prompt-0','Legacy prompt was not visible in Default');
              const saveGroup=async name=>{
                const form=list().querySelector('.preset-manager-group-editor');
                setInput(form.querySelector('input'),name);
                click('保存',form);
                await wait();await wait();await wait();await wait();
              };
              click('创建分组',list());await saveGroup('Alpha');
              await moveSelected('Alpha');
              check(active()==='prompt-0' && expanded('Alpha'),'Moving prompt lost selection');
              click('管理分组',list());click('重命名',header('Alpha').closest('section'));await saveGroup('Scenes');
              const scenes=header('Scenes');
              const target=header('默认分组').getBoundingClientRect();
              const source=scenes.getBoundingClientRect();
              const pointer=(node,type,x,y)=>node.dispatchEvent(new PointerEvent(type,{bubbles:true,button:0,pointerId:1,isPrimary:true,clientX:x,clientY:y}));
              pointer(scenes,'pointerdown',source.left+10,source.top+10);
              pointer(window,'pointermove',target.left+10,target.top+2);
              pointer(window,'pointerup',target.left+10,target.top+2);
              await wait();await wait();
              check(settings.positivePromptPresetGroups.join(',')==='Scenes,Default','Prompt group order was not saved');
              check(settings.positivePromptPresets[0].group==='Scenes','Renaming lost prompt membership');
              flushSync(()=>scenes.closest('section').querySelector('button[aria-label^="删除"]').click());await wait();
              flushSync(()=>document.querySelector('.app-confirm-backdrop [data-result="confirm"]').click());
              await wait();await wait();await wait();
              check(!header('Scenes') && active()==='prompt-0' && settings.positivePromptPresets[0].group==='Default','Delete did not return the prompt to Default');
              await tab('style');
              check(header('Alpha') && settings.stylePromptPresetGroups.join(',')==='Default,Alpha,Beta,Other','Prompt groups modified style groups');
              return 'PASS: prompt group creation, assignment, rename, drag order, deletion and style isolation';
            };
            window.runSearchSelection=async()=>{
              await open('style');await search('Alpha 70');await select('alpha-70');
              check(detailName()==='Alpha 70','Search click did not update selected preset');
              await refresh();check(detailName()==='Alpha 70'&&active()==='alpha-70','Settings refresh reset search selection');
              modal().querySelector('.positive-preset-toolbar input').focus();await search('');
              check(expanded('Alpha')&&active()==='alpha-70','Clearing search reset selection or hid its group');visible('alpha-70');
              check(document.activeElement===modal().querySelector('.positive-preset-toolbar input'),'Revealing selected preset stole search focus');
              const top=list().scrollTop;await refresh();check(active()==='alpha-70','Background refresh reset selected preset');check(Math.abs(list().scrollTop-top)<2,'Background refresh moved list scroll');
              await search('no matching preset');check(detailName()==='Alpha 70','Filtering selected preset out reset detail selection');
              await search('');visible('alpha-70');
              return 'PASS: search selection survives clearing, filtered absence and refresh without jumping or stealing focus';
            };

            window.runDeleteSelection=async()=>{
              await open('style');await search('Alpha 70');await select('alpha-70');await search('');
              await removeSelected();checkEmpty();check(!settings.stylePromptPresets.some(preset=>preset.id==='alpha-70'),'Deleted preset survived storage');
              await refresh();checkEmpty();await close();await open('style');checkEmpty();
              await tab('prompt');await select('prompt-70');await tab('style');checkEmpty();
              await tab('prompt');await removeSelected();checkEmpty();await close();await open('prompt');checkEmpty();
              return 'PASS: deletion clears current selection and stays empty through refresh, reopen and tab switches';
            };

            window.runMoveSelection=async()=>{
              await open('style');await setExpanded('Other',true);await search('Alpha 70');await select('alpha-70');await search('');
              await moveSelected('Beta');
              check(detailName()==='Alpha 70'&&active()==='alpha-70','Moving group changed selected preset');
              check(settings.stylePromptPresets.find(preset=>preset.id==='alpha-70').group==='Beta','Move did not persist target group');
              check(expanded('Beta')&&!expanded('Alpha')&&expanded('Other'),'Move did not reveal target/close source/preserve unrelated groups');visible('alpha-70');
              await refresh();check(active()==='alpha-70'&&expanded('Beta')&&!expanded('Alpha'),'Refresh reset moved selection or groups');visible('alpha-70');
              await close();await open('style');check(active()==='alpha-70'&&expanded('Beta'),'Reopening lost moved selection');visible('alpha-70');
              return 'PASS: group move retains selection, opens target, closes source, preserves unrelated groups and reveals target';
            };

            window.runMoveFailure=async()=>{
              await open('style');await search('Alpha 70');await select('alpha-70');await search('');await scrollTo('alpha-70');
              const top=list().scrollTop;check(expanded('Alpha')&&!expanded('Beta'),'Unexpected initial groups');failNextSetting=true;await moveSelected('Beta');
              check(settings.stylePromptPresets.find(preset=>preset.id==='alpha-70').group==='Alpha','Failed move modified storage');
              check(active()==='alpha-70'&&detailName()==='Alpha 70','Failed move lost selection');
              check(expanded('Alpha')&&!expanded('Beta'),'Failed move changed group expansion');check(Math.abs(list().scrollTop-top)<2,'Failed move changed list scroll');
              check(modal().querySelector('[role="status"]').textContent.includes('Save failed'),'Failed move did not report save error');
              return 'PASS: failed group move preserves selection, group expansion and scroll';
            };

            window.runTabMemory=async()=>{
              await open('style');await search('Alpha 70');await select('alpha-70');await search('');await scrollTo('alpha-70');
              const styleTop=list().scrollTop;await tab('prompt');await search('Prompt 70');await select('prompt-70');await search('');await scrollTo('prompt-70');
              const promptTop=list().scrollTop;await tab('style');check(active()==='alpha-70','Switching tabs reset style selection');check(Math.abs(list().scrollTop-styleTop)<2,'Switching tabs lost style scroll position');
              await tab('prompt');check(active()==='prompt-70','Switching tabs reset prompt selection');check(Math.abs(list().scrollTop-promptTop)<2,'Switching tabs lost prompt scroll position');
              return 'PASS: style and prompt tabs retain independent selection and list scroll positions';
            };

            window.runEntryMemory=async()=>{
              await open('style');await search('Alpha 70');await select('alpha-70');await search('');await close();
              await open('prompt');await tab('style');check(active()==='alpha-70','Opening another manager control lost shared style selection');visible('alpha-70');
              await tab('prompt');await search('Prompt 70');await select('prompt-70');await search('');await close();
              await open('style');await tab('prompt');check(active()==='prompt-70','Opening another manager control lost shared prompt selection');visible('prompt-70');await close();
              flushSync(()=>root.render(null));flushSync(()=>root.render(React.createElement(Fixture)));await wait();
              await open('style');check(active()==='alpha-70','Remounting controls lost session style selection');visible('alpha-70');await tab('prompt');check(active()==='prompt-70','Remounting controls lost session prompt selection');
              return 'PASS: different manager entry controls and control remounts share session selection and reveal it';
            };

            window.runFilterCollapse=async()=>{
              await open('style');await search('Alpha');check(expanded('Alpha'),'Filter did not reveal matching group');await select('alpha-70');await setExpanded('Alpha',false);
              await refresh();check(!expanded('Alpha'),'Settings refresh reopened manually collapsed filtered group');check(detailName()==='Alpha 70','Collapsing selected group changed selected preset');
              await setExpanded('Alpha',true);check(active()==='alpha-70','Reopening selected group lost active item');
              await search('Alpha 70');check(expanded('Alpha'),'Changed criteria did not reveal match');await search('');visible('alpha-70');
              return 'PASS: manually collapsed filtered groups stay collapsed on refresh; changing criteria reveals matches';
            };

            window.runRatingSelection=async()=>{
              settings={...settings,stylePromptPresets:settings.stylePromptPresets.map(preset=>preset.group==='Beta'?{...preset,rating:3}:preset)};await refresh();
              await open('style');await search('Alpha 70');await select('alpha-70');await search('');
              await choose('.preset-manager-rating-value','3');
              check(!item('alpha-70')&&detailName()==='Alpha 70','Rating filter changed the selected preset when excluding it');
              await refresh();check(detailName()==='Alpha 70'&&active()===null,'Rating filter refresh selected the first result');
              check(expanded('Beta'),'Rating filter did not reveal matching group');await select('beta-70');
              check(detailName()==='Beta 70','Clicking rating-filtered result did not update selection');
              flushSync(()=>modal().querySelectorAll('.preset-manager-rating-star')[1].click());await wait();await wait();await wait();
              check(settings.stylePromptPresets.find(preset=>preset.id==='beta-70').rating===2,'Changing selected rating did not save');
              check(!item('beta-70')&&detailName()==='Beta 70','Rating change selected a different preset when excluding current selection');
              await refresh();check(detailName()==='Beta 70'&&active()===null,'Refresh after rating change selected first result');
              await choose('.preset-manager-rating-value','0');
              check(expanded('Beta')&&active()==='beta-70','Clearing rating filter lost selected preset or hid its group');visible('beta-70');
              const top=list().scrollTop;await refresh();check(active()==='beta-70'&&Math.abs(list().scrollTop-top)<2,'Post-filter refresh reset selection or scroll');
              return 'PASS: rating filters and rating changes preserve excluded selection; clearing filters reveals the clicked result and its group';
            };

            window.runEditedGroupSelection=async()=>{
              await open('style');await setExpanded('Other',true);await search('Alpha 70');await select('alpha-70');await search('');
              click('编辑');await wait();
              await choose('.positive-preset-editor-fields .select-menu-trigger','Beta');
              click('保存');await wait();await wait();await wait();
              check(settings.stylePromptPresets.find(preset=>preset.id==='alpha-70').group==='Beta','Editor group change did not save');
              check(detailName()==='Alpha 70'&&active()==='alpha-70','Editor group change lost selected preset');
              check(expanded('Beta')&&!expanded('Alpha')&&expanded('Other'),'Editor move did not open target, close source and preserve unrelated group');visible('alpha-70');
              await refresh();check(active()==='alpha-70'&&expanded('Beta')&&!expanded('Alpha'),'Refresh reset editor move selection/groups');visible('alpha-70');
              return 'PASS: changing selected preset group through editor preserves selection and reveals target like direct move';
            };

            window.runFilteredReopen=async()=>{
              await open('style');check(!expanded('Beta'),'Search destination must start collapsed');
              await search('Beta 70');await select('beta-70');await close();await open('style');
              check(modal().querySelector('.positive-preset-toolbar input').value==='','Reopening did not clear search');
              check(expanded('Beta')&&active()==='beta-70','Reopening lost filtered selection or failed to open its group');visible('beta-70');
              await close();await open('prompt');await search('Prompt 70');await select('prompt-70');await close();await open('prompt');
              check(active()==='prompt-70','Reopening lost filtered prompt selection');visible('prompt-70');
              return 'PASS: closing while searching and reopening clears search and reveals deep selected style/prompt results';
            };

            window.runDelayedMoveOwner=async()=>{
              await open('style');await search('Alpha 70');await select('alpha-70');await search('');
              holdNextSetting=true;await moveSelected('Beta');check(typeof releaseSetting==='function','Move save was not held');
              await close();await open('prompt');await tab('style');await search('Beta 70');await select('beta-70');await search('');
              const groupsBefore=['Alpha','Beta','Other'].map(expanded);const top=list().scrollTop;
              releaseSetting();await wait();await wait();await wait();
              check(settings.stylePromptPresets.find(preset=>preset.id==='alpha-70').group==='Beta','Original move did not finish storage save');
              check(active()==='beta-70'&&detailName()==='Beta 70','Old manager completion replaced new manager selection');
              check(JSON.stringify(['Alpha','Beta','Other'].map(expanded))===JSON.stringify(groupsBefore),'Old manager completion changed new manager groups');
              check(Math.abs(list().scrollTop-top)<2,'Old manager completion moved new manager scroll');
              return 'PASS: delayed move from a closed manager completes storage without changing newer manager selection, groups or scroll';
            };
          `;
        },
      }],
      build: { write:false, lib:{entry,formats:['iife'],name:'PresetNavigationTest'},minify:false },
    });
    const directory=fs.mkdtempSync(path.join(os.tmpdir(),'nai-preset-navigation-ui-'));
    const html=path.join(directory,'test.html');
    fs.writeFileSync(html,'<!doctype html><html lang="zh-CN" class="theme-mist"><meta charset="utf-8"><div id="root"></div><script>'+(Array.isArray(result)?result[0]:result).output[0].code+'</script></html>');
    try {
      const env={...process.env};delete env.ELECTRON_RUN_AS_NODE;
      const run=require('node:child_process').spawnSync(require('electron'),[__filename,html,directory,...process.argv.slice(2)],{stdio:'inherit',env});
      process.exitCode=run.status??1;
    } finally {fs.rmSync(directory,{recursive:true,force:true});}
  })().catch(error=>{console.error(error);process.exitCode=1;});
} else {
  const {app,BrowserWindow}=require('electron');
  app.setPath('userData',process.argv[3]);
  app.whenReady().then(async()=>{
    const win=new BrowserWindow({show:false,width:1385,height:900,webPreferences:{sandbox:true,backgroundThrottling:false,offscreen:true}});
    const timeout=setTimeout(()=>app.exit(1),60000);
    let code=0;
    try {
      const requested=process.argv.find(argument=>argument.startsWith('--test='))?.slice(7);
      const tests=['runPromptGroups','runSearchSelection','runDeleteSelection','runMoveSelection','runMoveFailure','runTabMemory','runEntryMemory','runFilterCollapse','runRatingSelection','runEditedGroupSelection','runFilteredReopen','runDelayedMoveOwner'];
      if(requested&&!tests.includes(requested))throw new Error('Unknown test: '+requested);
      for(const test of tests.filter(test=>!requested||test===requested)) {
        await win.loadFile(process.argv[2]);
        await win.webContents.insertCSS(fs.readFileSync(path.join(__dirname,'../src/styles/styles.css'),'utf8'));
        await win.webContents.insertCSS(fs.readFileSync(path.join(__dirname,'../src/features/presets/preset-character-prompts.css'),'utf8'));
        console.log(await win.webContents.executeJavaScript('window.'+test+'().catch(error=>{throw new Error(error.stack);})'));
      }
      if(process.argv.includes('--screenshots')){
        const screenshot=path.join(__dirname,'../.tmp/preset-navigation/selection.png');
        fs.mkdirSync(path.dirname(screenshot),{recursive:true});
        fs.writeFileSync(screenshot,(await win.webContents.capturePage()).toPNG());
      }
    } catch(error){console.error(error);code=1;}
    finally{clearTimeout(timeout);win.destroy();app.exit(code);}
  });
}
