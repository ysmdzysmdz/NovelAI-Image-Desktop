"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.standbyDialog = void 0;
exports.hasNativeDialog = hasNativeDialog;
const electron_1 = require("electron");
let nativeDialogDepth = 0;
function hasNativeDialog() { return nativeDialogDepth > 0; }
/** Native file dialogs are not BrowserWindows, so track their full lifetime. */
async function withNativeDialog(open) {
    nativeDialogDepth += 1;
    try {
        return await open();
    }
    finally {
        nativeDialogDepth -= 1;
    }
}
exports.standbyDialog = {
    showOpenDialog: ((...args) => withNativeDialog(() => Reflect.apply(electron_1.dialog.showOpenDialog, electron_1.dialog, args))),
    showSaveDialog: ((...args) => withNativeDialog(() => Reflect.apply(electron_1.dialog.showSaveDialog, electron_1.dialog, args))),
};
//# sourceMappingURL=standby-dialog.js.map