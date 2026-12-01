import fs from "node:fs/promises";
import path from "node:path";
import { ok } from "../lib/mcpResponse.js";
import { ensureDir, pathExists } from "../lib/paths.js";

export function registerListProjects(server, config) {
  server.tool(
    "list_projects",
    "List project folders under ROOT_DIR with PROJECT.md presence and metadata.",
    {},
    async () => {
      await ensureDir(config.rootDir);
      const entries = await fs.readdir(config.rootDir, { withFileTypes: true });
      const projects = [];
      for (const entry of entries) {
        if (!entry.isDirectory()) continue;
        const projectPath = path.join(config.rootDir, entry.name);
        const projectMdPath = path.join(projectPath, "PROJECT.md");
        const stat = await fs.stat(projectPath);
        projects.push({
          name: entry.name,
          path: projectPath,
          hasProjectMd: await pathExists(projectMdPath),
          updatedAt: stat.mtime.toISOString(),
        });
      }
      projects.sort((a, b) => a.name.localeCompare(b.name));
      return ok({ rootDir: config.rootDir, projects });
    }
  );
}
