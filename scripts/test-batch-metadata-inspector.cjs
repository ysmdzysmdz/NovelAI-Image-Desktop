
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
if (!process.versions.electron) {
  const env = {...process.env};
  delete env.ELECTRON_RUN_AS_NODE;
  const run = require('node:child_process').spawnSync(require('electron'), [__filename], {env, stdio:'inherit', windowsHide:true});
  if (run.error) throw run.error;
  process.exit(run.status ?? 1);
}
const {app,BrowserWindow}=require('electron');
const root=path.join(__dirname,'..'), tmp=path.join(root,'.tmp');
fs.mkdirSync(tmp,{recursive:true});
const fixture=fs.mkdtempSync(path.join(tmp,'inspector-ui-'));
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'nai-inspector-test-'));
app.setPath('userData',profile);
fs.writeFileSync(path.join(fixture,'index.html'),'<div id="root"></div><script type="module" src="./fixture.tsx"></script>');
fs.writeFileSync(path.join(fixture,'fixture.tsx'),[
  "import {createRoot} from 'react-dom/client';",
  "import Inspector from '/src/features/metadata/MetadataInspector';",
  "import {useAppStore} from '/src/app/store';",
  "function bytes(prompt){const result=[137,80,78,71,13,10,26,10]; for(const [key,value] of Object.entries({Software:'NovelAI',Source:'NovelAI Diffusion V5',Comment:JSON.stringify({prompt,seed:7})})){const data=new TextEncoder().encode(key+String.fromCharCode(0)+value);const n=data.length;result.push(0,0,n>>8,n&255,116,69,88,116,...data,0,0,0,0);}return Uint8Array.from([...result,0,0,0,0,73,69,78,68,0,0,0,0]);}",
  "window.saved=[];window.pathReads=[];",
  "window.naiDesktop={saveMetadataSnapshot:async snapshot=>{window.saved.push(snapshot.name);return {ok:true};},readMetadataSnapshotFromPath:async path=>{window.pathReads.push(path);return {ok:true,snapshot:{name:'history.png',type:'image/png',base64:btoa(String.fromCharCode(...bytes('history prompt')))}};}};",
  "window.begin=(name,prompt,slow=false)=>{const file=new File([bytes(prompt)],name,{type:'image/png'});if(slow){Object.defineProperty(file,'arrayBuffer',{value:()=>new Promise(resolve=>{window.finish=()=>resolve(bytes(prompt).buffer);})});}useAppStore.setState({metadataRequest:{file,returnTo:'tools'},activeTab:'metadata'});};",
  "window.openHistory=()=>useAppStore.setState({metadataRequest:{filePath:'history fixture'},activeTab:'metadata'});",
  "window.current=()=>({tab:useAppStore.getState().activeTab,request:useAppStore.getState().metadataRequest!==null});",
  "createRoot(document.querySelector('#root')).render(<Inspector/>);",
].join('\n'));
app.whenReady().then(async()=>{
  let server,win,code=0;
  try {
    const {createServer}=await import('vite');
    server=await createServer({root,server:{host:'127.0.0.1',port:0,strictPort:true}}); await server.listen();
    win=new BrowserWindow({show:false,webPreferences:{sandbox:true,backgroundThrottling:false}});
    await win.loadURL('http://127.0.0.1:'+server.httpServer.address().port+'/.tmp/'+path.basename(fixture)+'/index.html');
    const run=js=>win.webContents.executeJavaScript(js);
    const wait=expression=>run('new Promise((resolve,reject)=>{let n=0;const t=setInterval(()=>{if('+expression+'){clearInterval(t);resolve(true)}else if(++n>150){clearInterval(t);reject(Error('+JSON.stringify(expression)+'));}},30)})');
    await wait('typeof window.begin==="function"&&!!document.querySelector(".metadata-inspector")');
    await run("window.begin('slow.png','slow prompt',true)");
    await wait('typeof window.finish==="function"');
    await run("window.begin('batch.png','actual batch PNG prompt')");
    await wait('document.body.textContent.includes("actual batch PNG prompt")&&document.body.textContent.includes("batch.png")');
    await run('window.finish()');
    assert.equal(await run('document.body.textContent.includes("slow prompt")'),false);
    assert.deepEqual(await run('[window.saved,window.pathReads]'),[[],[]]);
    await run('Array.from(document.querySelectorAll("button")).find(b=>b.textContent.includes("返回批量生图")).click()');
    await wait('window.current().tab==="tools"&&!window.current().request&&!document.body.textContent.includes("batch.png")');
    await run('window.openHistory()');
    await wait('document.body.textContent.includes("history prompt")&&document.body.textContent.includes("history.png")');
    assert.deepEqual(await run('[window.saved,window.pathReads]'),[['history.png'],['history fixture']]);
    assert.equal(await run('document.body.textContent.includes("返回批量生图")'),false);
    console.log('Metadata inspector: original batch File, race-proof handoff, Back, and legacy path verified.');
  } catch(e) {console.error(e);code=1;}
  finally {
    win?.destroy(); await server?.close();
    if(path.dirname(fixture)===tmp&&path.basename(fixture).startsWith('inspector-ui-')) fs.rmSync(fixture,{recursive:true,force:true});
    if(path.dirname(profile)===os.tmpdir()&&path.basename(profile).startsWith('nai-inspector-test-')) try{fs.rmSync(profile,{recursive:true,force:true});}catch{}
    app.exit(code);
  }
});
