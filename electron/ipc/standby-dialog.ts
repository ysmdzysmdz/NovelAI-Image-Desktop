import { dialog } from "electron";

let nativeDialogDepth = 0;
export function hasNativeDialog() { return nativeDialogDepth > 0; }

/** Native file dialogs are not BrowserWindows, so track their full lifetime. */
async function withNativeDialog<T>(open: () => Promise<T>): Promise<T> {
  nativeDialogDepth += 1;
  try { return await open(); }
  finally { nativeDialogDepth -= 1; }
}

export const standbyDialog = {
  showOpenDialog: ((...args: unknown[]) => withNativeDialog(() => Reflect.apply(dialog.showOpenDialog, dialog, args))) as typeof dialog.showOpenDialog,
  showSaveDialog: ((...args: unknown[]) => withNativeDialog(() => Reflect.apply(dialog.showSaveDialog, dialog, args))) as typeof dialog.showSaveDialog,
};
