import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PARAMS } from '../shared/types';
import { enqueueBatchGeneration } from './batch-generation-queue';
import { useAppStore } from './store';
import * as artistSession from '../features/artists/random-artist-session';

type BatchRow = Parameters<typeof enqueueBatchGeneration>[0][number];

const row = (fileName: string, seed: number, rollOnGenerate = false): BatchRow => ({
  fileName,
  params: {
    ...DEFAULT_PARAMS,
    positivePrompt: fileName + ' prompt',
    stylePrompt: 'original style',
    negativePrompt: 'original negative',
    seed, seedMode:'fixed',
    metadataReplay:{model:DEFAULT_PARAMS.model, parameters:{straight_alpha:true}},
  },
  modelMode:'anime',
  characterCaptions:[{prompt:'original character',negativePrompt:'no cloak',useCoords:true,x:.3,y:.7}],
  stylePrompt:'selected row style',
  rollOnGenerate,
});

function bridge() {
  const fake = {
    hasToken: vi.fn().mockResolvedValue({hasToken:true,anlasBalance:100,tierName:'Opus'}),
    quoteAnlas: vi.fn().mockResolvedValue({ok:true,amount:1,balance:100}),
    generate:vi.fn(),
    getHistoryDates:vi.fn().mockResolvedValue([]),
    getHistoryGroups:vi.fn().mockResolvedValue([]),
    getHistory:vi.fn().mockResolvedValue([]),
  };
  vi.stubGlobal('window',{naiDesktop:fake});
  return fake;
}

describe('batch imported image queue',()=>{
  beforeEach(()=>{
    useAppStore.setState(useAppStore.getInitialState(),true);
    artistSession.useRandomArtistSession.setState(artistSession.useRandomArtistSession.getInitialState(),true);
    useAppStore.setState({
      account:{hasToken:true,anlasBalance:100,tierName:'Opus'},
      params:{...DEFAULT_PARAMS,positivePrompt:'workbench prompt',stylePrompt:'workbench style',seed:777},
      charCaptions:[{id:'workbench-char',prompt:'workbench character',useCoords:false,x:.5,y:.5}],
    });
  });
  afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();});

  it('quotes and stages independent jobs in input order without generating or changing the workbench',async()=>{
    const api=bridge();
    const before=useAppStore.getState();
    const rows=[row('first.png',0),row('second.png',2,true)];
    await enqueueBatchGeneration(rows);
    const after=useAppStore.getState();
    expect(api.generate).not.toHaveBeenCalled();
    expect(api.quoteAnlas).toHaveBeenCalledTimes(2);
    expect(after.isGenerating).toBe(false);
    expect(after.queueAdding).toBe(false);
    expect(after.params).toBe(before.params);
    expect(after.charCaptions).toBe(before.charCaptions);
    expect(after.generationQueue.map(job=>job.params.positivePrompt)).toEqual(['first.png prompt','second.png prompt']);
    expect(after.generationQueue.map(job=>job.batchStyleRoll)).toEqual([false,true]);
    expect(after.generationQueue[0]).toMatchObject({
      params:{stylePrompt:'selected row style',negativePrompt:'original negative',seed:0,seedMode:'fixed',metadataReplay:{parameters:{straight_alpha:true}}},
      extras:{modelMode:'anime',charCaptions:rows[0].characterCaptions},
      quotedAnlas:1,quotePending:false,
    });
    rows[0].characterCaptions[0].prompt='edited after staging';
    expect(after.generationQueue[0].extras.charCaptions?.[0].prompt).toBe('original character');
  });

  it('appends without reordering the existing queue when generation is already running',async()=>{
    const api=bridge();
    await enqueueBatchGeneration([row('existing.png',1)]);
    const [existing]=useAppStore.getState().generationQueue;
    useAppStore.setState({isGenerating:true,isGenerateQueueRunning:true,activeGenerationRunId:'run'});
    await enqueueBatchGeneration([row('a.png',3),row('b.png',4)]);
    const {generationQueue}=useAppStore.getState();
    expect(generationQueue[0]).toBe(existing);
    expect(generationQueue.map(job=>job.params.seed)).toEqual([1,3,4]);
    expect(api.generate).not.toHaveBeenCalled();
  });

  it('does not stage the first item when a later quote fails',async()=>{
    const api=bridge();
    await enqueueBatchGeneration([row('existing.png',1)]);
    const before=useAppStore.getState().generationQueue;
    api.quoteAnlas.mockResolvedValueOnce({ok:true,amount:1,balance:100}).mockRejectedValueOnce(new Error('quote failed'));
    await expect(enqueueBatchGeneration([row('a.png',3),row('b.png',4)])).rejects.toThrow();
    expect(useAppStore.getState().generationQueue).toEqual(before);
    expect(useAppStore.getState().queueAdding).toBe(false);
    expect(api.generate).not.toHaveBeenCalled();
  });

  it.each([false,true])('uses each job’s roll setting and leaves the workbench unchanged (global %s)',async globalRoll=>{
    const api=bridge();
    api.generate.mockResolvedValue({ok:true,message:'ok',actualSeed:1,items:[]});
    const roll=vi.spyOn(artistSession,'rollCurrentArtistString').mockReturnValue({prompt:'rolled style',count:1,shortages:[]});
    artistSession.useRandomArtistSession.setState({rollBeforeGeneration:globalRoll});
    useAppStore.setState({batchIntervalSeconds:0});
    await enqueueBatchGeneration([row('keep.png',0,false),row('roll.png',2,true)]);
    await useAppStore.getState().generate(true);
    expect(roll).toHaveBeenCalledOnce();
    expect(api.generate.mock.calls.map(([params])=>params.stylePrompt)).toEqual(['selected row style','rolled style']);
    expect(api.generate.mock.calls[0][0]).toMatchObject({seed:0,seedMode:'fixed',metadataReplay:{parameters:{straight_alpha:true}}});
    expect(useAppStore.getState().params.stylePrompt).toBe('workbench style');
  });

  it('does not resurrect staged rows after a queue clear during quoting',async()=>{
    const api=bridge();
    let finishQuote!: (quote:{ok:boolean;amount:number;balance:number})=>void;
    api.quoteAnlas.mockReturnValueOnce(new Promise(resolve=>{finishQuote=resolve;}));
    const rejected=expect(enqueueBatchGeneration([row('a.png',3)])).rejects.toThrow();
    await vi.waitFor(()=>expect(api.quoteAnlas).toHaveBeenCalledOnce());
    useAppStore.getState().clearQueue();
    finishQuote({ok:true,amount:1,balance:100});
    await rejected;
    expect(useAppStore.getState().generationQueue).toEqual([]);
    expect(useAppStore.getState().queueAdding).toBe(false);
    expect(api.generate).not.toHaveBeenCalled();
  });

  it('rejects while a different generation mode is active',async()=>{
    const api=bridge();
    useAppStore.setState({isGenerating:true,isGenerateQueueRunning:false});
    await expect(enqueueBatchGeneration([row('a.png',3)])).rejects.toThrow();
    expect(useAppStore.getState().generationQueue).toEqual([]);
    expect(api.quoteAnlas).not.toHaveBeenCalled();
    expect(api.generate).not.toHaveBeenCalled();
  });
});
