import fs from "node:fs/promises";
import path from "node:path";
import { pathExists } from "./paths.js";

const PROGRESS_SECTIONS = [
  "## Current Status",
  "## Completed Tasks",
  "## In Progress",
  "## Next Steps / Blockers",
  "## Last Updated",
];

export async function ensureProjectMd(projectPath, projectFolder) {
  const projectMdPath = path.join(projectPath, "PROJECT.md");
  if (!(await pathExists(projectMdPath))) {
    const initial = `# ${projectFolder}\n\n## Overview\n\nProject initialized for OpenCode delegation.\n\n## Status\n\nSee PROGRESS.md for current status.\n\n## Architecture\n\nTo be documented.\n`;
    await fs.writeFile(projectMdPath, initial, "utf8");
  }
  return projectMdPath;
}

export async function ensureProgressMd(projectPath, projectFolder) {
  const progressMdPath = path.join(projectPath, "PROGRESS.md");
  if (!(await pathExists(progressMdPath))) {
    const initial = [
      `# ${projectFolder} Progress`,
      "",
      ...PROGRESS_SECTIONS.flatMap((section, index) => [
        section,
        "",
        index === PROGRESS_SECTIONS.length - 1 ? new Date().toISOString() : "- None",
        "",
      ]),
    ].join("\n");
    await fs.writeFile(progressMdPath, initial, "utf8");
  }
  return progressMdPath;
}

export function buildDelegatePrompt({ projectFolder, projectPath, taskPlan }) {
  return [
    `You are working in the project folder "${projectFolder}".`,
    `Project root for this task: ${projectPath}`,
    "",
    "Rules:",
    "1. Only read/modify files inside the current project folder.",
    "2. Execute the full task plan provided below.",
    "3. Keep PROJECT.md focused on architecture and overview.",
    "4. Update PROGRESS.md after completing each task with these sections: ## Current Status, ## Completed Tasks, ## In Progress, ## Next Steps / Blockers, ## Last Updated.",
    "5. Output a concise final summary of what was accomplished.",
    "",
    "Task plan:",
    taskPlan,
  ].join("\n");
}

function formatStatus(result) {
  if (result.timedOut) return "timed_out";
  return result.code === 0 ? "success" : "failed";
}

export async function appendAuditBlock(projectMdPath, result, summary, meta = {}) {
  let content = "";
  try {
    content = await fs.readFile(projectMdPath, "utf8");
  } catch {
    content = "";
  }

  const timestamp = new Date().toISOString();
  const status = formatStatus(result);
  const stderrTail = (result.stderr || "").trim().split(/\r?\n/).slice(-20).join("\n");
  const stdoutTruncNote = result.stdoutTruncated ? " (truncated)" : "";
  const stderrTruncNote = result.stderrTruncated ? " (truncated)" : "";

  const entryLines = [
    `### Run ${timestamp}`,
    "",
    `- Timestamp: ${timestamp}`,
    `- Status: ${status}`,
    `- Exit code: ${result.code ?? "null"}`,
    `- Signal: ${result.signal ?? "null"}`,
    `- Timed out: ${result.timedOut}`,
    meta.sessionId ? `- Session ID: ${meta.sessionId}` : null,
    meta.fork ? "- Forked: true" : null,
    `- Stdout captured${stdoutTruncNote}: ${Buffer.byteLength(result.stdout || "", "utf8")} bytes`,
    `- Stderr captured${stderrTruncNote}: ${Buffer.byteLength(result.stderr || "", "utf8")} bytes`,
    "",
    "#### Summary",
    "",
    summary || "(no summary)",
    "",
    "#### Stderr (tail)",
    "",
    "```",
    stderrTail || "(empty)",
    "```",
    "",
  ].filter((line) => line !== null && line !== undefined && line !== "");

  const entry = entryLines.join("\n");
  if (/^##\s+Execution Audit/m.test(content)) {
    await fs.writeFile(projectMdPath, content.replace(/\s*$/, "") + "\n\n" + entry + "\n", "utf8");
    return;
  }

  const section = ["", "## Execution Audit", "", entry, ""].join("\n");
  await fs.writeFile(projectMdPath, content.replace(/\s*$/, "") + "\n" + section, "utf8");
}
