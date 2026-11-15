import { MAX_NAI_SEED, NAI_MODELS, NAI_SAMPLERS, type GenerateParams, type CharCaptionItem } from "./types";

type Schema = {
  description?: string;
  type: "object" | "array" | "string" | "integer" | "number" | "boolean";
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
  model: { ...choice(NAI_MODELS.map(item => item.value)), description: "nai-diffusion-5-full-medium uses fixed 14 steps, k_euler_ancestral, ucPreset 0 (Heavy), and cfgRescale 0. Conflicting values within the schema ranges are normalized. cfgScale supports 0-10. Custom global and character negative prompts are not sent; local text is retained." },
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
  type: "array", maxItems: 32,
  description: "Replace the complete character prompt list. Omit to keep desktop characters; [] clears them. V4/V4.5 allow 6, V5 allows 32, older models allow none. Each item is a separate character, not part of the global prompt. negativePrompt defaults to empty (ignored by Medium); useCoords defaults to false, x/y to 0.5. Coordinates range from 0 (left/top) to 1 (right/bottom). When useCoords is true, both x and y are required. Quotes do not modify the desktop; set/enqueue update it.",
  items: object({ prompt: { ...text(), minLength: 1 }, negativePrompt: text(), useCoords: { type: "boolean" }, x: number(0, 1), y: number(0, 1) }, ["prompt"]),
};

const readOnly = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const write = { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false };

export const MCP_TOOLS = [
  { name: "search_inspiration", description: "Search the desktop Inspiration Capsules local data. Primarily used to identify the looks and outfit associated with a character tag, and to look up whether a general tag is recorded as a standard Danbooru tag in the local catalog. Local lookup is not live Danbooru verification; no match does not prove a tag is nonstandard. Select artist, general or character. Space-separated keywords are intersected (AND), case-insensitive substring matching across all fields except count; preserve underscores inside tags, e.g. blue_hair long_hair. Returns tag and original string fields: artist has tag/aliases/count/notes; general adds zh/category_l1/category_l2; character adds zh/series/looks/outfit. Returns only entries (limit defaults to 3; 0 returns all matches, 3 returns at most three) and total (the full match count). Prefer limit=3 to avoid excessive results consuming agent context; use limit=0 only when all matching data is explicitly needed. Empty fields mean no recorded data. Read-only; does not change prompts or generate images.", inputSchema: object({ source: choice(["artist", "general", "character"]), query: { ...text(2000), minLength: 1, description: "One or more whitespace-separated keywords; use underscore_style within multiword tags. All keywords must match the same entry." }, limit: { type: "integer", enum: [0, 3], description: "0 returns all matching entries; 3 returns at most the first three. Defaults to 3. Prefer 3 to avoid large responses consuming context. Use 0 only when all matching records are needed. total always counts all matches." } }, ["source", "query"]), annotations: readOnly },
  { name: "roll_random_artist_string", description: "Roll a random artist string using the Random Artist String desktop tool's current session group selections, rating/keyword filters, count/weight ranges and fixed prompt. Returns prompt, count and shortages. Configure conditions in the desktop tool first. Does not modify generation parameters or generate images.", inputSchema: object({}), annotations: { ...readOnly, idempotentHint: false } },
  { name: "get_state", description: "Read the desktop's live parameters, account summary (never credentials), shared queue, and MCP jobs. The app must be running.", inputSchema: object({}), annotations: readOnly },
  { name: "set_parameters", description: "Update the visible desktop generation parameters. Dimensions must be multiples of 64 with total area <= 3145728. Does not generate images.", inputSchema: object({ parameters: MCP_PARAMETER_SCHEMA, charCaptions: characterCaptions, batchCount: integer(1, 20) }, ["parameters"]), annotations: write },
  { name: "quote_generation", description: "Quote a text-to-image batch with the current references and optional parameter overrides, without generating. Quotes can be estimates; actual charges may differ.", inputSchema: object({ parameters: MCP_PARAMETER_SCHEMA, charCaptions: characterCaptions, count: integer(1, 20) }), annotations: readOnly },
  { name: "enqueue_generation", description: "Submit 1-20 text-to-image images to the desktop's shared queue. Returns a job ID immediately while pricing runs. REQUIRED requestId is an idempotency key: reuse it with identical arguments after timeout/reconnect; never automatically resubmit failures with a new key. maxAnlas limits the upfront quote, not actual final charges. Does not retry paid image requests.", inputSchema: object({ requestId: identifier, parameters: MCP_PARAMETER_SCHEMA, charCaptions: characterCaptions, count: integer(1, 20), maxAnlas: number(0, 100_000) }, ["requestId"]), annotations: write },
  { name: "get_job", description: "Read an MCP job's status, quoted cost, completed/failed/cancelled counts and output IDs. Job records last until the app closes or reloads.", inputSchema: object({ jobId: identifier }, ["jobId"]), annotations: readOnly },
  { name: "cancel_job", description: "Cancel an MCP job. A waiting job is removed individually. Cancelling a running job stops the entire shared generation run and clears all its waiting jobs, including desktop jobs. Cancelling during pricing sends no images.", inputSchema: object({ jobId: identifier }, ["jobId"]), annotations: write },
  { name: "set_queue_paused", description: "Pause/resume the shared desktop queue between images. An image already in flight finishes normally.", inputSchema: object({ paused: { type: "boolean" } }, ["paused"]), annotations: write },
  { name: "list_outputs", description: "List saved output metadata newest first, optionally by date/group. Use output IDs with get_output_preview; no arbitrary file paths are accepted.", inputSchema: object({ date: text(10), groupId: identifier, limit: integer(1, 100), offset: integer(0, 100_000) }), annotations: readOnly },
  { name: "get_output_preview", description: "Return a bounded PNG thumbnail of a saved output as MCP image content. Accepts only an existing history ID.", inputSchema: object({ outputId: identifier, maxSize: integer(64, 1536) }, ["outputId"]), annotations: readOnly },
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
  } else {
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
