#!/usr/bin/env node

import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { config } from "./config.js";
import { ensureDir } from "./lib/paths.js";
import { createServer } from "./server.js";

function log(...args) {
  console.error("[opencode-delegate-mcp]", ...args);
}

async function main() {
  await ensureDir(config.rootDir);
  const server = createServer(config, log);
  const transport = new StdioServerTransport();
  await server.connect(transport);
  log("Server started", {
    rootDir: config.rootDir,
    delegateTimeoutMs: config.delegateTimeoutMs,
    maxOutputBytes: config.maxOutputBytes,
    sessionStorePath: config.sessionStorePath,
  });
}

main().catch((err) => {
  log("Fatal error", err);
  process.exit(1);
});
