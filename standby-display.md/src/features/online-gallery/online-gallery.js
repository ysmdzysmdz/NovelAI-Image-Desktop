"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ONLINE_GALLERY_SOURCES = exports.DEFAULT_GELBOORU_API_KEY = exports.DEFAULT_GELBOORU_USER_ID = void 0;
exports.emptyOnlineGalleryTagGroups = emptyOnlineGalleryTagGroups;
exports.splitOnlineGalleryTags = splitOnlineGalleryTags;
exports.onlineGallerySourceInfo = onlineGallerySourceInfo;
// Shared public Gelbooru credentials requested by the project owner. They are
// intentionally bundled so the gallery opens without a credential form.
exports.DEFAULT_GELBOORU_USER_ID = "2045330";
exports.DEFAULT_GELBOORU_API_KEY = "01f32eb53a430f85762184542ba8dfb757f0ca61960fb26b14b8c328a4fc974579bd1cbc008b5786513b6bea46b220179e12f71cfd120e0419f865257d66d35d";
exports.ONLINE_GALLERY_SOURCES = [
    {
        id: "artist-ranking",
        label: "画师排行榜",
        siteUrl: "https://danbooru.donmai.us/artists",
        supportsPromptSearch: false,
        supportsCollections: false,
    },
    {
        id: "aitag",
        label: "AI TAG",
        siteUrl: "https://aitag.win",
        supportsPromptSearch: true,
        supportsCollections: false,
    },
    {
        id: "safebooru",
        label: "Safebooru",
        siteUrl: "https://safebooru.donmai.us",
        supportsPromptSearch: false,
        supportsCollections: false,
    },
    {
        id: "danbooru",
        label: "Danbooru",
        siteUrl: "https://danbooru.donmai.us",
        supportsPromptSearch: false,
        supportsCollections: false,
    },
    {
        id: "gelbooru",
        label: "Gelbooru",
        siteUrl: "https://gelbooru.com",
        supportsPromptSearch: false,
        supportsCollections: false,
        requiresCredentials: true,
    },
    {
        id: "quicktag",
        label: "QuickTagCloud",
        siteUrl: "https://novelai.quicktagcloud.com",
        supportsPromptSearch: false,
        supportsCollections: true,
    },
];
function emptyOnlineGalleryTagGroups() {
    return { artists: [], characters: [], copyrights: [], general: [], meta: [] };
}
function splitOnlineGalleryTags(value) {
    if (Array.isArray(value)) {
        return value.map((item) => String(item ?? "").trim()).filter(Boolean);
    }
    return String(value ?? "")
        .trim()
        .split(/\s+/)
        .map((item) => item.trim())
        .filter(Boolean);
}
function onlineGallerySourceInfo(source) {
    return exports.ONLINE_GALLERY_SOURCES.find((item) => item.id === source) ?? exports.ONLINE_GALLERY_SOURCES[0];
}
//# sourceMappingURL=online-gallery.js.map