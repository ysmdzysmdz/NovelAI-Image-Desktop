import { inspectImageMetadata, parseImageMeta } from '../metadata/png-meta';
import { metadataApplyKeys, selectedMetadata } from '../metadata/metadata-selection';
import { maxNAICharacterPrompts, normalizeGenerateParams, type CharCaptionItem, type GenerateParams, type ModelMode } from '../../shared/types';

export interface BatchMetadataDraft {
  params: GenerateParams;
  characterCaptions: CharCaptionItem[];
  modelMode: ModelMode;
  warnings: string[];
}

const requiredFields = ['model', 'positivePrompt', 'seed', 'width', 'height', 'steps', 'cfgScale', 'sampler'] as const;
const sources = [
  'image','init_image','initImage','source_image','mask','mask_image','controlnet_model','controlnet_condition',
  'reference_image','reference_image_multiple','reference_information_extracted','reference_information_extracted_multiple','reference_strength','reference_strength_multiple',
  'director_reference_images','director_reference_images_cached','director_reference_descriptions','director_reference_information_extracted','director_reference_strengths','director_reference_secondary_strengths',
  'img2img','lora_unet_weights','lora_clip_weights','upscale','upscaled_enhance',
];
const imageOnlyFields = ['strength','noise','extra_noise_seed','inpaintImg2ImgStrength'];
const supplied = (v: unknown): boolean =>
  Array.isArray(v) ? v.some(supplied) : v != null && v !== false && v !== '' && v !== 0;
const asRecord = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {};

/** Restore the same selection as “Apply selected”, but against clean defaults rather than the workbench. */
export function prepareBatchMetadata(buffer: ArrayBuffer): BatchMetadataDraft {
  const meta = parseImageMeta(buffer);
  if (!Object.keys(meta).length) throw new Error('图片没有可读取的生成参数。');
  const report = inspectImageMetadata(meta);
  if (report.kind !== 'novelai') throw new Error('仅支持可复用的 NovelAI 生图参数。');
  let comment: Record<string, unknown> = {};
  try { comment = asRecord(JSON.parse(meta.Comment ?? meta.comment ?? '{}')); }
  catch { throw new Error('图片的 NovelAI 参数格式损坏。'); }
  const parameters = [comment, asRecord(comment.parameters), asRecord(comment.extra_passthrough_testing)];
  if (parameters.some(fields =>
    (supplied(fields.request_type) && !['PromptGenerateRequest','GenerateRequest'].includes(String(fields.request_type))) ||
    (supplied(fields.action) && fields.action !== 'generate') ||
    imageOnlyFields.some(key => fields[key] != null) ||
    sources.some(key => supplied(fields[key])))) {
    throw new Error('图片依赖原始素材、参考图或其他生成操作，不能作为纯文生图批量复用。');
  }

  const { patch, captions, options } = selectedMetadata(report, new Set(metadataApplyKeys(report)));
  const missing = requiredFields.filter(key => patch[key] === undefined);
  if (missing.length) throw new Error('图片缺少可复用的关键参数：' + missing.join('、') + '。');
  if (!patch.positivePrompt?.trim() || patch.seedMode !== 'fixed')
    throw new Error('图片没有可复用的正向提示词或固定种子。');

  const params = normalizeGenerateParams(patch);
  const changed = [...requiredFields, 'noiseSchedule', 'cfgRescale', 'qualityPreset', 'transparentBackground', 'smea', 'smeaDyn'] as const;
  const adjusted = changed.filter(key => patch[key] !== undefined && patch[key] !== params[key]);
  if (adjusted.length)
    throw new Error('这些原始参数不受当前版本支持：' + adjusted.join('、') + '。');
  if (captions.length > maxNAICharacterPrompts(params.model))
    throw new Error('图片的角色提示词数量超过当前模型支持上限。');
  const warnings = [...report.warnings];
  const fallback = ['negativePrompt','noiseSchedule','cfgRescale','qualityPreset','ucPreset'].filter(key => !(key in patch));
  if (fallback.length) warnings.push('原图未记录以下可选参数，使用应用默认值：' + fallback.join('、') + '。');
  return { params, characterCaptions: captions.map(caption=>({...caption})), modelMode: options.modelMode ?? 'anime', warnings };
}
