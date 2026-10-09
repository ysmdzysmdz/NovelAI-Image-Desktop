import { useEffect, useMemo, useState } from "react";
import { Button, IconText } from "../../components/ui";
import { Icon } from "../../components/icons";
import { normalizeAppLanguage } from "../../shared/i18n";
import { useAppStore } from "../../app/store";
import type {
  AppLanguage,
  AppSettings,
  DataBackupCategory,
  DataBackupInspectResult,
  DataBackupImportMode,
  DataBackupStatus,
} from "../../shared/types";
import {
  collectPortableWorkspaceData,
  restorePortableWorkspaceData,
} from "./data-backup-workspace";

const CATEGORIES: DataBackupCategory[] = [
  "configuration",
  "apiCredentials",
  "referencePresets",
  "promptPresets",
  "workspaceData",
];

const TEXT = {
  "zh-CN": {
    portabilityTitle: "跨端数据导入与导出",
    portabilityDesc: "生成一个Windows 使用的 .naisbackup 归档。默认选择全部数据，可逐项排除。",
    sensitive: "API Token 与第三方密钥会按你的选择直接写入备份，请只把文件交给可信设备。",
    selectAll: "全选",
    clear: "清空",
    export: "导出所选数据",
    exporting: "正在整理备份…",
    chooseImport: "选择备份文件",
    importing: "正在导入数据…",
    importSelected: "导入所选数据",
    archive: "待导入归档",
    importMode: "导入方式",
    mergeMode: "合并备份（保留现有预设）",
    overwriteMode: "以新备份为准，直接覆盖",
    overwriteDesc: "所选类别的数据将以此备份为准，旧预设、分组及预设图会被替换；未选类别和本机目录保留。导入前会自动保存完整安全备份。",
    overwriteConfirmTitle: "确认以新备份覆盖所选数据",
    firstConfirmTitle: "确认导入所选数据",
    firstConfirm: "预设及图片会合并，相同图片按内容跳过。选中的漫画项目将替换当前漫画项目。导入前会自动保存完整安全备份。",
    configConfirmTitle: "再次确认覆盖配置",
    configConfirm: "配置/API 类会覆盖对应配置，保留本机目录。预设及图片会合并；选中的漫画项目会替换当前项目。",
    cancel: "取消",
    continue: "继续",
    overwrite: "确认覆盖并导入",
    noCategory: "请至少选择一类数据。",
    backupTitle: "安全备份与恢复",
    backupDesc: "导入前始终创建完整安全备份，也可随时手动备份当前数据。",
    safetyTitle: "导入前安全备份",
    safetyDesc: "每次导入前保存当前配置、API 数据、预设、漫画项目及关联图片。备份失败时停止导入；需要恢复时手动导入备份文件。",
    safetyEnabled: "始终开启 · 不可关闭",
    directory: "备份目录",
    chooseDirectory: "选择目录",
    openDirectory: "打开目录",
    backupNow: "立即完整备份",
    refresh: "刷新状态",
    latest: "最近安全备份",
    none: "尚无导入前安全备份",
    count: "{count} 个安全备份 · {size}",
    config: "应用配置",
    api: "API 与敏感数据",

    references: "参考预设与参考图",
    prompts: "提示词、风格与预设图",
    workspace: "漫画项目与关联图片",
  },
  "zh-TW": {
    backupTitle: "安全備份與還原",
    backupDesc: "匯入前一律建立完整安全備份，也可隨時手動備份目前資料。",
    safetyTitle: "匯入前安全備份",
    safetyDesc: "每次匯入前保存目前設定、API 資料、預設、漫畫專案及相關圖片。備份失敗時停止匯入；需要還原時手動匯入備份檔案。",
    safetyEnabled: "始終開啟 · 無法關閉",
    importMode: "匯入方式",
    mergeMode: "合併備份（保留現有預設）",
    overwriteMode: "以新備份為準，直接覆蓋",
    overwriteDesc: "所選類別以此備份為準，舊預設、群組及預設圖會被取代；未選類別和本機目錄保留。匯入前會自動建立完整安全備份。",
    overwriteConfirmTitle: "確認以新備份覆蓋所選資料",
    portabilityTitle: "跨端資料匯入與匯出", portabilityDesc: "建立Windows 使用的 .naisbackup；預設全選，可逐項排除。", sensitive: "API Token 與第三方金鑰會依選擇直接寫入備份，請只交給可信裝置。", selectAll: "全選", clear: "清空", export: "匯出所選資料", exporting: "正在整理備份…", chooseImport: "選擇備份檔", importing: "正在匯入資料…", importSelected: "匯入所選資料", archive: "待匯入封存", firstConfirmTitle: "確認匯入所選資料", firstConfirm: "預設及圖片會合併，相同圖片依內容略過。選取的漫畫專案將取代目前專案。匯入前會先建立完整安全備份。", configConfirmTitle: "再次確認覆蓋設定", configConfirm: "設定/API 類會覆蓋對應設定，保留本機目錄。預設及圖片會合併；選取的漫畫專案會取代目前專案。", cancel: "取消", continue: "繼續", overwrite: "確認覆蓋並匯入", noCategory: "請至少選擇一類資料。", directory: "備份目錄", chooseDirectory: "選擇目錄", openDirectory: "開啟目錄", backupNow: "立即完整備份", refresh: "更新狀態", latest: "最近安全備份", none: "尚無匯入前安全備份", count: "{count} 個安全備份 · {size}", config: "應用設定", api: "API 與敏感資料", references: "參考預設與參考圖", prompts: "提示詞、風格與預設圖", workspace: "漫畫專案與關聯圖片",
  },
  "en-US": {
    backupTitle: "Safety backups and restore",
    backupDesc: "Every import creates a full safety backup first. You can also back up current data manually.",
    safetyTitle: "Safety backup before import",
    safetyDesc: "Saves current settings, API data, presets, the comic project and related images before each import. If the backup fails, import stops. To restore data, import the backup file manually.",
    safetyEnabled: "Always on · Cannot be disabled",
    importMode: "Import mode",
    mergeMode: "Merge backups (keep existing presets)",
    overwriteMode: "Use the new backup and overwrite directly",
    overwriteDesc: "Replace selected categories with this backup, including presets, groups and preview images. Unselected categories and device directories are kept. A full safety backup is created first.",
    overwriteConfirmTitle: "Confirm replacement with the new backup",
    portabilityTitle: "Cross-device data import and export", portabilityDesc: "Create one .naisbackup archive for Windows. Everything is selected by default.", sensitive: "API tokens and third-party keys are written directly when selected. Only share the archive with trusted devices.", selectAll: "Select all", clear: "Clear", export: "Export selected data", exporting: "Preparing archive…", chooseImport: "Choose backup file", importing: "Importing data…", importSelected: "Import selected data", archive: "Archive to import", firstConfirmTitle: "Confirm data import", firstConfirm: "Presets and images are merged; identical images are skipped. The selected comic project replaces the current comic project. A full safety backup is created first.", configConfirmTitle: "Confirm configuration overwrite again", configConfirm: "Configuration/API categories replace matching settings and preserve device directories. Presets and images are merged; the selected comic project replaces the current project.", cancel: "Cancel", continue: "Continue", overwrite: "Overwrite settings and import", noCategory: "Select at least one category.", directory: "Backup directory", chooseDirectory: "Choose directory", openDirectory: "Open directory", backupNow: "Create full backup now", refresh: "Refresh status", latest: "Latest safety backup", none: "No import safety backups yet", count: "{count} safety backups · {size}", config: "Application configuration", api: "APIs and sensitive data", references: "Reference presets and images", prompts: "Prompt/style presets and previews", workspace: "Comic project and related images",
  },
  "ja-JP": {
    backupTitle: "安全バックアップと復元",
    backupDesc: "読み込み前に必ず完全バックアップを作成します。手動バックアップも可能です。",
    safetyTitle: "読み込み前の安全バックアップ",
    safetyDesc: "読み込み前に現在の設定、API データ、プリセット、漫画プロジェクトと関連画像を保存します。バックアップに失敗すると読み込みを中止します。復元するにはバックアップファイルを手動で読み込んでください。",
    safetyEnabled: "常に有効 · 無効化不可",
    importMode: "読み込み方式",
    mergeMode: "マージ（既存プリセットを保持）",
    overwriteMode: "新しいバックアップで上書き",
    overwriteDesc: "選択した項目のプリセット、グループ、画像をこのバックアップで置き換えます。未選択の項目と端末の保存先は保持します。先に完全バックアップを作成します。",
    overwriteConfirmTitle: "バックアップによる置き換えを確認",
    portabilityTitle: "端末間データの入出力", portabilityDesc: "Windows 用の .naisbackup を作成します。初期状態は全選択です。", sensitive: "選択した API Token と外部キーはバックアップへ直接保存されます。信頼できる端末だけで共有してください。", selectAll: "全選択", clear: "解除", export: "選択データを書き出す", exporting: "バックアップを作成中…", chooseImport: "バックアップを選択", importing: "データを読み込み中…", importSelected: "選択データを読み込む", archive: "読み込み対象", firstConfirmTitle: "データの読み込みを確認", firstConfirm: "プリセットと画像はマージし、同一画像はスキップします。選択した漫画プロジェクトは現在のプロジェクトを置き換えます。先に完全バックアップを作成します。", configConfirmTitle: "設定上書きを再確認", configConfirm: "設定/API は対応項目を上書きし、端末の保存先は保持します。プリセットと画像はマージし、選択した漫画プロジェクトは現在のプロジェクトを置き換えます。", cancel: "キャンセル", continue: "続行", overwrite: "上書きを確認して読み込む", noCategory: "1項目以上選択してください。", directory: "保存先", chooseDirectory: "保存先を選択", openDirectory: "フォルダーを開く", backupNow: "完全バックアップを今すぐ作成", refresh: "状態更新", latest: "最新の安全バックアップ", none: "読み込み前の安全バックアップはまだありません", count: "安全バックアップ {count} 件 · {size}", config: "アプリ設定", api: "API と機密データ", references: "参照プリセットと画像", prompts: "プロンプト・スタイル・プレビュー", workspace: "漫画プロジェクトと関連画像",
  },
  "ko-KR": {
    backupTitle: "안전 백업 및 복원",
    backupDesc: "가져오기 전에 항상 전체 안전 백업을 만듭니다. 현재 데이터를 수동으로 백업할 수도 있습니다.",
    safetyTitle: "가져오기 전 안전 백업",
    safetyDesc: "가져오기 전에 현재 설정, API 데이터, 프리셋, 만화 프로젝트와 관련 이미지를 저장합니다. 백업에 실패하면 가져오기를 중단합니다. 복원하려면 백업 파일을 수동으로 가져오세요.",
    safetyEnabled: "항상 켜짐 · 끌 수 없음",
    importMode: "가져오기 방식",
    mergeMode: "백업 병합 (기존 프리셋 유지)",
    overwriteMode: "새 백업을 기준으로 덮어쓰기",
    overwriteDesc: "선택한 항목의 프리셋, 그룹, 이미지를 이 백업으로 대체합니다. 선택하지 않은 항목과 기기의 폴더는 유지합니다. 먼저 전체 안전 백업을 만듭니다.",
    overwriteConfirmTitle: "새 백업으로 대체 확인",
    portabilityTitle: "기기 간 데이터 가져오기/내보내기", portabilityDesc: "Windows용 .naisbackup을 만듭니다. 기본값은 전체 선택입니다.", sensitive: "선택한 API Token과 외부 키는 백업에 직접 저장됩니다. 신뢰하는 기기에서만 공유하세요.", selectAll: "전체 선택", clear: "해제", export: "선택 데이터 내보내기", exporting: "백업 준비 중…", chooseImport: "백업 파일 선택", importing: "데이터 가져오는 중…", importSelected: "선택 데이터 가져오기", archive: "가져올 백업", firstConfirmTitle: "데이터 가져오기 확인", firstConfirm: "프리셋과 이미지는 병합하며 동일한 이미지는 건너뜁니다. 선택한 만화 프로젝트는 현재 프로젝트를 대체합니다. 먼저 전체 안전 백업을 만듭니다.", configConfirmTitle: "설정 덮어쓰기 재확인", configConfirm: "설정/API 항목은 해당 설정을 덮어쓰며 기기의 폴더는 유지합니다. 프리셋과 이미지는 병합하며 선택한 만화 프로젝트는 현재 프로젝트를 대체합니다.", cancel: "취소", continue: "계속", overwrite: "덮어쓰기 확인 및 가져오기", noCategory: "항목을 하나 이상 선택하세요.", directory: "백업 폴더", chooseDirectory: "폴더 선택", openDirectory: "폴더 열기", backupNow: "지금 전체 백업", refresh: "상태 새로고침", latest: "최근 안전 백업", none: "가져오기 전 안전 백업 없음", count: "안전 백업 {count}개 · {size}", config: "앱 설정", api: "API 및 민감 데이터", references: "참고 프리셋과 이미지", prompts: "프롬프트·스타일·미리보기", workspace: "만화 프로젝트 및 관련 이미지",
  },
} satisfies Record<AppLanguage, Record<string, string>>;

