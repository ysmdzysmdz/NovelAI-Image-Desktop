"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const standby_preview_1 = require("./ipc/standby-preview");
const standby_window_1 = require("./ipc/standby-window");
const standby_1 = require("./ipc/standby");
const credential_recovery_1 = require("./ipc/credential-recovery");
const local_data_ipc_1 = require("./ipc/local-data-ipc");
const image_to_text_prompts_1 = require("./ipc/image-to-text-prompts");
const local_gallery_1 = require("./ipc/local-gallery");
const system_fonts_1 = require("./ipc/system-fonts");
const translation_session_proxy_1 = require("./ipc/translation-session-proxy");
const translation_navigation_1 = require("./ipc/translation-navigation");
const image_clipboard_1 = require("./ipc/image-clipboard");
const image_input_cleanup_1 = require("./ipc/image-input-cleanup");
const electron_1 = require("electron");
const path_1 = __importDefault(require("path"));
const fs_1 = __importDefault(require("fs"));
const control_server_1 = require("./mcp/control-server");
const renderer_bridge_1 = require("./mcp/renderer-bridge");
const output_tools_1 = require("./mcp/output-tools");
const mcp_1 = require("../src/shared/mcp");
const url_1 = require("url");
const open_image_1 = require("./ipc/open-image");
const comic_project_backup_1 = require("./ipc/comic-project-backup");
const preset_image_preview_1 = require("./ipc/preset-image-preview");
const user_data_migration_1 = require("./user-data-migration");
const local_media_protocol_1 = require("./ipc/local-media-protocol");
const nai_1 = require("./ipc/nai");
(0, local_media_protocol_1.registerLocalMediaScheme)();
const aitag_1 = require("./ipc/aitag");
const aitag_cache_1 = require("./ipc/aitag-cache");
const online_gallery_1 = require("./ipc/online-gallery");
const artist_lab_1 = require("./ipc/artist-lab");
const artist_pool_sync_1 = require("./ipc/artist-pool-sync");
const artist_catalog_service_1 = require("./ipc/artist-catalog-service");
const artist_pool_selected_1 = require("./ipc/artist-pool-selected");
const metadata_snapshot_1 = require("./ipc/metadata-snapshot");
const reference_presets_1 = require("./ipc/reference-presets");
const style_preset_images_1 = require("./ipc/style-preset-images");
const preset_gallery_1 = require("./ipc/preset-gallery");
const wallpaper_1 = require("./ipc/wallpaper");
const data_backup_1 = require("./ipc/data-backup");
const store_1 = require("./ipc/store");
const storage_1 = require("./ipc/storage");
const app_mode_1 = require("./ipc/app-mode");
const proxy_1 = require("./ipc/proxy");
const logger_1 = require("./ipc/logger");
// Launching the app while it's already running should focus the existing
// window, not spawn a second process fighting over the same userData store.
const uiCapturePath = process.env.NAI_UI_CAPTURE_PATH?.trim();
const uiCaptureUserData = process.env.NAI_UI_CAPTURE_USER_DATA?.trim();
const normalizedUiCapturePath = uiCapturePath?.replaceAll("\\", "/").toLowerCase() ?? "";
// Preserve the existing profile location when changing the displayed app name.
const existingUserData = electron_1.app.getPath("userData");
electron_1.app.setName("NovelAI Image Desktop");
electron_1.app.setPath("userData", existingUserData);
if (uiCaptureUserData)
    electron_1.app.setPath("userData", path_1.default.resolve(uiCaptureUserData));
else
    pinUserDataAndMigrate();
if (!electron_1.app.requestSingleInstanceLock()) {
    electron_1.app.quit();
    process.exit(0);
}
let mainWindow = null;
let standbyPreview = null;
let standbyWindowState = null;
const pendingImageInputSaves = new Set();
let imageInputCleanupStarted = false;
let imageInputCleanupFinished = false;
// will-quit runs after windows have closed, so cancelling a window close never
// deletes inputs. Prevent exit until in-flight saves and cleanup have finished.
electron_1.app.on("will-quit", event => {
    if (imageInputCleanupFinished)
        return;
    event.preventDefault();
    if (imageInputCleanupStarted)
        return;
    imageInputCleanupStarted = true;
    void (async () => {
        try {
            await Promise.allSettled([...pendingImageInputSaves]);
            await (0, image_input_cleanup_1.clearImageInputs)(electron_1.app.getPath("userData"));
        }
        catch (error) {
            console.warn("[image-inputs] Exit cleanup failed; remaining files were retained.", error);
        }
        finally {
            imageInputCleanupFinished = true;
            electron_1.app.quit();
        }
    })();
});
let mcpBridge;
let syncTranslationProxy;
const isDev = Boolean(process.env.VITE_DEV_SERVER_URL);
electron_1.app.on("second-instance", () => {
    if (!mainWindow)
        return;
    if (mainWindow.isMinimized())
        mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
});
/**
 * Right-click context menu for text fields: 剪切 / 复制 / 粘贴 / 全选. Electron
 * ships no default editing menu, so we build one per right-click based on what's
 * available (editable field, current selection, clipboard text).
 */
