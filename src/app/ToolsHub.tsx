import { createElement, Suspense, useCallback, useEffect, useMemo, useState, type ComponentType } from "react";
import { getToolsHubText } from "../shared/i18n";
import { useAppStore } from "./store";
import { Button } from "../components/ui";
import { Icon, type IconName } from "../components/icons";
import type { BatchGenerationOptions } from "../features/batch-generation/BatchGeneration";

type ToolScreenProps = { onBack: () => void; onDirtyChange?: (dirty: boolean) => void; batchGeneration?: BatchGenerationOptions };

/** Unlike React.lazy alone, this wrapper remembers the resolved component when
 * preload() runs. Rendering after the splash is therefore synchronous rather
 * than briefly suspending on an already-cached dynamic import. */
function createPreloadedTool(
  loader: () => Promise<{ default: ComponentType<ToolScreenProps> }>,
) {
  let resolved: ComponentType<ToolScreenProps> | undefined;
  let pending: Promise<void> | undefined;
  const preload = () => {
    if (resolved) return Promise.resolve();
    pending ??= loader()
      .then((module) => { resolved = module.default; })
      .catch((error) => {
        pending = undefined;
        throw error;
      });
    return pending;
  };
  function PreloadedTool(props: ToolScreenProps) {
    if (!resolved) throw preload();
    return createElement(resolved, props);
  }
  return { Component: PreloadedTool, preload };
}

const BatchGeneration = createPreloadedTool(() => import("../features/batch-generation/BatchGeneration").then(({default:Screen}) => ({default:({batchGeneration}:ToolScreenProps) => batchGeneration ? createElement(Screen,{options:batchGeneration}) : null})));
const localDataTool = createPreloadedTool(() => import("../features/local-data/LocalDataEditor"));
const LocalDataEditor = localDataTool.Component;
const comicTool = createPreloadedTool(() => import("../features/comic/TagComicGenerator").then((module) => ({ default: module.TagComicGenerator })));
const randomArtistStringTool = createPreloadedTool(() => import("../features/artists/RandomArtistString"));
const RandomArtistString = randomArtistStringTool.Component;

const TagComicGenerator = comicTool.Component;

type ToolId = "hub" | "comic" | "randomArtistString" | "localData" | "batchGeneration";

const TOOL_ICONS: Record<Exclude<ToolId, "hub">, IconName> = {
  batchGeneration: "collections",
  localData: "code",
  comic: "collections",
  randomArtistString: "dice",
};

const TOOL_LOADERS: Partial<Record<ToolId, () => Promise<void>>> = {
  batchGeneration: BatchGeneration.preload,
  localData: localDataTool.preload,
  comic: comicTool.preload,
  randomArtistString: randomArtistStringTool.preload,
};

function waitForToolWarmSlot() {
  return new Promise<void>((resolve) => {
    // The supported Electron runtime exposes requestIdleCallback. Its timeout
    // guarantees progress even when the renderer never becomes fully idle.
    window.requestIdleCallback(() => resolve(), { timeout: 1_500 });
  });
}

/** Warm independent tool chunks one at a time after the workbench is visible.
 * A previous Promise.all burst evaluated every large tool during splash and
 * caused CPU/memory spikes on lower-end machines. Card hover/focus/down still
 * performs an immediate targeted preload. */
export async function preloadToolScreens() {
  const results: PromiseSettledResult<void>[] = [];
  for (const loader of Object.values(TOOL_LOADERS)) {
    if (!loader) continue;
    await waitForToolWarmSlot();
    try {
      await loader();
      results.push({ status: "fulfilled", value: undefined });
    } catch (reason) {
      results.push({ status: "rejected", reason });
    }
  }
  return results;
}

function ToolLoading({ title }: { title: string }) {
  return (
    <main className="tools-hub tools-hub-loading" aria-busy="true">
      <section className="tools-hero"><h2>{title}</h2></section>
      <div className="tool-loading-skeleton" />
    </main>
  );
}

