import { NAI_PRECISE_REFERENCE_CAPTIONS, MAX_NAI_PRECISE_REFERENCE_STRENGTH } from "./types";
import { MAX_NAI_CHARACTER_PROMPTS, MAX_NAI_SEED, NAI_MODELS, NAI_SAMPLERS, type GenerateParams, type CharCaptionItem } from "./types";

type Schema = {
  title?: string;
  description?: string;
  default?: string | number | boolean;
  type?: "object" | "array" | "string" | "integer" | "number" | "boolean";
  items?: Schema;
  maxItems?: number;
  properties?: Record<string, Schema>;
  required?: string[];
  additionalProperties?: false;
  enum?: readonly (string | number)[];
  minimum?: number;
  maximum?: number;
  minLength?: number;
  maxLength?: number;
};

const text = (maxLength = 60_000): Schema => ({ type: "string", maxLength });
const identifier: Schema = { type: "string", minLength: 1, maxLength: 128 };
const integer = (minimum: number, maximum: number): Schema => ({ type: "integer", minimum, maximum });
const number = (minimum: number, maximum: number): Schema => ({ type: "number", minimum, maximum });
const choice = (values: readonly string[]): Schema => ({ type: "string", enum: values });
const object = (properties: Record<string, Schema>, required: string[] = []): Schema => ({
  type: "object", properties, required, additionalProperties: false,
});

export const MCP_PARAMETER_SCHEMA = object({
  model: { ...choice(NAI_MODELS.map(item => item.value)) },
  positivePrompt: text(), negativePrompt: text(), stylePrompt: text(),
  width: integer(64, 49_152), height: integer(64, 49_152), steps: integer(1, 50),
  cfgScale: number(0, 10), cfgRescale: number(0, 1),
  sampler: choice(NAI_SAMPLERS.map(item => item.value)),
  noiseSchedule: choice(["native", "karras", "exponential"]),
  seed: integer(0, MAX_NAI_SEED), seedMode: choice(["fixed", "random"]),
  ucPreset: { ...integer(0, 3), enum: [0, 1, 2, 3] },
  qualityPreset: choice(["standard", "light", "none"]),
  transparentBackground: { type: "boolean" }, smea: { type: "boolean" },
  smeaDyn: { type: "boolean" }, variety: { type: "boolean" }, fileNamePrefix: text(120),
});

const characterCaptions: Schema = {
  type: "array", maxItems: MAX_NAI_CHARACTER_PROMPTS,
  description: "编写多角色提示词时,一定要调用 get_prompt_guide,传入 topic: \"multi_character\",查看指南.整体替换角色列表,每项对应一个独立角色.省略时沿用桌面上的角色,初次生成时一定要传 [] 清空,防止之前的角色提示词污染.negativePrompt 默认为空.useCoords 默认为 false,x/y 默认均为 0.5,范围为 0(左/上)到 1(右/下).useCoords 为 true 时必须同时提供 x 和 y.仅设置参数或提交生图时更新桌面角色.",
  items: object({ prompt: { ...text(), minLength: 1 }, negativePrompt: text(), useCoords: { type: "boolean" }, x: number(0, 1), y: number(0, 1) }, ["prompt"]),
};

const readOnly = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const preciseReferences: Schema = {
  type: "array",
  description: "仅 V5 Full / V5 Curated 可指定精准参考.逐张提供桌面电脑上的 PNG/JPEG 绝对路径 path、类型 type 和强度 strength.省略沿用桌面设置,[] 表示本次不用精准参考.",
  items: object({ path: { ...text(32767), minLength: 1 }, type: choice(NAI_PRECISE_REFERENCE_CAPTIONS), strength: number(0, MAX_NAI_PRECISE_REFERENCE_STRENGTH) }, ["path", "type", "strength"]),
};
const write = { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false };

export const MCP_PROMPT_GUIDE_FILES = {
  multi_character: "multi-character.md",
  model_full: "model-full.md",
  model_medium: "model-medium.md",
  novelai_base: "novelai-base.md",
  novelai_desktop_mcp_base: "novelai-desktop-mcp-base.md",
} as const;

