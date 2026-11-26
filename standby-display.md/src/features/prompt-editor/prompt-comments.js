"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.stripPromptComments = stripPromptComments;
/** Strip inline comments and remove comment-only lines. */
function stripPromptComments(text) {
    if (!text.includes("//"))
        return text;
    const lines = text.split(/(\r\n|[\r\n\u2028\u2029])/);
    const result = [];
    for (let index = 0; index < lines.length; index += 2) {
        const line = lines[index];
        const comment = line.indexOf("//");
        const prompt = comment < 0 ? line : line.slice(0, comment);
        if (comment >= 0 && !prompt.trim()) {
            if (index === lines.length - 1)
                result.pop();
            continue;
        }
        result.push(prompt, lines[index + 1] ?? "");
    }
    return result.join("");
}
//# sourceMappingURL=prompt-comments.js.map