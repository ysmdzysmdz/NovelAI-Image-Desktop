// Run with: node scripts/test-prompt-preset-style.cjs (or --drag-only for drag regression)
// Exercise the real preset UI and CodeMirror editors in Electron's Chromium.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

if (!process.versions.electron) {
  (async () => {
    const { build } = await import('vite');
    const root = path.resolve(__dirname, '..').replaceAll('\\', '/');
    const entry = root + '/prompt-preset-style-test.js';
    const result = await build({
      configFile: false, logLevel: 'error', define: { 'process.env.NODE_ENV': JSON.stringify('production') },
      plugins: [{ name: 'prompt-preset-style-test', resolveId(id) { if (id.endsWith('prompt-preset-style-test.js')) return entry; }, load(id) {
        if (id !== entry) return;
        return `
          import React from 'react';
          import { createRoot } from 'react-dom/client';
          import { flushSync } from 'react-dom';
          import { EditorView } from '@codemirror/view';
          import { PositivePromptPresetControl } from '${root}/src/features/presets/PositivePromptPresets.tsx';
          import { useAppStore } from '${root}/src/app/store.ts';
          import { usePresetManagerNavigation } from '${root}/src/features/presets/preset-manager-navigation.ts';
          import { DEFAULT_PARAMS } from '${root}/src/shared/types.ts';
          let settings = {language:'zh-CN',positivePromptPresets:[],stylePromptPresetGroups:['Default','画师风格','特殊词'],stylePromptPresets:[
            {id:'style-1',name:'柔和插画',prompt:'// style note\\n// another note\\nsoft lighting, pastel colors',group:'画师风格',createdAt:'2026-09-30T00:00:00Z',previewImages:[]},
            {id:'style-2',name:'质量词',prompt:'highres, best quality',group:'特殊词',createdAt:'2026-09-30T00:00:00Z',previewImages:[]}
          ]};
          let imageSerial=0;
          let failNextSetting=false;
          const imageCalls=[];
          const image=()=>({id:'image-'+(++imageSerial),name:'test.png',filePath:'C:/test/image-'+imageSerial+'.png',fileUrl:'data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="180" height="120"><rect width="180" height="120" fill="#bbccb2"/><text x="90" y="65" text-anchor="middle" fill="#3b4c34">Reference</text></svg>')});
          window.naiDesktop = {
            getSettings:async()=>settings,
            readPresetGallery:async()=>({rows:[]}),
            setSetting:async(key,value)=>{if(failNextSetting){failNextSetting=false;throw new Error('Rating save failed');}settings={...settings,[key]:value};},
            reconcileStylePromptPresetImages:async(_id,images)=>images,
            importStylePromptPresetImages:async(id,count)=>{imageCalls.push(['import',id]);return [image()].slice(0,count);},
            importStylePromptPresetImagePaths:async(paths,id,count)=>{imageCalls.push(['paths',id,...paths]);return [image()].slice(0,count);},
            deleteStylePromptPresetImage:async(id,imageId)=>{imageCalls.push(['remove',id,imageId]);return {ok:true};},
            deleteStylePromptPresetImages:async(id)=>{imageCalls.push(['removeAll',id]);},
            deletePresetGallery:async(id)=>{imageCalls.push(['removeGallery',id]);},
            openPresetImagePreview:async(request)=>{imageCalls.push(['preview',request]);},
            openInExplorer:async(filePath)=>{imageCalls.push(['reveal',filePath]);return {ok:true};},
            favoriteWallpaperFile:async(filePath)=>{imageCalls.push(['favorite',filePath]);return {filePath,alreadySaved:false};},
            copyImageToClipboard:async(filePath)=>{imageCalls.push(['copy',filePath]);},
          };
          useAppStore.setState({settings,params:{...DEFAULT_PARAMS,positivePrompt:'main positive',negativePrompt:'main negative',stylePrompt:'main style'}});
          function Fixture() {
            const params=useAppStore(s=>s.params);
            const props={value:params.positivePrompt,negativeValue:params.negativePrompt,variant:'field',onApply:(positive,negative)=>{useAppStore.getState().setParam('positivePrompt',positive);useAppStore.getState().setParam('negativePrompt',negative);}};
            return React.createElement(React.Fragment,null,React.createElement(PositivePromptPresetControl,props),React.createElement(PositivePromptPresetControl,{...props,initialTab:'style'}));
          }
          const root=createRoot(document.getElementById('root'));
          flushSync(()=>root.render(React.createElement(Fixture)));
          const wait=()=>new Promise(resolve=>setTimeout(resolve,30));
          const check=(ok,message)=>{if(!ok)throw new Error(message);};
          // Replacing a whole fixture library starts fresh navigation without closing its mounted manager.
          const resetNavigation=()=>usePresetManagerNavigation.setState({...usePresetManagerNavigation.getInitialState(),activeManagerId:usePresetManagerNavigation.getState().activeManagerId},true);
          const click=text=>{
            if(['编辑','删除'].includes(text)&&!document.querySelector('.output-image-menu')) {
              flushSync(()=>document.querySelector('.preset-manager-list-item.active').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:400,clientY:250})));
            }
            const dialog=document.querySelector('.preset-manager-modal');
            const button=[...(dialog??document).querySelectorAll('button')].find(button=>button.textContent.trim()===text)
              ?? [...document.querySelectorAll('button')].find(button=>button.textContent.trim()===text);
            check(button&&!button.disabled,'Missing/enabled button: '+text);
            flushSync(()=>button.click());
          };
          const editor=label=>EditorView.findFromDOM(document.querySelector('.positive-preset-editor [aria-label="'+label+'"]').closest('.cm-editor'));
          const read=label=>editor(label).state.doc.toString();
          const write=(label,value)=>flushSync(()=>{const view=editor(label);view.dispatch({changes:{from:0,to:view.state.doc.length,insert:value}});});
          const setInput=(input,value)=>flushSync(()=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,value);input.dispatchEvent(new Event('input',{bubbles:true}));});
          const openImageMenu=()=>flushSync(()=>document.querySelector('.positive-preset-large-preview').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:innerWidth-2,clientY:innerHeight-2})));
          const imageAction=async label=>{const button=[...document.querySelectorAll('.output-image-menu button')].find(button=>button.textContent===label);check(button,'Missing image action: '+label);flushSync(()=>button.click());await wait();};
          window.runCopyTests=async()=>{
            const original={id:'copy-source',name:'同名预设',prompt:'source prompt',negativePrompt:'negative',stylePrompt:'style',charCaptions:[{prompt:'character',negativePrompt:'bad',x:0,y:1,useCoords:true}],createdAt:'2026-09-30T00:00:00Z',previewImages:[image()]};
            settings={...settings,positivePromptPresets:[original,{...original,id:'copy-next',name:'Next'}],stylePromptPresets:[{...original,group:'画师风格',rating:3,aestheticRating:2,sunRating:1,ratingVersion:2},{...original,id:'style-next',name:'Next',group:'画师风格'}]};
            flushSync(()=>useAppStore.setState({settings}));resetNavigation();await wait();
            click('风格预设');await wait();
            for(const kind of ['style','prompt']) {
              if(kind==='prompt'){click('提示词预设');await wait();}
              const openMenu=()=>flushSync(()=>document.querySelector('[data-preset-drag-id="copy-source"]').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:window.innerWidth-2,clientY:window.innerHeight-2})));
              openMenu();await wait();
              let menu=document.querySelector('.preset-context-menu');check(menu,'Context menu missing');
              check([...menu.querySelectorAll('button')].map(button=>button.textContent).join('|')==='编辑|删除|复制预设|使用当前风格','Wrong preset menu order');
              check(![...document.querySelectorAll('.preset-manager-detail-content > header button')].some(button=>['编辑','删除'].includes(button.textContent.trim())),'Old detail actions still visible');
              flushSync(()=>menu.dispatchEvent(new KeyboardEvent('keydown',{key:'End',bubbles:true,cancelable:true})));
              check(document.activeElement.textContent==='使用当前风格','End did not focus last action');
              const bounds=menu.getBoundingClientRect();check(bounds.right<=window.innerWidth&&bounds.bottom<=window.innerHeight,'Menu exceeds viewport');
              check(Number(getComputedStyle(menu).zIndex)>Number(getComputedStyle(document.querySelector('.positive-preset-backdrop')).zIndex),'Menu behind modal');
              flushSync(()=>menu.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})));await wait();
              check(!document.querySelector('.preset-context-menu')&&document.querySelector('.preset-manager-modal'),'Escape must only close menu');
              openMenu();await wait();
              if(kind==='prompt') failNextSetting=true;
              click('复制预设');await wait();await wait();
              const key=kind==='style'?'stylePromptPresets':'positivePromptPresets';
              if(kind==='prompt'){
                check(settings[key].length===2,'Failed copy modified library');
                openMenu();await wait();click('复制预设');await wait();await wait();
              }
              const list=settings[key],copy=list[1];
              check(list.length===3&&list[0].id==='copy-source'&&list[2].name==='Next','Copy not inserted immediately after source');
              check(copy.id!==original.id&&copy.name===original.name,'Copy needs a new ID and identical name');
              check(!copy.prompt&&!copy.negativePrompt&&!copy.stylePrompt&&!copy.charCaptions?.length&&!copy.previewImages.length,'Copy retained prompts or images');
              if(kind==='style')check(copy.group==='画师风格'&&copy.rating===0,'Copy group or rating incorrect');
              check(document.querySelector('.preset-manager-list-item.active').dataset.presetDragId===copy.id,'Copy not selected');
              const currentStyle='replacement style '+kind;
              flushSync(()=>useAppStore.getState().setParam('stylePrompt',currentStyle));await wait();
              openMenu();await wait();click('使用当前风格');await wait();
              check(read('风格提示词')===currentStyle,'Current style was not loaded');
              check(document.querySelector('.positive-preset-editor input').value===original.name,'Replacing style lost target name');
              check(settings[key][0].prompt===original.prompt,'Current style saved before confirmation');
              if(kind==='prompt')check(read('正面提示词')===original.prompt&&read('负面提示词')===original.negativePrompt,'Style replacement changed other prompts');
              click('取消');await wait();
              openMenu();await wait();click('编辑');await wait();
              check(read('风格提示词')===(kind==='style'?original.prompt:original.stylePrompt),'Edit did not load right-clicked preset');
              click('取消');await wait();
              openMenu();await wait();click('使用当前风格');await wait();click('保存');await wait();await wait();
              check(settings[key].length===3&&settings[key][0].id===original.id,'Use current style created another preset');
              check(settings[key][0].name===original.name,'Style replacement renamed the preset');
              check((kind==='style'?settings[key][0].prompt:settings[key][0].stylePrompt)===currentStyle,'Replacement was not saved to target');
              check(settings[key][0].previewImages.length===1,'Replacement removed reference images');
              openMenu();await wait();click('删除');await wait();
              document.querySelector('.app-confirm-backdrop:not(.is-leaving) [data-result="confirm"]').click();await wait();await wait();
              check(settings[key].length===2&&!settings[key].some(preset=>preset.id===original.id),'Menu delete did not remove right-clicked preset');
            }
            return 'PASS: both preset menus support ordered actions, keyboard focus, editing, deleting, name-only copies, current-style replacement, cancel/save, save failure, Escape and viewport edges';
          };
          window.runTests=async()=>{
            click('提示词预设');await wait();click('手动新建');await wait();
            check(read('风格提示词')==='main style','Manual creation did not prefill main style');
            check(read('正面提示词')===''&&read('负面提示词')==='','Manual creation must allow independent positive/negative input');
            write('风格提示词','manual style');write('正面提示词','manual positive');write('负面提示词','manual negative');
            click('保存');await wait();
            check(settings.positivePromptPresets[0].stylePrompt==='manual style','Manual style not saved');
            const cardTabs=()=>[...document.querySelectorAll('.preset-manager-card-switch [role="tab"]')];
            check(cardTabs().map(tab=>tab.textContent.trim()).join('|')==='参考查看图|提示词','Prompt presets must have two card tabs');
            check(cardTabs()[0].getAttribute('aria-selected')==='true'&&!document.querySelector('.preset-manager-card-panel .cm-editor'),'Prompt preset must default to the image card');
            click('添加图片');await wait();
            check(document.querySelectorAll('.preset-manager-card-panel img').length===1,'Prompt reference did not load');
            click('提示词');await wait();
            check(!document.querySelector('.preset-manager-card-panel img')&&document.querySelectorAll('.preset-manager-card-panel .cm-editor').length===3,'Switch must unmount images and show all three prompts');
            check(['manual style','manual positive','manual negative'].every(value=>document.querySelector('.preset-manager-card-panel').textContent.includes(value)),'Prompt card lost saved text');
            flushSync(()=>cardTabs()[1].dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true})));await wait();
            check(cardTabs()[0].getAttribute('aria-selected')==='true'&&!document.querySelector('.preset-manager-card-panel .cm-editor'),'Keyboard navigation must wrap through two cards');
            check(document.querySelectorAll('.preset-manager-card-panel img').length===1,'Switching back lost the reference image');
            flushSync(()=>document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowLeft',bubbles:true,cancelable:true})));await wait();
            check(cardTabs()[1].getAttribute('aria-selected')==='true','Global left arrow did not switch prompt preset cards');
            flushSync(()=>document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true,cancelable:true})));await wait();
            check(cardTabs()[0].getAttribute('aria-selected')==='true','Global right arrow did not wrap prompt preset cards');
            check(document.querySelector('[role="switch"]').getAttribute('aria-checked')==='false','Replace style must default off');
            check(document.querySelector('.preset-manager-apply-bar').textContent.includes('保留当前风格'),'Default notice must describe preserved style');
            click('应用提示词预设');await wait();
            check(useAppStore.getState().params.stylePrompt==='main style','Unchecked apply replaced main style');
            check(useAppStore.getState().params.positivePrompt==='manual positive'&&useAppStore.getState().params.negativePrompt==='manual negative','Apply lost positive/negative prompts');
            check(useAppStore.getState().toast.includes('保留当前风格'),'Unchecked apply toast claims style replacement');
            click('提示词预设');await wait();click('替换风格');await wait();
            check(document.querySelector('[role="switch"]').getAttribute('aria-checked')==='true','Replace style did not turn on');
            click('应用提示词预设');await wait();
            check(useAppStore.getState().params.stylePrompt==='manual style','Checked apply did not replace main style');
            click('提示词预设');await wait();click('保存当前提示词');await wait();
            check(read('风格提示词')==='manual style'&&read('正面提示词')==='manual positive'&&read('负面提示词')==='manual negative','Save current did not capture all three prompts');
            write('风格提示词','saved current style');click('保存');await wait();
            check(settings.positivePromptPresets.length===2,'Different styles incorrectly deduplicated');
            click('编辑');await wait();check(read('风格提示词')==='saved current style','Edit did not load saved style');
            write('风格提示词','edited style');click('保存');await wait();
            check(settings.positivePromptPresets.length===2&&settings.positivePromptPresets[0].stylePrompt==='edited style','Edit lost style or duplicated preset');
            const input=document.querySelector('.positive-preset-toolbar input');
            flushSync(()=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'edited style');input.dispatchEvent(new Event('input',{bubbles:true}));});
            check(document.querySelectorAll('.preset-manager-list-item').length===1,'Search did not include style prompt');
            window.fixtureReady=true;
            return 'PASS: replace-style defaults off and preserves style; enabled switch replaces style; CodeMirror editing, save current, duplicates and search';
          };
          window.runLegacyTest=async()=>{
            window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));await wait();
            settings={...settings,positivePromptPresets:[{id:'legacy',name:'Legacy',prompt:'old positive',negativePrompt:'old negative',createdAt:'2026-09-30T00:00:00Z',previewImages:[]}]};
            flushSync(()=>{resetNavigation();useAppStore.setState({settings});});click('提示词预设');await wait();
            check(document.querySelector('[role="switch"]').getAttribute('aria-checked')==='false','Reopening must default replace-style off');
            click('应用提示词预设');await wait();
            check(useAppStore.getState().params.stylePrompt==='manual style','Unchecked legacy preset cleared style');
            click('提示词预设');await wait();click('替换风格');await wait();click('应用提示词预设');await wait();
            check(useAppStore.getState().params.stylePrompt==='','Checked legacy preset must apply an empty style');
            flushSync(()=>useAppStore.setState({params:{...useAppStore.getState().params,positivePrompt:'',negativePrompt:'',stylePrompt:'style only'}}));
            click('提示词预设');await wait();click('保存当前提示词');await wait();click('保存');await wait();
            check(settings.positivePromptPresets[0].stylePrompt==='style only'&&settings.positivePromptPresets[0].prompt==='','Style-only preset cannot be saved');
            return 'PASS: legacy presets preserve style by default and clear it only when enabled; style-only presets can be saved';
          };
          window.runStyleTests=async()=>{
            click('风格预设');await wait();
            const stars=()=>[...document.querySelectorAll('.preset-manager-rating-star')];
            const checkRating=score=>{
              check(stars().length===3,'Style rating must have three stars');
              check(document.querySelector('.preset-manager-rating').getAttribute('aria-label')==='画风拟合程度: '+score+'/3','Rating label is incorrect');
              check(stars().filter(star=>star.classList.contains('is-filled')).length===score,'Filled star count is incorrect');
              check(stars().filter(star=>star.getAttribute('aria-pressed')==='true').length===(score?1:0),'Selected score is inaccessible');
            };
            const rate=async score=>{flushSync(()=>stars()[score-1].click());await wait();};
            const moons=()=>[...document.querySelectorAll('.preset-manager-rating-moon')];
            const checkMoons=score=>{
              check(moons().length===3,'Style rating must have three moons');
              check(moons()[0].parentElement.getAttribute('aria-label')==='画风审美: '+score+'/3','Moon rating label is incorrect');
              check(moons().filter(moon=>moon.classList.contains('is-filled')).length===score,'Filled moon count is incorrect');
              check(moons().filter(moon=>moon.getAttribute('aria-pressed')==='true').length===(score?1:0),'Moon score is inaccessible');
            };
            const rateMoons=async score=>{flushSync(()=>moons()[score-1].click());await wait();};
            const suns=()=>[...document.querySelectorAll('.preset-manager-rating-sun')];
            const checkSuns=score=>{
              check(suns().length===3,'Style rating must have three suns');
              check(suns()[0].parentElement.getAttribute('aria-label')==='太阳评分: '+score+'/3','Sun rating label is incorrect');
              check(suns().filter(sun=>sun.classList.contains('is-filled')).length===score,'Filled sun count is incorrect');
              check(suns().filter(sun=>sun.getAttribute('aria-pressed')==='true').length===(score?1:0),'Sun score is inaccessible');
            };
            const rateSuns=async score=>{flushSync(()=>suns()[score-1].click());await wait();};
            checkRating(0);
            checkMoons(0);
            checkSuns(0);
            await new Promise(resolve=>setTimeout(resolve,300));
            const heading=document.querySelector('.preset-manager-detail-content > header h3').getBoundingClientRect();
            const rating=document.querySelector('.preset-manager-rating').getBoundingClientRect();
            check(Math.abs(rating.left-heading.left)<2&&rating.top>=heading.bottom&&rating.height<=22,'Compact rating must be below the style name');
            await rate(3);checkRating(3);
            check(settings.stylePromptPresets[0].rating===3,'Rating was not persisted');
            failNextSetting=true;await rate(2);checkRating(3);
            check(document.querySelector('[role="status"]').textContent.includes('Rating save failed'),'Failed rating save was not reported');
            await rateMoons(2);checkMoons(2);checkRating(3);
            check(settings.stylePromptPresets[0].aestheticRating===2,'Moon rating was not persisted');
            failNextSetting=true;await rateMoons(3);checkMoons(2);checkRating(3);
            await rateMoons(2);checkMoons(0);checkRating(3);
            await rateMoons(2);checkMoons(2);
            for(const score of [1,2,3]){await rateSuns(score);checkSuns(score);checkRating(3);checkMoons(2);}
            check(settings.stylePromptPresets[0].sunRating===3,'Sun rating was not persisted');
            const hover=button=>flushSync(()=>button.dispatchEvent(new MouseEvent('mouseover',{bubbles:true,relatedTarget:null})));
            const filledCount=buttons=>buttons().filter(button=>button.classList.contains('is-filled')).length;
            for(const [buttons,saved] of [[stars,3],[moons,2],[suns,3]]){
              hover(buttons()[0]);await wait();
              check(filledCount(buttons)===saved,'Hover changed the displayed rating');
              flushSync(()=>window.dispatchEvent(new Event('blur')));await wait();
              check(filledCount(buttons)===saved,'App blur changed the displayed rating');
              hover(buttons()[0]);await wait();
              flushSync(()=>window.dispatchEvent(new Event('focus')));await wait();
              check(filledCount(buttons)===saved,'App focus changed the displayed rating');
              hover(buttons()[0]);await wait();
              flushSync(()=>document.dispatchEvent(new Event('visibilitychange')));await wait();
              check(filledCount(buttons)===saved,'Visibility change changed the displayed rating');
              flushSync(()=>buttons()[0].dispatchEvent(new FocusEvent('focusin',{bubbles:true})));await wait();
              check(filledCount(buttons)===saved,'Button focus changed the displayed rating');
              flushSync(()=>buttons()[0].dispatchEvent(new MouseEvent('mousemove',{bubbles:true})));await wait();
              check(filledCount(buttons)===saved,'Mouse movement changed the displayed rating');
              flushSync(()=>window.dispatchEvent(new Event('blur')));await wait();
              check(!buttons().some(button=>button.hasAttribute('title')),'Rating tooltips returned');
            }
            check(settings.stylePromptPresets[0].rating===3&&settings.stylePromptPresets[0].aestheticRating===2&&settings.stylePromptPresets[0].sunRating===3,'Hover or focus events changed persisted scores');
            failNextSetting=true;await rateSuns(1);checkSuns(3);
            check(document.querySelector('[role="status"]').textContent.includes('Rating save failed'),'Failed sun save was not reported');
            await rateSuns(3);checkSuns(0);
            await rateSuns(2);checkSuns(2);
            await rate(3);checkRating(0);
            await rate(3);checkRating(3);
            const groupHeader=name=>[...document.querySelectorAll('.preset-manager-folder > header > button')].find(button=>button.querySelector('strong').textContent===name);
            const groupExpanded=name=>groupHeader(name).getAttribute('aria-expanded')==='true';
            check(groupExpanded('画师风格')&&!groupExpanded('默认分组')&&!groupExpanded('特殊词'),'First open expanded unrelated groups');
            flushSync(()=>groupHeader('画师风格').click());await wait();
            check(!groupExpanded('画师风格'),'Selected group cannot be collapsed');
            settings={...settings};await useAppStore.getState().refreshSettings();await wait();
            check(!groupExpanded('画师风格'),'Settings refresh reopened a manually collapsed group');
            window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));await wait();
            click('风格预设');await wait();
            checkRating(3);
            checkMoons(2);
            checkSuns(2);
            check(['默认分组','画师风格','特殊词'].every(name=>!groupExpanded(name)),'Reopening changed collapsed groups');
            setInput(document.querySelector('.positive-preset-toolbar input'),'highres');await wait();
            check(groupExpanded('特殊词')&&!groupExpanded('默认分组')&&!groupExpanded('画师风格'),'Search expanded groups without matches');
            flushSync(()=>groupHeader('特殊词').click());await wait();
            check(!groupExpanded('特殊词')&&!document.querySelector('.preset-manager-list-item'),'Search results cannot be collapsed');
            settings={...settings};await useAppStore.getState().refreshSettings();await wait();
            check(!groupExpanded('特殊词'),'Settings refresh reopened collapsed search results');
            flushSync(()=>groupHeader('特殊词').click());await wait();
            check(groupExpanded('特殊词')&&document.querySelectorAll('.preset-manager-list-item').length===1,'Collapsed search results cannot be reopened');
            flushSync(()=>groupHeader('特殊词').click());await wait();
            setInput(document.querySelector('.positive-preset-toolbar input'),'best');await wait();
            check(groupExpanded('特殊词'),'Changed search criteria must reveal matching groups');
            setInput(document.querySelector('.positive-preset-toolbar input'),'');await wait();
            check(['默认分组','画师风格','特殊词'].every(name=>!groupExpanded(name)),'Clearing search did not restore collapsed groups');
            flushSync(()=>groupHeader('特殊词').click());await wait();
            window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));await wait();
            click('风格预设');await wait();
            check(groupExpanded('特殊词')&&!groupExpanded('画师风格')&&!groupExpanded('默认分组'),'Reopening lost a manually expanded group');
            flushSync(()=>groupHeader('画师风格').click());await wait();
            const selectStyle=async name=>{flushSync(()=>[...document.querySelectorAll('.preset-manager-list-item')].find(item=>item.querySelector('strong').textContent===name).click());await wait();};
            await selectStyle('质量词');checkRating(0);
            checkMoons(0);
            checkSuns(0);
            await rate(3);checkRating(3);
            await rateMoons(3);checkMoons(3);
            await rateSuns(3);checkSuns(3);
            await selectStyle('柔和插画');checkRating(3);checkMoons(2);checkSuns(2);
            await rate(1);checkRating(1);
            await rate(1);checkRating(0);
            await rate(3);checkRating(3);
            check(settings.stylePromptPresets[1].rating===3&&settings.stylePromptPresets[1].aestheticRating===3&&settings.stylePromptPresets[1].sunRating===3,'Rating leaked between presets');
            check([...document.querySelectorAll('.preset-manager-tabs [role="tab"]')].map(tab=>tab.textContent.trim()).join('|')==='风格预设|提示词预设','Tab order incorrect');
            check(document.querySelector('[role="tab"]').getAttribute('aria-selected')==='true','Style entry opened wrong tab');
            check(document.querySelector('.positive-preset-images')&&!document.querySelector('.preset-manager-card-panel .positive-preset-prompt-preview'),'Reference card must be shown independently of style prompt');
            check(!document.querySelector('.positive-preset-detail [aria-label="正面提示词"]'),'Style details must not expose positive prompt');
            const before=useAppStore.getState().params;
            click('应用风格');await wait();
            check(useAppStore.getState().params.stylePrompt==='soft lighting, pastel colors','Style apply incorrect');
            check(settings.stylePromptPresets.find(preset=>preset.id==='style-1').prompt==='// style note\\n// another note\\nsoft lighting, pastel colors','Applying a style removed comments from the saved preset');
            check(useAppStore.getState().params.positivePrompt===before.positivePrompt&&useAppStore.getState().params.negativePrompt===before.negativePrompt,'Style apply modified other prompts');
            click('风格预设');await wait();click('手动新建');await wait();check(read('风格提示词')==='','New style should be blank');
            write('风格提示词','manual standalone style');click('保存');await wait();
            check(settings.stylePromptPresets[0].prompt==='manual standalone style','Style creation not saved in style storage');
            checkRating(0);
            checkMoons(0);
            check(settings.positivePromptPresets.length===2,'Style creation modified prompt presets');
            click('保存当前风格');await wait();check(read('风格提示词')==='soft lighting, pastel colors','Save current style did not capture main style');
            write('风格提示词','saved standalone style');click('保存');await wait();
            await rate(2);checkRating(2);
            await rateMoons(3);checkMoons(3);
            click('编辑');await wait();write('风格提示词','edited standalone style');click('保存');await wait();
            checkRating(2);checkMoons(3);
            check(settings.stylePromptPresets[0].prompt==='edited standalone style','Style edit lost prompt');
            click('创建分组');await wait();
            const createButton=[...document.querySelectorAll('.preset-manager-group-actions button')].find(button=>button.textContent.trim()==='创建分组');
            check(createButton.getAttribute('aria-pressed')==='true','Create group does not expose active state');
            check(getComputedStyle(createButton).backgroundColor!==getComputedStyle(document.querySelector('.preset-manager-group-actions button[aria-pressed="false"]')).backgroundColor,'Create group is not highlighted');
            setInput(document.querySelector('.preset-manager-group-editor input'),'新风格');click('保存');await wait();
            check([...document.querySelectorAll('.preset-manager-group-actions button')].find(button=>button.textContent.trim()==='创建分组').getAttribute('aria-pressed')==='false','Create group stays active after save');
            check(settings.stylePromptPresetGroups.includes('新风格'),'Group creation not saved');
            document.querySelector('.preset-manager-move button').click();await wait();
            flushSync(()=>[...document.querySelectorAll('.select-menu-option')].find(button=>button.textContent.trim()==='新风格').click());await wait();
            check(settings.stylePromptPresets[0].group==='新风格','Moving preset failed');
            click('管理分组');await wait();
            check([...document.querySelectorAll('.preset-manager-group-actions button')].find(button=>button.textContent.trim()==='管理分组').getAttribute('aria-pressed')==='true','Manage groups does not expose active state');
            const group=[...document.querySelectorAll('.preset-manager-folder')].find(folder=>folder.querySelector('strong').textContent==='新风格');
            flushSync(()=>[...group.querySelectorAll('button')].find(button=>button.textContent==='重命名').click());await wait();
            setInput(document.querySelector('.preset-manager-group-editor input'),'改名分组');click('保存');await wait();
            check(settings.stylePromptPresets[0].group==='改名分组'&&settings.stylePromptPresetGroups.includes('改名分组')&&!settings.stylePromptPresetGroups.includes('新风格'),'Renaming group lost membership');
            const renamed=[...document.querySelectorAll('.preset-manager-folder')].find(folder=>folder.querySelector('strong').textContent==='改名分组');
            flushSync(()=>[...renamed.querySelectorAll('button')].find(button=>button.textContent.trim()==='删除').click());await wait();
            document.querySelector('[data-result="confirm"]').click();await wait();
            check(settings.stylePromptPresets[0].group==='Default'&&!settings.stylePromptPresetGroups.includes('改名分组'),'Delete group must preserve presets in Default');
            checkRating(2);checkMoons(3);
            await new Promise(resolve=>setTimeout(resolve,150));
            click('添加图片');await wait();
            const styleId=settings.stylePromptPresets[0].id;
            check(settings.stylePromptPresets[0].previewImages.length===1&&imageCalls.at(-1)[1]===styleId,'Style images use wrong storage ID');
            check(![...document.querySelectorAll('button')].some(button=>button.textContent.trim()==='替换图片'),'Replace image button should be removed');
            check(![...document.querySelectorAll('button')].some(button=>button.textContent.trim()==='从历史记录选择'),'History picker button should be removed');
            click('添加图片');await wait();
            check(settings.stylePromptPresets[0].previewImages.length===2&&imageCalls.at(-1)[0]==='import'&&imageCalls.at(-1)[1]===styleId,'Adding multiple references failed');
            checkRating(2);checkMoons(3);
            check(!document.querySelector('.preset-manager-image-reveal, .positive-preset-image-remove'),'Old folder/delete image controls remain');
            openImageMenu();
            check([...document.querySelectorAll('.output-image-menu button')].map(button=>button.textContent).join('|')==='收藏到壁纸|在资源管理器中查看|复制|删除','Preset image actions are incorrect');
            const menu=document.querySelector('.output-image-menu'),bounds=menu.getBoundingClientRect();
            check(bounds.right<=innerWidth&&bounds.bottom<=innerHeight,'Preset image menu overflows the viewport');
            check(document.elementFromPoint(bounds.left+10,bounds.top+10)?.closest('.output-image-menu')===menu,'Image menu is hidden behind the preset manager');
            await imageAction('在资源管理器中查看');
            const referenceFile=settings.stylePromptPresets[0].previewImages[0].filePath;
            check(imageCalls.at(-1)[0]==='reveal'&&imageCalls.at(-1)[1]===referenceFile,'Explorer did not select the clicked reference file');
            openImageMenu();await imageAction('复制');check(imageCalls.at(-1)[0]==='copy'&&imageCalls.at(-1)[1]===referenceFile,'Reference copy targets the wrong image');
            openImageMenu();await imageAction('收藏到壁纸');check(imageCalls.at(-1)[0]==='favorite'&&imageCalls.at(-1)[1]===referenceFile,'Reference favorite targets the wrong image');
            openImageMenu();document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));await wait();
            check(!document.querySelector('.output-image-menu')&&document.querySelector('.positive-preset-modal'),'Escape closed the manager instead of just the image menu');
            document.querySelector('.positive-preset-large-preview').click();await wait();check(imageCalls.at(-1)[0]==='preview','Reference preview no longer opens');
            flushSync(()=>[...document.querySelectorAll('[role="tab"]')].find(tab=>tab.textContent.trim()==='提示词预设').click());await wait();
            check(document.querySelectorAll('.preset-manager-card-switch [role="tab"]').length===2,'Style gallery tab leaked into prompt preset cards');
            click('提示词');await wait();check(document.querySelector('.positive-preset-detail [aria-label="正面提示词"]'),'Prompt tab lost positive prompt');
            check(!document.querySelector('.preset-manager-rating')&&settings.positivePromptPresets.every(preset=>!('rating' in preset)),'Style rating leaked into prompt presets');
            click('风格预设');await wait();check(document.querySelector('.positive-preset-detail h3').textContent===settings.stylePromptPresets[0].name,'Tab switch lost selection');
            checkRating(2);checkMoons(3);
            const apply=document.querySelector('.preset-manager-apply-bar').getBoundingClientRect(),modal=document.querySelector('.positive-preset-modal').getBoundingClientRect();
            check(apply.bottom<=modal.bottom,'Apply button is outside dialog viewport');
            click('风格提示词');await wait();
            check(getComputedStyle(document.querySelector('.positive-preset-prompt-preview .cm-content')).caretColor==='rgba(0, 0, 0, 0)','Read-only prompts expose caret');
            click('参考查看图');await wait();
            click('管理分组');await wait();
            return 'PASS: hover, mouse movement, focus and visibility changes preserve displayed and saved ratings; three stars, moons and suns persist independently, clear, isolate presets, survive reopen, and report save failures; group state and CRUD; style apply; reference images; prompt tab isolation';
          };
          window.runRatingFilterTests=async()=>{
            // Isolate the rating matrix from source folders intentionally collapsed by earlier move tests.
            flushSync(()=>usePresetManagerNavigation.getState().setExpandedGroups(settings.stylePromptPresetGroups));
            const choose=async(selector,value,expectedOptions)=>{
              const trigger=document.querySelector(selector);
              check(trigger,'Missing rating filter: '+selector);
              flushSync(()=>trigger.click());await wait();
              const menu=document.getElementById(trigger.getAttribute('aria-controls'));
              const options=[...menu.querySelectorAll('[role="option"]')];
              check(options.map(option=>option.textContent.trim()).join('|')===expectedOptions.join('|'),'Incorrect rating filter options');
              flushSync(()=>options.find(option=>option.textContent.trim()===value).click());await wait();
            };
            const compare=value=>choose('.preset-manager-rating-comparison',value,['=','≥','≤']);
            const score=value=>choose('.preset-manager-rating-value',value,['3','2','1','0']);
            const compareMoons=value=>choose('.preset-manager-aesthetic-comparison',value,['=','≥','≤']);
            const moonScore=value=>choose('.preset-manager-aesthetic-value',value,['3','2','1','0']);
            const compareSuns=value=>choose('.preset-manager-sun-comparison',value,['=','≥','≤']);
            const sunScore=value=>choose('.preset-manager-sun-value',value,['3','2','1','0']);
            const names=()=>[...document.querySelectorAll('.preset-manager-list-item .positive-preset-list-copy strong')].map(item=>item.textContent).sort();
            const expectedNames=presets=>presets.map(preset=>preset.name).sort();
            const expectResults=presets=>{
              check(JSON.stringify(names())===JSON.stringify(expectedNames(presets)),'Rating filter returned incorrect presets: '+JSON.stringify(names())+'; expected='+JSON.stringify(expectedNames(presets))+'; criteria='+JSON.stringify(usePresetManagerNavigation.getState().styleFilters));
              for(const folder of document.querySelectorAll('.preset-manager-folder')){
                const label=folder.querySelector('header strong').textContent;
                const group=label==='默认分组'?'Default':label;
                check(Number(folder.querySelector('header small').textContent)===presets.filter(preset=>(preset.group||'Default')===group).length,'Filtered group count is incorrect: '+group);
              }
            };
            const zero=settings.stylePromptPresets.find(preset=>preset.rating===0);
            settings={...settings,stylePromptPresets:settings.stylePromptPresets.map(preset=>preset.id===zero.id?{...preset,rating:undefined}:preset)};
            await useAppStore.getState().refreshSettings();await wait();
            check(document.querySelectorAll('.preset-manager-rating-filter > .select-menu-trigger').length===6,'Three dimensions require six dropdowns');
            for(const dimension of ['rating','aesthetic','sun']){
              check(document.querySelector('.preset-manager-'+dimension+'-comparison .select-menu-value').textContent==='≥'&&document.querySelector('.preset-manager-'+dimension+'-value .select-menu-value').textContent==='0','Rating filters must default to ≥ 0');
            }
            const matches=(rating,operator,value)=>operator==='='?rating===Number(value):operator==='≥'?rating>=Number(value):rating<=Number(value);
            for(const operator of ['=','≥','≤']){
              await compare(operator);
              for(const value of ['3','2','1','0']){
                await score(value);
                for(const moonOperator of ['=','≥','≤']){
                  await compareMoons(moonOperator);
                  for(const moonValue of ['3','2','1','0']){
                    await moonScore(moonValue);
                    expectResults(settings.stylePromptPresets.filter(preset=>matches(preset.rating??0,operator,value)&&matches(preset.aestheticRating??0,moonOperator,moonValue)));
                  }
                }
              }
            }
            await compare('≥');await score('0');await compareMoons('≥');await moonScore('0');
            // Cover every sun operator/value, alone and combined with star and moon criteria.
            for(const operator of ['=','≥','≤']){
              await compareSuns(operator);
              for(const value of ['3','2','1','0']){
                await sunScore(value);
                expectResults(settings.stylePromptPresets.filter(preset=>matches(preset.sunRating??0,operator,value)));
                await score('3');await moonScore('3');
                expectResults(settings.stylePromptPresets.filter(preset=>preset.rating===3&&preset.aestheticRating===3&&matches(preset.sunRating??0,operator,value)));
                await score('0');await moonScore('0');
              }
            }
            await compareSuns('≥');await sunScore('0');
            await compare('≥');await score('3');await compareMoons('≥');await moonScore('3');
            const matchingGroup=()=>[...document.querySelectorAll('.preset-manager-folder > header > button')].find(button=>button.querySelector('strong').textContent==='特殊词');
            flushSync(()=>matchingGroup().click());await wait();
            check(matchingGroup().getAttribute('aria-expanded')==='false'&&names().length===0,'Rating-filtered group cannot be collapsed');
            settings={...settings};await useAppStore.getState().refreshSettings();await wait();
            check(matchingGroup().getAttribute('aria-expanded')==='false','Settings refresh reopened a collapsed rating-filtered group');
            flushSync(()=>matchingGroup().click());await wait();
            expectResults(settings.stylePromptPresets.filter(preset=>preset.id==='style-2'));
            flushSync(()=>matchingGroup().click());await wait();
            await moonScore('2');
            check(matchingGroup().getAttribute('aria-expanded')==='true','Changed moon criteria did not reveal matching groups');
            flushSync(()=>matchingGroup().click());await wait();
            await score('2');
            check(matchingGroup().getAttribute('aria-expanded')==='true','Changed star criteria did not reveal matching groups');
            flushSync(()=>matchingGroup().click());await wait();
            await sunScore('2');
            check(matchingGroup().getAttribute('aria-expanded')==='true','Changed sun criteria did not reveal matching groups');
            await sunScore('3');
            await score('3');await moonScore('3');
            const search=document.querySelector('.positive-preset-toolbar input');
            setInput(search,'highres');await wait();
            expectResults(settings.stylePromptPresets.filter(preset=>preset.id==='style-2'));
            setInput(search,'soft');await wait();expectResults([]);
            setInput(search,'');await wait();
            flushSync(()=>document.querySelector('.preset-manager-list-item').click());await wait();
            flushSync(()=>document.querySelectorAll('.preset-manager-rating-star')[1].click());await wait();expectResults([]);
            flushSync(()=>document.querySelectorAll('.preset-manager-rating-star')[2].click());await wait();
            expectResults(settings.stylePromptPresets.filter(preset=>preset.id==='style-2'));
            flushSync(()=>document.querySelectorAll('.preset-manager-rating-moon')[1].click());await wait();expectResults([]);
            flushSync(()=>document.querySelectorAll('.preset-manager-rating-moon')[2].click());await wait();
            expectResults(settings.stylePromptPresets.filter(preset=>preset.id==='style-2'));
            flushSync(()=>document.querySelectorAll('.preset-manager-rating-sun')[1].click());await wait();expectResults([]);
            flushSync(()=>document.querySelectorAll('.preset-manager-rating-sun')[2].click());await wait();
            expectResults(settings.stylePromptPresets.filter(preset=>preset.id==='style-2'));
            flushSync(()=>[...document.querySelectorAll('[role="tab"]')].find(tab=>tab.textContent.trim()==='提示词预设').click());await wait();
            check(!document.querySelector('.preset-manager-rating-filter'),'Prompt presets expose style rating filters');
            check(JSON.stringify(names())===JSON.stringify(expectedNames(settings.positivePromptPresets)),'Style filter affected prompt presets');
            click('风格预设');await wait();
            expectResults(settings.stylePromptPresets.filter(preset=>preset.id==='style-2'));
            window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));await wait();
            click('风格预设');await wait();
            expectResults(settings.stylePromptPresets.filter(preset=>preset.id==='style-2'));
            await compare('≥');await score('0');await compareMoons('≥');await moonScore('0');await compareSuns('≥');await sunScore('0');
            flushSync(()=>[...document.querySelectorAll('.preset-manager-list-item')].find(item=>item.querySelector('strong').textContent===settings.stylePromptPresets[0].name).click());await wait();
            const filter=document.querySelector('.preset-manager-rating-filter').getBoundingClientRect();
            const searchBox=document.querySelector('.positive-preset-toolbar > label').getBoundingClientRect();
            check(filter.right<searchBox.left&&Math.abs(filter.top-searchBox.top)<2,'Rating filters must be directly left of search');
            for(const item of document.querySelectorAll('.preset-manager-list-item')){
              const preset=settings.stylePromptPresets.find(preset=>preset.name===item.querySelector('strong').textContent);
              check(item.querySelector('.preset-manager-list-rating').textContent===(preset.rating??0)+'|'+(preset.aestheticRating??0)+'|'+(preset.sunRating??0),'List must display stars|moons|suns');
            }
            return 'PASS: 144 star/moon conditions plus all 12 sun conditions alone and combined; filtered groups collapse/reopen and survive refresh; changed sun criteria reveal matches; default ≥ 0, three scores, combined search, immediate rating changes, prompt isolation and reopen';
          };
          window.runStyleCleanup=async()=>{
            const id=settings.stylePromptPresets[0].id,count=settings.stylePromptPresets.length;
            openImageMenu();await imageAction('删除');
            check(document.querySelector('.app-confirm-backdrop:not(.is-leaving)')&&settings.stylePromptPresets[0].previewImages.length===2,'Image was removed before confirmation');
            document.querySelector('.app-confirm-backdrop:not(.is-leaving) [data-result="cancel"]').click();await wait();
            check(settings.stylePromptPresets[0].previewImages.length===2&&!imageCalls.some(call=>call[0]==='remove'),'Cancelling image deletion removed a reference');
            openImageMenu();await imageAction('删除');document.querySelector('.app-confirm-backdrop:not(.is-leaving) [data-result="confirm"]').click();await wait();
            check(settings.stylePromptPresets[0].previewImages.length===1,'Reference removal failed');
            click('删除');await wait();document.querySelector('.app-confirm-backdrop:not(.is-leaving) [data-result="confirm"]').click();await wait();
            check(settings.stylePromptPresets.length===count-1&&imageCalls.some(call=>call[0]==='removeAll'&&call[1]===id),'Style deletion uses wrong storage');
            check(settings.positivePromptPresets.length===2,'Style deletion modified prompt presets');
            return 'PASS: reference removal and style deletion preserve prompt presets';
          };
          window.runPresetDragTests=async()=>{
            flushSync(()=>window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})));await wait();
            const makePreset=(id,group)=>({id,name:id,prompt:'prompt '+id,group,createdAt:'2026-10-23T00:00:00Z',previewImages:[]});
            settings={...settings,stylePromptPresetGroups:['Default','Other'],stylePromptPresets:[makePreset('s-a','Default'),makePreset('s-b','Default'),makePreset('s-c','Default'),makePreset('other','Other')],positivePromptPresets:[makePreset('p-a'),makePreset('hidden'),makePreset('p-b'),makePreset('p-c')]};
            flushSync(()=>{resetNavigation();useAppStore.setState({settings});});await wait();
            click('提示词预设');await wait();
            const tab=async text=>{flushSync(()=>[...document.querySelectorAll('.preset-manager-tabs [role="tab"]')].find(button=>button.textContent===text).click());await wait();};
            const item=id=>document.querySelector('[data-preset-drag-id="'+id+'"]');
            const order=key=>settings[key].map(preset=>preset.id).join(',');
            const point=(node,edge='after')=>{const rect=node.getBoundingClientRect();return {x:rect.left+rect.width/2,y:edge==='before'?rect.top+5:rect.bottom-5};};
            const pointer=(node,type,p,extra={})=>flushSync(()=>node.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerId:1,isPrimary:true,pointerType:'mouse',button:0,clientX:p.x,clientY:p.y,...extra})));
            const begin=id=>{const node=item(id),p=point(node);pointer(node,'pointerdown',p);return p;};
            const move=p=>pointer(window,'pointermove',p);
            const finish=p=>pointer(window,'pointerup',p);
            const drag=async(id,target,edge='after')=>{begin(id);const p=point(item(target),edge);move(p);check(document.querySelector('.preset-manager-drag-preview'),'Missing drag preview');check(item(target).classList.contains('preset-drop-'+edge),'Missing insertion marker');finish(p);await wait();};
            const search=()=>document.querySelector('.positive-preset-toolbar input');
            setInput(search(),'');await wait();
            const selected=document.querySelector('.preset-manager-list-item.active').dataset.presetDragId;
            await drag('p-a','p-c');
            check(order('positivePromptPresets')==='hidden,p-b,p-c,p-a','Prompt drag did not persist order');
            check(document.querySelector('.preset-manager-list-item.active').dataset.presetDragId===selected,'Drag changed selection');
            check(!document.querySelector('.preset-manager-drag-preview'),'Preview survived drop');
            // Native pointer clicks after dragging must not select the drop target.
            flushSync(()=>item('p-c').dispatchEvent(new MouseEvent('click',{bubbles:true,detail:1})));
            check(document.querySelector('.preset-manager-list-item.active').dataset.presetDragId===selected,'Drop click selected another preset');
            await drag('p-a','p-b','before');
            check(order('positivePromptPresets')==='hidden,p-a,p-b,p-c','Upward prompt drag failed');
            setInput(search(),'p-');await wait();await drag('p-c','p-a','before');
            check(order('positivePromptPresets')==='hidden,p-c,p-a,p-b','Filtered drag lost hidden presets');
            setInput(search(),'');await wait();
            const before=order('positivePromptPresets');
            let p=begin('p-c');move({x:p.x+3,y:p.y+2});finish(p);await wait();
            check(order('positivePromptPresets')===before&&!document.querySelector('.preset-manager-drag-preview'),'Small movement reordered presets');
            begin('p-c');p=point(item('p-b'));move(p);
            check(document.querySelector('.preset-manager-drag-preview'),'Escape test did not start dragging');
            flushSync(()=>window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true})));finish(p);await wait();
            check(document.querySelector('.preset-manager-modal'),'Escape closed the manager during drag');
            check(!document.querySelector('.preset-manager-drag-preview'),'Escape left the drag preview');
            check(order('positivePromptPresets')===before,'Escape committed the drag');
            begin('p-c');move(p);finish({x:innerWidth-1,y:innerHeight-1});await wait();
            check(order('positivePromptPresets')===before,'Dropping outside reordered presets');
            for(const type of ['pointercancel','blur']){
              begin('p-c');move(p);flushSync(()=>window.dispatchEvent(type==='blur'?new Event(type):new PointerEvent(type,{pointerId:1})));finish(p);await wait();
              check(order('positivePromptPresets')===before&&!document.querySelector('.preset-manager-drag-preview'),type+' failed to cancel drag');
            }
            failNextSetting=true;await drag('p-c','p-b');
            check(order('positivePromptPresets')===before&&document.querySelector('[role="status"]').textContent.includes('Rating save failed'),'Failed save changed order or hid the error');
            check(!item('p-c').disabled,'Failed save left presets disabled');
            await tab('风格预设');
            const expand=name=>{const node=[...document.querySelectorAll('.preset-manager-folder > header > button')].find(button=>button.querySelector('strong').textContent===name);if(node.getAttribute('aria-expanded')!=='true')flushSync(()=>node.click());};
            expand('默认分组');expand('Other');await wait();
            await drag('s-a','s-c');
            check(order('stylePromptPresets')==='s-b,s-c,s-a,other','Style drag did not persist within the group');
            check(settings.stylePromptPresets.every(preset=>preset.prompt==='prompt '+preset.id),'Style reorder changed prompt content');
            begin('s-a');p=point(item('other'));move(p);finish(p);await wait();
            check(order('stylePromptPresets')==='s-b,s-c,s-a,other'&&settings.stylePromptPresets.find(preset=>preset.id==='s-a').group==='Default','Drag changed group membership');
            await drag('s-a','s-b','before');
            check(order('stylePromptPresets')==='s-a,s-b,s-c,other','Upward style drag failed');
            // A new opening reads the persisted order.
            window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));await wait();click('风格预设');await wait();
            check([...document.querySelectorAll('[data-preset-drag-group="Default"]')].map(node=>node.dataset.presetDragId).join(',')==='s-a,s-b,s-c','Reopening lost style order');
            await tab('提示词预设');
            check([...document.querySelectorAll('[data-preset-drag-id]')].map(node=>node.dataset.presetDragId).join(',')===before,'Switching tabs lost prompt order');
            settings={...settings,positivePromptPresets:Array.from({length:60},(_,i)=>makePreset('long-'+i))};
            flushSync(()=>useAppStore.setState({settings}));await wait();
            const list=document.querySelector('.positive-preset-list');list.scrollTop=0;begin('long-0');
            const bounds=list.getBoundingClientRect();move({x:bounds.left+30,y:bounds.bottom-8});
            await new Promise(resolve=>setTimeout(resolve,180));
            check(list.scrollTop>0,'Dragging at the bottom did not auto-scroll');
            flushSync(()=>window.dispatchEvent(new Event('blur')));
            return 'PASS: prompt/style drag in both directions, filtered order, persistence, selection, threshold, Escape, outside drop, blur/cancel, failed saves and auto-scroll';
          };
          window.runGroupDragTests=async()=>{
            flushSync(()=>document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true})));await wait();
            const makePreset=(id,group)=>({id,name:id,prompt:id,group,createdAt:'2026-10-23T00:00:00Z',previewImages:[]});
            const members=[makePreset('default-item','Default'),makePreset('custom-a','Custom'),makePreset('custom-b','Custom'),makePreset('other-item','Other')];
            settings={...settings,stylePromptPresetGroups:['Default','Custom','Empty','Other'],stylePromptPresets:members};
            flushSync(()=>{resetNavigation();useAppStore.setState({settings});});await wait();click('风格预设');await wait();
            const folders=()=>[...document.querySelectorAll('.preset-manager-folder')];
            const folder=id=>folders().find(node=>node.dataset.presetDragId===id);
            const header=id=>folder(id).querySelector('header > button');
            const order=()=>settings.stylePromptPresetGroups.join('|');
            const domOrder=()=>folders().map(node=>node.dataset.presetDragId).join('|');
            const point=(node,edge='after')=>{const r=node.getBoundingClientRect();return {x:Math.round(r.left+r.width/2),y:Math.round(edge==='before'?r.top+5:r.bottom-5)};};
            const pointer=(node,type,p)=>flushSync(()=>node.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerId:1,isPrimary:true,pointerType:'mouse',button:0,clientX:p.x,clientY:p.y})));
            const begin=id=>pointer(header(id),'pointerdown',point(header(id)));
            const move=p=>pointer(window,'pointermove',p);
            const finish=p=>pointer(window,'pointerup',p);
            const clean=()=>check(!document.querySelector('.preset-manager-group-drag-preview,.preset-manager-folder.is-dragging,.preset-group-drop-before,.preset-group-drop-after'),'Group feedback survived release');
            const drag=async(id,target,edge='after')=>{
              begin(id);const p=point(folder(target),edge);move(p);
              const preview=document.querySelector('.preset-manager-group-drag-preview');
              check(preview&&getComputedStyle(preview).opacity==='0.8'&&getComputedStyle(folder(id)).opacity==='0.4','Missing group preview or faded source');
              check(folder(target).classList.contains('preset-group-drop-'+edge),'Missing group insertion marker');
              check(!document.querySelector('.preset-manager-list-item.is-dragging'),'Group drag started a preset drag');
              finish(p);await wait();clean();check(domOrder()===order(),'Saved group order differs from UI');
            };
            for(const node of folders()){const button=node.querySelector('header > button');if(button.getAttribute('aria-expanded')==='true')flushSync(()=>button.click());}
            await wait();
            const selected=document.querySelector('.preset-manager-detail-content > header h3').textContent;
            await drag('Default','Other');check(order()==='Custom|Empty|Other|Default','Default group remained pinned');
            flushSync(()=>header('Other').dispatchEvent(new MouseEvent('click',{bubbles:true,detail:1})));
            check(header('Other').getAttribute('aria-expanded')==='false','Drop click toggled the target group');
            await drag('Default','Custom','before');check(order()==='Default|Custom|Empty|Other','Upward group move failed');
            flushSync(()=>header('Custom').click());flushSync(()=>header('Other').click());await wait();
            await drag('Custom','Other');check(order()==='Default|Empty|Other|Custom','Expanded group did not move as a whole');
            check(header('Custom').getAttribute('aria-expanded')==='true'&&folder('Custom').querySelectorAll('.preset-manager-list-item').length===2,'Group expansion or children were lost');
            check(JSON.stringify(settings.stylePromptPresets)===JSON.stringify(members),'Group reorder changed preset contents or membership');
            const search=document.querySelector('.positive-preset-toolbar input');setInput(search,'custom');await wait();
            await drag('Empty','Custom');check(order()==='Default|Other|Custom|Empty','Filtered group reorder failed');
            setInput(search,'');await wait();const before=order();
            for(const cancel of ['Escape','blur','pointercancel','outside']){
              begin('Empty');const p=point(folder('Default'),'before');move(p);
              if(cancel==='Escape')flushSync(()=>document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true})));
              else if(cancel==='outside')finish({x:innerWidth-1,y:innerHeight-1});
              else flushSync(()=>window.dispatchEvent(cancel==='blur'?new Event('blur'):new PointerEvent('pointercancel',{pointerId:1})));
              await wait();clean();check(order()===before&&document.querySelector('.preset-manager-modal'),cancel+' did not cancel the group drag');
            }
            failNextSetting=true;await drag('Empty','Default','before');
            check(order()===before&&!header('Empty').disabled&&document.querySelector('[role="status"]').textContent.includes('Rating save failed'),'Failed group save changed order or left controls disabled');
            document.querySelector('.positive-preset-modal-header > button').click();await wait();click('风格预设');await wait();
            check(domOrder()===before,'Reopening reset group order');
            check(document.querySelector('.preset-manager-detail-content > header h3').textContent===selected,'Group drag changed selected preset');
            settings={...settings,stylePromptPresetGroups:['Default',...Array.from({length:35},(_,i)=>'Group '+i)]};
            flushSync(()=>useAppStore.setState({settings}));await wait();
            const list=document.querySelector('.positive-preset-list');list.scrollTop=0;begin('Default');const r=list.getBoundingClientRect();move({x:Math.round(r.left+40),y:Math.round(r.bottom-8)});
            await new Promise(resolve=>setTimeout(resolve,180));check(list.scrollTop>0,'Group drag did not auto-scroll');
            flushSync(()=>window.dispatchEvent(new Event('blur')));await wait();clean();
            settings={...settings,stylePromptPresetGroups:['Default','Custom','Empty','Other']};flushSync(()=>useAppStore.setState({settings}));await wait();list.scrollTop=0;
            for(const node of folders()){const button=node.querySelector('header > button');if(button.getAttribute('aria-expanded')==='true')flushSync(()=>button.click());}await wait();
            window.checkNativeGroupFeedback=()=>{
              check(document.querySelector('.preset-manager-group-drag-preview')&&getComputedStyle(folder('Default')).opacity==='0.4','Native group feedback missing');
              check(folder('Other').classList.contains('preset-group-drop-after'),'Native group drop marker missing');
            };
            window.checkNativeGroupDrop=()=>{
              clean();check(order()==='Custom|Empty|Other|Default'&&domOrder()===order(),'Native group reorder failed');
              check(folders().every(node=>node.querySelector('header > button').getAttribute('aria-expanded')==='false'),'Native group drop toggled expansion');
              return 'PASS: native group drag preview, opacity, saved order and click suppression';
            };
            window.nativeGroupPoints={from:point(header('Default')),to:point(folder('Other'))};
            return 'PASS: group moves in both directions, default and empty groups, expanded children, filtering, persistence, cancellation, failed saves and auto-scroll';
          };
          window.prepareNativePresetDrag=async()=>{
            settings={...settings,positivePromptPresets:['native-a','native-b','native-c'].map(id=>({id,name:id,prompt:id,createdAt:'2026-10-23T00:00:00Z',previewImages:[]}))};
            flushSync(()=>{resetNavigation();useAppStore.setState({settings});});await wait();
            document.querySelector('.positive-preset-list').scrollTop=0;
            const point=(id,after)=>{const r=document.querySelector('[data-preset-drag-id="'+id+'"]').getBoundingClientRect();return {x:Math.round(r.left+r.width/2),y:Math.round(after?r.bottom-5:r.top+10)};};
            window.checkNativePresetDrag=()=>{
              check(settings.positivePromptPresets.map(preset=>preset.id).join(',')==='native-b,native-c,native-a','Native mouse drag did not persist order');
              check(document.querySelector('.preset-manager-list-item.active').dataset.presetDragId==='native-a','Native drop click changed selection');
              check(!document.querySelector('.preset-manager-drag-preview'),'Native mouse release left a preview');
              return 'PASS: native Chromium mouse input reorders presets and suppresses the drop click';
            };
            return {from:point('native-a'),to:point('native-c',true)};
          };
          window.runSelectionRevealTests=async()=>{
            const makePreset=(id,name,group)=>({id,name,prompt:name,group,createdAt:'2026-10-19T00:00:00Z',previewImages:[],rating:0,aestheticRating:0,ratingVersion:2});
            settings={...settings,stylePromptPresetGroups:['Default','画风Nsfw','画风sfw'],stylePromptPresets:[
              ...Array.from({length:40},(_,index)=>makePreset('nsfw-'+index,'Other artist '+index,'画风Nsfw')),
              ...Array.from({length:90},(_,index)=>makePreset('sfw-'+index,index===75?'artist:j.k.':index===76?'artist:j.k.next':'SFW artist '+index,'画风sfw'))
            ],positivePromptPresets:Array.from({length:80},(_,index)=>makePreset('prompt-'+index,index===70?'Search prompt target':'Prompt '+index))};
            flushSync(()=>{resetNavigation();useAppStore.setState({settings});});await wait();
            const search=()=>document.querySelector('.positive-preset-toolbar input');
            const groupHeader=name=>[...document.querySelectorAll('.preset-manager-folder > header > button')].find(button=>button.querySelector('strong').textContent===name);
            const groupExpanded=name=>groupHeader(name).getAttribute('aria-expanded')==='true';
            const select=async name=>{const item=[...document.querySelectorAll('.preset-manager-list-item')].find(item=>item.querySelector('strong').textContent===name);check(item,'Missing search result: '+name);flushSync(()=>item.click());await wait();};
            const checkVisible=name=>{
              const list=document.querySelector('.positive-preset-list');
              const item=list.querySelector('.preset-manager-list-item.active');
              check(item&&item.querySelector('strong').textContent===name,'Selected search result is missing after restoring the full list');
              const outer=list.getBoundingClientRect(),inner=item.getBoundingClientRect();
              check(inner.top>=outer.top-1&&inner.bottom<=outer.bottom+1,'Selected search result is outside the list viewport: '+name+'; scroll='+list.scrollTop+'; item='+JSON.stringify({top:inner.top,bottom:inner.bottom})+'; viewport='+JSON.stringify({top:outer.top,bottom:outer.bottom})+'; navigation='+JSON.stringify(usePresetManagerNavigation.getState().tabs.style));
              check(list.scrollTop>0,'Long preset list did not scroll to the selected result');
              check(search().value==='','Search was not cleared');
            };
            check(!groupExpanded('画风sfw'),'Target group must start collapsed');
            setInput(search(),'artist:j.k.');await wait();await select('artist:j.k.');
            search().focus();setInput(search(),'');await wait();
            check(groupExpanded('画风sfw'),'Clearing search did not expand the selected result group');
            checkVisible('artist:j.k.');
            check(document.activeElement===search(),'Revealing a result stole focus from search');
            flushSync(()=>groupHeader('画风sfw').click());await wait();
            setInput(search(),'artist:j.k.');await wait();await select('artist:j.k.next');
            window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));await wait();
            click('风格预设');await wait();
            check(groupExpanded('画风sfw'),'Reopening did not expand the selected search result group');
            checkVisible('artist:j.k.next');
            setInput(search(),'artist:j.k.');await wait();await select('artist:j.k.');
            flushSync(()=>document.querySelector('.preset-manager-list-item.active').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true,cancelable:true})));await wait();
            check(document.querySelector('.preset-manager-list-item.active strong').textContent==='artist:j.k.next','Keyboard navigation did not select the next search result');
            flushSync(()=>document.querySelector('.positive-preset-toolbar > label > button').click());await wait();
            checkVisible('artist:j.k.next');
            setInput(search(),'artist:j.k.next');await wait();await select('artist:j.k.next');
            setInput(search(),'');await wait();checkVisible('artist:j.k.next');
            flushSync(()=>[...document.querySelectorAll('.preset-manager-tabs [role="tab"]')].find(tab=>tab.textContent.trim()==='提示词预设').click());await wait();
            setInput(search(),'Search prompt target');await wait();await select('Search prompt target');
            setInput(search(),'');await wait();checkVisible('Search prompt target');
            return 'PASS: clearing search and reopening reveal the selected preset in its group and scroll it into view; keyboard and same-item selection, search focus and long prompt lists';
          };
        `;
      } }],
      build: { write: false, lib: { entry, formats: ['iife'], name: 'PresetStyleTest' }, minify: false },
    });
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nai-preset-style-ui-'));
    const html = path.join(dir, 'test.html');
    fs.writeFileSync(html, '<!doctype html><html lang="zh-CN" class="theme-mist"><meta charset="utf-8"><div id="root"></div><script>' + (Array.isArray(result) ? result[0] : result).output[0].code + '</script></html>');
    try {
      const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE;
      const run = require('node:child_process').spawnSync(require('electron'), [__filename, html, dir, ...process.argv.slice(2)], { stdio: 'inherit', env });
      process.exitCode = run.status ?? 1;
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  })().catch(error => { console.error(error); process.exitCode = 1; });
} else {
  const { app, BrowserWindow } = require('electron');
  app.setPath('userData', process.argv[3]);
  app.whenReady().then(async () => {
    const win = new BrowserWindow({ show: false, width: 1385, height: 900, webPreferences: { sandbox: true, backgroundThrottling: false, offscreen: true } });
    const timeout = setTimeout(() => app.exit(1), 60000);
    let code = 0;
    try {
      await win.loadFile(process.argv[2]);
      await win.webContents.insertCSS(fs.readFileSync(path.join(__dirname, '../src/styles/styles.css'), 'utf8'));
      if (process.argv.includes('--menu-only')) {
        console.log(await win.webContents.executeJavaScript('window.runCopyTests()'));
        return;
      }
      if (process.argv.includes('--drag-only')) {
        console.log(await win.webContents.executeJavaScript('window.runPresetDragTests()'));
        const {from,to}=await win.webContents.executeJavaScript('window.prepareNativePresetDrag()');
        win.webContents.sendInputEvent({type:'mouseMove',...from});
        win.webContents.sendInputEvent({type:'mouseDown',button:'left',clickCount:1,...from});
        win.webContents.sendInputEvent({type:'mouseMove',...to});
        await new Promise(resolve=>setTimeout(resolve,100));
        await win.webContents.executeJavaScript(`{
          const preview=document.querySelector('.preset-manager-drag-preview'),backdrop=document.querySelector('.positive-preset-backdrop');
          if(!preview||Number(getComputedStyle(preview).zIndex)<Number(getComputedStyle(backdrop).zIndex)
            ||!(backdrop.compareDocumentPosition(preview)&Node.DOCUMENT_POSITION_FOLLOWING))throw new Error('Drag preview is behind the preset manager');
        }`);
        const screenshot=path.join(__dirname,'../.tmp/prompt-preset-style/drag.png');
        fs.mkdirSync(path.dirname(screenshot),{recursive:true});
        fs.writeFileSync(screenshot,(await win.webContents.capturePage()).toPNG());
        win.webContents.sendInputEvent({type:'mouseUp',button:'left',clickCount:1,...to});
        await new Promise(resolve=>setTimeout(resolve,100));
        console.log(await win.webContents.executeJavaScript('window.checkNativePresetDrag()'));
        console.log(await win.webContents.executeJavaScript('window.runGroupDragTests().catch(error=>{throw new Error(error.stack);})'));
        const groupPoints=await win.webContents.executeJavaScript('window.nativeGroupPoints');
        win.webContents.sendInputEvent({type:'mouseMove',...groupPoints.from});
        win.webContents.sendInputEvent({type:'mouseDown',button:'left',clickCount:1,...groupPoints.from});
        win.webContents.sendInputEvent({type:'mouseMove',...groupPoints.to});
        await new Promise(resolve=>setTimeout(resolve,100));
        await win.webContents.executeJavaScript('window.checkNativeGroupFeedback()');
        fs.writeFileSync(path.join(__dirname,'../.tmp/prompt-preset-style/group-drag.png'),(await win.webContents.capturePage()).toPNG());
        win.webContents.sendInputEvent({type:'mouseUp',button:'left',clickCount:1,...groupPoints.to});
        await new Promise(resolve=>setTimeout(resolve,100));
        console.log(await win.webContents.executeJavaScript('window.checkNativeGroupDrop()'));
        return;
      }
      console.log(await win.webContents.executeJavaScript('window.runTests()'));
      await new Promise(resolve => setTimeout(resolve, 300));
      const screenshot = path.join(__dirname, '../.tmp/prompt-preset-style/ui.png');
      fs.mkdirSync(path.dirname(screenshot), { recursive: true });
      fs.writeFileSync(screenshot, (await win.webContents.capturePage()).toPNG());
      await win.webContents.executeJavaScript(`document.querySelector('.preset-manager-card-switch [id$="-prompt"]').click()`);
      await new Promise(resolve => setTimeout(resolve, 100));
      fs.writeFileSync(path.join(path.dirname(screenshot), 'prompt-card.png'), (await win.webContents.capturePage()).toPNG());
      console.log(await win.webContents.executeJavaScript('window.runLegacyTest()'));
      await win.webContents.executeJavaScript('window.dispatchEvent(new KeyboardEvent("keydown",{key:"Escape",bubbles:true}))');
      console.log(await win.webContents.executeJavaScript('window.runStyleTests()'));
      console.log(await win.webContents.executeJavaScript('window.runRatingFilterTests()'));
      await new Promise(resolve => setTimeout(resolve, 300));
      fs.writeFileSync(path.join(__dirname, '../.tmp/prompt-preset-style/manager.png'), (await win.webContents.capturePage()).toPNG());
      console.log(await win.webContents.executeJavaScript('window.runStyleCleanup()'));
      console.log(await win.webContents.executeJavaScript('window.runSelectionRevealTests()'));
      console.log(await win.webContents.executeJavaScript('window.runPresetDragTests()'));
      console.log(await win.webContents.executeJavaScript('window.runCopyTests()'));
    } catch (error) { console.error(error); code = 1; }
    finally { clearTimeout(timeout); win.destroy(); app.exit(code); }
  });
}
