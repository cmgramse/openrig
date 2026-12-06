import { describe, expect, it } from "vitest";
import { homedir } from "node:os";
import {
  HINDSIGHT_INFRA_BASE,
  HINDSIGHT_INFRA_BASE_NAME,
  resolveSeatMcp,
  resolvedMcpArgs,
  resolvedMcpConfigJson,
  memberMcpConfigPayload,
  type McpServerSpec,
} from "../src/domain/mcp-bridge.js";
import { EMPTY_CLAUDE_MCP_CONFIG } from "../src/domain/claude-mcp.js";

const registry: Record<string, McpServerSpec> = {
  playwright: { command: "npx", args: ["@playwright/mcp@latest"] },
  ga4: { command: "node", args: ["~/.config/ga4-mcp/server.js"] },
  mail: { command: "python3", args: ["~/.config/mail-bridge/mcp_server.py"] },
};

describe("resolveSeatMcp", () => {
  it("omitted (null/undefined) = inherit global: no strict map", () => {
    expect(resolveSeatMcp(undefined, registry).kind).toBe("inherit");
    expect(resolveSeatMcp(null, registry).kind).toBe("inherit");
  });

  it("[] = no seat tooling, but the pinned infra base survives suppression", () => {
    const r = resolveSeatMcp([], registry);
    expect(r.kind).toBe("exactly");
    if (r.kind !== "exactly") return;
    expect(Object.keys(r.servers)).toEqual([HINDSIGHT_INFRA_BASE_NAME]);
    expect(r.servers[HINDSIGHT_INFRA_BASE_NAME]).toEqual(HINDSIGHT_INFRA_BASE[HINDSIGHT_INFRA_BASE_NAME]);
  });

  it("[a,b] = exactly those names resolved from the registry, plus the base", () => {
    const r = resolveSeatMcp(["playwright", "ga4"], registry);
    expect(r.kind).toBe("exactly");
    if (r.kind !== "exactly") return;
    expect(Object.keys(r.servers).sort()).toEqual(["ga4", HINDSIGHT_INFRA_BASE_NAME, "playwright"].sort());
    expect(r.servers.playwright).toEqual(registry.playwright);
    expect(r.servers.ga4).toEqual(registry.ga4);
  });

  it("an undeclared name is refused (cannot resolve without a registry entry)", () => {
    expect(() => resolveSeatMcp(["nope"], registry)).toThrow(/not declared in mcp_registry/);
  });

  it("a seat that names the base overrides it with its registry entry", () => {
    const reg = { ...registry, [HINDSIGHT_INFRA_BASE_NAME]: { command: "custom", args: [] } };
    const r = resolveSeatMcp([HINDSIGHT_INFRA_BASE_NAME], reg);
    if (r.kind !== "exactly") throw new Error("expected exactly");
    expect(r.servers[HINDSIGHT_INFRA_BASE_NAME]).toEqual({ command: "custom", args: [] });
  });

  it("includeBase:false suppresses even the infra base (bypassable per-seat)", () => {
    const r = resolveSeatMcp([], registry, { includeBase: false });
    if (r.kind !== "exactly") throw new Error("expected exactly");
    expect(Object.keys(r.servers)).toEqual([]);
  });
});

describe("resolvedMcpArgs / resolvedMcpConfigJson", () => {
  it("inherit yields no launch args", () => {
    expect(resolvedMcpArgs(resolveSeatMcp(undefined, registry))).toEqual([]);
  });

  it("exactly yields --strict-mcp-config --mcp-config <json> with an .mcp.json payload", () => {
    const args = resolvedMcpArgs(resolveSeatMcp(["playwright"], registry));
    expect(args[0]).toBe("--strict-mcp-config");
    expect(args[1]).toBe("--mcp-config");
    const payload = JSON.parse(args[2]);
    expect(payload.mcpServers.playwright).toEqual(registry.playwright);
    expect(payload.mcpServers[HINDSIGHT_INFRA_BASE_NAME]).toBeDefined();
  });

  it("resolvedMcpConfigJson round-trips to { mcpServers: {...} }", () => {
    const json = resolvedMcpConfigJson(resolveSeatMcp(["ga4"], registry));
    const parsed = JSON.parse(json);
    expect(Object.keys(parsed)).toEqual(["mcpServers"]);
    expect(parsed.mcpServers.ga4).toEqual(registry.ga4);
  });

  it("the pinned base is one documented stdio launch line (not magic)", () => {
    expect(HINDSIGHT_INFRA_BASE[HINDSIGHT_INFRA_BASE_NAME].command).toBe(`${homedir()}/.local/bin/node`);
    expect(HINDSIGHT_INFRA_BASE[HINDSIGHT_INFRA_BASE_NAME].args?.[0]).toBe(
      `${homedir()}/.hindsight/direct-client/mcp-launch-guard.mjs`,
    );
    expect(HINDSIGHT_INFRA_BASE[HINDSIGHT_INFRA_BASE_NAME].env).toEqual({ HINDSIGHT_MCP_HARNESS: "claude-code" });
  });
});

describe("memberMcpConfigPayload", () => {
  it("claude_mcp:none is the hard opt-out — an empty payload even if mcp_servers are named", () => {
    expect(memberMcpConfigPayload(["ga4"], "none", registry)).toBe(EMPTY_CLAUDE_MCP_CONFIG);
  });

  it("omitted mcp_servers = inherit = null payload (launch keeps provider-default loading)", () => {
    expect(memberMcpConfigPayload(undefined, undefined, registry)).toBeNull();
    expect(memberMcpConfigPayload(null, undefined, registry)).toBeNull();
  });

  it("[] = no seat tooling, pinned base only, as a persisted payload", () => {
    const payload = memberMcpConfigPayload([], undefined, registry);
    expect(payload).not.toBeNull();
    const parsed = JSON.parse(payload as string);
    expect(Object.keys(parsed.mcpServers)).toEqual([HINDSIGHT_INFRA_BASE_NAME]);
  });

  it("[a,b] = those names + the base, as the exact --mcp-config payload", () => {
    const payload = memberMcpConfigPayload(["ga4", "playwright"], undefined, registry);
    const parsed = JSON.parse(payload as string);
    expect(Object.keys(parsed.mcpServers).sort()).toEqual(["ga4", HINDSIGHT_INFRA_BASE_NAME, "playwright"].sort());
    expect(parsed.mcpServers.ga4).toEqual(registry.ga4);
  });

  it("an undeclared name is refused (same guard as resolveSeatMcp)", () => {
    expect(() => memberMcpConfigPayload(["nope"], undefined, registry)).toThrow(/not declared in mcp_registry/);
  });
});
