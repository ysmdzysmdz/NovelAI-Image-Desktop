import { useAppStore } from '../app/store';
import { useCommittedText } from './useCommittedText';

/** Never persist a half-typed path. A rejected location remains editable with an inline error. */
export function StorageDirectoryInput({ settingKey, value, placeholder, disabled = false }: { settingKey: 'outputDir' | 'wallpaperDir' | 'onlineGalleryDownloadDir' | 'logDir' | 'localDataDir'; value: string; placeholder?: string; disabled?: boolean }) {
  const { error, inputProps } = useCommittedText(value, async draft => {
    await window.naiDesktop.setSetting(settingKey, draft);
    await useAppStore.getState().refreshSettings();
  }, { disabled });
  return <div className="storage-directory-input"><input {...inputProps} placeholder={placeholder} aria-invalid={!!error} />{error && <p role="alert">{error}</p>}</div>;
}
