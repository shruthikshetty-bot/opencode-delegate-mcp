# opencode-delegate-mcp

Node.js (ESM) MCP server that manages local project folders under a sandboxed root directory and delegates task plans to `opencode run` via stdio.

## Features

- Stdio MCP transport (`StdioServerTransport`) - no HTTP server
- Sandboxed project access rooted at `OPENCODE_ROOT_DIR` (default: `~/code`)
- Session-aware delegation: reuses/stores per-project OpenCode session IDs, supports `list_sessions`, `session_id`, `new_session`, and `fork`
- Bounded subprocess output capture and robust timeout handling (SIGTERM -> SIGKILL escalation)
- Separate `PROGRESS.md` workflow for concise status, with capped `PROJECT.md`/`PROGRESS.md` reads
- Tools:
  - `list_projects` - list/filter/paginate subdirectories, with `PROJECT.md` presence and `updatedAt`
  - `get_project_details` - read capped `PROJECT.md` and clean file listing (ignores `node_modules`, `.git`)
  - `get_project_progress` - read capped `PROGRESS.md`, active session and last updated metadata
  - `list_sessions` - list OpenCode sessions for a project (`opencode session list --format json`)
  - `delegate_task` - create project/`PROJECT.md`/`PROGRESS.md` if needed, run `opencode run --format json` in project dir, persist session, append execution audit, return summary/exit status

## Requirements

- Node.js 18+ (recommended: latest LTS)
- `opencode` CLI installed and available on `PATH` (for `delegate_task` and `list_sessions`)

## Install

```bash
cd /absolute/path/to/opencode-delegate-mcp
npm install
```

## Run

```bash
npm start
```

## Test

```bash
npm test
npm run lint
```

## Environment variables

- `OPENCODE_ROOT_DIR` - sandbox root directory (default: `~/code`)
- `OPENCODE_DELEGATE_TIMEOUT_MS` - timeout for delegate runs in ms (default: `600000`, must be positive integer)
- `OPENCODE_MAX_OUTPUT_BYTES` - max stdout/stderr capture per stream in bytes (default: `262144`, must be positive integer)
- `OPENCODE_DELEGATE_SESSION_STORE` - JSON file for per-project session IDs (default: `~/.local/state/opencode-delegate-mcp/sessions.json`)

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

## Tool inputs (high level)

- `list_projects`: `{ query?: string, limit?: number (1-100, default 20), offset?: number (default 0), sort_by?: "updated_desc" | "name_asc" }`
- `get_project_details`: `{ project_folder: string, max_chars?: number (500-50000, default 12000) }`
- `get_project_progress`: `{ project_folder: string, max_chars?: number (500-50000, default 8000) }`
- `list_sessions`: `{ project_folder: string }`
- `delegate_task`: `{ project_folder: string, task_plan: string, session_id?: string, new_session?: boolean, fork?: boolean }`

## Security notes

- `resolveSafeProjectPath` enforces single-segment folder names (no `.`, `..`, separators, absolute paths) and verifies real paths stay inside the configured workspace root directory (including symlink escape checks).
- `list_projects` skips hidden/ignored directories and symlinks resolving outside the workspace root.
- `delegate_task` spawns `opencode` with `child_process.spawn` (no shell interpolation).
- Output capture is capped (`OPENCODE_MAX_OUTPUT_BYTES`) to avoid unbounded memory usage.
- Session-store writes are serialized with a per-path promise queue and unique temp files.
- Server logs go to `stderr` only; `stdout` is reserved for MCP JSON-RPC.
