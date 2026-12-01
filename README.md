# opencode-delegate-mcp

Node.js (ESM) MCP server that manages local project folders under a sandboxed root directory and delegates task plans to `opencode run` via stdio.

## Features

- Stdio MCP transport (`StdioServerTransport`) - no HTTP server
- Sandboxed project access rooted at `OPENCODE_ROOT_DIR` (default: `~/code`)
- Tools:
  - `list_projects` - list subdirectories in root, with `PROJECT.md` presence and `updatedAt`
  - `get_project_details` - read `PROJECT.md` and clean file listing (ignores `node_modules`, `.git`)
  - `delegate_task` - create project/`PROJECT.md` if needed, run `opencode run` in project dir, append execution audit, return summary/exit status

## Requirements

- Node.js 18+ (recommended: latest LTS)
- `opencode` CLI installed and available on `PATH` (for `delegate_task`)

## Install

```bash
cd ~/code/opencode-delegate-mcp
npm install
```

## Run

```bash
npm start
```

## Environment variables

- `OPENCODE_ROOT_DIR` - sandbox root directory (default: `~/code`)
- `OPENCODE_DELEGATE_TIMEOUT_MS` - timeout for `delegate_task` in milliseconds (default: `600000` = 10 minutes)

## MCP client configuration (exact JSON)

Register this server in any MCP client that supports stdio MCP servers using this JSON shape. Replace the paths with your local absolute paths:

```json
{
  "mcpServers": {
    "opencode-delegate": {
      "command": "node",
      "args": ["/absolute/path/to/opencode-delegate-mcp/src/index.js"],
      "env": {
        "OPENCODE_ROOT_DIR": "/absolute/path/to/your/code-root"
      }
    }
  }
}
```

If your client uses a different top-level key than `mcpServers`, keep the inner server object the same.

## Security notes

- `resolveSafeProjectPath` rejects empty names, absolute paths, `..` traversal, and any resolved path outside `ROOT_DIR`.
- `delegate_task` spawns `opencode` with `child_process.spawn` (no shell interpolation).
- Server logs go to `stderr` only; `stdout` is reserved for MCP JSON-RPC.
