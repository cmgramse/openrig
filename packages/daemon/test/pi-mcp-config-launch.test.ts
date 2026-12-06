// Fix 2 (mcp-resolve seam): the seat's resolved MCP selection reaches the pi argv as
// `--strict-mcp-config --mcp-config <resolved>` exactly like the claude-code path —
// assert the argv, do not shell out. Inherit (no declarative selection) keeps pi's
// provider-default MCP loading (no flags); `claude_mcp: "none"` is the empty strict payload.
import { describe, it, expect } from "vitest";
import { buildPiRunnerCommand, buildPiChildArgs } from "../src/adapters/pi-runner-protocol.js";
import { parseRunnerArgs } from "../src/adapters/pi-runner.js";
import { EMPTY_CLAUDE_MCP_CONFIG } from "../src/domain/claude-mcp.js";

const PAYLOAD = '{"mcpServers":{"ga4":{"command":"node","args":["ga4.js"]}}}';
const RUNNER_BASE = {
  runnerEntryPath: "/runner.js", sessionName: "dev.impl@test", stateRoot: "/state",
  cwd: "/w", launchId: "attempt-1", trust: "no-approve" as const,
};
const CHILD_BASE = { sessionsDir: "/state/sessions", sessionName: "dev.impl@test", trust: "no-approve" as const };
const PARSE_BASE = ["--session-name", "dev.impl@test", "--state-root", "/state", "--cwd", "/w", "--launch-id", "attempt-1", "--no-approve"];

describe("pi argv carries the seat's resolved MCP selection", () => {
  it("runner argv gets --mcp-config <resolved> and the child argv gets --strict-mcp-config --mcp-config <resolved>", () => {
    const cmd = buildPiRunnerCommand({ ...RUNNER_BASE, mcpConfig: PAYLOAD });
    expect(cmd).toContain(`--mcp-config '${PAYLOAD}'`);
    const child = buildPiChildArgs({ ...CHILD_BASE, mcpConfig: PAYLOAD });
    const at = child.indexOf("--strict-mcp-config");
    expect(at).toBeGreaterThanOrEqual(0);
    expect(child.slice(at)).toEqual(["--strict-mcp-config", "--mcp-config", PAYLOAD]);
  });

  it("no declarative selection keeps the inherit path: no MCP flags anywhere", () => {
    expect(buildPiRunnerCommand({ ...RUNNER_BASE })).not.toContain("--mcp-config");
    const child = buildPiChildArgs({ ...CHILD_BASE });
    expect(child).not.toContain("--mcp-config");
    expect(child).not.toContain("--strict-mcp-config");
  });

  it("claude_mcp: none (the per-seat opt-out) reaches pi as the empty strict payload", () => {
    expect(buildPiRunnerCommand({ ...RUNNER_BASE, mcpConfig: "none" })).toContain(`--mcp-config '${EMPTY_CLAUDE_MCP_CONFIG}'`);
  });

  it("parseRunnerArgs forwards --mcp-config into the child argv, and nothing without it", () => {
    const parsed = parseRunnerArgs([...PARSE_BASE, "--mcp-config", PAYLOAD]);
    expect(parsed.mcpConfig).toBe(PAYLOAD);
    const child = buildPiChildArgs({ ...CHILD_BASE, mcpConfig: parsed.mcpConfig });
    expect(child.slice(child.indexOf("--strict-mcp-config"))).toEqual(["--strict-mcp-config", "--mcp-config", PAYLOAD]);
    expect(parseRunnerArgs(PARSE_BASE).mcpConfig).toBeUndefined();
  });

  it("OMP stays untouched: no MCP flags on the runner or the child argv", () => {
    expect(buildPiRunnerCommand({ ...RUNNER_BASE, runtime: "omp", mcpConfig: PAYLOAD })).not.toContain("--mcp-config");
    const child = buildPiChildArgs({ ...CHILD_BASE, runtime: "omp", mcpConfig: PAYLOAD });
    expect(child).not.toContain("--mcp-config");
    expect(child).not.toContain("--strict-mcp-config");
  });
});
