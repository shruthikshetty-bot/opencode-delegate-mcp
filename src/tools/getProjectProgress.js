import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { err, ok, READ_ONLY_ANNOTATIONS } from "../lib/mcpResponse.js";
import { ensureDir, pathExists, resolveSafeProjectPath } from "../lib/paths.js";
import { getProjectSessionId } from "../lib/sessions.js";
import { trimToMaxChars } from "../lib/text.js";

export function registerGetProjectProgress(server, config) {
  server.tool(
    "get_project_progress",
    "Read concise PROGRESS.md status for a project in the configured workspace root directory.",
    {
      project_folder: z.string().trim().min(1).describe("Single project folder name inside the configured workspace root directory"),
      max_chars: z.number().int().min(500).max(50000).default(8000).describe("Maximum characters of PROGRESS.md to return"),
    },
    READ_ONLY_ANNOTATIONS,
    async ({ project_folder, max_chars = 8000 }) => {
      try {
        await ensureDir(config.rootDir);
        const { projectPath } = await resolveSafeProjectPath(config.rootDir, project_folder, { mustExist: true });
        const progressPath = path.join(projectPath, "PROGRESS.md");
        const hasProgressMd = await pathExists(progressPath);
        const raw = hasProgressMd ? await fs.readFile(progressPath, "utf8") : null;
        const trimmed = trimToMaxChars(raw, max_chars);
        const activeSessionId = await getProjectSessionId(config.sessionStorePath, project_folder);
        let lastUpdatedAt = null;
        if (hasProgressMd) {
          const match = raw.match(/^##\s+Last Updated\s*$/im);
          if (match) {
            const rest = raw.slice(match.index + match[0].length);
            const firstNonEmpty = rest.split(/\r?\n/).map((l) => l.trim()).find(Boolean);
            lastUpdatedAt = firstNonEmpty || null;
          }
        }
        return ok({
          project: project_folder,
          path: projectPath,
          hasProgressMd,
          progressMd: trimmed.text,
          truncated: trimmed.truncated,
          activeSessionId,
          lastUpdatedAt,
        });
      } catch (e) {
        return err({ error: e instanceof Error ? e.message : String(e) });
      }
    }
  );
}
