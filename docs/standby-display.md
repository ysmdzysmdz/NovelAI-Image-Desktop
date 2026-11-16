# Standby display

The main process owns the in-app standby state. Manual entry, Win+Tab and minimize enter standby; only Return to app clears it. Ordinary blur, switching apps and hide do not enter standby. `standbyEnabled` jointly controls minimize entry, Win+Tab entry and system preview backgrounds. Manual entry remains available. A pass-through Windows low-level keyboard hook observes Win+Tab (including when another app has focus). A foreground-window check also recognizes known Task View shell windows, with title checks for generic XAML hosts. Ordinary shell focus is not enough. Background throttling is disabled while standby is latched and restored on dismissal so the cover can paint while Task View is open.

On Windows, `standby-preview.ts` registers DWM iconic thumbnail and Peek bitmap handlers before showing the main window. When `standbyEnabled` is enabled (the default), system previews use the configured background (or an opaque solid fallback), even while the app is active. They never capture the workspace. This avoids depending on the timing of Chromium frames versus Windows' minimized-window snapshots. Returning to the app does not turn system-preview protection off. Disabling the setting releases both DWM iconic attributes and fallback content protection immediately. DWM shares these previews between Task View, Alt+Tab, and the taskbar; the same master setting enables the Task View standby trigger.

Koffi calls DWM/GDI only in the main process. Each GDI bitmap is deleted in a finally block after DWM copies it. Background replacement invalidates DWM's cache. Failed native integration hides previews through Electron content protection and reports the fallback in Appearance settings. No paid API calls or generation-state changes are involved.

Validation:

- `npx vitest run electron/ipc/standby*.test.ts` (or name those files explicitly on shells without glob expansion)
- `node scripts/test-standby.cjs`: real Chromium modal, input isolation and renderer-state tests.
- `npm run build:electron` then `node scripts/test-standby-preview.cjs`: real Windows DWM/GDI submissions, including while minimized.
- `node scripts/test-standby-preview.cjs --interactive`: disposable red workspace with a cyan/orange standby background, for visual inspection of taskbar, task switching and Peek. Close the test window afterwards.
- `node scripts/test-standby-preview.cjs --app-root <absolute-path-to-app.asar>`: load the packaged implementation and native dependency for the same DWM integration check.

Two requestAnimationFrame callbacks do not prove that Windows refreshed a taskbar thumbnail. The old renderer acknowledgement test has intentionally been removed.

The virtual-desktop tile is a desktop composition, not the iconic thumbnail. Its first cached frame is controlled by Windows: passing the DWM integration check does not prove that tile has refreshed. Verify Win+Tab visually on the target Windows build, as well as return-to-app standby and ordinary app switching.
