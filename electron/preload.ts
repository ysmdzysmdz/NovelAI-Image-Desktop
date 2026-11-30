import { contextBridge, ipcRenderer, webUtils } from "electron";
import { createImageSaveTracker, type ImageSaveNotice } from "../src/shared/images/image-save-feedback";
import type { AnlasQuoteRequest, AppSettings, ArtistStylePreviewResult, ArtistStylePreviewPage, AugmentOptions, BatchExportFile, TagComicExportZipRequest, TagComicGenerateRequest, TagComicReferenceImportRequest, DirectorTool, DataBackupExportRequest, DataBackupImportRequest, DataBackupImportResult, DataBackupInspectResult, DataBackupOperationResult, DataBackupStatus, GenerateExtras, GenerationPreviewEvent, GenerateParams, I2IParams, NAIInpaintModel, SettingKey, UpscaleScale, StylePromptPreviewImage, ReferencePresetExportRequest, ReferencePresetLibrary, ReferencePresetOperationResult, ReferencePresetSaveRequest, MetadataSnapshotPayload } from "../src/shared/types";
import type { AitagSearchRequest } from "../src/features/tags/aitag";
const imageSaves = createImageSaveTracker();

contextBridge.exposeInMainWorld("naiDesktop", {
  listLocalPortraits: () => ipcRenderer.invoke("localPortraits:list"),
  listLocalPoses: () => ipcRenderer.invoke("localPoses:list"),
  listLocalOutfits: (collection: import("../src/shared/local-outfit").OutfitCollection) => ipcRenderer.invoke("localOutfits:list", collection),
  readLocalGalleryAiReply: (imageUrl: string) => ipcRenderer.invoke("localGallery:readAiReply", imageUrl),
  saveLocalGalleryAiReply: (imageUrl: string, reply: string) => ipcRenderer.invoke("localGallery:saveAiReply", imageUrl, reply),
  getLocalGalleryStatus: () => ipcRenderer.invoke("localGallery:status"),
  selectLocalGalleryDir: () => ipcRenderer.invoke("localGallery:selectDir"),
  resetLocalGalleryDir: () => ipcRenderer.invoke("localGallery:resetDir"),
  openLocalGalleryDir: () => ipcRenderer.invoke("localGallery:openDir"),
  downloadLocalGallery: (directory: string, repository: string) => ipcRenderer.invoke("localGallery:download", directory, repository),
  onLocalGalleryProgress: (callback: (progress: import("../src/shared/local-gallery").LocalGalleryProgress | null) => void) => {
    const listener = (_event: unknown, progress: import("../src/shared/local-gallery").LocalGalleryProgress | null) => callback(progress);
    ipcRenderer.on("localGallery:progress", listener);
    return () => ipcRenderer.removeListener("localGallery:progress", listener);
  },
  onLocalGalleryInstalled: (callback: () => void) => {
    const listener = () => callback();
    ipcRenderer.on("localGallery:installed", listener);
    return () => ipcRenderer.removeListener("localGallery:installed", listener);
  },
  updateLocalSeries: (request: import("../src/shared/local-data").LocalSeriesUpdate) => ipcRenderer.invoke("localData:series", request),
  updateLocalCategory: (request: import("../src/shared/local-data").LocalCategoryUpdate) => ipcRenderer.invoke("localData:category", request),
  listLocalData: (request: import("../src/shared/local-data").LocalDataQuery) => ipcRenderer.invoke("localData:list", request),
  updateLocalData: (request: import("../src/shared/local-data").LocalDataUpdate) => ipcRenderer.invoke("localData:update", request),
  selectLocalDataDir: () => ipcRenderer.invoke("localData:selectDirectory"),
  resetLocalDataDir: () => ipcRenderer.invoke("localData:resetDirectory"),
  openLocalDataDir: () => ipcRenderer.invoke("localData:openDirectory"),
  listLocalInspirationSources: () => ipcRenderer.invoke("localData:availableSources"),
  downloadInspirationDatabase: (folder: string, repository: string) => ipcRenderer.invoke("localData:download", folder, repository),
  onInspirationDatabaseChanged: (callback: () => void) => {
    const listener = () => callback();
    ipcRenderer.on("localData:downloaded", listener);
    return () => ipcRenderer.removeListener("localData:downloaded", listener);
  },
  selectImageToTextPromptDir: () => ipcRenderer.invoke("imageToTextPrompts:selectDir"),
  resetImageToTextPromptDir: () => ipcRenderer.invoke("imageToTextPrompts:resetDir"),
  openImageToTextPromptDir: () => ipcRenderer.invoke("imageToTextPrompts:openDir"),
  listImageToTextPrompts: (folder: string) => ipcRenderer.invoke("imageToTextPrompts:list", folder),
  downloadImageToTextPrompts: (folder: string, repository: string) => ipcRenderer.invoke("imageToTextPrompts:download", folder, repository),
  readImageToTextPrompt: (folder: string, file: string) => ipcRenderer.invoke("imageToTextPrompts:read", folder, file),
  assembleImageToTextPrompt: (folder: string, file: string, basePrompt: string, imageUrl: string, copyToClipboard?: boolean) =>
    ipcRenderer.invoke("imageToTextPrompts:assemble", folder, file, basePrompt, imageUrl, copyToClipboard),
  saveImageToTextPrompt: (folder: string, file: string | null, name: string, content: string) =>
    ipcRenderer.invoke("imageToTextPrompts:save", folder, file, name, content),
  deleteImageToTextPrompt: (folder: string, file: string) => ipcRenderer.invoke("imageToTextPrompts:delete", folder, file),
  searchInspiration: (request: import("../src/shared/inspiration").InspirationSearchRequest) =>
    ipcRenderer.invoke("inspiration:search", request),
  onMcpRequest: (callback: (request: import("../src/shared/mcp").McpRequest) => void) => {
    const listener = (_event: unknown, request: import("../src/shared/mcp").McpRequest) => callback(request);
    ipcRenderer.on("mcp:request", listener);
    return () => ipcRenderer.removeListener("mcp:request", listener);
  },
  replyMcpRequest: (response: import("../src/shared/mcp").McpResponse) => ipcRenderer.send("mcp:reply", response),
  mcpReady: () => ipcRenderer.send("mcp:ready"),
  onImageSaveFeedback: (callback: (notices: ImageSaveNotice[]) => void) => imageSaves.subscribe(callback),
  dismissImageSaveFeedback: (id: number) => imageSaves.dismiss(id),
  platform: process.platform,
  listSystemFonts: (): Promise<string[]> => ipcRenderer.invoke("fonts:list"),
  exportDataBackup: (request: DataBackupExportRequest): Promise<DataBackupOperationResult> =>
    ipcRenderer.invoke("dataBackup:export", request),
  inspectDataBackup: (): Promise<DataBackupInspectResult> =>
    ipcRenderer.invoke("dataBackup:inspect"),
  importDataBackup: (request: DataBackupImportRequest): Promise<DataBackupImportResult> =>
    ipcRenderer.invoke("dataBackup:import", request),
  getDataBackupStatus: (): Promise<DataBackupStatus> =>
    ipcRenderer.invoke("dataBackup:status"),
  selectBackupDirectory: (): Promise<string | null> =>
    ipcRenderer.invoke("dataBackup:selectDirectory"),
  openBackupDirectory: (): Promise<{ ok: boolean; message?: string }> =>
    ipcRenderer.invoke("dataBackup:openDirectory"),
  artistLabSearchArtists: (query?: string, limit?: number) =>
    ipcRenderer.invoke("artistLab:searchArtists", query, limit),
  artistLabPopularArtists: (limit?: number, force?: boolean) =>
    ipcRenderer.invoke("artistLab:popularArtists", limit, force),
  artistLabPopularArtistPool: (limit?: number, force?: boolean) =>
    ipcRenderer.invoke("artistLab:popularArtistPool", limit, force),
  artistLabAllArtists: (requestId: string) => ipcRenderer.invoke("artistLab:allArtists", requestId),
  artistLabCatalogSelect: (count: number, mode: "random"|"ranked", seed: number) => ipcRenderer.invoke("artistLab:catalogSelect",count,mode,seed),
  artistLabCatalogUpdate: (id: string) => ipcRenderer.invoke("artistLab:catalogUpdate",id),
  artistLabCatalogCancel: (id: string) => ipcRenderer.invoke("artistLab:catalogCancel",id),
  artistLabSelectedArtists: (requestId: string, count: number) => ipcRenderer.invoke("artistLab:selectedArtists", requestId, count),
  artistLabArtistTotal: (force = false) => ipcRenderer.invoke("artistLab:artistTotal", force),
  artistLabCancelArtistSync: (requestId: string) => ipcRenderer.invoke("artistLab:cancelSync", requestId),
  onArtistPoolSyncProgress: (callback: (progress: import("../src/features/artists/artist-lab").ArtistPoolSyncProgress) => void) => {
    const listener = (_event: unknown, progress: import("../src/features/artists/artist-lab").ArtistPoolSyncProgress) => callback(progress);
    ipcRenderer.on("artistLab:syncProgress", listener);
    return () => ipcRenderer.removeListener("artistLab:syncProgress", listener);
  },
  artistLabArtistRanking: (page?: number, pageSize?: number, query?: string, force?: boolean) =>
    ipcRenderer.invoke("artistLab:artistRanking", page, pageSize, query, force),
  artistLabStylePreview: (tag: string) =>
    ipcRenderer.invoke("artistLab:stylePreview", tag) as Promise<ArtistStylePreviewResult | null>,
  artistLabStylePreviewPage: (tag: string, page = 1, pageSize = 12) =>
    ipcRenderer.invoke("artistLab:stylePreviewPage", tag, page, pageSize) as Promise<ArtistStylePreviewPage>,
  aitagConfig: () => ipcRenderer.invoke("aitag:config"),
  aitagSearch: (request: AitagSearchRequest) =>
    ipcRenderer.invoke("aitag:search", request),
  aitagSearchFresh: (request: AitagSearchRequest) =>
    ipcRenderer.invoke("aitag:search-fresh", request),
  aitagSnapshot: () => ipcRenderer.invoke("aitag:snapshot"),
  aitagWork: (id: number) => ipcRenderer.invoke("aitag:work", id),
  aitagPrewarm: (retentionDays?: number) =>
    ipcRenderer.invoke("aitag:prewarm", retentionDays),
  aitagClearDataCache: () => ipcRenderer.invoke("aitag:clear-data-cache"),
  aitagCacheImage: (url: string, retentionDays?: number, force?: boolean) =>
    ipcRenderer.invoke("aitag:cache-image", url, retentionDays, force),
  aitagCacheStats: () => ipcRenderer.invoke("aitag:cache-stats"),
  aitagClearCache: () => ipcRenderer.invoke("aitag:clear-cache"),
  onlineGallerySearch: (request: import("../src/features/online-gallery/online-gallery").OnlineGallerySearchRequest) =>
    ipcRenderer.invoke("online-gallery:search", request),
  onlineGalleryDetail: (request: import("../src/features/online-gallery/online-gallery").OnlineGalleryDetailRequest) =>
    ipcRenderer.invoke("online-gallery:detail", request),
  downloadOnlineGalleryImages: (request: import("../src/features/online-gallery/online-gallery").OnlineGalleryDownloadRequest) =>
    imageSaves.run(`gallery:${request.source}:${request.itemId}:${request.images.map(item => item.id).join(",")}`, "download", () => ipcRenderer.invoke("online-gallery:download-images", request), request.images.length),
  selectOnlineGalleryDownloadDir: () => ipcRenderer.invoke("online-gallery:select-download-dir"),
  onlineGalleryClearDataCache: () => ipcRenderer.invoke("online-gallery:clear-data-cache"),
  onlineGalleryCacheImage: (
    source: import("../src/features/online-gallery/online-gallery").OnlineGallerySourceId,
    url: string,
    retentionDays?: number,
    force?: boolean,
  ) => ipcRenderer.invoke("online-gallery:cache-image", source, url, retentionDays, force),
  hasToken: () => ipcRenderer.invoke("nai:hasToken"),
  accountCached: () => ipcRenderer.invoke("nai:accountCached"),
  storedToken: () => ipcRenderer.invoke("nai:storedToken"),
  verifyToken: (token: string) => ipcRenderer.invoke("nai:verify", token),
  clearToken: () => ipcRenderer.invoke("nai:clearToken"),
  quoteAnlas: (request: AnlasQuoteRequest) =>
    ipcRenderer.invoke("nai:quoteAnlas", request),
  generate: (
    params: GenerateParams,
    extras: GenerateExtras,
    previewRequestId?: string,
  ) => ipcRenderer.invoke("nai:generate", params, extras, previewRequestId),
  onGenerationPreview: (callback: (event: GenerationPreviewEvent) => void) => {
    const listener = (_event: unknown, payload: GenerationPreviewEvent) => callback(payload);
    ipcRenderer.on("nai:generationPreview", listener);
    return () => ipcRenderer.removeListener("nai:generationPreview", listener);
  },
  generateI2I: (
    params: GenerateParams,
    i2i: I2IParams,
    extras: GenerateExtras,
    sourcePath?: string,
  ) => ipcRenderer.invoke("nai:generateI2I", params, i2i, extras, sourcePath),
  inpaint: (
    params: GenerateParams,
    inpaintModel: NAIInpaintModel,
    maskBase64: string,
    strength: number,
    noise: number,
    charCaptions?: GenerateExtras["charCaptions"],
    sourcePath?: string,
  ) =>
    ipcRenderer.invoke(
      "nai:inpaint",
      params,
      inpaintModel,
      maskBase64,
      strength,
      noise,
      charCaptions,
      sourcePath,
    ),
  upscaleImage: (scale: UpscaleScale, model: string, sourcePath?: string) =>
    ipcRenderer.invoke("nai:upscale", scale, model, sourcePath),
  augmentImage: (tool: DirectorTool, options: AugmentOptions, sourcePath?: string) =>
    ipcRenderer.invoke("nai:augment", tool, options, sourcePath),
  cancel: () => ipcRenderer.invoke("nai:cancel"),
  tagComicResolveProjectMedia: (project: unknown) =>
    ipcRenderer.invoke("tagComic:resolveProjectMedia", project),
  tagComicGenerateCandidate: (request: TagComicGenerateRequest) =>
    ipcRenderer.invoke("tagComic:generateCandidate", request),
  tagComicImportReference: (request: TagComicReferenceImportRequest) =>
    ipcRenderer.invoke("tagComic:importReference", request),
  tagComicDeleteReference: (projectId: string, referenceId: string) =>
    ipcRenderer.invoke("tagComic:deleteReference", projectId, referenceId),
  tagComicExportSelectedZip: (request: TagComicExportZipRequest) =>
    ipcRenderer.invoke("tagComic:exportSelectedZip", request),
  testTagServer: (query: string, sourceId: string) =>
    ipcRenderer.invoke("nai:testTagServer", query, sourceId),
  searchExternalPromptSource: (query: string, sourceId: string, purpose: "autocomplete" | "capsules") => ipcRenderer.invoke("nai:searchExternalPromptSource", query, sourceId, purpose),
  suggestTags: (prompt: string) =>
    ipcRenderer.invoke("nai:suggestTags", prompt),
  readClipboardImageFiles: () => ipcRenderer.invoke("imageInput:readClipboard"),
  savePastedImageFiles: (images: Array<{name:string;bytes:Uint8Array}>) => ipcRenderer.invoke("imageInput:save", images),
  readMcpReference: (filePath: string) => ipcRenderer.invoke("mcp:readReference", filePath),
  loadImage: () => ipcRenderer.invoke("nai:loadImage"),
  loadImageFromPath: (filePath: string) =>
    ipcRenderer.invoke("nai:loadImageFromPath", filePath),
  saveMetadataSnapshot: (payload: MetadataSnapshotPayload) =>
    ipcRenderer.invoke("metadata:saveSnapshot", payload),
  saveMetadataSnapshotFromPath: (filePath: string) =>
    ipcRenderer.invoke("metadata:saveSnapshotFromPath", filePath),
  readMetadataSnapshotFromPath: (filePath: string) =>
    ipcRenderer.invoke("metadata:readSnapshotFromPath", filePath),
  loadMetadataSnapshot: () => ipcRenderer.invoke("metadata:loadSnapshot"),
  getPathForFile: (file: File) => webUtils.getPathForFile(file),
  clearWorkbenchImage: () => ipcRenderer.invoke("nai:clearWorkbenchImage"),

  getHistory: (date?: string, groupId?: string) =>
    ipcRenderer.invoke("storage:getHistory", date, groupId),
  getHistoryDates: () => ipcRenderer.invoke("storage:getHistoryDates"),
  getHistoryGroups: () => ipcRenderer.invoke("storage:getHistoryGroups"),
  createHistoryGroup: (name: string) =>
    ipcRenderer.invoke("storage:createGroup", name),
  renameHistoryGroup: (id: string, name: string) =>
    ipcRenderer.invoke("storage:renameGroup", id, name),
  deleteHistoryGroup: (id: string) =>
    ipcRenderer.invoke("storage:deleteGroup", id),
  exportHistoryGroup: (groupId: string) =>
    imageSaves.run(`group:${groupId}`, "archive", () => ipcRenderer.invoke("storage:exportGroup", groupId)),
  exportFiles: (files: BatchExportFile[], defaultName?: string) =>
    imageSaves.run(`files:${JSON.stringify(files)}`, "archive", () => ipcRenderer.invoke("storage:exportFiles", files, defaultName), files.length),
  setHistoryGroup: (id: string, groupId?: string) =>
    ipcRenderer.invoke("storage:setHistoryGroup", id, groupId),
  deleteHistory: (id: string) => ipcRenderer.invoke("storage:delete", id),
  pruneMissingHistoryItem: (id: string) =>
    ipcRenderer.invoke("storage:pruneMissing", id),
  renameHistoryItem: (id: string, name: string) =>
    ipcRenderer.invoke("storage:renameItem", id, name),
  openInExplorer: (targetPath: string) =>
    ipcRenderer.invoke("storage:open", targetPath),
  selectOutputDir: () => ipcRenderer.invoke("storage:selectDir"),
  favoriteWallpaper: (id: string) => ipcRenderer.invoke("wallpaper:favorite", id),
  favoriteWallpaperFile: (filePath: string) => ipcRenderer.invoke("wallpaper:favoriteFile", filePath),
  copyImageToClipboard: (filePath: string) => ipcRenderer.invoke("image:copyToClipboard", filePath),
  copyLocalMediaToClipboard: (url: string, target: "image" | "path") => ipcRenderer.invoke("image:copyLocalMediaToClipboard", url, target),
  selectWallpaperDir: () => ipcRenderer.invoke("wallpaper:selectDir"),
  openWallpaperDir: () => ipcRenderer.invoke("wallpaper:openDir"),
  selectPresetImageDir: (copyExisting?: boolean) => ipcRenderer.invoke("stylePreset:selectDir", copyExisting),
  resetPresetImageDir: (copyExisting?: boolean) => ipcRenderer.invoke("stylePreset:resetDir", copyExisting),
  setPresetImageDir: (directory: string, copyExisting: boolean) => ipcRenderer.invoke("stylePreset:setDir", directory, copyExisting),
  openPresetImageDir: () => ipcRenderer.invoke("stylePreset:openDir"),
  selectReferencePresetDir: (copyExisting: boolean) => ipcRenderer.invoke("referencePreset:selectDir", copyExisting),
  resetReferencePresetDir: (copyExisting: boolean) => ipcRenderer.invoke("referencePreset:resetDir", copyExisting),
  setReferencePresetDir: (directory: string, copyExisting: boolean) => ipcRenderer.invoke("referencePreset:setDir", directory, copyExisting),
  openReferencePresetDir: () => ipcRenderer.invoke("referencePreset:openDir"),
  readPresetGallery: (presetId: string) => ipcRenderer.invoke("presetGallery:read", presetId),
  savePresetGalleryLink: (presetId: string, link: string, automatic?: boolean) => ipcRenderer.invoke("presetGallery:link", presetId, link, automatic),
  addPresetGalleryRow: (presetId: string) => ipcRenderer.invoke("presetGallery:addRow", presetId),
  savePresetGalleryRowName: (presetId: string, rowId: string, name: string) => ipcRenderer.invoke("presetGallery:rowName", presetId, rowId, name),
  movePresetGalleryRow: (presetId: string, rowId: string, direction: -1 | 1) => ipcRenderer.invoke("presetGallery:moveRow", presetId, rowId, direction),
  reorderPresetGalleryImages: (presetId: string, rowId: string, imageIds: string[]) => ipcRenderer.invoke("presetGallery:reorderImages", presetId, rowId, imageIds),
  importPresetGalleryImages: (presetId: string, rowId: string, paths?: string[]) => ipcRenderer.invoke("presetGallery:import", presetId, rowId, paths),
  deletePresetGalleryImage: (presetId: string, rowId: string, imageId: string) => ipcRenderer.invoke("presetGallery:deleteImage", presetId, rowId, imageId),
  deletePresetGalleryRow: (presetId: string, rowId: string) => ipcRenderer.invoke("presetGallery:deleteRow", presetId, rowId),
  deletePresetGallery: (presetId: string) => ipcRenderer.invoke("presetGallery:delete", presetId),
  openPresetGalleryDirectory: (presetId?: string) => ipcRenderer.invoke("presetGallery:openDir", presetId),
  setPresetGalleryDir: (directory: string, copyExisting: boolean) => ipcRenderer.invoke("presetGallery:setDir", directory, copyExisting),
  selectPresetGalleryDir: (copyExisting: boolean) => ipcRenderer.invoke("presetGallery:selectDir", copyExisting),
  resetPresetGalleryDir: (copyExisting: boolean) => ipcRenderer.invoke("presetGallery:resetDir", copyExisting),
  openImage: (filePathOrUrl: string) => ipcRenderer.invoke("image:open", filePathOrUrl),
  startImageDrag: (filePath: string) =>
    ipcRenderer.send("image:startDrag", filePath),

  getSetting: <K extends SettingKey>(key: K) =>
    ipcRenderer.invoke("settings:get", key),
  setSetting: <K extends SettingKey>(key: K, value: AppSettings[K]) =>
    ipcRenderer.invoke("settings:set", key, value),
  getSettings: () => ipcRenderer.invoke("settings:getAll"),
  importStylePromptPresetImages: (
    presetId: string,
    availableSlots: number,
    dialogTitle?: string,
  ): Promise<StylePromptPreviewImage[]> =>
    ipcRenderer.invoke(
      "stylePreset:importImages",
      presetId,
      availableSlots,
      dialogTitle,
    ),
  importStylePromptPresetImagePaths: (
    sourcePaths: string[],
    presetId: string,
    availableSlots: number,
  ): Promise<StylePromptPreviewImage[]> =>
    ipcRenderer.invoke(
      "stylePreset:importImagePaths",
      sourcePaths,
      presetId,
      availableSlots,
    ),
  reconcileStylePromptPresetImages: (
    presetId: string,
    knownImages: StylePromptPreviewImage[],
  ): Promise<StylePromptPreviewImage[]> =>
    ipcRenderer.invoke("stylePreset:reconcileImages", presetId, knownImages),
  deleteStylePromptPresetImage: (presetId: string, imageId: string) =>
    ipcRenderer.invoke("stylePreset:deleteImage", presetId, imageId),
  deleteStylePromptPresetImages: (presetId: string) =>
    ipcRenderer.invoke("stylePreset:deleteImages", presetId),
  listReferencePresets: (): Promise<ReferencePresetLibrary> =>
    ipcRenderer.invoke("referencePreset:list"),
  saveReferencePreset: (
    request: ReferencePresetSaveRequest,
  ): Promise<ReferencePresetOperationResult> =>
    ipcRenderer.invoke("referencePreset:save", request),
  readReferencePreset: (
    presetId: string,
  ): Promise<ReferencePresetOperationResult> =>
    ipcRenderer.invoke("referencePreset:read", presetId),
  deleteReferencePreset: (
    presetId: string,
  ): Promise<ReferencePresetOperationResult> =>
    ipcRenderer.invoke("referencePreset:delete", presetId),
  createReferencePresetGroup: (
    name: string,
  ): Promise<ReferencePresetOperationResult> =>
    ipcRenderer.invoke("referencePreset:createGroup", name),
  deleteReferencePresetGroup: (
    name: string,
  ): Promise<ReferencePresetOperationResult> =>
    ipcRenderer.invoke("referencePreset:deleteGroup", name),
  updateReferencePresetNote: (presetId: string, note: string): Promise<ReferencePresetOperationResult> =>
    ipcRenderer.invoke("referencePreset:updateNote", presetId, note),
  moveReferencePresetToGroup: (
    presetId: string,
    group: string,
  ): Promise<ReferencePresetOperationResult> =>
    ipcRenderer.invoke("referencePreset:moveToGroup", presetId, group),
  importReferencePresets: (): Promise<ReferencePresetOperationResult> =>
    ipcRenderer.invoke("referencePreset:import"),
  exportReferencePresets: (
    request: ReferencePresetExportRequest = {},
  ): Promise<ReferencePresetOperationResult> =>
    ipcRenderer.invoke("referencePreset:export", request),
  downloadReferenceCatalogAsset: (request: { id: string; urls: string[] }) =>
    ipcRenderer.invoke("referenceCatalog:download", request),
  onReferenceCatalogDownloadProgress: (callback: (event: { id: string; loaded: number; total: number }) => void) => {
    const listener = (_event: unknown, payload: { id: string; loaded: number; total: number }) => callback(payload);
    ipcRenderer.on("referenceCatalog:downloadProgress", listener);
    return () => ipcRenderer.removeListener("referenceCatalog:downloadProgress", listener);
  },

  isPortable: () => ipcRenderer.invoke("app:isPortable"),
  openPresetImagePreview: (request: import("../src/shared/images/preset-image-preview").PresetImagePreviewRequest) => ipcRenderer.invoke("presetImagePreview:open", request),
  setTitleBarOverlay: (options: { symbolColor: string; height: number }) => ipcRenderer.invoke("window:setTitleBarOverlay", options),
  onStandby: (callback: () => void) => {
    const listener = () => callback();
    ipcRenderer.on("window:standby", listener);
    return () => ipcRenderer.removeListener("window:standby", listener);
  },
  enterStandby: () => ipcRenderer.invoke("standby:enter"),
  getStandbyPreviewStatus: () => ipcRenderer.invoke("standby:previewStatus"),
  getStandbyState: () => ipcRenderer.invoke("standby:state"),
  dismissStandby: () => ipcRenderer.invoke("standby:dismiss"),
  getStandbyBackground: () => ipcRenderer.invoke("standby:background"),
  selectStandbyBackground: () => ipcRenderer.invoke("standby:selectBackground"),
  minimize: () => ipcRenderer.invoke("window:minimize"),
  maximize: () => ipcRenderer.invoke("window:maximize"),
  close: () => ipcRenderer.invoke("window:close"),
  openExternal: (url: string) => ipcRenderer.invoke("window:openExternal", url),
  getLogInfo: () =>
    ipcRenderer.invoke("log:getInfo") as Promise<{
      path: string;
      dir: string;
      exists: boolean;
      sizeBytes: number;
    }>,
  selectLogDir: () =>
    ipcRenderer.invoke("log:selectDir") as Promise<string | null>,
  openLogFile: () =>
    ipcRenderer.invoke("log:openFile") as Promise<{
      ok: boolean;
      message?: string;
    }>,
  openLogDir: () =>
    ipcRenderer.invoke("log:openDir") as Promise<{
      ok: boolean;
      message?: string;
    }>,
  readLog: () => ipcRenderer.invoke("log:read") as Promise<string>,
  readGenerationLogs: () => ipcRenderer.invoke("log:generations") as Promise<import("../src/shared/types").GenerationLogRecord[]>,
});
