import { useEffect, useState } from "react";
import { useAppStore } from "../../app/store";
import { Button, Toggle, SelectMenuCompat } from "../../components/ui";
import { externalPromptSources, type ExternalPromptSource } from "../../shared/external-prompt-sources";
import { desktopUiText } from "../../shared/i18n";
import { updateExternalSources } from "./external-source-settings";

function SourceField({label,value,onCommit,secret=false}: {label:string;value:string;onCommit:(value:string)=>void;secret?:boolean}) {
  const [draft,setDraft] = useState(value);
  useEffect(()=>setDraft(value),[value]);
  return <label className="field"><span>{label}</span><input type={secret ? "password" : "text"} value={draft}
    onChange={event=>setDraft(event.target.value)} onBlur={()=>{if(draft!==value)onCommit(draft);}} /></label>;
}
function SourceCard({source}: {source:ExternalPromptSource}) {
  const language = useAppStore(state=>state.settings?.language);
  const t = (key:string)=>desktopUiText(language,key);
  const [query,setQuery] = useState("");
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState("");
  const patch = (patch:Partial<ExternalPromptSource>) => void updateExternalSources(sources=>sources.map(item=>item.id===source.id?{...item,...patch}:item));
  async function test() {
    setBusy(true); setMessage("");
    try { await updateExternalSources(sources=>sources); const result=await window.naiDesktop.testTagServer(query,source.id); setMessage(result.message); }
    catch(error){setMessage(error instanceof Error?error.message:String(error));}
    finally{setBusy(false);}
  }
  return <section className="external-prompt-source">
    <div className="external-source-heading"><strong>{source.name || "未命名数据源"}</strong><Button onClick={()=>void updateExternalSources(sources=>sources.filter(item=>item.id!==source.id))}>删除</Button></div>
    <div className="tag-server-card">
      <SourceField label="Name" value={source.name} onCommit={name=>patch({name})}/>
      <label className="field"><span>{t("settings.tagServerType")}</span><SelectMenuCompat value={source.type} onChange={event=>patch({type:event.target.value as ExternalPromptSource["type"]})}>
        <option value="rest">{t("settings.transportRest")}</option><option value="http">{t("settings.transportHttp")}</option><option value="stdio">{t("settings.transportStdio")}</option>
      </SelectMenuCompat></label>
      {source.type === "stdio" ? <><SourceField label={t("settings.command")} value={source.command} onCommit={command=>patch({command})}/><SourceField label={t("settings.args")} value={source.args} onCommit={args=>patch({args})}/></>
        : <><SourceField label={t(source.type === "rest" ? "settings.serviceUrl" : "settings.mcpUrl")} value={source.url} onCommit={url=>patch({url})}/><SourceField label={t("settings.serviceKey")} value={source.apiKey} onCommit={apiKey=>patch({apiKey})} secret/></>}
      {source.type !== "rest" && <SourceField label={t("settings.mcpTool")} value={source.tool} onCommit={tool=>patch({tool})}/>}
      <div className="toggle-list external-source-switches">
        {source.type !== "stdio" && <Toggle description="使用设置中的代理连接此数据源" label="启用代理" checked={source.proxyEnabled} onChange={proxyEnabled=>patch({proxyEnabled})}/>}
        <Toggle description="在提示词输入框中搜索此数据源" label="提示词补全" checked={source.autocomplete} onChange={autocomplete=>patch({autocomplete})}/>
        <Toggle description="在灵感胶囊中勾选此数据源" label="灵感胶囊" checked={source.capsules} onChange={capsules=>patch({capsules})}/>
      </div>
      <div className="tag-server-test"><input value={query} onChange={event=>setQuery(event.target.value)} placeholder={t("settings.testSearchPlaceholder")}/><Button disabled={busy} onClick={()=>void test()}>{busy ? "检测中…" : "检测"}</Button></div>
      {message && <p role="status">{message}</p>}
    </div>
  </section>;
}
export function ExternalPromptSources() {
  const settings = useAppStore(state=>state.settings);
  return <div className="external-prompt-sources settings-span-12">
    {externalPromptSources(settings).map(source=><SourceCard key={source.id} source={source}/>)}
    <Button onClick={()=>void updateExternalSources(sources=>[...sources,{id:crypto.randomUUID(),name:`外部数据 ${sources.length+1}`,type:"http",url:"",apiKey:"",command:"",args:"",tool:"search_tags",proxyEnabled:true,autocomplete:true,capsules:true}])}>添加外部数据</Button>
  </div>;
}
