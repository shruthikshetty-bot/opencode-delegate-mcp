import { z } from "zod";
import { err, ok, READ_ONLY_ANNOTATIONS } from "../lib/mcpResponse.js";
import { ensureDir, resolveSafeProjectPath } from "../lib/paths.js";
import { getProjectSessionId, listOpencodeSessions } from "../lib/sessions.js";

export function registerListSessions(server, config) {
  server.tool(
    "list_sessions",
    "List OpenCode sessions for a project in the configured workspace root directory (`opencode session list --format json`).",
    {
      project_folder: z.string().trim().min(1).describe("Single project folder name inside the configured workspace root directory"),
    },
    READ_ONLY_ANNOTATIONS,
    async ({ project_folder }) => {
      try {
        await ensureDir(config.rootDir);
        const { projectPath } = await resolveSafeProjectPath(config.rootDir, project_folder, { mustExist: true });
        const sessions = await listOpencodeSessions({
          cwd: projectPath,
          timeoutMs: Math.min(config.delegateTimeoutMs, 30000),
          maxOutputBytes: config.maxOutputBytes,
        });
        const activeSessionId = await getProjectSessionId(config.sessionStorePath, project_folder);
        return ok({ project: project_folder, path: projectPath, activeSessionId, sessions });
      } catch (e) {
        return err({ error: e instanceof Error ? e.message : String(e) });
      }
    }
  );
}
