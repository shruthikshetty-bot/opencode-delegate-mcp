#!/usr/bin/env node

import fs from "node:fs/promises";
import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

const ROOT_DIR = path.resolve(
  process.env.OPENCODE_ROOT_DIR || path.join(os.homedir(), "code")
);
const DELEGATE_TIMEOUT_MS = Number(process.env.OPENCODE_DELEGATE_TIMEOUT_MS) || 10 * 60 * 1000;
const IGNORED_ENTRIES = new Set(["node_modules", ".git"]);

function log(...args) {
  console.error("[opencode-delegate-mcp]", ...args);
}

function resolveSafeProjectPath(folderName) {
  if (typeof folderName !== "string" || folderName.trim() === "") {
    throw new Error("project_folder must be a non-empty string");
  }
  if (folderName.includes("..") || path.isAbsolute(folderName)) {
    throw new Error("project_folder must be a simple folder name without path traversal");
  }
  const resolved = path.resolve(ROOT_DIR, folderName);
  const rel = path.relative(ROOT_DIR, resolved);
  if (rel.startsWith("..") || path.isAbsolute(rel)) {
    throw new Error("Resolved path is outside ROOT_DIR");
  }
  return resolved;
}

async function ensureRootDir() {
  await fs.mkdir(ROOT_DIR, { recursive: true });
}

async function pathExists(targetPath) {
  try {
    await fs.access(targetPath);
    return true;
  } catch {
    return false;
  }
}

async function listProjectFiles(dirPath) {
  const entries = await fs.readdir(dirPath, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    if (IGNORED_ENTRIES.has(entry.name)) continue;
    const suffix = entry.isDirectory() ? "/" : "";
    files.push(`${entry.name}${suffix}`);
  }
  files.sort((a, b) => a.localeCompare(b));
  return files;
}

async function ensureProjectMd(projectPath, projectFolder) {
  const projectMdPath = path.join(projectPath, "PROJECT.md");
  if (!(await pathExists(projectMdPath))) {
    const initial = `# ${projectFolder}\n\n## Overview\n\nProject initialized for OpenCode delegation.\n\n## Status\n\n- Not started\n\n## Completed Steps\n\n- None\n\n## Remaining Work\n\n- Define tasks\n`;
    await fs.writeFile(projectMdPath, initial, "utf8");
  }
  return projectMdPath;
}

function buildDelegatePrompt(projectFolder, taskPlan) {
  return [
    `You are working in the project folder \"${projectFolder}\".`,
    `Project root for this task: ${path.join(ROOT_DIR, projectFolder)}`,
    "",
    "Rules:",
    "1. Only read/modify files inside the current project folder.",
    "2. Execute the full task plan provided below.",
    "3. Update PROJECT.md with completed steps, current architecture/status, and remaining work.",
    "4. Output a concise final summary of what was accomplished.",
    "",
    "Task plan:",
    taskPlan,
  ].join("\n");
}

function runOpenCode(projectPath, prompt) {
  return new Promise((resolve, reject) => {
    const child = spawn("opencode", ["run", prompt], {
      cwd: projectPath,
      stdio: ["ignore", "pipe", "pipe"],
      env: process.env,
    });

    let stdout = "";
    let stderr = "";
    let timedOut = false;

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGTERM");
      setTimeout(() => {
        if (!child.killed) child.kill("SIGKILL");
      }, 5000).unref();
    }, DELEGATE_TIMEOUT_MS);

    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString();
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });

    child.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });

    child.on("close", (code, signal) => {
      clearTimeout(timer);
      resolve({ code, signal, stdout, stderr, timedOut });
    });
  });
}

function extractSummary(stdout, stderr, code, timedOut) {
  const text = (stdout || "").trim();
  if (text) {
    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const tail = lines.slice(-12).join("\n");
    return tail.length > 1500 ? tail.slice(-1500) : tail;
  }
  if (timedOut) return `OpenCode timed out after ${DELEGATE_TIMEOUT_MS}ms.`;
  if (stderr && stderr.trim()) {
    const err = stderr.trim();
    return err.length > 1500 ? err.slice(-1500) : err;
  }
  return `OpenCode exited with code ${code ?? "unknown"} and produced no output.`;
}

