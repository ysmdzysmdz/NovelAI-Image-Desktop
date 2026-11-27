import { app } from "electron";
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type { AppSettings, StylePromptPreviewImage } from "../../src/shared/types";
import { toLocalMediaUrl } from "./local-media-protocol";
import { canonicalDataPath } from "./update-output-protection";
import { emptyPresetLibrary, readPresetLibrary, presetImageStorageId } from "./preset-library";
export { presetImageStorageId } from "./preset-library";

export function defaultPresetImageDirectory(userDataRoot = app.getPath("userData")) {
  return path.join(userDataRoot, "style-prompt-previews");
}

/** Recognize app-owned subfolders without treating unrelated user folders as presets. */
export function isPresetImageFolder(name: string, settings: AppSettings) {
  if (!/^[a-zA-Z0-9_-]+$/.test(name)) return false;
  if (settings.stylePromptPresets.some(preset => presetImageStorageId(preset.id) === name)
    || settings.positivePromptPresets.some(preset => presetImageStorageId(`positive-prompt-${preset.id}`) === name)) return true;
  return /^(positive-prompt-)?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(name);
}

function contains(root: string, target: string) {
  const relative = path.relative(root, target);
  return relative === "" || (!relative.startsWith(`..${path.sep}`) && relative !== ".." && !path.isAbsolute(relative));
}

/** Copy before committing the setting; originals remain available for recovery. */
export function relocatePresetImageDirectory(
  settings: AppSettings,
  target: string,
  commit: (settings: AppSettings) => void,
  copyExisting = true,
): AppSettings {
  const source = settings.presetImageDir;
  const sourceRoot = canonicalDataPath(source);
  const targetRoot = canonicalDataPath(target);
  if (sourceRoot === targetRoot) {
    const next = { ...settings, presetImageDir: target };
    commit(next);
    return next;
  }
  if (contains(sourceRoot, targetRoot) || contains(targetRoot, sourceRoot)) {
    throw new Error("提示词预设目录不能与当前目录互相包含，请选择独立的文件夹。");
  }

  if (!copyExisting) {
    fs.mkdirSync(target, { recursive: true });
    const probe = path.join(target, `.write-test-${randomUUID()}`);
    fs.writeFileSync(probe, "", { flag: "wx" });
    fs.unlinkSync(probe);
    const next: AppSettings = { ...settings, presetImageDir: target, ...(readPresetLibrary(target) ?? emptyPresetLibrary()) };
    commit(next);
    return next;
  }

  const copies: Array<{ source: string; target: string }> = [];
  const previousCopies: Array<{ file: string; backup: string }> = [];
  const remap = (image: StylePromptPreviewImage, directory: string) => {
    const filePath = path.join(directory, path.basename(image.filePath));
    return { ...image, filePath, fileUrl: toLocalMediaUrl(filePath) };
  };

  if (fs.existsSync(source)) {
    for (const entry of fs.readdirSync(source, { withFileTypes: true })) {
      if (!isPresetImageFolder(entry.name, settings)) continue;
      if (entry.isSymbolicLink()) throw new Error("提示词预设目录中存在链接，请选择普通文件夹。");
      if (!entry.isDirectory()) continue;
      const from = path.join(source, entry.name);
      const to = path.join(target, entry.name);
      if (fs.existsSync(to) && (!fs.lstatSync(to).isDirectory() || fs.lstatSync(to).isSymbolicLink())) {
        throw new Error(`目标位置存在同名文件或链接：${to}`);
      }
      const sourceFiles = fs.readdirSync(from, { withFileTypes: true });
      const sourceNames = new Set(sourceFiles.map(file => file.name.toLowerCase()));
      if (fs.existsSync(to)) {
        for (const file of fs.readdirSync(to, { withFileTypes: true })) {
          if (!file.isFile() || !/\.(png|jpe?g|webp)$/i.test(file.name) || sourceNames.has(file.name.toLowerCase())) continue;
          // Returning to a previous root must not resurrect deleted previews.
          // Keep its stale copies under names that reconciliation ignores.
          const filePath = path.join(to, file.name);
          previousCopies.push({ file: filePath, backup: `${filePath}.previous-${randomUUID()}` });
        }
      }
      for (const file of sourceFiles) {
        if (!/\.(png|jpe?g|webp)$/i.test(file.name)) continue;
        if (!file.isFile()) throw new Error(`预设图片不是普通文件：${file.name}`);
        const sourceFile = path.join(from, file.name);
        const targetFile = path.join(to, file.name);
        if (fs.existsSync(targetFile)) {
          if (!fs.lstatSync(targetFile).isFile() || fs.lstatSync(targetFile).isSymbolicLink()
            || !fs.readFileSync(sourceFile).equals(fs.readFileSync(targetFile))) {
            throw new Error(`目标目录有不同内容的同名图片，请选择其他目录：${file.name}`);
          }
        } else copies.push({ source: sourceFile, target: targetFile });
      }
    }
  }

  const next: AppSettings = {
    ...settings, presetImageDir: target,
    stylePromptPresets: settings.stylePromptPresets.map(preset => ({ ...preset,
      previewImages: preset.previewImages?.map(image => remap(image, path.join(target, presetImageStorageId(preset.id)))),
    })),
    positivePromptPresets: settings.positivePromptPresets.map(preset => ({ ...preset,
      previewImages: preset.previewImages?.map(image => remap(image, path.join(target, presetImageStorageId(`positive-prompt-${preset.id}`)))),
    })),
  };
  const created: string[] = [];
  const displaced: typeof previousCopies = [];
  fs.mkdirSync(target, { recursive: true });
  const probe = path.join(target, `.write-test-${randomUUID()}`);
  fs.writeFileSync(probe, "", { flag: "wx" });
  fs.unlinkSync(probe);
  try {
    for (const previous of previousCopies) {
      fs.renameSync(previous.file, previous.backup);
      displaced.push(previous);
    }
    for (const copy of copies) {
      fs.mkdirSync(path.dirname(copy.target), { recursive: true });
      fs.copyFileSync(copy.source, copy.target, fs.constants.COPYFILE_EXCL);
      created.push(copy.target);
    }
    commit(next);
    return next;
  } catch (error) {
    for (const file of created.reverse()) {
      try { fs.unlinkSync(file); } catch { /* Original remains at source. */ }
    }
    for (const previous of displaced.reverse()) {
      try { fs.renameSync(previous.backup, previous.file); } catch { /* Backup remains recoverable. */ }
    }
    throw error;
  }
}