export const MCP_TOOLS = [
  {
    name: "get_prompt_guide",
    description: "按主题读取随应用附带的提示词指南,返回 Markdown 原文.novelai_base提供NovelAI知识.novelai_desktop_mcp_base提供mcp指南.multi_character 提供多角色提示词/动作配对和站位示例.model_full 和 model_medium 分别提供 NAI Diffusion V5 Full 和 V5 Full Medium 的参数/负面提示词和生成模板.!!!在使用本mcp生图前,应先查看novelai_base和novelai_desktop_mcp_base,然后根据用户选择的生图模型和是否多角色,来查看对应指南!!!",
    inputSchema: object({
      topic: {
        ...choice(Object.keys(MCP_PROMPT_GUIDE_FILES)),
        description: "指南主题.novelai_base 提供 NovelAI 平台知识(提示词结构/stylePrompt/背景/负面权重规则);novelai_desktop_mcp_base 提供 novelai-desktop MCP 工具语义与提交纪律;multi_character 提供多角色提示词/动作配对和站位示例;model_full 和 model_medium 分别提供 NAI Diffusion V5 Full 和 V5 Full Medium 的参数/负面提示词和生成模板.",
      },
    }, ["topic"]),
    annotations: readOnly,
  },
  {
    name: "get_state", description: "读取运行中的桌面应用的当前参数/账户摘要/共享队列和 MCP 任务.账户仅返回摘要,不包含凭据.", inputSchema: object({}), annotations: readOnly
  },
  {
    name: "set_parameters", description: "仅更新桌面工作台中的生图参数.宽高必须是 64 的倍数,总面积不得超过 3,145,728 像素.", inputSchema: object({
      parameters: MCP_PARAMETER_SCHEMA, charCaptions: characterCaptions, batchCount: integer(1,
        20)
    },
      [
        "parameters"
      ]), annotations: write
  },
  {
    name: "quote_generation", description: "使用当前参考图和可选的参数覆盖,对文生图批次报价.仅计算费用,报价可能是预估值,实际费用以扣费为准.", inputSchema: object({
      parameters: MCP_PARAMETER_SCHEMA, charCaptions: characterCaptions, preciseReferences, count: integer(1,
        20)
    }), annotations: readOnly
  },
  {
    name: "enqueue_generation", description: "向桌面共享队列提交 1-20 张文生图任务,立即返回任务 ID,报价在后台进行.requestId 必填,用于去重.提交结果未知时,用原 requestId 和原参数重试.get_job 确认整批失败后,要重新生成整批就用新 requestId.任一图片状态变为 failed,即可用 retry_job_image 按原 jobId 和序号补图,每次补图使用新的 requestId.maxAnlas 只限制提交前的报价,实际扣费可能不同.付费生图请求仅发送一次.", inputSchema: object({
      requestId: identifier, parameters: MCP_PARAMETER_SCHEMA, charCaptions: characterCaptions, preciseReferences, count: integer(1,
        20), maxAnlas: number(0,
          100_000)
    },
      [
        "requestId"
      ]), annotations: write
  },
  {
    name: "retry_job_image", description: "指定图片状态为 failed 时即可提交补图,包括原批次仍在运行时.补图单独报价,排到队尾,结果写回原位置.可用 parameters 修正该位置的正面,负面或风格提示词,用 charCaptions 替换该位置的角色提示词.省略时沿用该位置上次的设置.使用新的 requestId,超时重连时沿用此次补图的 ID 和参数.",
    inputSchema: object({ parameters: object({ positivePrompt: text(), negativePrompt: text(), stylePrompt: text() }), charCaptions: { ...characterCaptions, description: "只替换该位置的角色列表;传 [] 清空." }, jobId: identifier, position: { ...integer(1, 20), description: "get_job 返回的图片序号,从 1 开始." }, requestId: identifier }, ["jobId", "position", "requestId"]),
    annotations: write,
  },
  {
    name: "get_job",
    description: "查询生图任务的状态/报价/成功/失败/取消的图片数量,以及按原顺序排列的图片状态(slots)和成功图片 ID(outputIds).省略 timeoutMs 或设为 0 时立即返回当前状态.指定等待时间后,整批任务进入最终状态(completed/partial/failed 或 cancelled)时立即返回最终结果.等待超时则返回当前进度,后台任务继续运行,可用同一个 jobId 再次查询或等待.任务记录保留到桌面应用关闭或窗口重新加载.",
    inputSchema: object({
      jobId: { ...identifier, description: "enqueue_generation 返回的生图任务 ID." },
      timeoutMs: { ...integer(0, 25_000), description: "本次最多等待的毫秒数,取值 0-25000.省略或设为 0 时立即查询." },
    }, ["jobId"]),
    annotations: readOnly,
  },
  {
    name: "cancel_job", description: "取消 MCP 生图任务.报价中的任务直接结束,等待中的任务单独移除.取消正在生图的任务会停止整个共享队列,并清空其中所有等待任务,包括从桌面提交的任务.", inputSchema: object({
      jobId: identifier
    },
      [
        "jobId"
      ]), annotations: write
  },
  {
    name: "set_queue_paused", description: "暂停或恢复桌面共享队列.暂停在单张图片结束后生效,已发出的生图请求会正常完成.", inputSchema: object({
      paused: {
        type: "boolean"
      }
    },
      [
        "paused"
      ]), annotations: write
  },
  {
    name: "list_outputs", description: "按时间从新到旧列出已保存结果的元数据,可按日期或分组筛选.将结果 ID 传给 get_output_preview 即可读取预览图.", inputSchema: object({
      date: text(10), groupId: identifier, limit: integer(1,
        100), offset: integer(0,
          100_000)
    }), annotations: readOnly
  },
  {
    name: "get_output_preview", description: "按已有的历史记录 ID 读取已保存结果,返回限制尺寸的 PNG 缩略图,输出为 MCP 图像内容.", inputSchema: object({
      outputId: identifier, maxSize: integer(64,
        1536)
    },
      [
        "outputId"
      ]), annotations: readOnly
  },
  {
    name: "search_inspiration",
    description: "搜索本地灵感胶囊数据库中的画师、通用或角色标签.在同一条记录的文本字段中做不区分大小写的子串匹配.返回 entries 和全部匹配数 total,默认最多返回 3 条.查询角色外观或服装时,设置 ignoreLooksAndOutfit 为 false.",
    inputSchema: object({
      source: choice(["artist", "general", "character"]),
      query: {
        ...text(2000), minLength: 1,
        description: "保留 blue_hair 等多词标签中的下划线.默认以空格分隔关键词,所有关键词须命中同一条记录.开启高级搜索后按表达式匹配.",
      },
      advancedSearch: {
        type: "boolean", title: "高级搜索", default: false,
        description: "开启后用 () 分组、| 表示或、+ 表示且、- 放在关键词或括号前表示排除.优先级从高到低为 -、+、|.空格不隐含运算.例如 (blue_hair | black_hair) + -glasses.",
      },
      ignoreLooksAndOutfit: {
        type: "boolean", title: "忽略外观和服装", default: true,
        description: "默认开启,从返回结果中省略 looks(外观)和 outfit(服装)字段.设置为 false 可返回这两个字段.两者始终参与搜索匹配.",
      },
      limit: {
        type: "integer", enum: [3, 8, 0], default: 3,
        description: "默认返回前 3 条.设为 8 返回前 8 条,设为 0 返回全部匹配记录",
      },
    }, ["source", "query"]),
    annotations: readOnly,
  },
  {
    name: "roll_random_artist_string", description: "按事先设定的规则,抽取随机画师串.用户需先在桌面工具中配置规则.仅返回 prompt/count 和 shortages.", inputSchema: object({}), annotations: {
      ...readOnly, idempotentHint: false
    }
  },
];

