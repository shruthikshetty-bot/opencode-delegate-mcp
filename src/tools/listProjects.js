import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { err, ok, READ_ONLY_ANNOTATIONS } from "../lib/mcpResponse.js";
import { ensureDir, pathExists } from "../lib/paths.js";

function isInside(rootReal, target) {
  const rel = path.relative(rootReal, target);
  return rel !== "" && !rel.startsWith("..") && !path.isAbsolute(rel);
}

export function registerListProjects(server, config) {
  server.tool(
    "list_projects",
    "List project folders in the configured workspace root directory with PROJECT.md presence and metadata.",
    {
      query: z.string().trim().optional().describe("Case-insensitive substring filter on project folder name"),
      limit: z.number().int().min(1).max(100).default(20).describe("Maximum results per page"),
      offset: z.number().int().min(0).default(0).describe("Pagination offset"),
      sort_by: z.enum(["updated_desc", "name_asc"]).default("updated_desc").describe("Sort order"),
    },
    READ_ONLY_ANNOTATIONS,
    async ({ query, limit = 20, offset = 0, sort_by = "updated_desc" } = {}) => {
      try {
        await ensureDir(config.rootDir);
        const rootReal = await fs.realpath(config.rootDir);
        const entries = await fs.readdir(rootReal, { withFileTypes: true });
        const needle = query ? query.toLowerCase() : null;
        const projects = [];

        for (const entry of entries) {
          if (entry.name.startsWith(".") || config.ignoredEntries.has(entry.name)) continue;
          const projectPath = path.join(rootReal, entry.name);
          try {
            const lstat = await fs.lstat(projectPath);
            if (lstat.isSymbolicLink()) {
              const linkReal = await fs.realpath(projectPath);
              if (!isInside(rootReal, linkReal)) continue;
              const linkStat = await fs.stat(projectPath);
              if (!linkStat.isDirectory()) continue;
            } else if (!lstat.isDirectory()) {
              continue;
            }
            if (needle && !entry.name.toLowerCase().includes(needle)) continue;
            const stat = await fs.stat(projectPath);
            projects.push({
              name: entry.name,
              path: projectPath,
              hasProjectMd: await pathExists(path.join(projectPath, "PROJECT.md")),
              updatedAt: stat.mtime.toISOString(),
            });
          } catch {
            continue;
          }
        }

        projects.sort((a, b) =>
          sort_by === "name_asc"
            ? a.name.localeCompare(b.name)
            : new Date(b.updatedAt) - new Date(a.updatedAt) || a.name.localeCompare(b.name)
        );

        const total = projects.length;
        const page = projects.slice(offset, offset + limit);
        const hasMore = offset + page.length < total;
        return ok({
          rootDir: config.rootDir,
          total,
          offset,
          limit,
          hasMore,
          nextOffset: hasMore ? offset + page.length : null,
          projects: page,
        });
      } catch (e) {
        return err({ error: e instanceof Error ? e.message : String(e) });
      }
    }
  );
}
