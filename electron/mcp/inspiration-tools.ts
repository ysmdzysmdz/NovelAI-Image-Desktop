import { mcpResult, validateMcpCall } from "../../src/shared/mcp";
import type { InspirationSource } from "../../src/shared/inspiration";
import type { InspirationCatalog } from "../ipc/inspiration-catalog";

export function callMcpInspirationTool(args: Record<string, unknown>, catalog: InspirationCatalog) {
  validateMcpCall("search_inspiration", args);
  const source = args.source as InspirationSource;
  const query = args.query as string;
  const advancedSearch = args.advancedSearch === true;
  const allResults = args.limit === "all" || args.limit === 0;
  const result = catalog.search({ query, sources: [source], advancedSearch }, { allResults });
  const group = result.groups[0];
  let entries = group?.entries ?? [];
  if (!allResults) entries = entries.slice(0, args.limit === 8 ? 8 : 3);
  if (args.ignoreLooksAndOutfit !== false) {
    entries = entries.map(({ tag, fields: { looks, outfit, ...fields } }) => ({ tag, fields }));
  }
  return mcpResult({ total: group?.total ?? 0, entries });
}