export default function ToolsHub({batchGeneration}: {batchGeneration?: BatchGenerationOptions}) {
  const language = useAppStore((state) => state.settings?.language);
  const text = useMemo(() => getToolsHubText(language), [language]);
  const setActiveTab = useAppStore((state) => state.setActiveTab);
  const [redirectLegacyAitag] = useState(() =>
    localStorage.getItem("langbai.tools.active.v1") === "aitag",
  );
  const [activeTool, setActiveTool] = useState<ToolId>(() => {
    const capture = new URLSearchParams(window.location.search).get("uiCapture");
    if (capture === "randomArtistString") return "randomArtistString";
    // A fresh application session always enters the lightweight index. Restoring
    // a previously-opened heavy tool here made the top-level Tools tab appear to
    // freeze while that screen mounted and loaded its data in the background.
    // Within the current session this component remains mounted, so switching
    // tabs still preserves the user's active tool and in-progress state.
    return "hub";
  });

  useEffect(() => {
    localStorage.setItem("langbai.tools.active.v1", activeTool);
  }, [activeTool]);

  useEffect(() => {
    if (redirectLegacyAitag) setActiveTab("onlineGallery");
  }, [redirectLegacyAitag, setActiveTab]);

  const warmTool = useCallback((tool: ToolId) => {
    void TOOL_LOADERS[tool]?.();
  }, []);

  const toolCardHandlers = useCallback((tool: ToolId) => ({
    onPointerEnter: () => warmTool(tool),
    onFocus: () => warmTool(tool),
    onPointerDown: () => warmTool(tool),
  }), [warmTool]);

  const [localDataDirty, setLocalDataDirty] = useState(false);
  const localDataRequest = useAppStore(state => state.localDataRequest);
  useEffect(() => {
    if (localDataRequest) setActiveTool("localData");
  }, [localDataRequest]);
  const back = useCallback(() => {
    if (localDataDirty && !window.confirm("有未保存的修改，确定放弃并返回工具首页？")) return;
    setLocalDataDirty(false);
    setActiveTool("hub");
  }, [localDataDirty]);
  useEffect(() => {
    if (activeTool === "hub") return;
    const handleBack = (event: MouseEvent) => {
      // Chromium exposes the mouse Back side button as button 3.
      // Check live tab state because tool pages remain mounted when hidden.
      if (event.button !== 3 || useAppStore.getState().activeTab !== "tools") return;
      event.preventDefault();
      event.stopPropagation();
      if (event.type === "mouseup") back();
    };
    window.addEventListener("mousedown", handleBack, true);
    window.addEventListener("mouseup", handleBack, true);
    window.addEventListener("auxclick", handleBack, true);
    return () => {
      window.removeEventListener("mousedown", handleBack, true);
      window.removeEventListener("mouseup", handleBack, true);
      window.removeEventListener("auxclick", handleBack, true);
    };
  }, [activeTool, back]);
  const backLabel = language === "en-US" ? "Back to tools"
    : language === "zh-TW" ? "返回工具首頁"
    : language === "ja-JP" ? "ツール一覧に戻る"
    : language === "ko-KR" ? "도구 홈으로" : "返回工具首页";
  if (activeTool !== "hub") {
    return (
      <div className="tool-screen-shell">
      <div className="tool-screen-navigation">
        <Button className="tool-home-back" onClick={back}>← {backLabel}</Button>
      </div>
      <div className="tool-screen-content">
      <Suspense fallback={<ToolLoading title={text.title} />}>
        {activeTool === "localData" ? <LocalDataEditor onBack={back} onDirtyChange={setLocalDataDirty} /> : null}
        {activeTool === "batchGeneration" ? <BatchGeneration.Component onBack={back} batchGeneration={batchGeneration}/> : null}
        {activeTool === "comic" ? <TagComicGenerator onBack={back} /> : null}
        {activeTool === "randomArtistString" ? <RandomArtistString onBack={back} /> : null}
      </Suspense>
      </div>
      </div>
    );
  }

  return (
    <main className="tools-hub">
      <section className="tools-hero">
        <div><span className="eyebrow">{text.eyebrow}</span><h2>{text.title}</h2><p>{text.subtitle}</p></div>
      </section>
      <section className="tool-card-grid">
        {batchGeneration && <button type="button" className="tool-card ready" {...toolCardHandlers("batchGeneration")} onClick={() => setActiveTool("batchGeneration")}><span className="tool-card-heading"><i><Icon name={TOOL_ICONS.batchGeneration}/></i><b>批量生图</b></span><span>读取多张图片的生图参数，逐张调整风格并加入生图队列。</span><small>{text.ready}</small></button>}
        <button type="button" className="tool-card ready" {...toolCardHandlers("localData")} onClick={() => setActiveTool("localData")}><span className="tool-card-heading"><i><Icon name={TOOL_ICONS.localData} /></i><b>编辑本地数据</b></span><span>选择画师、通用或角色 CSV，搜索条目并编辑字段，保存后立即用于检索。</span><small>{text.ready}</small></button>
        <button type="button" className="tool-card ready" {...toolCardHandlers("randomArtistString")} onClick={() => setActiveTool("randomArtistString")}><span className="tool-card-heading"><i><Icon name="dice" /></i><b>随机画师串</b></span><span>按分组、评分和关键词筛选风格预设，随机抽取并加权拼接画师串。</span><small>{text.ready}</small></button>
        <button type="button" className="tool-card ready" {...toolCardHandlers("comic")} onClick={() => setActiveTool("comic")}><span className="tool-card-heading"><i><Icon name={TOOL_ICONS.comic} /></i><b>{text.comicTitle}</b></span><span>{text.comicDesc}</span><small>{text.ready}</small></button>
      </section>
    </main>
  );
}
