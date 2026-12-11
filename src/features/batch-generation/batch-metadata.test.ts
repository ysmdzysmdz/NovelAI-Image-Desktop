import { describe, expect, it } from 'vitest';
import { prepareBatchMetadata } from './batch-metadata';

function makePng(meta: Record<string, string>): ArrayBuffer {
  const parts = [137,80,78,71,13,10,26,10];
  const text = new TextEncoder();
  for (const [key,value] of Object.entries(meta)) {
    const payload = text.encode(key+'\0'+value);
    const len=payload.length;
    parts.push(len>>>24,len>>>16&255,len>>>8&255,len&255,116,69,88,116,...payload,0,0,0,0);
  }
  parts.push(0,0,0,0,73,69,78,68,0,0,0,0);
  return Uint8Array.from(parts).buffer;
}

const base = {
  request_type:'PromptGenerateRequest', prompt:'landscape', uc:'grain', seed:42032, width:832,height:1216,
  steps:28,scale:5.5,cfg_rescale:.2,sampler:'k_euler_ancestral',noise_schedule:'karras',
  v4_prompt:{caption:{base_caption:'river with pines',char_captions:[{char_caption:'traveler',centers:[{x:.3,y:.4}]}]},use_coords:true,use_order:true},
  straight_alpha:true, reference_strength_multiple:[],
};

function image(overrides: Record<string, unknown> = {}) {
  return makePng({Software:'NovelAI', Source:'NovelAI Diffusion V5 0ADF9AB7', Comment:JSON.stringify({...base,...overrides})});
}

describe('batch metadata drafts', () => {
  it('keeps replay parameters and character positions and does not share drafts', () => {
    const draft=prepareBatchMetadata(image());
    const second=prepareBatchMetadata(image({seed:1}));
    expect(draft.params).toMatchObject({positivePrompt:'river with pines',negativePrompt:'grain',seed:42032,seedMode:'fixed',model:'nai-diffusion-5-full',steps:28,cfgScale:5.5,cfgRescale:.2,preservePromptText:true,metadataReplay:{parameters:{straight_alpha:true}}});
    expect(draft.characterCaptions).toMatchObject([{prompt:'traveler',useCoords:true,x:.3,y:.4}]);
    expect(draft.modelMode).toBe('anime');
    expect(draft.warnings).toEqual([]);
    second.characterCaptions[0].prompt='other';
    expect(draft.characterCaptions[0].prompt).toBe('traveler');
    expect(second.params.seed).toBe(1);
  });

  it('discloses defaulted optional fields, rejects incomplete or unsupported settings', () => {
    expect(prepareBatchMetadata(image({noise_schedule:undefined})).warnings[0]).toContain('noiseSchedule');
    expect(()=>prepareBatchMetadata(image({seed:undefined}))).toThrow(/seed/);
    expect(()=>prepareBatchMetadata(image({seed:-1}))).toThrow(/固定种子/);
    expect(()=>prepareBatchMetadata(image({model:'incompatible'}))).toThrow(/model/);
    expect(()=>prepareBatchMetadata(image({sampler:'no such sampler'}))).toThrow(/sampler/);
    expect(()=>prepareBatchMetadata(image({noise_schedule:'no such schedule'}))).toThrow(/noiseSchedule/);
  });

  it('rejects metadata-free, other generators and source-dependent requests', () => {
    expect(()=>prepareBatchMetadata(makePng({}))).toThrow(/没有可读取/);
    expect(()=>prepareBatchMetadata(makePng({parameters:'house\nSteps: 12'}))).toThrow(/仅支持/);
    expect(()=>prepareBatchMetadata(image({request_type:'Img2ImgGenerateRequest'}))).toThrow(/不能作为/);
    expect(()=>prepareBatchMetadata(image({reference_strength_multiple:[.5]}))).toThrow(/不能作为/);
    expect(()=>prepareBatchMetadata(image({controlnet_model:'depth'}))).toThrow(/不能作为/);
    expect(()=>prepareBatchMetadata(image({extra_passthrough_testing:{director_reference_strengths:[.4]}}))).toThrow(/不能作为/);
    expect(()=>prepareBatchMetadata(image({action:'infill'}))).toThrow(/不能作为/);
    expect(()=>prepareBatchMetadata(image({strength:.7,noise:0}))).toThrow(/不能作为/);
    expect(()=>prepareBatchMetadata(image({extra_noise_seed:0}))).toThrow(/不能作为/);
    expect(()=>prepareBatchMetadata(image({director_reference_images_cached:[{data:'director_ref_0'}]}))).toThrow(/不能作为/);
  });
});
