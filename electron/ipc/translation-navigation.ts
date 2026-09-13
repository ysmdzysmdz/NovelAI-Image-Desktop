/** Keep the guest confined to Google Translate and its account/consent flow. */
export function isTranslationNavigation(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password &&
      ["translate.google.com", "accounts.google.com", "consent.google.com"].includes(url.hostname);
  } catch { return false; }
}
