import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { atomicWriteFileSync } from "./atomic-json-file";

export const GALLERY_REPLIES_FILENAME = "local-gallery-ai-replies.json";

export type GalleryReplyGroup = { key: string; imagePaths: string[] };

function replyStorePath(database: string): string {
  return path.join(database, "data", GALLERY_REPLIES_FILENAME);
}

function replyKey(database: string, imagePath: string): string {
  const relative = path.relative(database, imagePath);
  if (!relative.startsWith(`img${path.sep}`)) throw new Error("请选择当前图库中的原图。");
  return relative.split(path.sep).join("/");
}

function isRegularReplyFile(file: string): boolean {
  const stat = fs.lstatSync(file, { throwIfNoEntry: false });
  if (stat && !stat.isFile()) throw new Error("AI 回答记录必须是普通文件。");
  return !!stat;
}

function readReplies(file: string): Record<string, string> {
  if (!isRegularReplyFile(file)) return {};
  const data: unknown = JSON.parse(fs.readFileSync(file, "utf8"));
  if (!data || typeof data !== "object" || Array.isArray(data)
    || Object.values(data).some(reply => typeof reply !== "string")) throw new Error("AI 回答记录格式无效。");
  return data as Record<string, string>;
}

function writeReplies(file: string, replies: Record<string, string>) {
  atomicWriteFileSync(file, JSON.stringify(replies, null, 2) + "\n");
}

function readLegacyReply(imagePath: string, userDataDirectory: string): string | undefined {
  const nativePath = process.platform === "win32" ? imagePath.toLowerCase() : imagePath;
  const legacyFilename = createHash("sha256").update(nativePath).digest("hex") + ".txt";
  const legacy = path.join(userDataDirectory, "local-gallery-ai-replies", legacyFilename);
  return isRegularReplyFile(legacy) ? fs.readFileSync(legacy, "utf8") : undefined;
}

export function readGalleryAiReply(database: string, imagePath: string, userDataDirectory: string, group?: GalleryReplyGroup): string {
  const imageKey = replyKey(database, imagePath);
  const key = group?.key ?? imageKey;
  const file = replyStorePath(database);
  const replies = readReplies(file);
  if (Object.hasOwn(replies, key)) return replies[key];

  const earlierReplies = new Set<string>();
  for (const original of group?.imagePaths ?? [imagePath]) {
    const originalKey = replyKey(database, original);
    const reply = Object.hasOwn(replies, originalKey) ? replies[originalKey] : readLegacyReply(original, userDataDirectory);
    if (reply !== undefined) earlierReplies.add(reply);
    delete replies[originalKey];
  }
  if (!earlierReplies.size) return "";
  const reply = [...earlierReplies].filter(Boolean).join("\n\n---\n\n");
  replies[key] = reply;
  writeReplies(file, replies);
  return reply;
}

export function saveGalleryAiReply(database: string, imagePath: string, reply: string, group?: GalleryReplyGroup) {
  const imageKey = replyKey(database, imagePath);
  const file = replyStorePath(database);
  const replies = readReplies(file);
  for (const original of group?.imagePaths ?? []) delete replies[replyKey(database, original)];
  replies[group?.key ?? imageKey] = reply;
  writeReplies(file, replies);
}

export function preserveGalleryAiReplies(database: string, incoming: string) {
  const file = replyStorePath(database);
  if (isRegularReplyFile(file)) fs.copyFileSync(file, replyStorePath(incoming), fs.constants.COPYFILE_EXCL);
}
