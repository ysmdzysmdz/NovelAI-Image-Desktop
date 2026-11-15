import { useId, type ReactNode } from "react";
import { Icon, type IconName } from "../../components/icons";

export const SETTINGS_SECTION_IDS = ["api", "storage", "backup", "prompt", "language", "appearance", "performance", "about"] as const;
export type SettingsSectionId = typeof SETTINGS_SECTION_IDS[number];

export function settingsSectionFromQuery(requested: string | null): SettingsSectionId {
  if (requested === "image-analysis") return "prompt";
  return SETTINGS_SECTION_IDS.find((id) => id === requested) ?? "api";
}

export function SettingsNavigation({ items, selected, onSelect, label }: {
  items: Array<[SettingsSectionId, string, IconName]>;
  selected: SettingsSectionId;
  onSelect: (id: SettingsSectionId) => void;
  label: string;
}) {
  return <nav className="settings-nav" role="tablist" aria-label={label} aria-orientation="vertical"
    onKeyDown={(event) => {
      if (!(event.target instanceof HTMLElement) || !event.target.closest('[role="tab"]')) return;
      const tabs = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
      const current = tabs.findIndex((tab) => tab === event.target);
      let next = current;
      if (event.key === "ArrowDown" || event.key === "ArrowRight") next = (current + 1) % tabs.length;
      else if (event.key === "ArrowUp" || event.key === "ArrowLeft") next = (current - 1 + tabs.length) % tabs.length;
      else if (event.key === "Home") next = 0;
      else if (event.key === "End") next = tabs.length - 1;
      else return;
      event.preventDefault();
      onSelect(items[next][0]);
      tabs[next].focus();
    }}>
    {items.map(([value, text, icon]) => <button
      type="button" role="tab" id={`settings-tab-${value}`} aria-controls="settings-panel"
      aria-selected={selected === value} tabIndex={selected === value ? 0 : -1}
      className={selected === value ? "active" : undefined} key={value} onClick={() => onSelect(value)}>
      <Icon name={icon} /><span>{text}</span>
    </button>)}
  </nav>;
}

export function SettingsPageHeader({ title, description, index }: { title: string; description: string; index: number }) {
  return <div className="settings-page-heading">
    <div><h3>{title}</h3><p>{description}</p></div>
    <span className="settings-page-index" aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
  </div>;
}

export function SettingsSection({ number, title, description, children, actions, className = "" }: {
  number: number; title: string; description?: string; children: ReactNode; actions?: ReactNode; className?: string;
}) {
  const headingId = useId();
  return <section className={`settings-grid-section ${className}`.trim()} aria-labelledby={headingId}>
    <div className="settings-grid-section-heading">
      <span aria-hidden="true">{String(number).padStart(2, "0")}</span>
      <h4 id={headingId}>{title}</h4>
      {actions && <div className="settings-grid-section-actions">{actions}</div>}
    </div>
    {description && <p className="settings-grid-section-description">{description}</p>}
    <div className="settings-grid-fields">{children}</div>
  </section>;
}
