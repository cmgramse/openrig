import { homedir } from "node:os";
import type { McpServerSpec } from "./types.js";

/**
 * Always-on infra base injected into every seat's strict MCP config.
 *
 * Hindsight memory is workspace-wide infrastructure every seat gets today through the global
 * `hindsight` entry (mcp-launch-guard.mjs). Under strict suppression (`--strict-mcp-config`) a
 * seat that omits it would silently lose memory, so the bridge pins it as ONE documented line,
 * matching the global server name and launch spec exactly. Bypassable per-seat later via a flag
 * (default: on) — see `includeBase`. This is option (b) from the 2b design review (2026-12-06).
 */
export const HINDSIGHT_INFRA_BASE_NAME = "hindsight";
// The home is resolved (not hardcoded) so this stays correct across the machines and VPS this
// shared repo runs on; on any given host it matches that host's global `hindsight` entry exactly.
const home = homedir();
export const HINDSIGHT_INFRA_BASE: Record<string, McpServerSpec> = {
  [HINDSIGHT_INFRA_BASE_NAME]: {
    command: `${home}/.local/bin/node`,
    args: [
      `${home}/.hindsight/direct-client/mcp-launch-guard.mjs`,
      `${home}/.hindsight/direct-client/runtime/dist/mcp-server.js`,
    ],
    env: { HINDSIGHT_MCP_HARNESS: "claude-code" },
  },
};

/** A seat's effective MCP scope: inherit the provider default, or an exact named-server map. */
export type ResolvedMcp =
  | { kind: "inherit" }
  | { kind: "exactly"; servers: Record<string, McpServerSpec> };

/**
 * Resolve a seat's declared `mcp_servers` names against the rig's `mcp_registry`.
 *
 * Contract (from the per-seat design): omitted = inherit global (no strict flag); `[]` = no
 * seat tooling; `[a, b]` = exactly those registry entries. The pinned infra base is always
 * included in the strict map (unless `includeBase` is false), so strict suppression never
 * silently drops memory. An undeclared name is a hard error — it cannot resolve.
 */
export function resolveSeatMcp(
  memberMcpServers: readonly string[] | null | undefined,
  registry: Record<string, McpServerSpec> | undefined,
  opts?: { includeBase?: boolean },
): ResolvedMcp {
  if (memberMcpServers == null) return { kind: "inherit" };
  const includeBase = opts?.includeBase !== false;
  const servers: Record<string, McpServerSpec> = {};
  if (includeBase) {
    for (const [name, spec] of Object.entries(HINDSIGHT_INFRA_BASE)) servers[name] = spec;
  }
  for (const name of memberMcpServers) {
    const spec = registry?.[name];
    if (!spec) throw new Error(`mcp_servers: "${name}" is not declared in mcp_registry`);
    servers[name] = spec;
  }
  return { kind: "exactly", servers };
}

/** The `--mcp-config` payload for a resolved map: an .mcp.json-style `{ mcpServers }` object. */
export function resolvedMcpConfigJson(resolved: ResolvedMcp): string {
  if (resolved.kind === "inherit") throw new Error("inherit has no mcp-config payload");
  return JSON.stringify({ mcpServers: resolved.servers });
}

/**
 * Launch args for a resolved scope: `[]` when inheriting the provider default; otherwise
 * `--strict-mcp-config --mcp-config <json>` — the same primitive claude-mcp.ts already uses for
 * `claude_mcp: "none"`, but with the resolved map populated instead of an empty one.
 */
export function resolvedMcpArgs(resolved: ResolvedMcp): string[] {
  if (resolved.kind === "inherit") return [];
  return ["--strict-mcp-config", "--mcp-config", resolvedMcpConfigJson(resolved)];
}
