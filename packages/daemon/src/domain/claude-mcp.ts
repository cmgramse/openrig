import type Database from "better-sqlite3";

/** Omitted means Claude's normal MCP loading; `none` is an explicit per-seat opt-out.
 *  On the runtime launch threading this type also carries the resolved `mcp_config` payload JSON
 *  (mcp-bridge's `memberMcpConfigPayload` output), or the `none` shorthand. The DECLARATIVE spec
 *  field (`member.claude_mcp` / `nodes.claude_mcp`) is still validated to exactly `none` by
 *  `validateClaudeMcp` and the `nodes.claude_mcp` CHECK — the widened type is only so the resolved
 *  payload can ride the same threading that already carries the opt-out. */
export type ClaudeMcp = "none" | (string & {});
export const EMPTY_CLAUDE_MCP_CONFIG = '{"mcpServers":{}}';

export function validateClaudeMcp(value: unknown, label = "claude_mcp"): ClaudeMcp {
  if (value !== "none") throw new Error(`${label}: must be "none" (omit it for normal MCP loading)`);
  return value;
}

/** Build the strict launch args for a seat's resolved MCP payload. `undefined`/null = inherit the
 *  global set (no flags). `"none"` is the legacy per-seat opt-out shorthand for the empty payload.
 *  Any other value is the resolved `--mcp-config` JSON (the exact `{"mcpServers":{…}}` map). */
export function mcpConfigPayload(value: string | null | undefined): string | undefined {
  if (value == null) return undefined;
  return value === "none" ? EMPTY_CLAUDE_MCP_CONFIG : value;
}

export function claudeMcpArgs(value: string | null | undefined): string[] {
  const payload = mcpConfigPayload(value);
  return payload == null ? [] : ["--strict-mcp-config", "--mcp-config", payload];
}

/** Read the seat's resolved MCP payload on every launch, including saved-context restore and
 *  successors. Prefers the resolved `mcp_config` payload; falls back to the legacy `claude_mcp: none`
 *  opt-out ("none"); `undefined` means inherit the global set. Older schemas have neither column. */
export function readSeatClaudeMcp(db: Database.Database, nodeId: string): string | undefined {
  const row = db.prepare("SELECT * FROM nodes WHERE id = ?").get(nodeId) as { claude_mcp?: unknown; mcp_config?: unknown } | undefined;
  // A present but invalid saved choice is refused here — it must never become default loading.
  if (row?.claude_mcp != null) validateClaudeMcp(row.claude_mcp, `Seat ${nodeId} claude_mcp`);
  if (row?.mcp_config != null) return String(row.mcp_config);
  return row?.claude_mcp != null ? "none" : undefined;
}
