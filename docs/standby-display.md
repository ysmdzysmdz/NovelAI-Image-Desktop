# Standby display

The main process owns the in-app standby state. Manual entry, minimize and external blur enter standby; only Return to app clears it. Native open/save dialogs are tracked by `standby-dialog.ts`, and focus transfers to owned image preview windows are excluded. Renderer blur only queries state; it never makes the decision.

On Windows, `standby-preview.ts` registers DWM iconic thumbnail and Peek bitmap handlers before showing the main window. System previews always use the configured background (or an opaque solid fallback), even while the app is active. They never capture the workspace. This avoids depending on the timing of Chromium frames versus Windows' minimized-window snapshots. Returning to the app does not turn system-preview protection off.

Koffi calls DWM/GDI only in the main process. Each GDI bitmap is deleted in a finally block after DWM copies it. Background replacement invalidates DWM's cache. Failed native integration hides previews through Electron content protection and reports the fallback in Appearance settings. No paid API calls or generation-state changes are involved.

Validation:

- `npx vitest run electron/ipc/standby*.test.ts` (or name those files explicitly on shells without glob expansion)
- `node scripts/test-standby.cjs`: real Chromium modal, input isolation and renderer-state tests.
- `npm run build:electron` then `node scripts/test-standby-preview.cjs`: real Windows DWM/GDI submissions, including while minimized.
- `node scripts/test-standby-preview.cjs --interactive`: disposable red workspace with a cyan/orange standby background, for visual inspection of taskbar, task switching and Peek. Close the test window afterwards.
- `node scripts/test-standby-preview.cjs --app-root <absolute-path-to-app.asar>`: load the packaged implementation and native dependency for the same DWM integration check.

Two requestAnimationFrame callbacks do not prove that Windows refreshed a taskbar thumbnail. The old renderer acknowledgement test has intentionally been removed.
