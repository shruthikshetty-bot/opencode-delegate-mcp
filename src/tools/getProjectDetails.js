import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { err, ok, READ_ONLY_ANNOTATIONS } from "../lib/mcpResponse.js";
import { ensureDir, listProjectFiles, pathExists, resolveSafeProjectPath } from "../lib/paths.js";
import { trimToMaxChars } from "../lib/text.js";

export function registerGetProjectDetails(server, config) {
  server.tool(
    "get_project_details",
    "Get PROJECT.md contents and a clean file listing for a project in the configured workspace root directory.",
    {
      project_folder: z.string().trim().min(1).describe("Single project folder name inside the configured workspace root directory"),
      max_chars: z.number().int().min(500).max(50000).default(12000).describe("Maximum characters of PROJECT.md to return"),
    },
    READ_ONLY_ANNOTATIONS,
    async ({ project_folder, max_chars = 12000 }) => {
      try {
        await ensureDir(config.rootDir);
        const { projectPath } = await resolveSafeProjectPath(config.rootDir, project_folder, { mustExist: true });
        const projectMdPath = path.join(projectPath, "PROJECT.md");
        const hasProjectMd = await pathExists(projectMdPath);
        const rawProjectMd = hasProjectMd ? await fs.readFile(projectMdPath, "utf8") : null;
        const trimmed = trimToMaxChars(rawProjectMd, max_chars);
        const files = await listProjectFiles(projectPath, config.ignoredEntries);
        return ok({
          project: project_folder,
          path: projectPath,
          hasProjectMd,
          projectMd: trimmed.text,
          truncated: trimmed.truncated,
          files,
        });
      } catch (e) {
        return err({ error: e instanceof Error ? e.message : String(e) });
      }
    }
  );
}