const LABEL_KEY: Record<DataBackupCategory, keyof typeof TEXT["zh-CN"]> = {
  configuration: "config",
  apiCredentials: "api",
  referencePresets: "references",
  promptPresets: "prompts",
  workspaceData: "workspace",
};

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

function useText(language: AppSettings["language"] | undefined) {
  return TEXT[normalizeAppLanguage(language)];
}

function CategoryChecklist({
  available = CATEGORIES,
  selected,
  setSelected,
  language,
  summaries,
}: {
  available?: DataBackupCategory[];
  selected: Set<DataBackupCategory>;
  setSelected: (next: Set<DataBackupCategory>) => void;
  language: AppSettings["language"] | undefined;
  summaries?: DataBackupInspectResult["categories"];
}) {
  const text = useText(language);
  const summaryMap = new Map(summaries?.map((item) => [item.category, item]));
  return (
    <div className="data-category-checklist">
      {available.map((category) => {
        const info = summaryMap.get(category);
        return (
          <label key={category} className="data-category-row">
            <input
              type="checkbox"
              checked={selected.has(category)}
              onChange={(event) => {
                const next = new Set(selected);
                if (event.target.checked) next.add(category);
                else next.delete(category);
                setSelected(next);
              }}
            />
            <span><strong>{text[LABEL_KEY[category]]}</strong>{info ? <small>{info.items} · {formatBytes(info.bytes)}</small> : null}</span>
          </label>
        );
      })}
    </div>
  );
}

