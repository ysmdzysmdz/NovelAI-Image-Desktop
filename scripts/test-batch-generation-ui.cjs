const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
if(!process.versions.electron){
  const env={...process.env}; delete env.ELECTRON_RUN_AS_NODE;
  const result=require('node:child_process').spawnSync(require('electron'),[__filename],{env,stdio:'inherit',windowsHide:true});
  if(result.error) throw result.error;
  process.exit(result.status ?? 1);
}
const {app,BrowserWindow}=require('electron');
const root=path.join(__dirname,'..'), tmp=path.join(root,'.tmp');
fs.mkdirSync(tmp,{recursive:true});
const fixture=fs.mkdtempSync(path.join(tmp,'batch-ui-'));
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'nai-batch-profile-'));
app.setPath('userData',profile);
fs.writeFileSync(path.join(fixture,'index.html'),'<div id="root"></div><script type="module" src="./fixture.tsx"></script>');
fs.writeFileSync(path.join(fixture,'fixture.tsx'),`
import {createRoot} from 'react-dom/client';
import '/src/styles/styles.css';
import ToolsHub from '/src/app/ToolsHub';
import {PositivePromptPresetControl} from '/src/features/presets/PositivePromptPresets';
import {DEFAULT_PARAMS} from '/src/shared/types';
import {useAppStore} from '/src/app/store';
const presets=[{id:'p',name:'Preset One',prompt:'preset style',group:'Default'},{id:'q',name:'Preset Two',prompt:'row only style',group:'Default'}];
window.naiDesktop={setSetting:async()=>{},readPresetGallery:async()=>null,reconcileStylePromptPresetImages:async()=>[]};
useAppStore.setState({params:{...DEFAULT_PARAMS,stylePrompt:'global style'},settings:{language:'zh-CN',stylePromptPresets:presets}});
document.querySelector('#root').style.cssText='height:100dvh;display:flex;flex-direction:column;overflow:hidden';
window.readWorkbenchStyle=()=>useAppStore.getState().params.stylePrompt;
window.enqueued=[];
window.inspectedFile=null;
createRoot(document.querySelector('#root')).render(<><div id='workbench'><PositivePromptPresetControl value='' initialTab='style' onApply={()=>{}}/></div><ToolsHub batchGeneration={{
 importFile:async file=>{if(file.name==='broken.png')throw Error('缺少参数');return {params:{...DEFAULT_PARAMS,stylePrompt:'original '+file.name}, warnings:[],characterCaptions:[],modelMode:'t2i'};},
 viewMetadata:file=>{
  window.inspectedFile=file;
  const dialog=document.createElement('dialog'); dialog.textContent=file.name;
  dialog.addEventListener('click',()=>dialog.remove()); document.body.append(dialog); dialog.showModal();
 },
 rollStyle:async style=>'rolled '+style,
 enqueue:async rows=>{window.enqueued=rows.map(({fileName,stylePrompt,rollOnGenerate})=>({fileName,stylePrompt,rollOnGenerate}));}
}}/></>);
`);
app.whenReady().then(async()=>{
  let server,win,code=0;
  try{
    const {createServer}=await import('vite');
    server=await createServer({root,server:{host:'127.0.0.1',port:45271,strictPort:false}});
    await server.listen();
    win=new BrowserWindow({show:false,webPreferences:{sandbox:true,backgroundThrottling:false}});
    win.webContents.on('console-message', event => { if(event.level==='error') console.error('renderer:',event.message); });
    await win.loadURL('http://127.0.0.1:'+server.httpServer.address().port+'/.tmp/'+path.basename(fixture)+'/index.html');
    const run=js=>win.webContents.executeJavaScript(js);
    const wait=expression=>run('new Promise((resolve,reject)=>{let n=0;const timer=setInterval(()=>{if('+expression+'){clearInterval(timer);resolve(true)}else if(++n>150){clearInterval(timer);reject(Error('+JSON.stringify(expression)+'));}},30)})');
    const query=label=>'document.querySelector('+JSON.stringify('[aria-label="'+label+'"]')+')';
    await wait('Array.from(document.querySelectorAll(".tool-card")).some(el=>el.textContent.includes("批量生图"))');
    await run('Array.from(document.querySelectorAll(".tool-card")).find(el=>el.textContent.includes("批量生图")).click()');
    await wait('document.querySelector(".batch-empty button")');
    assert.equal(await run('document.querySelector(".batch-toolbar")'),null);
    await run(`(()=>{const data=new DataTransfer(); for(const name of ['a.png','b.png','broken.png'])data.items.add(new File(['fixture'],name,{type:'image/png'})); const input=document.querySelector('input[type=file]'); input.files=data.files; input.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await wait('document.querySelectorAll(".batch-image-row").length===3 && !document.querySelector(".batch-toolbar button").disabled');
    assert.equal(await run('document.querySelector(".batch-toolbar input[type=checkbox]").checked'),true);
    assert.equal(await run('document.querySelector(".batch-image-row [role=alert]").textContent'),'缺少参数');
    for(const [width,height] of [[1280,760],[420,600]]){
      win.setContentSize(width,height);
      await run('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');
      const box=await run(`(()=>{const main=document.querySelector('.batch-generation'), sc=main.querySelector('.batch-scroll'), bar=main.querySelector('.batch-toolbar'), send=bar.querySelector('.primary'); const top=send.getBoundingClientRect().top;sc.scrollTop=sc.scrollHeight;return {overflow:main.scrollWidth>main.clientWidth+2 || sc.scrollWidth>sc.clientWidth+2,reachable:top===send.getBoundingClientRect().top && bar.getBoundingClientRect().bottom<=sc.getBoundingClientRect().top+1 && sc.scrollTop>0, counts:bar.textContent};})()`);
      assert.equal(box.overflow,false);assert.equal(box.reachable,true);assert.match(box.counts,/已跳过 1/);
      await run('document.querySelector(".batch-scroll").scrollTop=0');
      if(process.env.BATCH_UX_PREVIEW_DIR) {const output=path.join(process.env.BATCH_UX_PREVIEW_DIR,'batch-'+width+'.png');fs.writeFileSync(output,(await win.webContents.capturePage()).toPNG());}
    }
    win.setContentSize(1280,760);
    await run(query('选择 b.png')+'.click()');
    assert.equal(await run('document.querySelector(".batch-toolbar input[type=checkbox]").indeterminate'),true);
    assert.deepEqual(await run('Array.from(document.querySelectorAll(".batch-image-index"),el=>el.textContent)'),['1.','2.','3.']);
    assert.equal(await run('Array.from(document.querySelectorAll(".batch-generation input[type=checkbox]")).every(el=>el.getBoundingClientRect().width===18 && el.getBoundingClientRect().height===18)'),true);
    assert.equal(await run('getComputedStyle(document.querySelector(".batch-send")).backgroundColor'),'rgb(184, 203, 176)');
    const applyPreset=async (trigger,presetId,expectedDraft)=>{
      await run(query(trigger)+'.click()');
      await wait('document.querySelector(".preset-manager-tabs")?.querySelectorAll("[role=tab]").length===1');
      if (expectedDraft) {
        await run('document.querySelector(".positive-preset-toolbar button").click()');
        await wait('document.querySelector(".positive-preset-editor .positive-preset-style-field")?.textContent.includes('+JSON.stringify(expectedDraft)+')');
        await run('document.querySelector(".positive-preset-editor-actions button:last-child").click()');
      }
      const target='document.querySelector('+JSON.stringify('[data-preset-drag-id="'+presetId+'"]')+')';
      await wait(target);
      await run(target+'.click()');
      await wait('document.querySelector(".preset-manager-modal .positive-preset-apply")');
      await run('document.querySelector(".preset-manager-modal .positive-preset-apply").click()');
      await wait('!document.querySelector(".preset-manager-modal")');
      assert.equal(await run('window.readWorkbenchStyle()'),'global style');
    };
    await applyPreset('批量风格预设','p');
    assert.equal(await run(query('a.png 风格提示词')+'.value'),'original a.png');
    const button=text=>run('Array.from(document.querySelectorAll("button")).find(el=>el.textContent.trim()==='+JSON.stringify(text)+').click()');
    await button('应用风格到所选');
    assert.equal(await run(query('a.png 风格提示词')+'.value'),'preset style');
    assert.equal(await run(query('b.png 风格提示词')+'.value'),'original b.png');
    await applyPreset('b.png 风格预设','q','original b.png');
    assert.equal(await run(query('a.png 风格提示词')+'.value'),'preset style');
    assert.equal(await run(query('b.png 风格提示词')+'.value'),'row only style');
    await run(query('a.png Roll 风格')+'.click()');
    await wait(query('a.png 风格提示词')+'.value==="rolled preset style"');
    await run(query('a.png 每次生图 Roll')+'.click()');
    await run('document.querySelector(".batch-image-row .batch-image-content button").click()');
    await wait('document.querySelector("dialog[open]")?.textContent==="a.png"');
    assert.equal(await run('window.inspectedFile instanceof File && window.inspectedFile.name==="a.png"'),true);
    await run('document.querySelector("dialog[open]").click()');
    assert.equal(await run('document.querySelector(".batch-toolbar input[type=checkbox]").indeterminate'),true);
    assert.equal(await run(query('a.png 风格提示词')+'.value'),'rolled preset style');
    await button('发送到生图队列');
    await wait('window.enqueued.length===1');
    assert.deepEqual(await run('window.enqueued'),[{fileName:'a.png',stylePrompt:'rolled preset style',rollOnGenerate:true}]);
    await run('document.querySelector("#workbench button").click()');
    await wait('document.querySelector(".preset-manager-tabs")?.querySelectorAll("[role=tab]").length===2');
    await run('document.querySelector("[data-preset-drag-id=p]").click()');
    await wait('document.querySelector(".preset-manager-modal .positive-preset-apply")');
    await run('document.querySelector(".preset-manager-modal .positive-preset-apply").click()');
    await wait('!document.querySelector(".preset-manager-modal")');
    assert.equal(await run('window.readWorkbenchStyle()'),'preset style');
    assert.equal(await run(query('a.png 风格提示词')+'.value'),'rolled preset style');
    console.log('Batch generation UI: import, invalid rows, mixed selection, scoped style and enqueue verified.');
  }catch(error){console.error(error);code=1;}
  finally{
    win?.destroy(); await server?.close();
    if(path.dirname(fixture)===tmp && path.basename(fixture).startsWith('batch-ui-'))fs.rmSync(fixture,{recursive:true,force:true});
    if(path.dirname(profile)===os.tmpdir() && path.basename(profile).startsWith('nai-batch-profile-'))try{fs.rmSync(profile,{recursive:true,force:true});}catch{}
    process.exit(code);
  }
});