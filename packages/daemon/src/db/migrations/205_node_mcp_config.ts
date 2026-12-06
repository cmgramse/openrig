import type { Migration } from "../migrate.js";

/** The resolved per-seat MCP payload (the exact `--mcp-config` JSON), or null to inherit the
 *  global MCP set. Written at instantiate from the member's `mcp_servers` + the rig `mcp_registry`
 *  (or the `claude_mcp: none` opt-out). Read at launch so a seat runs exactly its declared servers. */
export const nodeMcpConfigSchema: Migration = {
  name: "205_node_mcp_config.sql",
  sql: "ALTER TABLE nodes ADD COLUMN mcp_config TEXT;",
};
