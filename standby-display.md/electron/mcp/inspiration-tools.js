"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.callMcpInspirationTool = callMcpInspirationTool;
const mcp_1 = require("../../src/shared/mcp");
function callMcpInspirationTool(args, catalog) {
    (0, mcp_1.validateMcpCall)("search_inspiration", args);
    const source = args.source;
    const query = args.query;
    const allResults = args.limit === 0;
    const result = catalog.search({ query, sources: [source] }, { allResults });
    const group = result.groups[0];
    const total = group?.total ?? 0;
    return (0, mcp_1.mcpResult)({ total, entries: (allResults ? group?.entries : group?.entries.slice(0, 3)) ?? [] });
}
//# sourceMappingURL=inspiration-tools.js.map