async function appendAuditBlock(projectMdPath, result, summary) {
  let content = "";
  try {
    content = await fs.readFile(projectMdPath, "utf8");
  } catch {
    content = "";
  }
  if (/##\s+Execution Audit/i.test(content)) {
    return;
  }

  const timestamp = new Date().toISOString();
  const status = result.timedOut
    ? "timed_out"
    : result.code === 0
      ? "success"
      : "failed";
  const stderrTail = (result.stderr || "").trim().split(/\r?\n/).slice(-20).join("\n");
  const audit = [
    "",
    "## Execution Audit",
    "",
    `- Timestamp: ${timestamp}`,
    `- Status: ${status}`,
    `- Exit code: ${result.code ?? "null"}`,
    `- Signal: ${result.signal ?? "null"}`,
    `- Timed out: ${result.timedOut}`,
    "",
    "### Summary",
    "",
    summary || "(no summary)",
    "",
    "### Stderr (tail)",
    "",
    "```",
    stderrTail || "(empty)",
    "```",
    "",
  ].join("\n");

  await fs.writeFile(projectMdPath, content.replace(/\s*$/, "") + "\n" + audit, "utf8");
}

const server = new McpServer({
  name: "opencode-delegate-mcp",
  version: "1.0.0",
});

server.tool(
  "list_projects",
  "List project folders under ROOT_DIR with PROJECT.md presence and metadata.",
  {},
  async () => {
    await ensureRootDir();
    const entries = await fs.readdir(ROOT_DIR, { withFileTypes: true });
    const projects = [];
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const projectPath = path.join(ROOT_DIR, entry.name);
      const projectMdPath = path.join(projectPath, "PROJECT.md");
      const stat = await fs.stat(projectPath);
      const hasProjectMd = await pathExists(projectMdPath);
      projects.push({
        name: entry.name,
        path: projectPath,
        hasProjectMd,
        updatedAt: stat.mtime.toISOString(),
      });
    }
    projects.sort((a, b) => a.name.localeCompare(b.name));
    return {
      content: [{ type: "text", text: JSON.stringify({ rootDir: ROOT_DIR, projects }, null, 2) }],
    };
  }
);

server.tool(
  "get_project_details",
  "Get PROJECT.md contents and a clean file listing for a project under ROOT_DIR.",
  {
    project_folder: z.string(),
  },
  async ({ project_folder }) => {
    await ensureRootDir();
    const projectPath = resolveSafeProjectPath(project_folder);
    if (!(await pathExists(projectPath))) {
      throw new Error(`Project folder does not exist: ${project_folder}`);
    }
    const stat = await fs.stat(projectPath);
    if (!stat.isDirectory()) {
      throw new Error(`Not a directory: ${project_folder}`);
    }

    const projectMdPath = path.join(projectPath, "PROJECT.md");
    const hasProjectMd = await pathExists(projectMdPath);
    const projectMd = hasProjectMd ? await fs.readFile(projectMdPath, "utf8") : null;
    const files = await listProjectFiles(projectPath);

    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              project: project_folder,
              path: projectPath,
              hasProjectMd,
              projectMd,
              files,
            },
            null,
            2
          ),
        },
      ],
    };
  }
);

server.tool(
  "delegate_task",
  "Delegate a task plan to OpenCode in a project folder and record execution audit in PROJECT.md.",
  {
    project_folder: z.string(),
    task_plan: z.string(),
  },
  async ({ project_folder, task_plan }) => {
    await ensureRootDir();
    const projectPath = resolveSafeProjectPath(project_folder);
    await fs.mkdir(projectPath, { recursive: true });
    const projectMdPath = await ensureProjectMd(projectPath, path.basename(projectPath));

    const prompt = buildDelegatePrompt(path.basename(projectPath), task_plan);
    log("Delegating task", { project_folder, projectPath, timeoutMs: DELEGATE_TIMEOUT_MS });

    let result;
    try {
      result = await runOpenCode(projectPath, prompt);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const failure = {
        code: null,
        signal: null,
        stdout: "",
        stderr: message,
        timedOut: false,
      };
      await appendAuditBlock(projectMdPath, failure, `Failed to start opencode: ${message}`);
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                project: project_folder,
                path: projectPath,
                exitCode: null,
                signal: null,
                timedOut: false,
                summary: `Failed to start opencode: ${message}`,
              },
              null,
              2
            ),
          },
        ],
        isError: true,
      };
    }

    const summary = extractSummary(result.stdout, result.stderr, result.code, result.timedOut);
    await appendAuditBlock(projectMdPath, result, summary);

    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              project: project_folder,
              path: projectPath,
              exitCode: result.code,
              signal: result.signal,
              timedOut: result.timedOut,
              summary,
            },
            null,
            2
          ),
        },
      ],
      isError: result.code !== 0 || result.timedOut,
    };
  }
);

async function main() {
  await ensureRootDir();
  const transport = new StdioServerTransport();
  await server.connect(transport);
  log("Server started", { rootDir: ROOT_DIR });
}

main().catch((err) => {
  log("Fatal error", err);
  process.exit(1);
});
