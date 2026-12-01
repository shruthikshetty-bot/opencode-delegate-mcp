import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { err, ok } from "../lib/mcpResponse.js";
import { ensureDir, listProjectFiles, pathExists, resolveSafeProjectPath } from "../lib/paths.js";

export function registerGetProjectDetails(server, config) {
  server.tool(
    "get_project_details",
    "Get PROJECT.md contents and a clean file listing for a project under ROOT_DIR.",
    {
      project_folder: z.string(),
    },
    async ({ project_folder }) => {
      try {
        await ensureDir(config.rootDir);
        const { projectPath } = await resolveSafeProjectPath(config.rootDir, project_folder, { mustExist: true });
        const projectMdPath = path.join(projectPath, "PROJECT.md");
        const hasProjectMd = await pathExists(projectMdPath);
        const projectMd = hasProjectMd ? await fs.readFile(projectMdPath, "utf8") : null;
        const files = await listProjectFiles(projectPath, config.ignoredEntries);
        return ok({
          project: project_folder,
          path: projectPath,
          hasProjectMd,
          projectMd,
          files,
        });
      } catch (e) {
        return err({ error: e instanceof Error ? e.message : String(e) });
      }
    }
  );
}
