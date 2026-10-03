import { memo, startTransition, useMemo, type CSSProperties } from "react";
import clsx from "clsx";
import { getLocalizedTabItems } from "../shared/i18n";
import { useAppStore } from "./store";

// Keep the three left-hand turns circular at the same 16px radius.
// Fixed-size profiles avoid distorting the curves as tab widths change.
function tabProfile(path: string, width: number): string {
  return `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} 47"><path fill="#DFDFD7" d="${path}"/></svg>`)}")`;
}

const tabShape = {
  "--tab-left-curve": "32px",
  "--tab-right-curve": "64px",
  "--tab-left-profile": tabProfile("M0 0A16 16 0 0 1 16 16V31A16 16 0 0 0 32 47H0Z", 32),
  "--tab-right-profile": tabProfile("M0 0C32 0 28 47 64 47H0Z", 64),
} as CSSProperties;

function AppTabBar() {
  const activeTab = useAppStore((state) => state.activeTab);
  const setActiveTab = useAppStore((state) => state.setActiveTab);
  const language = useAppStore((state) => state.settings?.language);
  const tabItems = useMemo(
    () => getLocalizedTabItems(language),
    [language],
  );

  return (
    <div className="tab-bar">
      {tabItems.map(({ value, label, title }) => (
        <button
          key={value}
          type="button"
          data-tab={value}
          className={clsx(activeTab === value && "active")}
          style={tabShape}
          aria-label={title}
          title={title}
          aria-current={activeTab === value ? "page" : undefined}
          onClick={() => startTransition(() => setActiveTab(value))}
        >
          <span>{label}</span>
        </button>
      ))}
    </div>
  );
}

export default memo(AppTabBar);
