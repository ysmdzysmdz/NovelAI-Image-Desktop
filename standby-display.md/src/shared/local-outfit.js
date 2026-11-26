"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.OUTFIT_MANIFESTS = exports.ANCIENT_CHINESE_OUTFIT_COLLECTION = exports.OUTFIT_COLLECTIONS = void 0;
exports.outfitAliasSettingKey = outfitAliasSettingKey;
exports.outfitButtonVisibilityKey = outfitButtonVisibilityKey;
exports.outfitCollectionLabel = outfitCollectionLabel;
exports.OUTFIT_COLLECTIONS = ["realistic", "shisei", "charadb", "gia-anime"];
exports.ANCIENT_CHINESE_OUTFIT_COLLECTION = "shisei";
exports.OUTFIT_MANIFESTS = {
    realistic: "costume-zh.json",
    shisei: "costume-shisei-zh.json",
    charadb: "costume-anime-zh.json",
    "gia-anime": "costume-gia-anime-zh.json",
};
function outfitAliasSettingKey(collection) {
    return `localOutfitAlias.${collection}`;
}
function outfitButtonVisibilityKey(collection) {
    return `localOutfitButtonVisible.${collection}`;
}
function outfitCollectionLabel(collection, alias) {
    return (typeof alias === "string" && alias.trim()) || exports.OUTFIT_MANIFESTS[collection];
}
//# sourceMappingURL=local-outfit.js.map