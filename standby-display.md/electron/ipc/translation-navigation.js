"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.isTranslationNavigation = isTranslationNavigation;
/** Keep the guest confined to Google Translate and its account/consent flow. */
function isTranslationNavigation(value) {
    try {
        const url = new URL(value);
        return url.protocol === "https:" && !url.username && !url.password &&
            ["translate.google.com", "accounts.google.com", "consent.google.com"].includes(url.hostname);
    }
    catch {
        return false;
    }
}
//# sourceMappingURL=translation-navigation.js.map