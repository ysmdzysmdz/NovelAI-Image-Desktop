import type { TagSuggestion } from "../shared/types";

export function TagSourceBadge({ source }: Pick<TagSuggestion, "source">) {
  if (!source) return null;
  return <span className="tag-source-badge">{source === "mcp" ? "MCP" : "TAG"}</span>;
}