export type McpToolName = typeof MCP_TOOLS[number]["name"];
export interface McpRequest { id: string; name: string; arguments: Record<string, unknown> }
export interface McpResponse { id: string; result?: McpToolResult; error?: string }
export interface McpToolResult {
  [key: string]: unknown;
  content: Array<{ type: "text"; text: string } | { type: "image"; data: string; mimeType: string }>;
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
}

export function mcpParameters(params: GenerateParams): Record<string, unknown> {
  return Object.fromEntries(Object.keys(MCP_PARAMETER_SCHEMA.properties!).map(key => [key, params[key as keyof GenerateParams]]));
}

export interface McpJob {
  id: string;
  requestId: string;
  status: "quoting" | "queued" | "running" | "completed" | "failed" | "cancelled" | "partial";
  count: number;
  completed: number;
  failed: number;
  cancelled: number;
  outputIds: string[];
  slots: { position: number; seed: number; prompts?: Partial<Pick<GenerateParams, "positivePrompt" | "negativePrompt" | "stylePrompt">>; charCaptions?: CharCaptionItem[]; status: "quoting" | "queued" | "running" | "completed" | "failed" | "cancelled"; outputIds: string[] }[];
  params: GenerateParams;
  charCaptions: CharCaptionItem[];
  quotedAnlas?: number;
  quoteSource?: string;
  maxAnlas?: number;
  message?: string;
  createdAt: string;
  updatedAt: string;
}

