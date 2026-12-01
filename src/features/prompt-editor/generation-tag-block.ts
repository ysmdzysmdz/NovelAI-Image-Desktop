import { splitPromptTags } from "./prompt-weight";

export interface GenerationTagBlockRule {
  defaultsVersion?: 1;
  enabled: boolean;
  checkCharacterPairs: boolean;
  tags: string;
  reason: string;
}

export const DEFAULT_GENERATION_TAG_BLOCK: GenerationTagBlockRule = {
  defaultsVersion: 1,
  enabled: true,
  checkCharacterPairs: true,
  tags: [
    "eyebrows", "looking_away", "uniform", "areolae", "hashtag-only_commentary",
    "light", "overwatch_1", "millennium_science_school_logo", "multicolored_background", "leg_grab",
    "ribs", "pose", "machinery", "alternate_hair_length", "alternate_form",
    "crotch", "flower_ornament", "foot_up", "patterned_clothing", "bikini_pull",
    "multicolored_clothes", "fur", "wall", "shiny", "oni_horns",
    "official_alternate_hair_length", "mob_x_character", "grabbing", "armored_gloves", "action_shot",
    "pot", "framed", "costume", "lights", "inset",
    "spirit", "friends", "mascot", "visor", "untied",
    "extra", "messy", "hair_strand", "gradient_skin", "visible_air",
    "trinity_general_school_logo", "holding_person", "thigh_grab", "stain", "stone",
    "diadem", "blade", "overwatch_2", "clothes", "pouty_lips",
    "patterned", "wood", "psychic", "alternate_body_size", "watching",
    "in_heat", "ink\\_(medium)", "action", "brush", "texture",
    "cloth", "nippleless_clothes", "gehenna_academy_logo", "pilot_suit", "gleam",
    "washing", "black_straps", "markings", "turret", "beach_chair",
    "multiple_straps", "hidden_face", "ornament", "gesture", "hidden_eyes",
    "container", "pegasus_knight_uniform\\_(fire_emblem)", "abydos_high_school_logo", "hand_gesture", "accessories",
    "fume", "in_water", "touching", "covering_chest", "alternate_design",
    "alternate_height", "symbol", "pointy_hat", "lifting", "beam",
    "knot", "bookbag", "traditional_clothes", "white_uniform", "stance",
    "hoop", "no_testicles", "red_winter_federal_academy_logo", "finger_touching", "platform",
    "harsh_words", "schale_logo", "vegetation", "scribble", "character_and_own_depiction",
    "av_idol", "animal_hair_ornament", "held_up", "ground_vehicle", "alt-ification",
    "pixels", "lace-up", "wildhunt_art_academy_logo", "kerchief", "highlander_railway_academy_logo",
    "jaws", "gripping_clothes", "faceplate", "swinging", "glove_nails",
    "wooden_deck", "arius_branch_school_logo", "valkyrie_police_academy_logo", "limbs", "shanhaijing_secondary_school_logo",
    "sweater_jacket", "hand_on_another's_mouth", "music", "mechanical", "odyssey_maritime_school_logo",
  ].join(","),
  reason: "这些tag被danbooru废弃,常见原因:1.英文一词多义,含义不明2.含义太宽泛模糊,改用更精准的tag",
};

export function normalizeGenerationTagBlock(value: unknown): GenerationTagBlockRule {
  const rule = value as Partial<GenerationTagBlockRule> | null | undefined;
  // Older installations persisted the empty, disabled rule even when untouched.
  const legacyDefault = !rule?.defaultsVersion && rule?.enabled === false && rule.tags === "" && rule.reason === "";
  const defaults = DEFAULT_GENERATION_TAG_BLOCK;
  return {
    defaultsVersion: 1,
    enabled: legacyDefault || typeof rule?.enabled !== "boolean" ? defaults.enabled : rule.enabled,
    checkCharacterPairs: rule?.checkCharacterPairs !== false,
    tags: !legacyDefault && typeof rule?.tags === "string" ? rule.tags.trim() : defaults.tags,
    reason: !legacyDefault && typeof rule?.reason === "string" ? rule.reason.trim() : defaults.reason,
  };
}

const tagKey = (tag: string) => tag.replace(/[_\s]+/g, " ").trim().toLowerCase();
// Delimiters can straddle multiple comma-separated tags in a weighted group.
const openingWeight = /^(?:\s*[\[{]|\s*[+-]?(?:\d+(?:\.\d*)?|\.\d+)::)+/;
const closingWeight = /(?:[\]}]\s*|::\s*)+$/;

export function findBlockedGenerationTags(tags: string, prompts: readonly string[]): string[] {
  const blocked = new Map<string, string>();
  for (const tag of splitPromptTags(tags.replace(/，/g, ","))) {
    const key = tagKey(tag.replace(/\\_/g, "_"));
    if (key && !blocked.has(key)) blocked.set(key, tag);
  }
  const matched = new Set<string>();
  for (const prompt of prompts) {
    const [tagSection] = prompt.split(/\btext:/i, 1);
    for (const tag of splitPromptTags(tagSection.replace(/[，\r\n\u2028\u2029]+/g, ","))) {
      const key = tagKey(tag.replace(openingWeight, "").replace(closingWeight, "").replace(/\\_/g, "_"));
      const label = blocked.get(key);
      if (label) matched.add(label);
    }
  }
  return [...matched];
}

export function findMissingCharacterPairs(characters: readonly { prompt: string; index: number }[]) {
  type Marker = { index: number; missing: string };
  const pairs = new Map<string, { target: Marker[]; source: Marker[] }>();
  for (const { prompt, index } of characters) {
    for (const raw of prompt.split(/[,，\r\n\u2028\u2029]+/)) {
      const tag = raw.trim().replace(openingWeight, "").replace(closingWeight, "").trim();
      const match = /^(target|source)#(.+)$/i.exec(tag);
      if (!match) continue;
      const name = match[2].trim();
      const key = tagKey(name);
      const pair = pairs.get(key) ?? { target: [], source: [] };
      const target = match[1].toLowerCase() === "target";
      const markers = target ? pair.target : pair.source;
      markers.push({ index, missing: (target ? "source#" : "target#") + name });
      pairs.set(key, pair);
    }
  }
  return [...pairs.values()].flatMap(({ target, source }) =>
    target.length > source.length ? target.slice(source.length) : source.slice(target.length));
}