export function DataPortabilitySettings({
  language,
  onSafetyBackupCreated,
}: {
  language: AppSettings["language"] | undefined;
  onSafetyBackupCreated?: () => void;
}) {
  const text = useText(language);
  const [exportSelection, setExportSelection] = useState<Set<DataBackupCategory>>(() => new Set(CATEGORIES));
  const [importSelection, setImportSelection] = useState<Set<DataBackupCategory>>(() => new Set());
  const [archive, setArchive] = useState<DataBackupInspectResult | null>(null);
  const [importMode, setImportMode] = useState<DataBackupImportMode>("merge");
  const [busy, setBusy] = useState<"export" | "import" | "">("");
  const [message, setMessage] = useState("");
  const [confirmStage, setConfirmStage] = useState<0 | 1 | 2>(0);
  const availableImport = useMemo(
    () => archive?.categories.map((item) => item.category) ?? [],
    [archive],
  );

  const exportSelected = async () => {
    if (!exportSelection.size) return setMessage(text.noCategory);
    setBusy("export");
    setMessage("");
    try {
      const result = await window.naiDesktop.exportDataBackup({
        categories: [...exportSelection],
        workspaceData: collectPortableWorkspaceData(),
      });
      setMessage(result.message);
    } finally {
      setBusy("");
    }
  };

  const chooseImport = async () => {
    setMessage("");
    const result = await window.naiDesktop.inspectDataBackup();
    if (!result.ok) {
      if (!result.cancelled) setMessage(result.message ?? "");
      return;
    }
    setArchive(result);
    setImportMode("merge");
    setImportSelection(new Set(result.categories.map((item) => item.category)));
    setConfirmStage(0);
  };

  const runImport = async (confirmConfigurationOverwrite: boolean) => {
    if (!archive?.path || !importSelection.size) return setMessage(text.noCategory);
    setBusy("import");
    setConfirmStage(0);
    try {
      const result = await window.naiDesktop.importDataBackup({
        path: archive.path,
        categories: [...importSelection],
        mode: importMode,
        confirmConfigurationOverwrite,
        currentWorkspaceData: collectPortableWorkspaceData(),
      });
      if (result.rescueBackupPath) onSafetyBackupCreated?.();
      if (result.workspaceData) {
        restorePortableWorkspaceData(result.workspaceData, importMode);
      }
      setMessage(result.message);
      if (result.ok) {
        // Rehydrate the live renderer instead of requiring a restart before
        // imported configuration and parameters appear.
        await useAppStore.getState().load();
        window.dispatchEvent(new Event("langbai:reference-presets-changed"));
      }
    } finally {
      setBusy("");
    }
  };

  const firstConfirmed = () => {
    const overwrites = importSelection.has("configuration") || importSelection.has("apiCredentials");
    if (overwrites) setConfirmStage(2);
    else void runImport(false);
  };

  return (
    <div className="data-portability-panel settings-section-card">
      <div className="settings-section-heading">
        <span className="settings-section-icon"><Icon name="database" /></span>
        <div><strong>{text.portabilityTitle}</strong><span>{text.portabilityDesc}</span></div>
      </div>
      <div className="data-sensitive-note"><Icon name="warning" /><span>{text.sensitive}</span></div>
      <div className="data-selection-toolbar">
        <Button variant="ghost" onClick={() => setExportSelection(new Set(CATEGORIES))}>{text.selectAll}</Button>
        <Button variant="ghost" onClick={() => setExportSelection(new Set())}>{text.clear}</Button>
      </div>
      <CategoryChecklist selected={exportSelection} setSelected={setExportSelection} language={language} />
      <div className="row-actions data-primary-actions">
        <Button variant="primary" disabled={Boolean(busy) || !exportSelection.size} onClick={() => void exportSelected()}>
          <IconText icon={busy === "export" ? <Icon name="loader" /> : <Icon name="archive" />}>{busy === "export" ? text.exporting : text.export}</IconText>
        </Button>
        <Button disabled={Boolean(busy)} onClick={() => void chooseImport()}>
          <IconText icon={<Icon name="upload" />}>{text.chooseImport}</IconText>
        </Button>
      </div>
      {archive?.ok && (
        <div className="data-import-preview">
          <div className="data-import-file"><Icon name="archive" /><span><strong>{text.archive}</strong><small>{archive.createdAt ? new Date(archive.createdAt).toLocaleString() : ""} · {archive.sourcePlatform} · v{archive.appVersion}</small></span></div>
          <CategoryChecklist available={availableImport} selected={importSelection} setSelected={setImportSelection} language={language} summaries={archive.categories} />
          <fieldset className="data-import-mode" disabled={Boolean(busy)}>
            <legend>{text.importMode}</legend>
            <label className="data-category-row">
              <input type="radio" name="data-backup-import-mode" value="merge" checked={importMode === "merge"} onChange={() => setImportMode("merge")} />
              <span><strong>{text.mergeMode}</strong></span>
            </label>
            <label className="data-category-row">
              <input type="radio" name="data-backup-import-mode" value="overwrite" checked={importMode === "overwrite"} onChange={() => setImportMode("overwrite")} />
              <span><strong>{text.overwriteMode}</strong></span>
            </label>
            <p>{importMode === "overwrite" ? text.overwriteDesc : text.firstConfirm}</p>
          </fieldset>
          <Button variant="primary" disabled={Boolean(busy) || !importSelection.size} onClick={() => setConfirmStage(1)}>
            <IconText icon={busy === "import" ? <Icon name="loader" /> : <Icon name="restore" />}>{busy === "import" ? text.importing : text.importSelected}</IconText>
          </Button>
        </div>
      )}
      {confirmStage > 0 && (
        <div className="data-confirm-backdrop" role="dialog" aria-modal="true">
          <div className="data-confirm-card">
            <span className="data-confirm-icon"><Icon name={confirmStage === 2 ? "warning" : "restore"} /></span>
            <div><strong>{confirmStage === 2 ? text.configConfirmTitle : importMode === "overwrite" ? text.overwriteConfirmTitle : text.firstConfirmTitle}</strong><p>{importMode === "overwrite" ? text.overwriteDesc : confirmStage === 2 ? text.configConfirm : text.firstConfirm}</p></div>
            <div className="row-actions">
              <Button onClick={() => setConfirmStage(0)}>{text.cancel}</Button>
              <Button variant={confirmStage === 2 || importMode === "overwrite" ? "danger" : "primary"} onClick={() => confirmStage === 2 ? void runImport(true) : firstConfirmed()}>{confirmStage === 2 || (importMode === "overwrite" && !importSelection.has("configuration") && !importSelection.has("apiCredentials")) ? text.overwrite : text.continue}</Button>
            </div>
          </div>
        </div>
      )}
      {message && <div className="status-box">{message}</div>}
    </div>
  );
}

