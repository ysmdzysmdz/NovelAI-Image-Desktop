"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.expandWildcards = expandWildcards;
exports.hasWildcards = hasWildcards;
const prompt_comments_1 = require("./prompt-comments");
// Dynamic-prompt wildcard expansion. Syntax: {a|b|c} picks ONE option at random.
//
// IMPORTANT: NovelAI uses bare {tag} / [tag] for weight up/down. We must NOT
// touch those — only braces that contain at least one `|` are treated as
// wildcards. Nesting works innermost-first, e.g. {a|{b|c}}.
// Innermost {...|...} group (no nested braces, at least one pipe).
const WILDCARD = /\{([^{}]*\|[^{}]*)\}/;
/**
 * Expand all {a|b|c} wildcards in `text`. `rand` is injectable for tests.
 * Bare {tag} (NovelAI weight) and [tag] are left untouched.
 */
function expandWildcards(text, rand = Math.random, stripComments = true) {
    if (stripComments)
        text = (0, prompt_comments_1.stripPromptComments)(text);
    if (!text || text.indexOf("{") === -1)
        return text;
    let result = text;
    let guard = 0;
    while (WILDCARD.test(result) && guard++ < 200) {
        result = result.replace(WILDCARD, (_match, body) => {
            const options = body.split("|");
            const pick = options[Math.floor(rand() * options.length)] ?? "";
            return pick.trim();
        });
    }
    return result;
}
/** True if the text contains at least one expandable wildcard group. */
function hasWildcards(text) {
    return WILDCARD.test((0, prompt_comments_1.stripPromptComments)(text));
}
//# sourceMappingURL=wildcards.js.map