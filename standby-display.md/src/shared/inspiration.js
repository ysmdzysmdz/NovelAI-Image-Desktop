"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DEFAULT_PROMPT_DATA_SOURCES = exports.INSPIRATION_SOURCES = exports.DEFAULT_INSPIRATION_REPOSITORY = void 0;
exports.promptDataSources = promptDataSources;
exports.DEFAULT_INSPIRATION_REPOSITORY = "https://github.com/ysmdzysmdz/inspiration.git";
exports.INSPIRATION_SOURCES = ["artist", "general", "character"];
exports.DEFAULT_PROMPT_DATA_SOURCES = ["artist", "general", "character"];
function promptDataSources(value) {
    return Array.isArray(value)
        ? exports.INSPIRATION_SOURCES.filter(source => value.includes(source))
        : exports.DEFAULT_PROMPT_DATA_SOURCES;
}
//# sourceMappingURL=inspiration.js.map