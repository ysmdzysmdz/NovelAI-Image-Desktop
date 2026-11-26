"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MAX_GALLERY_IMAGE_BYTES = void 0;
exports.galleryImageHeaders = galleryImageHeaders;
exports.galleryImageExtension = galleryImageExtension;
exports.validateGalleryImage = validateGalleryImage;
exports.galleryDownloadFeedback = galleryDownloadFeedback;
exports.MAX_GALLERY_IMAGE_BYTES = 64 * 1024 * 1024;
function galleryImageHeaders(source) {
    const origin = { aitag: "https://aitag.win", danbooru: "https://danbooru.donmai.us",
        "artist-ranking": "https://danbooru.donmai.us", safebooru: "https://safebooru.donmai.us",
        gelbooru: "https://gelbooru.com", quicktag: "https://novelai.quicktagcloud.com" }[source];
    if (!origin)
        throw new Error("Invalid gallery source");
    return { Accept: "image/avif,image/webp,image/apng,image/*,*/*;q=0.8", Referer: `${origin}/`,
        Origin: origin, "User-Agent": "NovelAI-Image-Desktop/Online-Gallery-Image-Client" };
}
// Use the payload, not the upstream model category or URL suffix, as the format.
function galleryImageExtension(bytes) {
    if (bytes.length < 12)
        return null;
    const ascii = (start, end) => String.fromCharCode(...bytes.subarray(start, end));
    if ([137, 80, 78, 71, 13, 10, 26, 10].every((v, i) => bytes[i] === v))
        return "png";
    if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255)
        return "jpg";
    if (["GIF87a", "GIF89a"].includes(ascii(0, 6)))
        return "gif";
    if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP")
        return "webp";
    if (ascii(4, 8) === "ftyp" && ["avif", "avis"].includes(ascii(8, 12)))
        return "avif";
    return null;
}
function validateGalleryImage(bytes, contentType = "") {
    if (bytes.length > exports.MAX_GALLERY_IMAGE_BYTES)
        throw new Error("IMAGE_TOO_LARGE");
    const type = contentType.split(";", 1)[0].trim().toLowerCase();
    const extension = galleryImageExtension(bytes);
    if (!extension || (type && !type.startsWith("image/") && type !== "application/octet-stream" && type !== "binary/octet-stream")) {
        throw new Error("INVALID_IMAGE_RESPONSE");
    }
    return extension;
}
function galleryDownloadFeedback(result, done, failed) {
    if (result.cancelled)
        return "";
    const parts = result.savedPaths.length ? [done.replace("{count}", String(result.savedPaths.length))] : [];
    if (result.failed || !result.savedPaths.length) {
        const codes = [...new Set(result.failures?.map((item) => item.reason) ?? [])].join(", ");
        parts.push(`${failed}${result.failed ? ` (${result.failed})` : ""}${codes ? ` [${codes}]` : ""}`);
    }
    return parts.join(" · ");
}
//# sourceMappingURL=gallery-download.js.map