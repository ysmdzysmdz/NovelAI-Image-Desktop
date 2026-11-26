"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.parseGitHubRepository = parseGitHubRepository;
function parseGitHubRepository(value) {
    if (typeof value !== "string")
        return;
    const match = /^https:\/\/(?:www\.)?github\.com\/([a-z0-9-]+)\/([a-z0-9._-]+?)\/?$/i.exec(value.trim());
    if (!match)
        return;
    const repository = match[2].replace(/\.git$/i, "");
    if (repository && repository !== "." && repository !== "..")
        return `${match[1]}/${repository}`;
}
//# sourceMappingURL=github-repository.js.map