export function mcpResult(data: Record<string, unknown>): McpToolResult {
  return { content: [{ type: "text", text: JSON.stringify(data) }], structuredContent: data };
}

function validate(schema: Schema, value: unknown, path: string): void {
  if (schema.type === "array") {
    if (!Array.isArray(value)) throw new Error(`${path} must be an array.`);
    if (schema.maxItems !== undefined && value.length > schema.maxItems) throw new Error(`${path} exceeds the supported item count (${schema.maxItems}).`);
    value.forEach((item, index) => validate(schema.items!, item, `${path}[${index}]`));
    return;
  }
  if (schema.type === "object") {
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(`${path} must be an object.`);
    const fields = value as Record<string, unknown>;
    for (const key of schema.required ?? []) if (!(key in fields)) throw new Error(`${path}.${key} is required.`);
    for (const [key, child] of Object.entries(fields)) {
      if (!Object.hasOwn(schema.properties ?? {}, key)) throw new Error(`Unknown argument: ${path}.${key}.`);
      validate(schema.properties![key], child, `${path}.${key}`);
    }
    return;
  }
  if (schema.type === "integer" || schema.type === "number") {
    if (typeof value !== "number" || !Number.isFinite(value) || (schema.type === "integer" && !Number.isInteger(value))) throw new Error(`${path} must be a finite ${schema.type}.`);
    if (schema.minimum !== undefined && value < schema.minimum || schema.maximum !== undefined && value > schema.maximum) throw new Error(`${path} is outside the supported range.`);
  } else if (schema.type) {
    if (typeof value !== schema.type) throw new Error(`${path} must be a ${schema.type}.`);
    if (typeof value === "string" && (schema.minLength !== undefined && value.trim().length < schema.minLength || schema.maxLength !== undefined && value.length > schema.maxLength)) throw new Error(`${path} has an invalid length.`);
  }
  if (schema.enum && !schema.enum.includes(value as string | number)) throw new Error(`${path} has an unsupported value.`);
}

export function validateMcpCall(name: string, args: unknown): asserts args is Record<string, unknown> {
  const tool = MCP_TOOLS.find(item => item.name === name);
  if (!tool) throw new Error(`Unknown MCP tool: ${name}.`);
  validate(tool.inputSchema, args, "arguments");
  const date = (args as Record<string, unknown>).date;
  if (date !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(String(date))) throw new Error("date must use YYYY-MM-DD.");
}

export function validateMcpParameters(base: GenerateParams, patch: Record<string, unknown> = {}): void {
  validate(MCP_PARAMETER_SCHEMA, patch, "parameters");
  const width = (patch.width ?? base.width) as number;
  const height = (patch.height ?? base.height) as number;
  if (width % 64 || height % 64 || width * height > 3_145_728) throw new Error("Dimensions must be multiples of 64 with total area <= 3145728.");
}
