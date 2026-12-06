import { describe, it, expect } from "vitest";
import { RigSpecSchema } from "../src/domain/rigspec-schema.js";
import { RigSpecCodec } from "../src/domain/rigspec-codec.js";

/**
 * Per-seat MCP declaration (design 2026-12-02, seam step 2).
 *
 * Top-level `mcp_registry`: name -> launch spec (an .mcp.json-style server entry).
 * Per-member `mcp_servers`: the EXACT set of registry names that seat receives.
 *   [a, b]  = exactly these
 *   []      = none
 *   omitted = inherit global
 *
 * RED contract for the schema extension that unblocks the operator's step-3
 * rig-spec declarations. Uses the real RigSpecSchema.validate/.normalize and
 * RigSpecCodec.serialize/.parse API.
 */
const REGISTRY = {
  playwright: { command: "npx", args: ["@playwright/mcp@latest"] },
  chrome_devtools: { command: "npx", args: ["chrome-devtools-mcp@latest"] },
  ga4: { command: "node", args: ["~/.config/ga4-mcp/server.js"] },
  mail: { command: "python3", args: ["~/.config/mail-bridge/mcp_server.py"] },
};

function member(id: string, extra: Record<string, unknown> = {}) {
  return { id, agent_ref: `local:agents/${id}`, profile: "default", runtime: "claude-code", cwd: ".", ...extra };
}

function rigWith(registry: Record<string, unknown> | undefined, members: Record<string, unknown>[]) {
  return {
    version: "0.2",
    name: "mcp-rig",
    ...(registry ? { mcp_registry: registry } : {}),
    pods: [{ id: "dev", label: "Development", members, edges: [] }],
    edges: [],
  };
}

describe("rigspec mcp_registry + mcp_servers declaration", () => {
  it("accepts a top-level mcp_registry and a per-member mcp_servers list", () => {
    const result = RigSpecSchema.validate(
      rigWith(REGISTRY, [member("a", { mcp_servers: ["playwright", "ga4"] }), member("b")]),
    );
    expect(result.errors).toEqual([]);
    expect(result.valid).toBe(true);
    const normalized = RigSpecSchema.normalize(rigWith(REGISTRY, [member("a", { mcp_servers: ["playwright", "ga4"] }), member("b")]));
    expect(normalized.pods[0]!.members.find((m) => m.id === "a")!.mcpServers).toEqual(["playwright", "ga4"]);
    expect(normalized.pods[0]!.members.find((m) => m.id === "b")!.mcpServers).toBeUndefined();
  });

  it("treats an explicit empty mcp_servers as 'none' (distinct from omitted)", () => {
    const result = RigSpecSchema.validate(rigWith(REGISTRY, [member("a", { mcp_servers: [] })]));
    expect(result.valid).toBe(true);
    const normalized = RigSpecSchema.normalize(rigWith(REGISTRY, [member("a", { mcp_servers: [] })]));
    expect(normalized.pods[0]!.members[0]!.mcpServers).toEqual([]);
  });

  it("rejects an mcp_servers name that is not in the mcp_registry", () => {
    const result = RigSpecSchema.validate(rigWith(REGISTRY, [member("a", { mcp_servers: ["nonexistent"] })]));
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.includes("nonexistent"))).toBe(true);
  });

  it("rejects mcp_servers when there is no mcp_registry to resolve names against", () => {
    const result = RigSpecSchema.validate(rigWith(undefined, [member("a", { mcp_servers: ["playwright"] })]));
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.includes("mcp_registry"))).toBe(true);
  });

  it("round-trips mcp_registry and mcp_servers through the codec", () => {
    const spec = rigWith(REGISTRY, [member("a", { mcp_servers: ["mail"] })]);
    const normalized = RigSpecSchema.normalize(spec);
    const yaml = RigSpecCodec.serialize(normalized);
    const decoded = RigSpecSchema.normalize(RigSpecCodec.parse(yaml) as Record<string, unknown>);
    expect(decoded.mcpRegistry?.mail).toEqual({ command: "python3", args: ["~/.config/mail-bridge/mcp_server.py"] });
    expect(decoded.pods[0]!.members[0]!.mcpServers).toEqual(["mail"]);
  });
});
