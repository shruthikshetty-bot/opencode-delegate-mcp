import fs from "node:fs/promises";
import path from "node:path";
import { pathExists } from "./paths.js";

export async function ensureProjectMd(projectPath, projectFolder) {
  const projectMdPath = path.join(projectPath, "PROJECT.md");
  if (!(await pathExists(projectMdPath))) {
    const initial = `# ${projectFolder}\n\n## Overview\n\nProject initialized for OpenCode delegation.\n\n## Status\n\n- Not started\n\n## Completed Steps\n\n- None\n\n## Remaining Work\n\n- Define tasks\n`;
    await fs.writeFile(projectMdPath, initial, "utf8");
  }
  return projectMdPath;
}

export function buildDelegatePrompt({ projectFolder, projectPath, taskPlan }) {
  return [
    `You are working in the project folder "${projectFolder}".`,
    `Project root for this task: ${projectPath}`,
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
  const sessionLine = meta.sessionId ? `- Session ID: ${meta.sessionId}\n` : "";
  const forkLine = meta.fork ? `- Forked: true\n` : "";

  const entry = [
    `### Run ${timestamp}`,
    "",
    `- Timestamp: ${timestamp}`,
    `- Status: ${status}`,
    `- Exit code: ${result.code ?? "null"}`,
    `- Signal: ${result.signal ?? "null"}`,
    `- Timed out: ${result.timedOut}`,
    sessionLine.trimEnd(),
    forkLine.trimEnd(),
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
  ]
    .filter((line, i, arr) => !(line === "" && arr[i - 1] === ""))
    .join("\n");

  if (/^##\s+Execution Audit/m.test(content)) {
    const next = content.replace(/\s*$/, "") + "\n\n" + entry;
    await fs.writeFile(projectMdPath, next, "utf8");
    return;
  }

  const section = ["", "## Execution Audit", "", entry, ""].join("\n");
  await fs.writeFile(projectMdPath, content.replace(/\s*$/, "") + "\n" + section, "utf8");
}
