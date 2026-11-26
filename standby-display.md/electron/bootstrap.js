"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
// Keep the recovery helper out of normal startup/IPC and before Chromium ready.
if (process.env.NAI_DESKTOP_CREDENTIAL_HELPER === "1") {
    require("./credential-helper").runCredentialHelper();
}
else {
    require("./main");
}
//# sourceMappingURL=bootstrap.js.map