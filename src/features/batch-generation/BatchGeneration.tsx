import { useEffect, useRef, useState } from "react";
import { Icon } from "../../components/icons";
import { PositivePromptPresetControl } from "../presets/PositivePromptPresets";
import type { prepareBatchMetadata } from "./batch-metadata";
import "./BatchGeneration.css";

export type BatchImageImport = ReturnType<typeof prepareBatchMetadata>;
export interface BatchImageRow extends BatchImageImport {
  id: string;
  fileName: string;
  sourceFile: File;
  previewUrl: string;
  stylePrompt: string;
  rollOnGenerate: boolean;
  selected: boolean;
}
export interface BatchGenerationOptions {
  viewMetadata(file: File): void;
  importFile(file: File): Promise<BatchImageImport>;
  rollStyle(currentStyle: string): Promise<string | null>;
  enqueue(rows: readonly BatchImageRow[]): Promise<void>;
}

type ListRow = BatchImageRow | {id: string; fileName: string; sourceFile: File; error: string};

function message(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

export default function BatchGeneration({options}: {options: BatchGenerationOptions}) {
  const {importFile, rollStyle, enqueue} = options;
  const [rows, setRows] = useState<ListRow[]>([]);
  const [pending, setPending] = useState<"import" | "enqueue" | string | null>(null);
  const [dragOver,setDragOver] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [bulkStyle, setBulkStyle] = useState("");
  const [presetTarget, setPresetTarget] = useState<{rowId?: string} | null>(null);
  const [bulkRollOnGenerate, setBulkRollOnGenerate] = useState(false);
  const [error, setError] = useState("");
  const all = useRef<HTMLInputElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const nextId = useRef(0);
  const submitting = useRef(false);
  const previews = useRef(new Set<string>());
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    const urls = previews.current;
    return () => {
      mounted.current = false;
      urls.forEach((url) => URL.revokeObjectURL(url));
      urls.clear();
    };
  }, []);

  const eligible = rows.filter((row): row is BatchImageRow => !("error" in row));
  const chosen = eligible.filter((row) => row.selected);
  useEffect(() => {
    if (all.current) all.current.indeterminate = chosen.length > 0 && chosen.length < eligible.length;
  }, [chosen.length, eligible.length]);
  function modify(id: string, patch: Partial<Pick<BatchImageRow, "selected" | "stylePrompt" | "rollOnGenerate">>) {
    setRows((current) => current.map((row) => row.id === id && !("error" in row) ? {...row, ...patch} : row));
  }
  function remove(row: ListRow) {
    if (!("error" in row)) {
      URL.revokeObjectURL(row.previewUrl);
      previews.current.delete(row.previewUrl);
    }
    setRows((current) => current.filter((item) => item.id !== row.id));
  }

  async function add(files: File[]) {
    if (!files.length || pending) return;
    setPending("import");
    setFeedback("");
    setError("");
    try {
      for (const file of files) {
        const id = String(++nextId.current);
        let row: ListRow;
        try {
          const imported = await importFile(file);
          if (!mounted.current) return;
          const previewUrl = URL.createObjectURL(file);
          previews.current.add(previewUrl);
          row = {...imported, id, sourceFile:file, fileName:file.name, previewUrl, stylePrompt:imported.params.stylePrompt, rollOnGenerate:false, selected:true};
        } catch (e) {
          row = {id,sourceFile:file,fileName:file.name,error:message(e)};
        }
        if (!mounted.current) return;
        setRows((current) => [...current, row]);
      }
    } finally { if (mounted.current) setPending(null); }
  }
  function applyBulk(patch: Partial<Pick<BatchImageRow, "stylePrompt" | "rollOnGenerate">>) {
    setRows((current) => current.map((row) => !("error" in row) && row.selected ? {...row,...patch} : row));
  }
  async function rollBulk() {
    if (pending) return;
    setPending("bulk-roll");
    setError("");
    try {
      const style = await rollStyle(bulkStyle);
      if (style === null) setError("没有可用的 Roll 结果。");
      else setBulkStyle(style);
    } catch (e) { setError(message(e)); }
    finally { setPending(null); }
  }
  async function roll(row: BatchImageRow) {
    if (pending) return;
    setPending(row.id);
    setFeedback("");
    setError("");
    try {
      const style = await rollStyle(row.stylePrompt);
      if (style === null) setError("没有可用的 Roll 结果。");
      else modify(row.id, {stylePrompt:style});
    } catch (e) { setError(message(e)); }
    finally { setPending(null); }
  }
  async function submit() {
    if (!chosen.length || pending || submitting.current) return;
    submitting.current = true;
    setPending("enqueue");
    setError("");
    setFeedback("");
    try {
      await enqueue(chosen);
      const submitted = new Set(chosen.map((row) => row.id));
      setRows((current) => current.map((row) => !("error" in row) && submitted.has(row.id) ? {...row,selected:false} : row));
      setFeedback("已将 " + chosen.length + " 张图片的任务加入生图队列。");
    } catch (e) { setError(message(e)); }
    finally { submitting.current = false; setPending(null); }
  }

  const presetRow = presetTarget?.rowId ? eligible.find((row) => row.id === presetTarget.rowId) : undefined;
  return <main className="tools-hub batch-generation">
    {presetTarget && <PositivePromptPresetControl value="" onApply={() => {}} initialTab="style" styleTarget={{
      value: presetRow?.stylePrompt ?? bulkStyle,
      notice: presetRow ? "仅应用到这张图片的风格提示词。" : "仅填入批量风格编辑框，不会立即改动已选图片。",
      onApply: (style) => { if (presetRow) modify(presetRow.id,{stylePrompt:style}); else if (!presetTarget.rowId) setBulkStyle(style); },
      onClose: () => setPresetTarget(null),
    }}/>}
    <header className="batch-heading"><div><h2>批量生图</h2><p>沿用每张图的生成参数，只修改你指定的风格。</p></div>
      {rows.length > 0 && <button className="btn secondary" type="button" disabled={pending !== null} onClick={() => input.current?.click()}><Icon name="folderOpen"/>添加图片</button>}
    </header>
    <input type="file" ref={input} hidden multiple accept="image/png,image/webp,image/jpeg,.png,.webp,.jpg,.jpeg"
      aria-label="选择批量生图图片" onChange={(event) => { const files = Array.from(event.currentTarget.files ?? []); event.currentTarget.value = ""; void add(files); }}/>
    {rows.length > 0 && <section className="batch-toolbar" aria-label="批量生图操作">
      <div className="batch-counts"><label><input ref={all} type="checkbox" disabled={!eligible.length || pending !== null}
        checked={eligible.length > 0 && chosen.length === eligible.length}
        onChange={(event) => { const selected = event.currentTarget.checked; setRows((current) => current.map((row) => "error" in row ? row : {...row,selected})); }}/>全选</label>
        <span>已选 <b>{chosen.length}</b> / {eligible.length} 张可用</span>{rows.length > eligible.length && <small>已跳过 {rows.length - eligible.length}</small>}</div>
      <button className="btn primary batch-send" type="button" disabled={!chosen.length || pending !== null} onClick={() => void submit()}>
        {pending === "enqueue" ? "正在发送…" : "发送到生图队列"}
      </button>
    </section>}
    <div className="batch-scroll">
    {eligible.length > 0 && <fieldset className="batch-bulk">
      <legend>批量调整风格</legend>
      <p className="batch-scope-note">这是批量草稿。点击「应用」才会修改勾选的图片。</p>
      <label className="batch-style-label">批量风格提示词<textarea rows={2} value={bulkStyle} disabled={pending !== null}
        onChange={(event) => setBulkStyle(event.currentTarget.value)}/></label>
      <div className="batch-style-tools">
        <button className="btn secondary" type="button" aria-label="批量风格预设" aria-haspopup="dialog" disabled={pending !== null} onClick={() => setPresetTarget({})}>风格预设</button>
        <button className="btn secondary" type="button" disabled={pending !== null}
          onClick={() => void rollBulk()}>{pending === "bulk-roll" ? "正在 Roll…" : "Roll"}</button>
        <button className="btn secondary" type="button" disabled={!chosen.length || pending !== null}
          onClick={() => applyBulk({stylePrompt:bulkStyle})}>应用风格到所选</button>
        <span className="batch-roll-group"><label><input type="checkbox" checked={bulkRollOnGenerate} disabled={pending !== null}
          onChange={(event) => setBulkRollOnGenerate(event.currentTarget.checked)}/>每次生图 Roll</label>
        <button className="btn secondary" type="button" disabled={!chosen.length || pending !== null}
          onClick={() => applyBulk({rollOnGenerate:bulkRollOnGenerate})}>应用 Roll 设置到所选</button></span>
      </div>
    </fieldset>}
    {pending === "import" && <p role="status">正在读取图片参数…</p>}
    {feedback && <p role="status">{feedback}</p>}
    {error && <p role="alert">{error}</p>}
    {!rows.length && pending !== "import" && <div className={"batch-empty"+(dragOver?" is-over":"")}
      onDragOver={e=>{if(e.dataTransfer.types.includes("Files")){e.preventDefault();setDragOver(true);}}}
      onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node | null))setDragOver(false);}}
      onDrop={e=>{e.preventDefault();setDragOver(false);void add(Array.from(e.dataTransfer.files));}}>
      <span className="batch-empty-icon" aria-hidden="true"><Icon name="image"/></span>
      <h3>选择图片，开始批量生图</h3><p>可拖入多张带 NovelAI 生成参数的图片。导入不会开始生成。</p>
      <button className="btn primary" type="button" onClick={()=>input.current?.click()}><Icon name="folderOpen"/>添加图片</button>
    </div>}
    <ul className="batch-image-list" aria-label="图片任务">
      {rows.map((row, index) => <li key={row.id} className={"batch-image-row"+("error" in row?" is-skipped":row.selected?" is-selected":"")}>
        {"error" in row ? <div className="batch-image-content"><strong><span className="batch-image-index">{index + 1}.</span> {row.fileName}</strong> <small className="batch-skip-tag">未入队</small><p role="alert">{row.error}</p><button type="button" className="btn secondary" onClick={() => options.viewMetadata(row.sourceFile)}>查看原数据</button></div> :
          <>
            <label className="batch-image-check"><input type="checkbox" aria-label={"选择 " + row.fileName} checked={row.selected}
              disabled={pending !== null} onChange={(event) => modify(row.id,{selected:event.currentTarget.checked})}/></label>
            <img className="batch-image-thumb" src={row.previewUrl} alt="" loading="lazy"/>
            <div className="batch-image-content">
              <div className="batch-item-title"><strong><span className="batch-image-index">{index + 1}.</span> {row.fileName}</strong><button type="button" className="btn secondary batch-meta-link" onClick={() => options.viewMetadata(row.sourceFile)}>查看原数据</button></div>
              <p className="batch-image-summary">{row.params.model} · {row.params.width} × {row.params.height} · {row.params.steps} 步 · {row.params.sampler} · Seed {row.params.seedMode === "random" ? "随机" : row.params.seed}</p>
              {row.warnings?.length ? <details className="batch-warnings"><summary>参数提示（{row.warnings.length}）</summary><ul className="batch-image-warnings">{row.warnings.map((warning,index) => <li key={index}>{warning}</li>)}</ul></details> : null}
              <label className="batch-style-label">风格提示词<textarea rows={2} aria-label={row.fileName + " 风格提示词"} value={row.stylePrompt} disabled={pending !== null}
                onChange={(event) => modify(row.id,{stylePrompt:event.currentTarget.value})}/></label>
              <div className="batch-style-tools">
                <button className="btn secondary" type="button" aria-label={row.fileName + " 风格预设"} aria-haspopup="dialog" disabled={pending !== null} onClick={() => setPresetTarget({rowId:row.id})}>风格预设</button>
                <button className="btn secondary" type="button" disabled={pending !== null}
                  aria-label={row.fileName + " Roll 风格"} onClick={() => void roll(row)}>{pending === row.id ? "正在 Roll…" : "Roll"}</button>
                <label><input type="checkbox" checked={row.rollOnGenerate} disabled={pending !== null}
                  aria-label={row.fileName + " 每次生图 Roll"} onChange={(event) => modify(row.id,{rollOnGenerate:event.currentTarget.checked})}/>每次生图 Roll</label>
              </div>
            </div>
          </>}
        <button className="btn secondary batch-remove" type="button" aria-label={"移除 " + row.fileName} disabled={pending !== null} onClick={() => remove(row)}>移除</button>
      </li>)}
    </ul>
    </div>
  </main>;
}
