import { Toggle } from "../../components/ui";
import { desktopUiText } from "../../shared/i18n";
import type { AppSettings, SettingKey } from "../../shared/types";

export function TagServiceUsageSettings({ settings, update }: {
  settings: AppSettings;
  update: <K extends SettingKey>(key: K, value: AppSettings[K]) => Promise<unknown>;
}) {
  const t = (key: string) => desktopUiText(settings.language, key);
  return (
    <div className="tag-service-controls">
      <Toggle
        checked={settings.tagServerEnabled}
        onChange={(value) => void update("tagServerEnabled", value)}
        label={t("settings.tagServerEnabled")}
        description={t("settings.tagServerEnabledDesc")}
      />
      <fieldset className="toggle-list tag-service-usage" disabled={!settings.tagServerEnabled} aria-label={t("settings.tagServerEnabled")}>
        <Toggle
          checked={settings.mcpForAutocomplete}
          onChange={(value) => void update("mcpForAutocomplete", value)}
          label={t("settings.mcpForAutocomplete")}
          description={t("settings.mcpForAutocompleteDesc")}
        />
        <Toggle
          checked={settings.mcpForCapsule}
          onChange={(value) => void update("mcpForCapsule", value)}
          label={t("settings.mcpForCapsule")}
          description={t("settings.mcpForCapsuleDesc")}
        />
      </fieldset>
    </div>
  );
}
