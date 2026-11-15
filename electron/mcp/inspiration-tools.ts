import { mcpResult, validateMcpCall } from "../../src/shared/mcp";
import type { InspirationSource } from "../../src/shared/inspiration";
import type { InspirationCatalog } from "../ipc/inspiration-catalog";

export function callMcpInspirationTool(args: Record<string, unknown>, catalog: InspirationCatalog) {
  validateMcpCall("search_inspiration", args);
  const source = args.source as InspirationSource;
  const query = args.query as string;
  const allResults = args.limit === 0;
  const result = catalog.search({ query, sources: [source] }, { allResults });
  const group = result.groups[0];
  const total = group?.total ?? 0;
  return mcpResult({ total, entries: (allResults ? group?.entries : group?.entries.slice(0, 3)) ?? [] });
}
