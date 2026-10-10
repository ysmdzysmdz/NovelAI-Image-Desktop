import { useAppStore } from "../../app/store";
import { SecretInput } from "../../components/ui";
import { useCommittedText } from "../../components/useCommittedText";

type TextSettingKey = "apiBaseUrl" | "imageBaseUrl" | "imageNameTemplate"
  | "tagServerCommand" | "tagServerArgs" | "tagServerUrl" | "tagServerTool" | "tagServerApiKey";

type TextSettingProps = { settingKey: TextSettingKey; value: string; placeholder?: string };

function useTextSetting(settingKey: TextSettingKey, value: string) {
  return useCommittedText(value, async draft => {
    await window.naiDesktop.setSetting(settingKey, draft);
    await useAppStore.getState().refreshSettings();
  }, { onError: message => useAppStore.getState().setToast(message) });
}

export function SettingsTextInput({ settingKey, value, placeholder }: TextSettingProps) {
  const { inputProps } = useTextSetting(settingKey, value);
  return <input {...inputProps} placeholder={placeholder} />;
}

export function SettingsSecretInput({ settingKey, value, ...props }: TextSettingProps & {
  label: string;
  showLabel: string;
  hideLabel: string;
}) {
  const { inputProps } = useTextSetting(settingKey, value);
  return <SecretInput {...inputProps} {...props} />;
}
