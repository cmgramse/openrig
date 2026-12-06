// Fix 2 (mcp-resolve seam): the seat's resolved MCP selection reaches Pi via its SEAT-HOME CONFIG
// (`<PI_CODING_AGENT_DIR>/mcp.json`), not argv flags. The seat's Pi binary rejects
// `--strict-mcp-config --mcp-config` ("Unknown options") — pi 1.8.0 accepts those but the seat's
// binary does not, so the flags cannot be relied on. Assert the config file, do not shell out.
// Inherit (no declarative selection) leaves no file; `claude_mcp: "none"` is an empty mcpServers map.
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import os from "node:os";
import nodePath from "node:path";
import { buildPiRunnerCommand, buildPiChildArgs, writeSeatMcpConfig } from "../src/adapters/pi-runner-protocol.js";
import { parseRunnerArgs } from "../src/adapters/pi-runner.js";
import { EMPTY_CLAUDE_MCP_CONFIG } from "../src/domain/claude-mcp.js";

const PAYLOAD = '{"mcpServers":{"ga4":{"command":"node","args":["ga4.js"]}}}';
const RUNNER_BASE = {
  runnerEntryPath: "/runner.js", sessionName: "dev.impl@test", stateRoot: "/state",
  cwd: "/w", launchId: "attempt-1", trust: "no-approve" as const,
};
const CHILD_BASE = { sessionsDir: "/state/sessions", sessionName: "dev.impl@test", trust: "no-approve" as const };
const PARSE_BASE = ["--session-name", "dev.impl@test", "--state-root", "/state", "--cwd", "/w", "--launch-id", "attempt-1", "--no-approve"];

function tmpAgentDir(): string { return fs.mkdtempSync(nodePath.join(os.tmpdir(), "pi-mcp-")); }

describe("pi per-seat MCP selection reaches the seat-home config file", () => {
  it("child argv carries NO MCP flags (the seat's Pi rejects --strict-mcp-config / --mcp-config)", () => {
    const child = buildPiChildArgs({ ...CHILD_BASE, mcpConfig: PAYLOAD });
    expect(child).not.toContain("--mcp-config");
    expect(child).not.toContain("--strict-mcp-config");
    expect(buildPiChildArgs({ ...CHILD_BASE })).not.toContain("--mcp-config");
  });

  it("writeSeatMcpConfig writes the resolved payload to <agentDir>/mcp.json", () => {
    const dir = tmpAgentDir();
    writeSeatMcpConfig(dir, PAYLOAD);
    expect(fs.readFileSync(nodePath.join(dir, "mcp.json"), "utf8")).toBe(PAYLOAD);
  });

  it("inherit (no selection) leaves no mcp.json (Pi falls back to its normal MCP loading)", () => {
    const dir = tmpAgentDir();
    writeSeatMcpConfig(dir, PAYLOAD);
    writeSeatMcpConfig(dir, undefined);
    expect(fs.existsSync(nodePath.join(dir, "mcp.json"))).toBe(false);
  });

  it("claude_mcp: none (per-seat opt-out) writes the empty mcpServers map", () => {
    const dir = tmpAgentDir();
    writeSeatMcpConfig(dir, "none");
    expect(fs.readFileSync(nodePath.join(dir, "mcp.json"), "utf8")).toBe(EMPTY_CLAUDE_MCP_CONFIG);
  });

  it("runner argv still carries --mcp-config <resolved> so the runner threads it to the seat config", () => {
    const cmd = buildPiRunnerCommand({ ...RUNNER_BASE, mcpConfig: PAYLOAD });
    expect(cmd).toContain(`--mcp-config '${PAYLOAD}'`);
    expect(buildPiRunnerCommand({ ...RUNNER_BASE })).not.toContain("--mcp-config");
  });

  it("parseRunnerArgs forwards --mcp-config, and nothing without it", () => {
    expect(parseRunnerArgs([...PARSE_BASE, "--mcp-config", PAYLOAD]).mcpConfig).toBe(PAYLOAD);
    expect(parseRunnerArgs(PARSE_BASE).mcpConfig).toBeUndefined();
  });

  it("OMP stays untouched: no MCP flags and no config write", () => {
    const child = buildPiChildArgs({ ...CHILD_BASE, runtime: "omp", mcpConfig: PAYLOAD });
    expect(child).not.toContain("--mcp-config");
    expect(child).not.toContain("--strict-mcp-config");
  });
});
