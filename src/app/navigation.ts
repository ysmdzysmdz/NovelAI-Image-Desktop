export const ACTIVE_TABS = [
  "generate",
  "i2i",
  "inpaint",
  "enhance",
  "postprocess",
  "metadata",
  "tools",
  "referencePresets",
  "onlineGallery",
] as const;

export type ActiveTab = (typeof ACTIVE_TABS)[number];

const ACTIVE_TAB_SET = new Set<string>(ACTIVE_TABS);

export function isActiveTab(value: unknown): value is ActiveTab {
  return typeof value === "string" && ACTIVE_TAB_SET.has(value);
}

export const GENERATION_CANVAS_SURFACES = {
  generate: "generate:t2i",
  i2i: "generate:i2i",
  enhance: "generate:enhance",
} as const;

export function isGenerationTab(tab: ActiveTab): tab is keyof typeof GENERATION_CANVAS_SURFACES {
  return Object.hasOwn(GENERATION_CANVAS_SURFACES, tab);
}

export function isWorkbenchTab(tab: ActiveTab): boolean {
  return isGenerationTab(tab) || tab === "inpaint" || tab === "postprocess";
}

export const WIDE_WORKSPACE_TABS = new Set<ActiveTab>([
  "metadata",
  "tools",
  "referencePresets",
  "onlineGallery",
]);