function attachEditContextMenu(win) {
    win.webContents.on("context-menu", (_event, params) => {
        const { isEditable, editFlags } = params;
        const hasSelection = params.selectionText.trim().length > 0;
        if (!isEditable && !hasSelection)
            return;
        const template = [];
        if (isEditable) {
            template.push({ label: "剪切", role: "cut", enabled: editFlags.canCut });
        }
        template.push({ label: "复制", role: "copy", enabled: editFlags.canCopy });
        if (isEditable) {
            template.push({
                label: "粘贴",
                role: "paste",
                enabled: editFlags.canPaste,
            });
        }
        template.push({ type: "separator" }, { label: "全选", role: "selectAll" });
        electron_1.Menu.buildFromTemplate(template).popup({ window: win });
    });
}
function pinUserDataAndMigrate() {
    const appData = electron_1.app.getPath("appData");
    const stableDir = path_1.default.join(appData, user_data_migration_1.STABLE_USER_DATA_DIR);
    try {
        fs_1.default.mkdirSync(stableDir, { recursive: true });
        electron_1.app.setPath("userData", stableDir);
        (0, user_data_migration_1.migrateLegacyUserDataStore)({
            appData,
            stableDir,
            legacyDirs: user_data_migration_1.LEGACY_USER_DATA_DIRS,
            storeFile: user_data_migration_1.STORE_FILE_NAME,
        });
    }
    catch {
        // Non-fatal: fall back to whatever userData Electron resolved.
    }
}
function createWindow() {
    const iconPath = isDev
        ? path_1.default.join(__dirname, "../../public/icon.png")
        : path_1.default.join(__dirname, "../../dist/icon.png");
    mainWindow = new electron_1.BrowserWindow({
        width: normalizedUiCapturePath.includes("/compact/") ? 1120 : 1385,
        height: normalizedUiCapturePath.includes("/compact/") ? 760 : 900,
        minWidth: 1120,
        minHeight: 720,
        show: false,
        ...(process.platform === "win32"
            ? {
                titleBarStyle: "hidden",
                titleBarOverlay: { color: "#00000000", symbolColor: "#333333", height: 38 },
            }
            : { frame: false }),
        backgroundColor: "#f0eff9",
        title: "NovelAI Image Desktop",
        icon: iconPath,
        webPreferences: {
            // Capture mode has no visible window: keep rAF/virtualized lists painting.
            // Otherwise screenshots can falsely show an empty conversation mid-transition.
            offscreen: Boolean(uiCapturePath),
            backgroundThrottling: !uiCapturePath,
            preload: path_1.default.join(__dirname, "preload.js"),
            nodeIntegration: false,
            webviewTag: true,
            contextIsolation: true,
            sandbox: false,
            // Disable the native spellchecker so prompts (English Danbooru tags)
            // don't get red squiggly underlines.
            spellcheck: false,
        },
    });
    standbyPreview = (0, standby_preview_1.attachStandbyPreview)(mainWindow, () => (0, store_1.getSetting)("standbyBackgroundImage") ?? "", undefined, () => (0, store_1.getSetting)("standbyEnabled") !== false);
    standbyWindowState = (0, standby_window_1.attachStandbyWindow)(mainWindow, process.platform, () => (0, store_1.getSetting)("standbyEnabled") !== false, () => (0, store_1.getSetting)("standbyEnabled") !== false);
    attachEditContextMenu(mainWindow);
    mainWindow.webContents.on("did-start-navigation", (_event, _url, _inPlace, isMainFrame) => { if (isMainFrame)
        mcpBridge?.reset(); });
    mainWindow.webContents.on("render-process-gone", () => mcpBridge?.reset());
    mainWindow.webContents.on("destroyed", () => mcpBridge?.reset());
    const isTranslationUrl = (value) => {
        try {
            const url = new URL(value);
            return url.protocol === "https:" && url.hostname === "translate.google.com";
        }
        catch {
            return false;
        }
    };
    mainWindow.webContents.on("will-attach-webview", (event, preferences, params) => {
        if (!isTranslationUrl(params.src) || params.partition !== translation_session_proxy_1.TRANSLATION_PARTITION) {
            event.preventDefault();
            return;
        }
        delete preferences.preload;
        preferences.nodeIntegration = false;
        preferences.nodeIntegrationInSubFrames = false;
        preferences.nodeIntegrationInWorker = false;
        preferences.contextIsolation = true;
        preferences.sandbox = true;
        preferences.webSecurity = true;
        preferences.webviewTag = false;
    });
    mainWindow.webContents.on("did-attach-webview", (_event, guest) => {
        guest.setWindowOpenHandler(({ url }) => {
            if ((0, translation_navigation_1.isTranslationNavigation)(url))
                void guest.loadURL(url).catch(() => { });
            return { action: "deny" };
        });
        guest.on("will-navigate", (event, url) => { if (!(0, translation_navigation_1.isTranslationNavigation)(url))
            event.preventDefault(); });
        guest.on("will-redirect", (event, url) => { if (!(0, translation_navigation_1.isTranslationNavigation)(url))
            event.preventDefault(); });
        guest.session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
        guest.session.setPermissionCheckHandler(() => false);
    });
    // Defense in depth: the app never needs to navigate this window away from
    // its own bundled UI, or open a second BrowserWindow. External links
    // already go through the dedicated window:openExternal IPC channel (which
    // validates http/https itself) — closing these off means a future XSS or
    // malicious-content bug can't escalate into loading an arbitrary remote
    // page inside the app (with its Electron API surface) or spawning one.
    mainWindow.webContents.on("will-navigate", (event, targetUrl) => {
        const current = mainWindow?.webContents.getURL();
        if (current && targetUrl !== current)
            event.preventDefault();
    });
    mainWindow.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    mainWindow.once("ready-to-show", () => {
        if (!uiCapturePath)
            mainWindow?.show();
    });
    if (uiCapturePath) {
        mainWindow.webContents.once("did-finish-load", () => {
            setTimeout(async () => {
                try {
                    await mainWindow?.webContents.executeJavaScript(`(() => {
            const skip = [...document.querySelectorAll('button')].find((button) =>
              (button.textContent || '').includes('跳过向导'));
            if (skip) skip.click();
          })()`);
                    await new Promise((resolve) => setTimeout(resolve, 1200));
                    await new Promise((resolve) => setTimeout(resolve, 450));
                    if (normalizedUiCapturePath.includes("settings-") && normalizedUiCapturePath.includes("-bottom")) {
                        const scrollSettingsBottom = () => mainWindow?.webContents.executeJavaScript(`new Promise((resolve) => {
              const startedAt = Date.now();
              const scrollSettings = () => {
                const content = document.querySelector('.settings-content');
                if (content) {
                  const target = content.querySelector('.settings-form')?.lastElementChild;
                  target?.scrollIntoView({ block: 'end', inline: 'nearest', behavior: 'instant' });
                  content.scrollTop = content.scrollHeight;
                  content.getBoundingClientRect();
                  resolve(true);
                  return;
                }
                if (Date.now() - startedAt > 2500) {
                  resolve(false);
                  return;
                }
                setTimeout(scrollSettings, 80);
              };
              scrollSettings();
            })`);
                        await scrollSettingsBottom();
                        await new Promise((resolve) => setTimeout(resolve, 450));
                        await scrollSettingsBottom();
                        await new Promise((resolve) => setTimeout(resolve, 250));
                    }
                    const audit = await mainWindow?.webContents.executeJavaScript(`(() => {
            const visible = (element) => {
              const style = getComputedStyle(element);
              const rect = element.getBoundingClientRect();
              return style.display !== 'none' && style.visibility !== 'hidden' && Number(style.opacity || 1) > 0 && rect.width > 0 && rect.height > 0;
            };
            const describe = (element) => ({
              tag: element.tagName.toLowerCase(),
              className: String(element.className || '').slice(0, 180),
              text: String(element.getAttribute('aria-label') || element.textContent || '').trim().replace(/\\s+/g, ' ').slice(0, 120),
            });
            const hasHorizontalScroller = (element) => {
              let parent = element.parentElement;
              while (parent) {
                if (['auto', 'scroll'].includes(getComputedStyle(parent).overflowX)) return true;
                parent = parent.parentElement;
              }
              return false;
            };
            const viewportOverflow = [...document.querySelectorAll('button, input, select, textarea, [role="button"]')]
              .filter(visible)
              .filter((element) => {
                const rect = element.getBoundingClientRect();
                if (rect.bottom <= 0 || rect.top >= innerHeight) return false;
                return !hasHorizontalScroller(element) && (rect.left < -1 || rect.right > innerWidth + 1);
              })
              .map(describe);
            const contentOverflow = [...document.querySelectorAll('button, label, .btn, .menu-action, .tab-bar button, .reference-catalog-select')]
              .filter(visible)
              .filter((element) => {
                const style = getComputedStyle(element);
                return element.scrollWidth > element.clientWidth + 2 && !['auto', 'scroll'].includes(style.overflowX);
              })
              .map(describe);
            const iconOverflow = [...document.querySelectorAll('.ui-icon')]
              .filter(visible)
              .flatMap((icon) => {
                const container = icon.closest('.btn-icon, .tab-icon, .reference-catalog-cloud-mark, .reference-catalog-series-icon, button');
                if (!container || !visible(container)) return [];
                const ir = icon.getBoundingClientRect();
                const cr = container.getBoundingClientRect();
                return ir.left < cr.left - 1 || ir.right > cr.right + 1 || ir.top < cr.top - 1 || ir.bottom > cr.bottom + 1
                  ? [{ icon: describe(icon), container: describe(container) }]
                  : [];
              });
            const iconMisalignment = [...document.querySelectorAll('button .ui-icon, .btn .ui-icon')]
              .filter(visible)
              .flatMap((icon) => {
                const container = icon.closest('button, .btn');
                if (!container || !visible(container) || !(container.textContent || '').trim()) return [];
                // Large empty-state/drop-zone buttons deliberately stack an
                // icon above multiple text rows; they are not inline controls.
                if (container.getBoundingClientRect().height > 58) return [];
                const ir = icon.getBoundingClientRect();
                const cr = container.getBoundingClientRect();
                const deltaY = Math.abs((ir.top + ir.height / 2) - (cr.top + cr.height / 2));
                return deltaY > 2.5 ? [{ icon: describe(icon), container: describe(container), deltaY: Number(deltaY.toFixed(2)) }] : [];
              });
            const textMisalignment = [...document.querySelectorAll('button, .btn')]
              .filter(visible)
              .flatMap((element) => {
                if (element.getBoundingClientRect().height > 58) return [];
                const style = getComputedStyle(element);
                // Inspector destinations deliberately stack icon and label.
                // Their text is not expected to share the button's vertical
                // midpoint like an inline action.
                if (style.display === 'grid' || style.flexDirection === 'column') return [];
                const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
                const rects = [];
                let node;
                while ((node = walker.nextNode())) {
                  if (!node.textContent?.trim()) continue;
                  const range = document.createRange();
                  range.selectNodeContents(node);
                  const rect = range.getBoundingClientRect();
                  if (rect.width > 0 && rect.height > 0) rects.push(rect);
                }
                if (!rects.length) return [];
                const top = Math.min(...rects.map((rect) => rect.top));
                const bottom = Math.max(...rects.map((rect) => rect.bottom));
                const cr = element.getBoundingClientRect();
                const deltaY = Math.abs((top + bottom) / 2 - (cr.top + cr.height / 2));
                return deltaY > 3 ? [{ element: describe(element), deltaY: Number(deltaY.toFixed(2)) }] : [];
              });
            const duplicateArrowRisk = [...document.querySelectorAll('select')]
              .filter(visible)
              .filter((element) => getComputedStyle(element).appearance !== 'none' && Boolean(element.closest('.reference-catalog-select')))
              .map(describe);
            const openSelectMenus = [...document.querySelectorAll('.select-menu-popover')]
              .filter(visible)
              .map((element) => ({ ...describe(element), optionCount: element.querySelectorAll('[role="option"]').length }));
            const randomArtistDetails = [...document.querySelectorAll('.random-generation-settings, .artist-weight-tuner')]
              .map((element) => {
                const style = getComputedStyle(element);
                const rect = element.getBoundingClientRect();
                return { ...describe(element), open: Boolean(element.open), scrollHeight: element.scrollHeight, clientHeight: element.clientHeight, rect: { top: rect.top, bottom: rect.bottom, height: rect.height }, display: style.display, height: style.height, maxHeight: style.maxHeight, overflow: style.overflow };
              });
            const settingsScroll = [...document.querySelectorAll('.settings-content')]
              .map((element) => ({ scrollTop: element.scrollTop, scrollHeight: element.scrollHeight, clientHeight: element.clientHeight }));
            const galleryImageStates = [...document.querySelectorAll('.aitag-card-image')]
              .slice(0, 12)
              .map((element) => {
                const image = element.querySelector('img');
                return image
                  ? { hasImage: true, complete: image.complete, naturalWidth: image.naturalWidth, src: image.currentSrc || image.src }
                  : { hasImage: false, text: String(element.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 80) };
              });
            return { viewport: { width: innerWidth, height: innerHeight }, viewportOverflow, contentOverflow, iconOverflow, iconMisalignment, textMisalignment, duplicateArrowRisk, openSelectMenus, randomArtistDetails, settingsScroll, galleryImageStates };
          })()`);
                    const image = await mainWindow?.webContents.capturePage();
                    if (image) {
                        const target = path_1.default.resolve(uiCapturePath);
                        fs_1.default.mkdirSync(path_1.default.dirname(target), { recursive: true });
                        fs_1.default.writeFileSync(target, image.toPNG());
                        fs_1.default.writeFileSync(`${target}.audit.json`, JSON.stringify(audit, null, 2));
                    }
                }
                finally {
                    electron_1.app.quit();
                }
            }, 5000);
        });
    }
    mainWindow.on("closed", () => {
        mainWindow = null;
    });
    if (isDev) {
        void mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
    }
    else {
        const captureTab = [
            ["01-generate", "generate"],
            ["02-inpaint", "inpaint"],
            ["03-upscale", "upscale"],
            ["04-postprocess", "postprocess"],
            ["07-metadata", "metadata"],
            ["08-tools", "tools"],
            ["09-reference-presets", "referencePresets"],
            ["10-online-gallery", "onlineGallery"],
        ].find(([needle]) => normalizedUiCapturePath.includes(needle))?.[1];
        const captureSurface = normalizedUiCapturePath.includes("opus-inline")
            ? "opusInline"
            : normalizedUiCapturePath.includes("opus-usage")
                ? "opusUsage"
                : normalizedUiCapturePath.includes("reference-modal")
                    ? "referenceModal"
                    : normalizedUiCapturePath.includes("settings")
                        ? "settings"
                        : captureTab ?? "referencePresets";
        const captureSettingsSection = [
            "api",
            "storage",
            "prompt",
            "language",
            "appearance",
            "performance",
            "about",
        ].find((section) => normalizedUiCapturePath.includes(`settings-${section}`));
        const captureCatalogState = normalizedUiCapturePath.includes("series-confirm")
            ? "confirm"
            : normalizedUiCapturePath.includes("series-progress")
                ? "progress"
                : normalizedUiCapturePath.includes("series-failed")
                    ? "failed"
                    : normalizedUiCapturePath.includes("series-complete")
                        ? "complete"
                        : normalizedUiCapturePath.includes("catalog-preview")
                            ? "preview"
                            : normalizedUiCapturePath.includes("series-selected")
                                ? "selected"
                                : "empty";
        const capturePresetSection = normalizedUiCapturePath.includes("local-presets") ? "local" : "online";
        void mainWindow.loadFile(path_1.default.join(__dirname, "../../dist/index.html"), uiCapturePath
            ? { query: { uiCapture: captureSurface, uiSettingsSection: captureSettingsSection ?? "", uiCatalogState: captureCatalogState, uiPresetSection: capturePresetSection, uiSelectOpen: normalizedUiCapturePath.includes("select-open") ? "1" : "0", uiPresetPicker: normalizedUiCapturePath.includes("preset-picker") ? "1" : "0", uiPresetCreate: normalizedUiCapturePath.includes("preset-create") ? "1" : "0", uiStylePresetOpen: normalizedUiCapturePath.includes("style-preset-menu") || normalizedUiCapturePath.includes("style-preset-images") ? "1" : "0", uiStylePresetActions: normalizedUiCapturePath.includes("style-preset-actions") ? "1" : "0", uiStylePresetImages: normalizedUiCapturePath.includes("style-preset-images") ? "1" : "0" } }
            : undefined);
    }
}
function registerIpc() {
    const localData = (0, local_data_ipc_1.registerLocalDataIpc)();
    (0, local_gallery_1.registerLocalGalleryIpc)();
    (0, preset_image_preview_1.registerPresetImagePreview)({
        getParent: () => mainWindow,
        getLanguage: () => (0, store_1.getSettings)().language,
        preloadPath: path_1.default.join(__dirname, "preset-image-preview-preload.js"),
        rendererPath: path_1.default.join(__dirname, "../../dist/preset-image-preview.html"),
        devServerUrl: process.env.VITE_DEV_SERVER_URL,
    });
    electron_1.ipcMain.handle("fonts:list", () => (0, system_fonts_1.listSystemFonts)());
    electron_1.ipcMain.handle("artistLab:searchArtists", (_event, query, limit) => (0, artist_lab_1.searchArtistTags)(query, limit));
    electron_1.ipcMain.handle("artistLab:popularArtists", async (_event, limit) => (await (0, artist_lab_1.loadPopularArtistPool)(limit)).items);
    electron_1.ipcMain.handle("artistLab:popularArtistPool", (_event, limit) => (0, artist_lab_1.loadPopularArtistPool)(limit));
    const artistPoolSync = (0, artist_pool_sync_1.createArtistPoolSyncManager)();
    electron_1.ipcMain.handle("artistLab:allArtists", async (event, requestId) => {
        const owner = event.sender.id;
        const destroyed = () => artistPoolSync.dispose(owner);
        event.sender.once("destroyed", destroyed);
        try {
            return await artistPoolSync.start(owner, requestId, progress => {
                if (!event.sender.isDestroyed())
                    event.sender.send("artistLab:syncProgress", progress);
            });
        }
        finally {
            event.sender.removeListener("destroyed", destroyed);
        }
    });
    const catalogAppRoot = path_1.default.resolve(__dirname, "../..");
    const catalogRoot = catalogAppRoot.endsWith(".asar") ? catalogAppRoot + ".unpacked" : catalogAppRoot;
    const catalogService = (0, artist_catalog_service_1.createArtistCatalogService)({
        workerPath: path_1.default.join(catalogRoot, "dist-electron/electron/ipc/artist-catalog-worker.js"),
        bundled: path_1.default.join(catalogRoot, "dist/artist-catalog/danbooru.bin.gz"),
        current: path_1.default.join(electron_1.app.getPath("userData"), "artist-catalog/current.bin.gz"),
    });
    electron_1.app.once("before-quit", () => catalogService.dispose());
    electron_1.ipcMain.handle("artistLab:catalogSelect", (event, count, mode, seed) => catalogService.select(event.sender.id, count, mode, seed));
    electron_1.ipcMain.handle("artistLab:catalogUpdate", async (event, id) => {
        const owner = event.sender.id, destroyed = () => catalogService.disposeOwner(owner);
        event.sender.once("destroyed", destroyed);
        try {
            return await catalogService.update(owner, id, progress => { if (!event.sender.isDestroyed())
                event.sender.send("artistLab:syncProgress", progress); });
        }
        finally {
            event.sender.removeListener("destroyed", destroyed);
        }
    });
    electron_1.ipcMain.handle("artistLab:catalogCancel", (event, id) => catalogService.cancel(event.sender.id, id));
    const selectedArtistPool = (0, artist_pool_selected_1.createSelectedArtistPoolManager)();
    const artistPoolTotal = (0, artist_pool_selected_1.createArtistPoolTotalService)();
    electron_1.ipcMain.handle("artistLab:selectedArtists", async (event, requestId, count) => {
        const owner = event.sender.id;
        const destroyed = () => selectedArtistPool.dispose(owner);
        event.sender.once("destroyed", destroyed);
        try {
            return await selectedArtistPool.start(owner, requestId, count, progress => {
                if (!event.sender.isDestroyed())
                    event.sender.send("artistLab:syncProgress", progress);
            });
        }
        finally {
            event.sender.removeListener("destroyed", destroyed);
        }
    });
    electron_1.ipcMain.handle("artistLab:artistTotal", (_event, force) => artistPoolTotal(force === true));
    electron_1.ipcMain.handle("artistLab:cancelSync", (event, requestId) => selectedArtistPool.cancel(event.sender.id, requestId) || artistPoolSync.cancel(event.sender.id, requestId));
    electron_1.ipcMain.handle("artistLab:artistRanking", (_event, page, pageSize, query, force) => (0, artist_lab_1.loadPopularArtistRanking)(page, pageSize, query, force));
    electron_1.ipcMain.handle("artistLab:stylePreview", (_event, tag) => (0, artist_lab_1.artistStylePreview)(tag));
    electron_1.ipcMain.handle("artistLab:stylePreviewPage", (_event, tag, page, pageSize) => (0, artist_lab_1.artistStylePreviewPage)(tag, page, pageSize));
    electron_1.ipcMain.handle("aitag:config", () => (0, aitag_1.getAitagConfig)());
    electron_1.ipcMain.handle("aitag:search", (_event, request) => (0, aitag_1.searchAitag)(request));
    electron_1.ipcMain.handle("aitag:search-fresh", (_event, request) => (0, aitag_1.searchAitagFresh)(request));
    electron_1.ipcMain.handle("aitag:snapshot", () => (0, aitag_1.getAitagSnapshot)());
    electron_1.ipcMain.handle("aitag:work", (_event, id) => (0, aitag_1.getAitagWork)(id));
    electron_1.ipcMain.handle("aitag:prewarm", (_event, days) => (0, aitag_1.prewarmAitag)(days));
    electron_1.ipcMain.handle("aitag:clear-data-cache", () => (0, aitag_1.clearAitagDataCache)());
    electron_1.ipcMain.handle("aitag:cache-image", (_event, url, days, force) => (0, aitag_cache_1.cacheAitagImage)(url, days, force));
    electron_1.ipcMain.handle("aitag:cache-stats", () => (0, aitag_cache_1.aitagCacheStats)());
    electron_1.ipcMain.handle("aitag:clear-cache", () => (0, aitag_cache_1.clearAitagCache)());
    electron_1.ipcMain.handle("online-gallery:search", (_event, request) => (0, online_gallery_1.searchOnlineGallery)(request));
    electron_1.ipcMain.handle("online-gallery:detail", (_event, request) => (0, online_gallery_1.getOnlineGalleryDetail)(request));
    electron_1.ipcMain.handle("online-gallery:download-images", (_event, request) => (0, online_gallery_1.downloadOnlineGalleryImages)(request));
    electron_1.ipcMain.handle("online-gallery:select-download-dir", () => (0, online_gallery_1.selectOnlineGalleryDownloadDir)());
    electron_1.ipcMain.handle("online-gallery:clear-data-cache", () => (0, online_gallery_1.clearOnlineGalleryDataCache)());
    electron_1.ipcMain.handle("online-gallery:cache-image", (_event, source, url, days, force) => (0, aitag_cache_1.cacheOnlineGalleryImage)(source, url, days, force));
    electron_1.ipcMain.handle("nai:hasToken", async () => {
        const summary = (0, store_1.getAccountSummary)();
        if (!summary.hasToken)
            return summary;
        return (0, nai_1.refreshStoredAccount)();
    });
    // Local-only summary (token presence + last cached balance), no network. Used
    // at boot so a slow/blocked NovelAI connection can't delay app startup; the
    // renderer refreshes the live balance via nai:hasToken after the first frame.
    electron_1.ipcMain.handle("nai:accountCached", () => (0, store_1.getAccountSummary)());
    electron_1.ipcMain.handle("nai:storedToken", () => (0, store_1.getToken)());
    electron_1.ipcMain.handle("nai:verify", (_event, token) => (0, nai_1.verifyToken)(token));
    electron_1.ipcMain.handle("nai:clearToken", () => {
        (0, store_1.clearToken)();
        return { ok: true };
    });
    electron_1.ipcMain.handle("nai:quoteAnlas", (_event, request) => (0, nai_1.quoteAnlasCost)(request));
    electron_1.ipcMain.handle("nai:generate", (event, params, extras, previewRequestId) => {
        const onPreview = typeof previewRequestId === "string" && previewRequestId
            ? (preview) => {
                if (event.sender.isDestroyed())
                    return;
                event.sender.send("nai:generationPreview", {
                    ...preview,
                    requestId: previewRequestId,
                });
            }
            : undefined;
        return (0, nai_1.generateImage)(params, extras, { onPreview, deferAccountRefresh: Boolean(onPreview) });
    });
    electron_1.ipcMain.handle("nai:generateI2I", (_event, params, i2i, extras) => (0, nai_1.generateI2I)(params, i2i, extras));
    electron_1.ipcMain.handle("nai:inpaint", (_event, params, inpaintModel, maskBase64, strength, noise, charCaptions) => (0, nai_1.inpaintImage)(params, inpaintModel, maskBase64, strength, noise, charCaptions));
    electron_1.ipcMain.handle("nai:upscale", (_event, scale, model) => (0, nai_1.upscaleImg)(scale, model));
    electron_1.ipcMain.handle("nai:augment", (_event, tool, options) => (0, nai_1.augmentImg)(tool, options));
    electron_1.ipcMain.handle("imageInput:readClipboard", () => (0, image_clipboard_1.readClipboardImageFiles)());
    electron_1.ipcMain.handle("image:copyToClipboard", (_event, filePath) => (0, image_clipboard_1.copyImageToClipboard)(filePath));
    electron_1.ipcMain.handle("image:copyLocalMediaToClipboard", (_event, url, target) => (0, image_clipboard_1.copyLocalMediaToClipboard)(url, target));
    electron_1.ipcMain.handle("imageInput:save", async (_event, images) => {
        if (imageInputCleanupStarted)
            throw new Error("应用正在退出，无法粘贴图片。");
        const pending = (0, image_clipboard_1.savePastedImageFiles)(images);
        pendingImageInputSaves.add(pending);
        try {
            return await pending;
        }
        finally {
            pendingImageInputSaves.delete(pending);
        }
    });
    electron_1.ipcMain.handle("nai:loadImage", () => (0, nai_1.loadImageFile)());
    electron_1.ipcMain.handle("nai:loadImageFromPath", (_event, filePath) => (0, nai_1.loadImageFromPath)(filePath));
    electron_1.ipcMain.handle("metadata:saveSnapshot", (_event, payload) => (0, metadata_snapshot_1.saveMetadataSnapshotFile)(electron_1.app.getPath("userData"), payload));
    electron_1.ipcMain.handle("metadata:saveSnapshotFromPath", (_event, filePath) => (0, metadata_snapshot_1.saveMetadataSnapshotFromPath)(electron_1.app.getPath("userData"), filePath));
    electron_1.ipcMain.handle("metadata:readSnapshotFromPath", (_event, filePath) => (0, metadata_snapshot_1.readMetadataSnapshotFromPath)(electron_1.app.getPath("userData"), filePath));
    electron_1.ipcMain.handle("metadata:loadSnapshot", () => (0, metadata_snapshot_1.loadMetadataSnapshotFile)(electron_1.app.getPath("userData")));
    electron_1.ipcMain.handle("nai:clearWorkbenchImage", () => (0, nai_1.clearWorkbenchImage)());
    electron_1.ipcMain.handle("tagComic:resolveProjectMedia", (_event, project) => (0, comic_project_backup_1.resolveComicProjectMedia)(project, electron_1.app.getPath("userData"), (0, store_1.getSettings)().outputDir));
    electron_1.ipcMain.handle("tagComic:generateCandidate", (_event, request) => (0, nai_1.generateTagComicCandidate)(request));
    electron_1.ipcMain.handle("tagComic:importReference", (_event, request) => (0, nai_1.importTagComicReference)(request));
    electron_1.ipcMain.handle("tagComic:deleteReference", (_event, projectId, referenceId) => (0, nai_1.deleteTagComicReference)(projectId, referenceId));
    electron_1.ipcMain.handle("tagComic:exportSelectedZip", (_event, request) => (0, nai_1.exportTagComicSelectedZip)(request));
    electron_1.ipcMain.handle("nai:testTagServer", (_event, query, sourceId) => (0, nai_1.testTagServer)(query, sourceId));
    electron_1.ipcMain.handle("nai:searchExternalPromptSource", (_event, query, sourceId, purpose) => (0, nai_1.searchExternalPromptSource)(query, sourceId, purpose));
    electron_1.ipcMain.handle("nai:suggestTags", (_event, prompt) => (0, nai_1.suggestTags)(prompt));
    electron_1.ipcMain.handle("nai:cancel", () => (0, nai_1.cancelGeneration)());
    electron_1.ipcMain.handle("storage:getHistory", (_event, date, groupId) => (0, storage_1.listHistory)(date, groupId));
    electron_1.ipcMain.handle("storage:getHistoryDates", () => (0, storage_1.listHistoryDates)());
    electron_1.ipcMain.handle("storage:getHistoryGroups", () => (0, storage_1.listHistoryGroups)());
    electron_1.ipcMain.handle("storage:createGroup", (_event, name) => (0, storage_1.createGroup)(name));
    electron_1.ipcMain.handle("storage:renameGroup", (_event, id, name) => (0, storage_1.renameGroup)(id, name));
    electron_1.ipcMain.handle("storage:deleteGroup", (_event, id) => (0, storage_1.removeGroup)(id));
    electron_1.ipcMain.handle("storage:exportGroup", (_event, groupId) => (0, storage_1.exportGroup)(groupId));
    electron_1.ipcMain.handle("storage:exportFiles", (_event, files, defaultName) => (0, storage_1.exportFiles)(files, defaultName));
    electron_1.ipcMain.handle("storage:setHistoryGroup", (_event, id, groupId) => (0, storage_1.assignHistoryGroup)(id, groupId));
    electron_1.ipcMain.handle("storage:delete", (_event, id) => (0, storage_1.deleteHistoryItem)(id));
    electron_1.ipcMain.handle("storage:pruneMissing", (_event, id) => (0, store_1.pruneMissingHistoryItem)(id));
    electron_1.ipcMain.handle("storage:renameItem", (_event, id, name) => (0, storage_1.renameHistoryItem)(id, name));
    electron_1.ipcMain.handle("storage:open", (_event, targetPath) => (0, storage_1.openTarget)(targetPath));
    electron_1.ipcMain.handle("storage:selectDir", () => (0, storage_1.selectOutputDir)());
    electron_1.ipcMain.handle("wallpaper:favorite", (_event, id) => (0, wallpaper_1.favoriteWallpaper)(id));
    electron_1.ipcMain.handle("wallpaper:favoriteFile", (_event, filePath) => (0, wallpaper_1.favoriteWallpaperFile)(filePath));
    electron_1.ipcMain.handle("wallpaper:selectDir", () => (0, wallpaper_1.selectWallpaperDir)());
    electron_1.ipcMain.handle("wallpaper:openDir", () => (0, wallpaper_1.openWallpaperDir)());
    (0, preset_gallery_1.registerPresetGallery)();
    (0, image_to_text_prompts_1.registerImageToTextPromptIpc)();
    electron_1.ipcMain.handle("stylePreset:selectDir", (_event, copyExisting) => (0, style_preset_images_1.selectPresetImageDir)(copyExisting));
    electron_1.ipcMain.handle("stylePreset:resetDir", (_event, copyExisting) => (0, style_preset_images_1.resetPresetImageDir)(copyExisting));
    electron_1.ipcMain.handle("stylePreset:setDir", (_event, directory, copyExisting) => (0, style_preset_images_1.setPresetImageDir)(directory, copyExisting));
    electron_1.ipcMain.handle("stylePreset:openDir", () => (0, style_preset_images_1.openPresetImageDir)());
    // Native drag-out: drag a generated/history image straight to the desktop,
    // Explorer, Photoshop, a chat window, etc. as a real PNG file. Uses the saved
    // file on disk. Some Windows chat clients reject a drag source whose original
    // file is still being indexed/written or whose path has non-shell-friendly
    // segments, so expose a stable ASCII-named temp copy for the OLE drag session.
    electron_1.ipcMain.handle("image:open", (event, filePathOrUrl) => {
        if (!mainWindow || event.sender !== mainWindow.webContents)
            return { ok: false, message: "Invalid sender" };
        return (0, open_image_1.openImage)(filePathOrUrl);
    });
    electron_1.ipcMain.on("image:startDrag", (event, filePathOrUrl) => {
        try {
            if (!filePathOrUrl)
                return;
            const sourcePath = (0, local_media_protocol_1.localMediaUrlToPath)(filePathOrUrl)
                ?? (filePathOrUrl.startsWith("file://") ? (0, url_1.fileURLToPath)(filePathOrUrl) : filePathOrUrl);
            const resolvedSource = path_1.default.resolve(sourcePath);
            if (!fs_1.default.existsSync(resolvedSource) || !fs_1.default.statSync(resolvedSource).isFile())
                return;
            const dragDirectory = path_1.default.join(electron_1.app.getPath("temp"), "novelai-image-desktop-drag");
            fs_1.default.mkdirSync(dragDirectory, { recursive: true });
            const cutoff = Date.now() - 24 * 60 * 60 * 1000;
            for (const name of fs_1.default.readdirSync(dragDirectory)) {
                const candidate = path_1.default.join(dragDirectory, name);
                try {
                    if (fs_1.default.statSync(candidate).mtimeMs < cutoff)
                        fs_1.default.rmSync(candidate, { force: true });
                }
                catch { /* best effort */ }
            }
            const extension = path_1.default.extname(resolvedSource).toLowerCase() || ".png";
            const dragPath = path_1.default.join(dragDirectory, `novelai-image-desktop-${Date.now()}-${Math.random().toString(36).slice(2, 8)}${extension}`);
            fs_1.default.copyFileSync(resolvedSource, dragPath);
            const icon = electron_1.nativeImage.createFromPath(dragPath);
            if (icon.isEmpty())
                return; // startDrag throws on an empty icon
            event.sender.startDrag({
                file: dragPath,
                icon: icon.resize({ height: 96 }),
            });
        }
        catch (error) {
            console.warn("[image:startDrag] failed", error);
        }
    });
    electron_1.ipcMain.handle("log:getInfo", () => (0, logger_1.getLogInfo)());
    electron_1.ipcMain.handle("log:selectDir", () => (0, logger_1.selectLogDir)());
    electron_1.ipcMain.handle("log:openFile", () => (0, logger_1.openLogFile)());
    electron_1.ipcMain.handle("log:openDir", () => (0, logger_1.openLogDir)());
    electron_1.ipcMain.handle("log:read", () => (0, logger_1.readRecentLog)());
    electron_1.ipcMain.handle("log:generations", () => (0, logger_1.readRecentGenerationLogs)());
    electron_1.ipcMain.handle("settings:get", (_event, key) => (0, store_1.getSetting)(key));
    electron_1.ipcMain.handle("settings:set", async (_event, key, value) => {
        if (key === "localDataDir")
            return localData.setDirectory(value);
        const saved = (0, store_1.setSetting)(key, value);
        if (key === "standbyBackgroundImage" || key === "standbyEnabled")
            standbyPreview?.refresh();
        if (["proxyMode", "proxyUrl", "proxyForTranslate"].includes(String(key))) {
            await syncTranslationProxy((0, store_1.getSettings)());
            const translationSession = electron_1.session.fromPartition(translation_session_proxy_1.TRANSLATION_PARTITION);
            for (const guest of electron_1.webContents.getAllWebContents()) {
                if (!guest.isDestroyed() && guest.getType() === "webview" && guest.session === translationSession) {
                    guest.reload();
                }
            }
        }
        if ([
            "proxyMode",
            "proxyUrl",
            "apiBaseUrl",
            "tagServerUrl",
        ].includes(String(key))) {
            await (0, proxy_1.refreshSystemProxy)();
        }
        return saved;
    });
    electron_1.ipcMain.handle("settings:getAll", () => (0, store_1.getSettings)());
    electron_1.ipcMain.handle("stylePreset:importImages", (_event, presetId, availableSlots, dialogTitle) => (0, style_preset_images_1.importStylePromptPresetImages)(presetId, availableSlots, dialogTitle));
    electron_1.ipcMain.handle("stylePreset:deleteImage", (_event, presetId, imageId) => (0, style_preset_images_1.deleteStylePromptPresetImage)(presetId, imageId));
    electron_1.ipcMain.handle("stylePreset:deleteImages", (_event, presetId) => (0, style_preset_images_1.deleteStylePromptPresetImages)(presetId));
    electron_1.ipcMain.handle("stylePreset:importImagePaths", (_event, sourcePaths, presetId, availableSlots) => (0, style_preset_images_1.copyStylePromptPreviewImages)(sourcePaths, presetId, availableSlots));
    electron_1.ipcMain.handle("stylePreset:reconcileImages", (_event, presetId, knownImages) => (0, style_preset_images_1.reconcileStylePromptPreviewImages)(presetId, knownImages));
    electron_1.ipcMain.handle("referencePreset:list", () => (0, reference_presets_1.listReferencePresets)());
    electron_1.ipcMain.handle("referencePreset:save", (_event, request) => (0, reference_presets_1.saveReferencePreset)(request));
    electron_1.ipcMain.handle("referencePreset:read", (_event, presetId) => (0, reference_presets_1.readReferencePreset)(presetId));
    electron_1.ipcMain.handle("referencePreset:delete", (_event, presetId) => (0, reference_presets_1.deleteReferencePreset)(presetId));
    electron_1.ipcMain.handle("referencePreset:createGroup", (_event, name) => (0, reference_presets_1.createReferencePresetGroup)(name));
    electron_1.ipcMain.handle("referencePreset:deleteGroup", (_event, name) => (0, reference_presets_1.deleteReferencePresetGroup)(name));
    electron_1.ipcMain.handle("referencePreset:moveToGroup", (_event, presetId, group) => (0, reference_presets_1.moveReferencePresetToGroup)(presetId, group));
    electron_1.ipcMain.handle("referencePreset:import", () => (0, reference_presets_1.importReferencePresets)());
    electron_1.ipcMain.handle("referencePreset:export", (_event, request) => (0, reference_presets_1.exportReferencePresets)(request));
    electron_1.ipcMain.handle("referenceCatalog:download", async (event, request) => {
        const id = String(request?.id ?? "");
        const allowedHosts = new Set([
            "gitee.com",
            "raw.giteeusercontent.com",
            "media.githubusercontent.com",
            "raw.githubusercontent.com",
        ]);
        const urls = [...new Set((request?.urls ?? []).filter((value) => {
                try {
                    const parsed = new URL(value);
                    return parsed.protocol === "https:" && allowedHosts.has(parsed.hostname);
                }
                catch {
                    return false;
                }
            }))];
        let lastError;
        for (const url of urls) {
            try {
                const response = await fetch(url, { redirect: "follow" });
                if (!response.ok || !response.body)
                    throw new Error(`HTTP ${response.status}`);
                const total = Number(response.headers.get("content-length")) || 0;
                const reader = response.body.getReader();
                const chunks = [];
                let loaded = 0;
                while (true) {
                    const next = await reader.read();
                    if (next.done)
                        break;
                    if (!next.value)
                        continue;
                    chunks.push(next.value);
                    loaded += next.value.byteLength;
                    if (!event.sender.isDestroyed()) {
                        event.sender.send("referenceCatalog:downloadProgress", { id, loaded, total: total || loaded });
                    }
                }
                const bytes = Buffer.concat(chunks.map((chunk) => Buffer.from(chunk)));
                return { ok: true, base64: bytes.toString("base64"), bytes: bytes.byteLength };
            }
            catch (error) {
                lastError = error;
            }
        }
        return { ok: false, message: lastError instanceof Error ? lastError.message : "Reference asset unavailable" };
    });
    electron_1.ipcMain.handle("dataBackup:export", (_event, request) => (0, data_backup_1.exportDataBackup)(request));
    electron_1.ipcMain.handle("dataBackup:inspect", () => (0, data_backup_1.inspectDataBackup)());
    electron_1.ipcMain.handle("dataBackup:import", (_event, request) => (0, data_backup_1.importDataBackup)(request));
    electron_1.ipcMain.handle("dataBackup:status", () => (0, data_backup_1.getDataBackupStatus)());
    electron_1.ipcMain.handle("dataBackup:selectDirectory", () => (0, data_backup_1.selectBackupDirectory)());
    electron_1.ipcMain.handle("dataBackup:openDirectory", () => (0, data_backup_1.openBackupDirectory)());
    electron_1.ipcMain.handle("window:setTitleBarOverlay", (event, options) => {
        if (process.platform !== "win32" || !mainWindow || event.sender !== mainWindow.webContents)
            return;
        if (!options || !/^#[0-9a-f]{6}$/i.test(options.symbolColor)
            || !Number.isInteger(options.height) || options.height < 24 || options.height > 100)
            return;
        mainWindow.setTitleBarOverlay({ color: "#00000000", symbolColor: options.symbolColor, height: options.height });
    });
    electron_1.ipcMain.handle("standby:background", () => (0, standby_1.getStandbyBackground)());
    electron_1.ipcMain.handle("standby:selectBackground", async () => {
        if (!mainWindow)
            return null;
        const result = await (0, standby_1.selectStandbyBackground)(mainWindow);
        if (result !== null)
            standbyPreview?.refresh();
        return result;
    });
    electron_1.ipcMain.handle("standby:enter", () => standbyWindowState?.enter());
    electron_1.ipcMain.handle("standby:previewStatus", () => ({ mode: standbyPreview?.status().mode ?? "unsupported" }));
    electron_1.ipcMain.handle("standby:state", () => standbyWindowState?.isActive() ?? false);
    electron_1.ipcMain.handle("standby:dismiss", () => standbyWindowState?.dismiss());
    electron_1.ipcMain.handle("window:minimize", () => standbyWindowState?.minimize());
    electron_1.ipcMain.handle("window:maximize", () => {
        if (!mainWindow)
            return;
        if (mainWindow.isMaximized())
            mainWindow.unmaximize();
        else
            mainWindow.maximize();
    });
    electron_1.ipcMain.handle("window:close", () => mainWindow?.close());
    electron_1.ipcMain.handle("window:openExternal", (_event, url) => {
        // Only ever hand http(s) URLs to the OS — never file:, javascript:, or other
        // schemes that a crafted link in the renderer could abuse.
        let parsed;
        try {
            parsed = new URL(String(url));
        }
        catch {
            return { ok: false };
        }
        if (parsed.protocol !== "https:" && parsed.protocol !== "http:")
            return { ok: false };
        void electron_1.shell.openExternal(parsed.toString());
        return { ok: true };
    });
    electron_1.ipcMain.handle("app:isPortable", () => (0, app_mode_1.isPortableBuild)());
    return { searchInspiration: localData.searchInspiration };
}
electron_1.app.whenReady().then(async () => {
    await (0, local_media_protocol_1.installLocalMediaProtocol)();
    if (!uiCaptureUserData) {
        try {
            await (0, credential_recovery_1.recoverLegacyCredentials)();
        }
        catch {
            console.warn("[credentials] Recovery incomplete; original encrypted credentials preserved.");
        }
    }
    (0, store_1.readStore)();
    (0, logger_1.installGlobalLogging)();
    (0, proxy_1.configureSystemProxyResolver)((url) => electron_1.session.defaultSession.resolveProxy(url));
    syncTranslationProxy = (0, translation_session_proxy_1.createTranslationProxySync)(electron_1.session.fromPartition(translation_session_proxy_1.TRANSLATION_PARTITION));
    await syncTranslationProxy((0, store_1.getSettings)());
    await (0, proxy_1.refreshSystemProxy)();
    const proxyRefreshTimer = setInterval(() => {
        void (0, proxy_1.refreshSystemProxy)();
    }, 30_000);
    proxyRefreshTimer.unref();
    const localTools = registerIpc();
    if (process.env.NAI_DESKTOP_MCP_DISABLED !== "1") {
        mcpBridge = (0, renderer_bridge_1.createMcpRendererBridge)(() => mainWindow);
        try {
            const control = await (0, control_server_1.startMcpControlServer)({
                connectionFile: path_1.default.join(electron_1.app.getPath("userData"), "mcp-connection.json"),
                call: async (name, args) => {
                    if (name === "get_prompt_guide") {
                        const topic = args.topic;
                        const guideFile = mcp_1.MCP_PROMPT_GUIDE_FILES[topic];
                        const text = await fs_1.default.promises.readFile(path_1.default.join(electron_1.app.getAppPath(), "docs", guideFile), "utf8");
                        return { content: [{ type: "text", text }] };
                    }
                    if (name === "search_inspiration")
                        return localTools.searchInspiration(args);
                    if (name === "list_outputs" || name === "get_output_preview")
                        return (0, output_tools_1.callMcpOutputTool)(name, args, store_1.getHistory);
                    return mcpBridge.request(name, args);
                },
            });
            electron_1.app.once("before-quit", () => { mcpBridge?.dispose(); void control.close(); });
        }
        catch {
            mcpBridge.dispose();
            mcpBridge = undefined;
            console.warn("[mcp] Local control could not start. Desktop features remain available.");
        }
    }
    createWindow();
    electron_1.app.on("activate", () => {
        if (electron_1.BrowserWindow.getAllWindows().length === 0)
            createWindow();
    });
});
electron_1.app.on("window-all-closed", () => {
    electron_1.app.quit();
});
//# sourceMappingURL=main.js.map