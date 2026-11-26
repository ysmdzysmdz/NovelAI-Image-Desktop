"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.readWithBackupRecoverySync = exports.rotateBackupsSync = exports.atomicWriteFileSync = void 0;
exports.migrateLegacyInstalledOutput = migrateLegacyInstalledOutput;
exports.defaultImageToTextPromptDir = defaultImageToTextPromptDir;
exports.defaultLocalGalleryDir = defaultLocalGalleryDir;
exports.defaultLocalDataDir = defaultLocalDataDir;
exports.defaultSettings = defaultSettings;
exports.readStore = readStore;
exports.writeStore = writeStore;
exports.getSettings = getSettings;
exports.getSetting = getSetting;
exports.setSetting = setSetting;
exports.getToken = getToken;
exports.setToken = setToken;
exports.clearToken = clearToken;
exports.getAccountSummary = getAccountSummary;
exports.setAccountSummary = setAccountSummary;
exports.addHistory = addHistory;
exports.fileExists = fileExists;
exports.fileExistsWithDirectoryCache = fileExistsWithDirectoryCache;
exports.findMovedHistoryFile = findMovedHistoryFile;
exports.pruneMissingHistoryItem = pruneMissingHistoryItem;
exports.getHistory = getHistory;
exports.getHistoryDates = getHistoryDates;
exports.removeHistory = removeHistory;
exports.updateHistoryItem = updateHistoryItem;
exports.getHistoryGroups = getHistoryGroups;
exports.ensureHistoryGroup = ensureHistoryGroup;
exports.createHistoryGroup = createHistoryGroup;
exports.renameHistoryGroup = renameHistoryGroup;
exports.deleteHistoryGroup = deleteHistoryGroup;
exports.setHistoryGroup = setHistoryGroup;
const external_prompt_sources_1 = require("../../src/shared/external-prompt-sources");
const atomic_json_file_1 = require("./atomic-json-file");
var atomic_json_file_2 = require("./atomic-json-file");
Object.defineProperty(exports, "atomicWriteFileSync", { enumerable: true, get: function () { return atomic_json_file_2.atomicWriteFileSync; } });
Object.defineProperty(exports, "rotateBackupsSync", { enumerable: true, get: function () { return atomic_json_file_2.rotateBackupsSync; } });
Object.defineProperty(exports, "readWithBackupRecoverySync", { enumerable: true, get: function () { return atomic_json_file_2.readWithBackupRecoverySync; } });
const prompt_colors_1 = require("../../src/features/prompt-editor/prompt-colors");
const credential_vault_1 = require("./credential-vault");
const update_output_protection_1 = require("./update-output-protection");
const output_recovery_1 = require("./output-recovery");
const electron_1 = require("electron");
const crypto_1 = __importDefault(require("crypto"));
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const local_media_protocol_1 = require("./local-media-protocol");
const style_preset_rating_1 = require("../../src/shared/style-preset-rating");
const positive_prompt_presets_1 = require("../../src/features/presets/positive-prompt-presets");
const app_mode_1 = require("./app-mode");
const preset_image_directory_1 = require("./preset-image-directory");
const preset_gallery_storage_1 = require("./preset-gallery-storage");
const preset_library_1 = require("./preset-library");
const image_to_text_prompts_1 = require("../../src/shared/image-to-text-prompts");
const github_repository_1 = require("../../src/shared/github-repository");
const local_gallery_1 = require("../../src/shared/local-gallery");
const inspiration_1 = require("../../src/shared/inspiration");
let cache = null;
function storePath() {
    return path_1.default.join(electron_1.app.getPath("userData"), "novelai-image-desktop.json");
}
// --- At-rest encryption for credentials -------------------------------------
// The NovelAI token and the third-party AI keys are encrypted with Electron's
// safeStorage (OS keychain / DPAPI) before being written to disk. The in-memory
// cache always holds plaintext; only the JSON file holds ciphertext. Existing
// plaintext stores are transparently migrated on the next write.
const credentialVault = new credential_vault_1.CredentialVault(electron_1.safeStorage);
const SUPPORTED_LANGUAGES = new Set(["zh-CN", "zh-TW", "en-US", "ja-JP", "ko-KR"]);
const IMAGE_DIRECTORY_LABELS = {
    outputDir: "输出目录",
    presetImageDir: "预设图片目录",
    presetGalleryDir: "风格预设链接和作品图目录",
    onlineGalleryDownloadDir: "在线画廊下载目录",
    wallpaperDir: "壁纸目录",
};
function normalizeLanguage(value) {
    return typeof value === "string" && SUPPORTED_LANGUAGES.has(value) ? value : "zh-CN";
}
function encryptForDisk(data, preserveLegacyPresets = false) {
    // Generation history is session-only; never serialize it, including recovery writes.
    const { history: _history, ...persistent } = data;
    const clone = { ...persistent, settings: { ...data.settings } };
    clone.token = credentialVault.encode("token", clone.token);
    delete clone.settings.credentialIssues;
    const settings = clone.settings;
    if (!preserveLegacyPresets)
        for (const key of preset_library_1.PRESET_LIBRARY_KEYS)
            delete settings[key];
    for (const key of credential_vault_1.SENSITIVE_SETTING_KEYS) {
        settings[key] = credentialVault.encode(key, settings[key]);
    }
    clone.settings.externalPromptSources = (clone.settings.externalPromptSources ?? []).map(source => ({ ...source, apiKey: credentialVault.encode(`external:${source.id}`, source.apiKey) }));
    return clone;
}
function decryptFromDisk(raw) {
    credentialVault.reset();
    const clone = { ...raw };
    if (typeof clone.token === "string")
        clone.token = credentialVault.decode("token", clone.token);
    if (clone.settings) {
        clone.settings = { ...clone.settings };
        const settings = clone.settings;
        if (Array.isArray(clone.settings.externalPromptSources))
            clone.settings.externalPromptSources = clone.settings.externalPromptSources.map(source => ({ ...source, apiKey: credentialVault.decode(`external:${source.id}`, source.apiKey) }));
        for (const key of credential_vault_1.SENSITIVE_SETTING_KEYS) {
            const current = settings[key];
            if (typeof current === "string")
                settings[key] = credentialVault.decode(key, current);
        }
    }
    return clone;
}
// Generated images are user data, not application files. Keeping them beside an
// installed EXE lets NSIS/electron-updater remove them while replacing the old
// application directory. Always use the OS Pictures folder for every build.
function defaultOutputDir() {
    return path_1.default.join(electron_1.app.getPath("pictures"), "NovelAI Image Desktop");
}
/** Kept as a public compatibility entry point for older migration fixtures. */
function migrateLegacyInstalledOutput(data, oldRoot, newRoot, installerBackupRoot) {
    return (0, output_recovery_1.migrateInstalledOutputData)(data, oldRoot, newRoot, installerBackupRoot);
}
function migrateLegacyInstalledOutputForCurrentApp(data) {
    const install = (0, app_mode_1.installedAppDir)();
    // Older installers wrote recovery copies under this legacy backup name.
    return (0, output_recovery_1.migrateInstalledOutputData)(data, path_1.default.join(install, "outputs"), defaultOutputDir(), path_1.default.join(electron_1.app.getPath("pictures"), "Langbai NovelAI Studio Update Backup"), install);
}
function defaultImageToTextPromptDir() {
    return path_1.default.join(electron_1.app.getPath("userData"), "image-to-text-prompts");
}
function defaultLocalGalleryDir() {
    return path_1.default.join(electron_1.app.getPath("userData"), "local-gallery");
}
function defaultLocalDataDir() {
    return path_1.default.join(electron_1.app.getPath("userData"), "inspiration");
}
function defaultSettings() {
    return {
        language: "zh-CN",
        outputDir: defaultOutputDir(),
        localDataDir: defaultLocalDataDir(),
        inspirationRepository: inspiration_1.DEFAULT_INSPIRATION_REPOSITORY,
        wallpaperDir: path_1.default.join(electron_1.app.getPath("pictures"), "NovelAI Wallpapers"),
        presetImageDir: (0, preset_image_directory_1.defaultPresetImageDirectory)(),
        presetGalleryDir: path_1.default.join(electron_1.app.getPath("userData"), "style-preset-gallery"),
        imageToTextPromptDir: defaultImageToTextPromptDir(),
        imageToTextPromptRepository: image_to_text_prompts_1.DEFAULT_IMAGE_TO_TEXT_PROMPT_REPOSITORY,
        localGalleryDir: defaultLocalGalleryDir(),
        localGalleryRepository: local_gallery_1.DEFAULT_LOCAL_GALLERY_REPOSITORY,
        onlineGalleryDownloadDir: "",
        logDir: "",
        apiBaseUrl: "https://api.novelai.net",
        imageBaseUrl: "https://image.novelai.net",
        allowCustomEndpoint: false,
        allowCustomEndpointFallback: false,
        proxyMode: "auto",
        proxyUrl: "",
        proxyForNai: true,
        proxyForMcp: true,
        proxyForTranslate: true,
        proxyForGitHubDownloads: true,
        theme: "mist",
        reduceMotion: false,
        fontFamily: "",
        textareaFontSize: 0,
        promptLineColors: [...prompt_colors_1.DEFAULT_PROMPT_COLORS],
        promptSelectionColor: prompt_colors_1.DEFAULT_PROMPT_SELECTION_COLOR,
        autoComplete: true,
        promptDataSources: ["artist", "general", "character"],
        weightHighlight: true,
        promptRandomizer: true,
        superDrop: true,
        streamPreviewEnabled: true,
        showFloatingToolbar: true,
        historyJumpAfterGenerate: true,
        historyRetentionDays: 30,
        loggingEnabled: true,
        keepImageMetadata: true,
        backupDir: "",
        externalPromptSources: [],
        tagServerUrl: "",
        tagServerApiKey: "",
        tagServerType: "rest",
        tagServerCommand: "",
        tagServerArgs: "",
        tagServerTool: "search_tags",
        activeHistoryGroupId: "",
        generationGroupId: "",
        modelMode: "anime",
        imageNameTemplate: "{date}_{seq}_{model}",
        standbyBackgroundImage: "",
        standbyEnabled: true,
        autoNormalizeStylePrompt: true,
        stylePromptPresets: [],
        stylePromptPresetGroups: ["Default"],
        randomArtistDefaultGroups: [],
        randomArtistGroupDefaults: {},
        randomArtistFixedDefault: { fixed: "", position: "start" },
        positivePromptPresets: [],
        lastGenerationState: null,
        persistGenerateParams: true,
        persistI2IParams: true,
        persistInpaintParams: true,
        persistUpscaleParams: true,
        persistDirectorParams: true,
    };
}
function normalize(raw) {
    const defaults = defaultSettings();
    const rawSettings = (raw?.settings ?? {});
    const settings = { ...defaults, ...rawSettings };
    if (typeof settings.proxyForGitHubDownloads !== "boolean")
        settings.proxyForGitHubDownloads = defaults.proxyForGitHubDownloads;
    if (typeof settings.localDataDir !== "string" || !path_1.default.isAbsolute(settings.localDataDir))
        settings.localDataDir = defaults.localDataDir;
    settings.inspirationRepository = (0, github_repository_1.parseGitHubRepository)(settings.inspirationRepository)
        ? settings.inspirationRepository.trim() : defaults.inspirationRepository;
    settings.imageToTextPromptDir = typeof settings.imageToTextPromptDir === "string" && path_1.default.isAbsolute(settings.imageToTextPromptDir.trim())
        ? settings.imageToTextPromptDir.trim() : defaults.imageToTextPromptDir;
    settings.imageToTextPromptRepository = (0, github_repository_1.parseGitHubRepository)(settings.imageToTextPromptRepository)
        ? settings.imageToTextPromptRepository.trim() : defaults.imageToTextPromptRepository;
    settings.localGalleryDir = typeof settings.localGalleryDir === "string" && path_1.default.isAbsolute(settings.localGalleryDir.trim())
        ? settings.localGalleryDir.trim() : defaults.localGalleryDir;
    settings.localGalleryRepository = (0, github_repository_1.parseGitHubRepository)(settings.localGalleryRepository)
        ? settings.localGalleryRepository.trim() : defaults.localGalleryRepository;
    // Collapse legacy switches once: a previously disabled feature stays disabled.
    const legacyStandby = rawSettings;
    settings.standbyEnabled = typeof rawSettings.standbyEnabled === "boolean"
        ? rawSettings.standbyEnabled
        : !["standbyOnMinimize", "standbyOnTaskView", "standbySystemPreview"].some(key => legacyStandby[key] === false);
    for (const key of ["standbyOnMinimize", "standbyOnTaskView", "standbySystemPreview"]) {
        delete settings[key];
    }
    settings.externalPromptSources = (0, external_prompt_sources_1.externalPromptSources)(rawSettings);
    settings.wallpaperDir = typeof settings.wallpaperDir === "string" && settings.wallpaperDir.trim()
        ? settings.wallpaperDir.trim() : defaults.wallpaperDir;
    settings.presetImageDir = typeof settings.presetImageDir === "string" && settings.presetImageDir.trim()
        ? settings.presetImageDir.trim() : defaults.presetImageDir;
    settings.presetGalleryDir = typeof settings.presetGalleryDir === "string" && settings.presetGalleryDir.trim()
        ? settings.presetGalleryDir.trim() : defaults.presetGalleryDir;
    settings.theme = "mist";
    settings.promptSelectionColor = typeof settings.promptSelectionColor === "string" ? (0, prompt_colors_1.normalizeRgb)(settings.promptSelectionColor) ?? prompt_colors_1.DEFAULT_PROMPT_SELECTION_COLOR : prompt_colors_1.DEFAULT_PROMPT_SELECTION_COLOR;
    settings.promptLineColors = (0, prompt_colors_1.normalizePromptColors)(settings.promptLineColors);
    settings.fontFamily = typeof settings.fontFamily === "string" ? settings.fontFamily.slice(0, 256) : defaults.fontFamily;
    settings.textareaFontSize = Number.isInteger(settings.textareaFontSize) && settings.textareaFontSize >= 10 && settings.textareaFontSize <= 32
        ? settings.textareaFontSize : defaults.textareaFontSize;
    settings.language = normalizeLanguage(settings.language);
    settings.randomArtistDefaultGroups = [...new Set((Array.isArray(settings.randomArtistDefaultGroups)
            ? settings.randomArtistDefaultGroups : []).filter((group) => typeof group === "string" && !!group.trim()))];
    settings.stylePromptPresetGroups = Array.from(new Set((Array.isArray(settings.stylePromptPresetGroups)
        ? settings.stylePromptPresetGroups
        : ["Default"])
        .filter((group) => typeof group === "string")
        .map((group) => group.trim())
        .filter(Boolean)));
    if (!settings.stylePromptPresetGroups.includes("Default")) {
        settings.stylePromptPresetGroups.unshift("Default");
    }
    settings.stylePromptPresets = Array.isArray(settings.stylePromptPresets)
        ? settings.stylePromptPresets
            .filter((preset) => preset && typeof preset === "object")
            .map((preset) => {
            const previewImages = Array.isArray(preset.previewImages)
                ? preset.previewImages
                    .filter((image) => image &&
                    typeof image.id === "string" &&
                    typeof image.name === "string" &&
                    typeof image.filePath === "string" &&
                    fs_1.default.existsSync(image.filePath))
                    .slice(0, 3)
                    .map((image) => ({
                    id: image.id,
                    name: image.name,
                    filePath: image.filePath,
                    fileUrl: (0, local_media_protocol_1.toLocalMediaUrl)(image.filePath),
                    createdAt: typeof image.createdAt === "string"
                        ? image.createdAt
                        : new Date(0).toISOString(),
                }))
                : [];
            return {
                id: typeof preset.id === "string" ? preset.id : "",
                name: typeof preset.name === "string" ? preset.name : "",
                prompt: typeof preset.prompt === "string" ? preset.prompt : "",
                ...(0, style_preset_rating_1.normalizeStylePresetRatings)(preset),
                group: typeof preset.group === "string" && preset.group.trim()
                    ? preset.group.trim()
                    : "Default",
                createdAt: typeof preset.createdAt === "string"
                    ? preset.createdAt
                    : new Date(0).toISOString(),
                previewImages,
            };
        })
            .filter((preset) => preset.id && preset.name)
        : [];
    settings.positivePromptPresets = Array.isArray(settings.positivePromptPresets)
        ? settings.positivePromptPresets
            .filter((preset) => preset && typeof preset === "object")
            .map((preset) => {
            const previewImages = Array.isArray(preset.previewImages)
                ? preset.previewImages
                    .filter((image) => image &&
                    typeof image.id === "string" &&
                    typeof image.name === "string" &&
                    typeof image.filePath === "string" &&
                    fs_1.default.existsSync(image.filePath))
                    .slice(0, 3)
                    .map((image) => ({
                    id: image.id,
                    name: image.name,
                    filePath: image.filePath,
                    fileUrl: (0, local_media_protocol_1.toLocalMediaUrl)(image.filePath),
                    createdAt: typeof image.createdAt === "string"
                        ? image.createdAt
                        : new Date(0).toISOString(),
                }))
                : [];
            return {
                id: typeof preset.id === "string" ? preset.id : "",
                name: typeof preset.name === "string" ? preset.name.trim() : "",
                prompt: typeof preset.prompt === "string" ? preset.prompt : "",
                negativePrompt: typeof preset.negativePrompt === "string" ? preset.negativePrompt : "",
                stylePrompt: typeof preset.stylePrompt === "string" ? preset.stylePrompt : "",
                ...(preset.charCaptions !== undefined
                    ? { charCaptions: (0, positive_prompt_presets_1.normalizePositivePromptPresetCharCaptions)(preset.charCaptions) }
                    : {}),
                createdAt: typeof preset.createdAt === "string"
                    ? preset.createdAt
                    : new Date(0).toISOString(),
                previewImages,
            };
        })
            // Name-only copies are valid placeholders in the preset manager.
            .filter((preset) => preset.id && preset.name)
        : [];
    for (const preset of settings.stylePromptPresets) {
        if (!settings.stylePromptPresetGroups.includes(preset.group)) {
            settings.stylePromptPresetGroups.push(preset.group);
        }
    }
    // Old releases allowed the two official subdomains to be swapped. Both are
    // trusted hosts, but they do not serve the same routes; a stale API host in
    // the image slot makes every generation fail until app data is reset.
    if (!settings.allowCustomEndpoint) {
        settings.apiBaseUrl = defaults.apiBaseUrl;
        settings.imageBaseUrl = defaults.imageBaseUrl;
    }
    else {
        const repairOfficialRole = (value, fallback) => {
            try {
                const url = new URL(value);
                const fallbackHost = new URL(fallback).hostname.toLowerCase();
                const host = url.hostname.toLowerCase();
                const official = url.protocol === "https:" &&
                    (host === "novelai.net" || host.endsWith(".novelai.net"));
                return official && host !== fallbackHost ? fallback : value;
            }
            catch {
                return value;
            }
        };
        settings.apiBaseUrl = repairOfficialRole(settings.apiBaseUrl, defaults.apiBaseUrl);
        settings.imageBaseUrl = repairOfficialRole(settings.imageBaseUrl, defaults.imageBaseUrl);
    }
    if (!rawSettings.proxyMode) {
        const legacyProxy = rawSettings.proxyUrl?.trim() ?? "";
        if (!legacyProxy || legacyProxy.toLowerCase().replace(/\/$/, "") === "http://127.0.0.1:7890") {
            settings.proxyMode = "auto";
            settings.proxyUrl = "";
        }
        else if (/^socks/i.test(legacyProxy)) {
            settings.proxyMode = "socks";
        }
        else {
            settings.proxyMode = "custom";
        }
    }
    // v1.8.8 and earlier defaulted every installation to a fixed Clash port.
    // Migrate that untouched preset to automatic system/PAC/TUN routing. Custom
    // ports and explicit direct/SOCKS choices remain unchanged.
    if (rawSettings.proxyMode === "http" &&
        (rawSettings.proxyUrl ?? "").trim().toLowerCase().replace(/\/$/, "") === "http://127.0.0.1:7890") {
        settings.proxyMode = "auto";
        settings.proxyUrl = "";
    }
    removeRetiredSettings(settings);
    return {
        token: typeof raw?.token === "string" ? raw.token : undefined,
        account: raw?.account && typeof raw.account === "object" ? raw.account : undefined,
        settings,
        history: [],
        historyGroups: Array.isArray(raw?.historyGroups) ? raw.historyGroups : [],
    };
}
function readStore() {
    if (cache)
        return cache;
    const file = storePath();
    let hasLegacyPresets = false;
    const recovered = (0, atomic_json_file_1.readWithBackupRecoverySync)(file, (raw) => {
        const parsed = JSON.parse(raw);
        hasLegacyPresets = preset_library_1.PRESET_LIBRARY_KEYS.some(key => Object.hasOwn(parsed.settings ?? {}, key));
        return normalize(decryptFromDisk(parsed));
    }, 
    // Recovery must retain legacy presets until the separate library is saved.
    (value) => JSON.stringify(encryptForDisk(value, true), null, 2));
    if (recovered) {
        if (recovered.recoveredFrom) {
            console.warn(`[store] primary store was unreadable; recovered from ${path_1.default.basename(recovered.recoveredFrom)}.`);
        }
        const migration = migrateLegacyInstalledOutputForCurrentApp(recovered.value);
        const library = (0, preset_library_1.readPresetLibrary)(migration.data.settings.presetImageDir);
        const next = library ? normalize({ ...migration.data, settings: { ...migration.data.settings, ...library } }) : migration.data;
        if (migration.changed || hasLegacyPresets || !library)
            writeStore(next);
        else
            cache = next;
        return cache;
    }
    // Neither the primary file nor either backup was readable. If the primary
    // file exists it's corrupt (not just missing) — back it up before resetting
    // to defaults so it isn't silently lost.
    try {
        if (fs_1.default.existsSync(file))
            fs_1.default.copyFileSync(file, `${file}.corrupt-${Date.now()}`);
    }
    catch {
        // ignore backup failure
    }
    const defaults = normalize(null);
    // Rebuilding application settings must not overwrite an existing preset library.
    const library = (0, preset_library_1.readPresetLibrary)(defaults.settings.presetImageDir) ?? (0, preset_library_1.emptyPresetLibrary)();
    const next = normalize({ ...defaults, settings: { ...defaults.settings, ...library } });
    writeStore(next);
    return cache;
}
// Compatibility cleanup for old stores and backup archives. Keep this list
// explicit so optional shared settings, such as output recovery, stay intact.
const RETIRED_SETTING_KEYS = new Set([
    "autoNormalizePromptEnd", "autoNormalizeWeightSpacing",
    "proxyForUpdate", "updateSource",
    "tagServerEnabled", "mcpForAutocomplete", "mcpForCapsule",
    "autoBackupEnabled", "autoBackupIntervalHours", "autoBackupRetentionCount",
    "autoBackupIncludeImages", "autoBackupAssetPolicyVersion",
    "promptTemplates",
    "translateProvider", "baiduAppId", "baiduSecret",
    "translateAiApiUrl", "translateAiApiKey", "translateAiModel",
    "visionApiUrl", "visionApiKey", "visionApiModel", "visionSystemPrompt", "proxyForAi",
    "reversePromptTemplates", "reversePromptTemplatesV45",
    "reverseConvertDshEnabled", "reverseConvertDshMode",
    "reverseConvertPromptPresets", "reverseConvertPromptPresetId",
    "comicAnalyzePromptTemplates", "comicAnalyzePromptTemplate",
    "reversePromptMode", "reversePromptTemplateVersion", "mcpForReverse",
    "convertApiUrl", "convertApiKey", "convertApiModel", "convertSystemPrompt",
    "convertMode", "convertPromptTemplateVersion", "convertPromptTemplates",
    "convertPromptTemplatesV45", "mcpForConvert",
    "agentApiProtocol", "agentApiBaseUrl", "agentApiKey", "agentApiModel",
    "agentProviderName", "agentContextWindow", "agentMaxOutputTokens",
    "agentAutoCompact", "agentAutoCompactThreshold", "agentVisionEnabled",
]);
function removeRetiredSettings(settings) {
    // Upgrade the retired legacy SSE transport in stores and imported backups.
    if (settings.tagServerType === "sse")
        settings.tagServerType = "http";
    const legacy = settings;
    // Legacy configuration imports must not restore retired feature settings.
    for (const key of RETIRED_SETTING_KEYS)
        delete legacy[key];
}
function writeStore(next) {
    removeRetiredSettings(next.settings);
    delete next.convertHistory;
    const file = storePath();
    fs_1.default.mkdirSync(path_1.default.dirname(file), { recursive: true });
    const library = (0, preset_library_1.preparePresetLibraryWrite)(next.settings);
    const prepared = { ...next, settings: library.settings };
    try {
        (0, atomic_json_file_1.rotateBackupsSync)(file);
        (0, atomic_json_file_1.atomicWriteFileSync)(file, JSON.stringify(encryptForDisk(prepared), null, 2));
        cache = prepared; // commit cache only after both files are persisted
    }
    catch (error) {
        library.rollback();
        throw error;
    }
}
function getSettings() {
    return { ...readStore().settings, credentialIssues: credentialVault.issues() };
}
function getSetting(key) {
    return getSettings()[key];
}
function setSetting(key, value, directoryOptions) {
    if (RETIRED_SETTING_KEYS.has(key))
        throw new Error("Unknown setting.");
    if (key === "promptSelectionColor" && (typeof value !== "string" || !(0, prompt_colors_1.normalizeRgb)(value)))
        throw new Error("Invalid prompt selection color.");
    if (key === "promptLineColors" && (!Array.isArray(value) || value.length !== 4 || !value.every(color => typeof color === "string" && (0, prompt_colors_1.normalizeRgb)(color))))
        throw new Error("Invalid prompt line colors.");
    if (key === "fontFamily" && (typeof value !== "string" || value.length > 256))
        throw new Error("Invalid font family.");
    if (key === "textareaFontSize" && (typeof value !== "number" || !Number.isInteger(value) || (value !== 0 && (value < 10 || value > 32))))
        throw new Error("Invalid textarea font size.");
    if (key === "outputDir" && (typeof value !== "string" || !value.trim()))
        throw new Error("请选择图片保存目录，保存位置不可留空。");
    if (key === "wallpaperDir" && (typeof value !== "string" || !value.trim()))
        throw new Error("请选择壁纸目录，保存位置不可留空。");
    if (key === "presetImageDir" && (typeof value !== "string" || !value.trim()))
        throw new Error("请选择预设图片目录，保存位置不可留空。");
    if (key === "presetGalleryDir" && (typeof value !== "string" || !value.trim()))
        throw new Error("请选择作品图与链接目录，保存位置不可留空。");
    if (key === "imageToTextPromptDir" && (typeof value !== "string" || !value.trim()))
        throw new Error("请选择图片转文本提示词目录，保存位置不可留空。");
    if (key === "localGalleryDir" && (typeof value !== "string" || !value.trim()))
        throw new Error("请选择本地数据库目录，保存位置不可留空。");
    if ((key === "imageToTextPromptRepository" || key === "localGalleryRepository" || key === "inspirationRepository") && !(0, github_repository_1.parseGitHubRepository)(value)) {
        throw new Error("请输入有效的 GitHub 仓库 HTTPS 链接。");
    }
    if (key === "proxyForGitHubDownloads" && typeof value !== "boolean")
        throw new Error("无效的 GitHub 代理设置。");
    if (update_output_protection_1.PROTECTED_DIRECTORY_KEYS.includes(key) && typeof value === "string") {
        (0, update_output_protection_1.assertSafeDataDirectory)(value.trim(), (0, app_mode_1.installedAppDir)());
    }
    if (key === "imageToTextPromptDir" || key === "localGalleryDir") {
        const directory = value.trim();
        const stat = fs_1.default.statSync(directory, { throwIfNoEntry: false });
        if (stat && !stat.isDirectory())
            throw new Error("请选择文件夹作为保存目录。");
        value = path_1.default.resolve(directory);
    }
    if (key === "imageToTextPromptRepository" || key === "localGalleryRepository" || key === "inspirationRepository") {
        value = value.trim();
    }
    if (key === "externalPromptSources") {
        const sources = value;
        (0, external_prompt_sources_1.validateExternalPromptSources)(sources);
        for (const source of sources)
            if (source.apiKey)
                credentialVault.forget(`external:${source.id}`);
    }
    const data = readStore();
    if (key in IMAGE_DIRECTORY_LABELS && typeof value === "string" && value.trim()) {
        const destination = (0, update_output_protection_1.canonicalDataPath)(value.trim()).toLowerCase();
        for (const [otherKey, label] of Object.entries(IMAGE_DIRECTORY_LABELS)) {
            if (otherKey === key)
                continue;
            const directory = data.settings[otherKey];
            if (directory.trim() && (0, update_output_protection_1.canonicalDataPath)(directory.trim()).toLowerCase() === destination) {
                throw new Error(`不能与“${label}”使用同一个目录，请选择独立文件夹。`);
            }
        }
    }
    if (key === "presetGalleryDir" || key === "presetImageDir") {
        const source = (0, update_output_protection_1.canonicalDataPath)(key === "presetGalleryDir" ? data.settings.presetImageDir : data.settings.presetGalleryDir).toLowerCase();
        const destination = (0, update_output_protection_1.canonicalDataPath)(value.trim()).toLowerCase();
        if (source === destination || destination.startsWith(`${source}${path_1.default.sep}`) || source.startsWith(`${destination}${path_1.default.sep}`)) {
            throw new Error("作品图与链接目录需与参考查看图目录分开保存，请选择独立文件夹。");
        }
    }
    if (key === "presetGalleryDir") {
        const target = value.trim();
        (0, preset_gallery_storage_1.relocatePresetGallery)(data.settings.presetGalleryDir, target, directoryOptions?.copyExisting ?? true, () => writeStore({ ...data, settings: { ...data.settings, presetGalleryDir: target } }));
        return cache.settings[key];
    }
    if (key === "presetImageDir") {
        const next = (0, preset_image_directory_1.relocatePresetImageDirectory)(data.settings, value.trim(), settings => writeStore({ ...data, settings }), directoryOptions?.copyExisting ?? true);
        return next[key];
    }
    if (credential_vault_1.SENSITIVE_SETTING_KEYS.includes(key))
        credentialVault.forget(key);
    const settings = {
        ...data.settings,
        [key]: key === "theme" ? "mist" : key === "language" ? normalizeLanguage(value) : key === "wallpaperDir" ? value.trim() : value,
    };
    writeStore({ ...data, settings });
    return cache.settings[key];
}
function getToken() {
    return readStore().token;
}
function setToken(token) {
    const data = readStore();
    credentialVault.forget("token");
    data.token = token;
    writeStore(data);
}
function clearToken() {
    const data = readStore();
    credentialVault.forget("token");
    delete data.token;
    delete data.account;
    writeStore(data);
}
function getAccountSummary() {
    const data = readStore();
    return { hasToken: Boolean(data.token), ...(data.account ?? {}) };
}
function setAccountSummary(account) {
    const data = readStore();
    // V5 Opus allowance is live telemetry. Persisting its minute-by-minute value
    // would rewrite and fsync the entire history store on every poll. Keep only
    // stable account fields on disk; the live response is returned directly to
    // the renderer and refreshed again after startup.
    const { opusUsage: _usage, opusUsageUpdatedAt: _usageAt, ...stableAccount } = account;
    if (JSON.stringify(data.account ?? {}) === JSON.stringify(stableAccount))
        return;
    data.account = stableAccount;
    writeStore(data);
}
function addHistory(items) {
    const data = readStore();
    // The selected history group is a view filter, not a save destination.
    // Callers that own a destination (for example a comic project) set groupId
    // explicitly on their history items.
    data.history = [...items, ...data.history];
    writeStore(data);
}
function sanitizeGroupFolderName(name) {
    const cleaned = name
        .replace(/[\\/:*?"<>|]+/g, "-")
        .replace(/\s+/g, "_")
        .replace(/^\.+/, "")
        .trim()
        .slice(0, 80);
    return cleaned || "group";
}
function fileExists(filePath) {
    try {
        return fs_1.default.existsSync(filePath);
    }
    catch {
        return false;
    }
}
function normalizeDirectoryEntryName(name) {
    return name.toLowerCase();
}
// History images normally share date/group folders. Reading each parent once
// avoids one synchronous exists/stat call per row while preserving the old
// existsSync fallback for exceptional unreadable directories.
function fileExistsWithDirectoryCache(filePath, directoryCache) {
    const directory = path_1.default.dirname(filePath);
    const cacheKey = path_1.default.resolve(directory).toLowerCase();
    if (!directoryCache.has(cacheKey)) {
        try {
            const names = fs_1.default.readdirSync(directory).map(normalizeDirectoryEntryName);
            directoryCache.set(cacheKey, new Set(names));
        }
        catch {
            directoryCache.set(cacheKey, null);
        }
    }
    const entries = directoryCache.get(cacheKey);
    return entries
        ? entries.has(normalizeDirectoryEntryName(path_1.default.basename(filePath)))
        : fileExists(filePath);
}
function isInside(parent, child) {
    try {
        const rel = path_1.default.relative(path_1.default.resolve(parent), path_1.default.resolve(child));
        return rel === "" || (!rel.startsWith("..") && !path_1.default.isAbsolute(rel));
    }
    catch {
        return false;
    }
}
function inferGroupIdFromPath(filePath, data) {
    const outputDir = data.settings.outputDir?.trim();
    if (!outputDir || !isInside(outputDir, filePath))
        return undefined;
    const relParts = path_1.default.relative(outputDir, filePath).split(path_1.default.sep).filter(Boolean);
    if (relParts.length < 3 || !/^\d{4}-\d{2}-\d{2}$/.test(relParts[0]))
        return undefined;
    const folderName = relParts[1];
    const folderKey = folderName.toLowerCase();
    const existing = data.historyGroups.find((group) => {
        const nameKey = group.name.trim().toLowerCase();
        const safeKey = sanitizeGroupFolderName(group.name).toLowerCase();
        return nameKey === folderKey || safeKey === folderKey;
    });
    if (existing)
        return existing.id;
    const created = {
        id: crypto_1.default.randomUUID(),
        name: folderName.replace(/_/g, " ").trim() || folderName,
        createdAt: new Date().toISOString(),
    };
    data.historyGroups = [...data.historyGroups, created];
    return created.id;
}
function buildFileNameIndex(root) {
    const index = new Map();
    if (!root || !fileExists(root))
        return { index, truncated: false };
    const stack = [root];
    let scanned = 0;
    const maxScan = 60_000;
    let truncated = false;
    while (stack.length > 0) {
        if (scanned >= maxScan) {
            truncated = true;
            break;
        }
        const dir = stack.pop();
        let entries;
        try {
            entries = fs_1.default.readdirSync(dir, { withFileTypes: true });
        }
        catch {
            continue;
        }
        scanned += entries.length;
        for (const entry of entries) {
            const full = path_1.default.join(dir, entry.name);
            if (entry.isDirectory()) {
                stack.push(full);
            }
            else if (entry.isFile()) {
                const key = entry.name.toLowerCase();
                const list = index.get(key);
                if (list)
                    list.push(full);
                else
                    index.set(key, [full]);
            }
        }
    }
    return { index, truncated };
}
// `inconclusive` covers every reason "not found" doesn't prove the file is
// gone: an unreachable root (e.g. an unplugged drive) or a scan that hit the
// file cap before finishing. Callers must not delete a record on an
// inconclusive result — only on a search that genuinely completed empty.
function findMovedHistoryFile(item, data, indexCache) {
    if (!item.filePath)
        return { path: null, inconclusive: false };
    const fileName = path_1.default.basename(item.filePath).toLowerCase();
    const roots = [
        data.settings.outputDir && item.date ? path_1.default.join(data.settings.outputDir, item.date) : "",
        data.settings.outputDir,
    ].filter(Boolean);
    const uniqueRoots = Array.from(new Set(roots.map((root) => path_1.default.resolve(root))));
    let inconclusive = false;
    for (const root of uniqueRoots) {
        if (!fileExists(root)) {
            // Could mean "genuinely doesn't exist" or "drive/share is offline right
            // now" — we can't tell the two apart, so don't let this root's absence
            // count as evidence the file is gone.
            inconclusive = true;
            continue;
        }
        let entry = indexCache.get(root);
        if (!entry) {
            entry = buildFileNameIndex(root);
            indexCache.set(root, entry);
        }
        if (entry.truncated)
            inconclusive = true;
        const candidates = entry.index.get(fileName)?.filter((p) => fileExists(p)) ?? [];
        if (candidates.length > 0) {
            // Same basename can exist in more than one group (a user can rename two
            // different images to the same name). Prefer whichever candidate's own
            // folder maps to the group this record already belongs to, instead of
            // picking whatever the directory scan happened to visit first.
            const sameGroup = item.groupId
                ? candidates.find((p) => inferGroupIdFromPath(p, data) === item.groupId)
                : undefined;
            return { path: sameGroup ?? candidates[0], inconclusive: false };
        }
    }
    return { path: null, inconclusive };
}
// History is permanent now: records are never deleted because they are old.
// Instead the index mirrors real files. If an image was moved inside the output
// directory (for example from one group folder to another), the record follows
// that file and keeps its original createdAt/date. If it cannot be found, only
// the stale record is removed — and only when the search that failed to find
// it actually completed (see findMovedHistoryFile's `inconclusive`), so an
// offline drive or a huge library can't wipe the whole index in one pass.
let lastHistoryReconcileAt = 0;
const HISTORY_RECONCILE_INTERVAL_MS = 10_000;
function reconcileHistoryFiles(force = false) {
    const now = Date.now();
    // Renderer refreshes dates, groups and rows together. Without coalescing,
    // each read independently stats/scans the entire library three times.
    if (!force && now - lastHistoryReconcileAt < HISTORY_RECONCILE_INTERVAL_MS)
        return;
    lastHistoryReconcileAt = now;
    const data = readStore();
    if (data.history.length === 0)
        return;
    // If the output directory itself can't be reached at all, every item would
    // look "missing" for the same reason — skip reconciliation entirely rather
    // than risk mass-deleting a perfectly intact history because a removable/
    // network drive happens to be disconnected right now.
    const outputDir = data.settings.outputDir?.trim();
    if (outputDir && !fileExists(outputDir))
        return;
    const indexCache = new Map();
    const directoryCache = new Map();
    let changed = false;
    const next = [];
    for (const item of data.history) {
        if (!item.filePath) {
            next.push(item);
            continue;
        }
        if (fileExistsWithDirectoryCache(item.filePath, directoryCache)) {
            const inferredGroupId = inferGroupIdFromPath(item.filePath, data);
            if (inferredGroupId !== item.groupId) {
                next.push({ ...item, groupId: inferredGroupId });
                changed = true;
            }
            else {
                next.push(item);
            }
            continue;
        }
        const moved = findMovedHistoryFile(item, data, indexCache);
        if (!moved.path) {
            if (moved.inconclusive) {
                next.push(item); // keep it — the search wasn't conclusive
            }
            else {
                changed = true; // genuinely not found anywhere reachable
            }
            continue;
        }
        next.push({
            ...item,
            filePath: moved.path,
            fileUrl: (0, local_media_protocol_1.toLocalMediaUrl)(moved.path),
            groupId: inferGroupIdFromPath(moved.path, data),
        });
        changed = true;
    }
    if (changed) {
        data.history = next;
        writeStore(data);
    }
}
// Remove a single history record when its image file is gone from disk (called
// when the renderer fails to load a thumbnail/preview mid-session). Never
// deletes a file — only drops the record, and only after confirming the file is
// actually missing, so a transient decode error for a present file can't erase
// it. Returns true if a record was removed.
function pruneMissingHistoryItem(id) {
    const data = readStore();
    const item = data.history.find((h) => h.id === id);
    if (!item || !item.filePath)
        return false;
    if (fileExists(item.filePath))
        return false;
    const moved = findMovedHistoryFile(item, data, new Map());
    if (moved.path) {
        const updated = {
            ...item,
            filePath: moved.path,
            fileUrl: (0, local_media_protocol_1.toLocalMediaUrl)(moved.path),
            groupId: inferGroupIdFromPath(moved.path, data),
        };
        data.history = data.history.map((h) => (h.id === id ? updated : h));
        writeStore(data);
        return false;
    }
    // An inconclusive search (unreachable root, or a scan too large to finish)
    // is not proof the file is gone — never drop the record on that basis.
    if (moved.inconclusive)
        return false;
    data.history = data.history.filter((h) => h.id !== id);
    writeStore(data);
    return true;
}
function getHistory(date, groupId) {
    reconcileHistoryFiles();
    const history = readStore().history;
    return history
        .filter((item) => {
        if (date && item.date !== date)
            return false;
        if (!groupId)
            return true;
        if (groupId === "__ungrouped")
            return !item.groupId;
        return item.groupId === groupId;
    })
        // Older releases persisted file:// URLs. Rebuild the renderer URL from the
        // authoritative path so existing libraries recover without migration or
        // touching the image files on disk.
        .map((item) => item.filePath
        ? { ...item, fileUrl: (0, local_media_protocol_1.toLocalMediaUrl)(item.filePath) }
        : item);
}
function getHistoryDates() {
    reconcileHistoryFiles();
    return Array.from(new Set(readStore().history.map((item) => item.date))).sort().reverse();
}
function removeHistory(id) {
    const data = readStore();
    const found = data.history.find((item) => item.id === id) ?? null;
    data.history = data.history.filter((item) => item.id !== id);
    writeStore(data);
    return found;
}
function updateHistoryItem(id, patch) {
    const data = readStore();
    let updated = null;
    data.history = data.history.map((item) => {
        if (item.id !== id)
            return item;
        updated = { ...item, ...patch };
        return updated;
    });
    if (updated)
        writeStore(data);
    return updated;
}
function getHistoryGroups() {
    reconcileHistoryFiles();
    return readStore().historyGroups;
}
function ensureHistoryGroup(name, preferredId) {
    const normalizedName = name.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80) || "未命名漫画项目";
    const data = readStore();
    const preferred = preferredId ? data.historyGroups.find((group) => group.id === preferredId) : undefined;
    if (preferred) {
        if (preferred.name !== normalizedName) {
            const updated = { ...preferred, name: normalizedName };
            data.historyGroups = data.historyGroups.map((group) => (group.id === preferred.id ? updated : group));
            writeStore(data);
            return updated;
        }
        return preferred;
    }
    const existing = data.historyGroups.find((group) => group.name.toLowerCase() === normalizedName.toLowerCase());
    if (existing)
        return existing;
    const created = { id: crypto_1.default.randomUUID(), name: normalizedName, createdAt: new Date().toISOString() };
    data.historyGroups = [...data.historyGroups, created];
    writeStore(data);
    return created;
}
function createHistoryGroup(name) {
    const trimmed = name.trim();
    const data = readStore();
    if (!trimmed)
        return data.historyGroups;
    const exists = data.historyGroups.some((group) => group.name.toLowerCase() === trimmed.toLowerCase());
    if (!exists) {
        data.historyGroups = [
            ...data.historyGroups,
            { id: crypto_1.default.randomUUID(), name: trimmed, createdAt: new Date().toISOString() },
        ];
        writeStore(data);
    }
    return data.historyGroups;
}
function renameHistoryGroup(id, name) {
    const trimmed = name.trim();
    const data = readStore();
    if (trimmed) {
        data.historyGroups = data.historyGroups.map((group) => group.id === id ? { ...group, name: trimmed } : group);
        writeStore(data);
    }
    return data.historyGroups;
}
function deleteHistoryGroup(id) {
    const data = readStore();
    data.historyGroups = data.historyGroups.filter((group) => group.id !== id);
    // Items in the deleted group fall back to ungrouped (images are kept).
    data.history = data.history.map((item) => (item.groupId === id ? { ...item, groupId: undefined } : item));
    if (data.settings.activeHistoryGroupId === id) {
        data.settings = { ...data.settings, activeHistoryGroupId: "" };
    }
    if (data.settings.generationGroupId === id) {
        data.settings = { ...data.settings, generationGroupId: "" };
    }
    writeStore(data);
    return data.historyGroups;
}
function setHistoryGroup(id, groupId) {
    const data = readStore();
    const normalized = groupId && groupId !== "__ungrouped" ? groupId : undefined;
    data.history = data.history.map((item) => (item.id === id ? { ...item, groupId: normalized } : item));
    writeStore(data);
    return { ok: true };
}
//# sourceMappingURL=store.js.map