import type { BatchMetadataDraft } from "../features/batch-generation/batch-metadata";
import { useAppStore, type QueuedGenerationJob } from "./store";

type BatchQueueRow = Pick<BatchMetadataDraft,"params"|"characterCaptions"|"modelMode"> & {
  fileName: string; stylePrompt: string; rollOnGenerate: boolean;
};

let submitting = false;
/** Snapshot and quote the entire selection before appending it to the existing queue. Never start an idle runner here. */
export async function enqueueBatchGeneration(rows: readonly BatchQueueRow[]): Promise<void> {
  if (submitting) throw new Error("上一批任务仍在加入队列，请稍候。");
  if (!rows.length) throw new Error("请选择图片。");
  const state = useAppStore.getState();
  const version = state.queueVersion;
  const validateQueue = () => {
    const current = useAppStore.getState();
    if (current.isGenerating && !current.isGenerateQueueRunning) throw new Error("其他图像任务正在运行，请完成后再发送。");
    if (current.queueVersion !== version) throw new Error("队列在估价期间已改变，请重新发送。");
    if (current.generationQueue.length + rows.length > 100) throw new Error("待生成队列最多容纳 100 张图片。");
  };
  validateQueue();
  submitting = true;
  try {
    const jobs: QueuedGenerationJob[] = rows.map(row => ({
      id:crypto.randomUUID(), label:row.fileName, addedAt:Date.now(), quotePending:false, quotedAnlas:0,
      params:structuredClone({...row.params, stylePrompt:row.stylePrompt}),
      extras:{vibeImages:[],preciseReferences:[],charCaptions:structuredClone(row.characterCaptions),
        modelMode:row.modelMode,historyGroupId:state.generationGroupId},
      batchStyleRoll:row.rollOnGenerate,
    }));
    let account = state.account;
    let remaining: number | undefined;
    for (const [index,job] of jobs.entries()) {
      const quote = await window.naiDesktop.quoteAnlas({feature:"generate",params:job.params,extras:job.extras,
        batchCount:1,account,refreshAccount:index === 0});
      validateQueue();
      if (!quote.ok || typeof quote.amount !== "number" || !Number.isFinite(quote.amount) || quote.amount < 0 || quote.insufficient)
        throw new Error(job.label+"："+(quote.message || "无法取得有效估价或余额不足，本批任务均未入队。"));
      job.quotedAnlas=quote.amount;
      account=quote.account ?? account;
      remaining=quote.balance ?? account.anlasBalance ?? remaining;
    }
    const current=useAppStore.getState();
    if (typeof remaining==="number" && [...current.generationQueue,...jobs].reduce((n,j)=>n+j.quotedAnlas,0)>remaining)
      throw new Error("预计队列总消耗超过余额，本批任务均未入队。");
    useAppStore.setState({generationQueue:[...current.generationQueue,...jobs], account,
      queueProgress:current.isGenerateQueueRunning && current.queueProgress ? {...current.queueProgress,total:current.queueProgress.total+jobs.length} : current.queueProgress,
    });
  } finally { submitting=false; }
}
