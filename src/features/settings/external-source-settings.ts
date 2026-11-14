import { useAppStore } from "../../app/store";
import { externalPromptSources, type ExternalPromptSource } from "../../shared/external-prompt-sources";
let saveQueue = Promise.resolve();
export function updateExternalSources(change: (sources: ExternalPromptSource[]) => ExternalPromptSource[]) {
  const settings = useAppStore.getState().settings;
  if (!settings) return Promise.resolve();
  const next = change(externalPromptSources(settings));
  useAppStore.setState({ settings: { ...settings, externalPromptSources: next } });
  saveQueue = saveQueue.catch(() => {}).then(async () => {
    await window.naiDesktop.setSetting("externalPromptSources", next);
  });
  return saveQueue.catch(error => { useAppStore.setState({toast: error instanceof Error ? error.message : String(error)}); });
}