export function BackupRestoreSettings({
  settings,
  update,
}: {
  settings: AppSettings;
  update: <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => Promise<void>;
}) {
  const text = useText(settings.language);
  const [status, setStatus] = useState<DataBackupStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const refresh = () => window.naiDesktop.getDataBackupStatus().then(setStatus).catch(() => undefined);
  useEffect(() => { void refresh(); }, [settings.backupDir]);

  const chooseDirectory = async () => {
    try {
      const selected = await window.naiDesktop.selectBackupDirectory();
      if (!selected) return;
      await update("backupDir", selected); await refresh(); setMessage("");
    } catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
  };

  const backupNow = async () => {
    setBusy(true);
    try {
      const result = await window.naiDesktop.exportDataBackup({
        categories: CATEGORIES,
        workspaceData: collectPortableWorkspaceData(),
        destination: "internal",
      });
      setMessage(result.message);
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="settings-form backup-restore-settings">
      <DataPortabilitySettings language={settings.language} onSafetyBackupCreated={refresh} />
      <div className="settings-section-card">
        <div className="settings-section-heading">
          <span className="settings-section-icon"><Icon name="shield" /></span>
          <div><strong>{text.backupTitle}</strong><span>{text.backupDesc}</span></div>
        </div>
        <div className="safety-backup-notice">
          <div><strong>{text.safetyTitle}</strong><p>{text.safetyDesc}</p></div>
          <span className="safety-backup-badge"><Icon name="lock" />{text.safetyEnabled}</span>
        </div>
        <label className="field"><span>{text.directory}</span><input readOnly value={status?.directory ?? settings.backupDir ?? ""} /></label>
        <div className="row-actions">
          <Button onClick={() => void chooseDirectory()}><IconText icon={<Icon name="folderOpen" />}>{text.chooseDirectory}</IconText></Button>
          <Button onClick={() => void window.naiDesktop.openBackupDirectory()}><IconText icon={<Icon name="externalLink" />}>{text.openDirectory}</IconText></Button>
          <Button variant="primary" disabled={busy} onClick={() => void backupNow()}><IconText icon={busy ? <Icon name="loader" /> : <Icon name="archive" />}>{text.backupNow}</IconText></Button>
        </div>
      </div>
      <div className="backup-status-card">
        <Icon name="history" />
        <div><strong>{text.latest}</strong><span>{status?.latestCreatedAt ? new Date(status.latestCreatedAt).toLocaleString() : text.none}</span><small>{text.count.replace("{count}", String(status?.backupCount ?? 0)).replace("{size}", formatBytes(status?.totalBytes ?? 0))}</small></div>
        <Button variant="ghost" onClick={() => void refresh()}><IconText icon={<Icon name="refresh" />}>{text.refresh}</IconText></Button>
      </div>
      {message && <div className="status-box">{message}</div>}
    </div>
  );
}
