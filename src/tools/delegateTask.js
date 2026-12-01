import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { err, ok } from "../lib/mcpResponse.js";
import { ensureDir, resolveSafeProjectPath } from "../lib/paths.js";
import { appendAuditBlock, buildDelegatePrompt, ensureProjectMd } from "../lib/projectMd.js";
import { buildResultSummary, extractSessionIdFromEvents, parseJsonEvents, spawnProcess } from "../lib/runner.js";
import { getProjectSessionId, setProjectSessionId } from "../lib/sessions.js";

async function runOpenCode({ projectPath, prompt, timeoutMs, maxOutputBytes, sessionId, fork }) {
  const args = ["run", "--format", "json"];
  if (sessionId) args.push("--session", sessionId);
  if (fork && sessionId) args.push("--fork");
  args.push(prompt);
  return spawnProcess("opencode", args, {
    cwd: projectPath,
    env: process.env,
    timeoutMs,
    maxOutputBytes,
  });
}

export function registerDelegateTask(server, config, log) {
  server.tool(
    "delegate_task",
    "Delegate a task plan to OpenCode in a project folder, persist session, and record execution audit in PROJECT.md.",
    {
      project_folder: z.string(),
      task_plan: z.string(),
      session_id: z.string().optional(),
      new_session: z.boolean().optional(),
      fork: z.boolean().optional(),
    },
    async ({ project_folder, task_plan, session_id, new_session = false, fork = false }) => {
      await ensureDir(config.rootDir);
      let projectPath;
      try {
        const resolved = await resolveSafeProjectPath(config.rootDir, project_folder);
        projectPath = resolved.projectPath;
      } catch (e) {
        return err({ error: e instanceof Error ? e.message : String(e) });
      }

      await fs.mkdir(projectPath, { recursive: true });
      const projectMdPath = await ensureProjectMd(projectPath, path.basename(projectPath));

      let activeSessionId = null;
      if (session_id && session_id.trim()) {
        activeSessionId = session_id.trim();
      } else if (!new_session) {
        activeSessionId = await getProjectSessionId(config.sessionStorePath, project_folder);
      }

      const prompt = buildDelegatePrompt({
        projectFolder: path.basename(projectPath),
        projectPath,
        taskPlan: task_plan,
      });

      log("Delegating task", {
        project_folder,
        projectPath,
        timeoutMs: config.delegateTimeoutMs,
        sessionId: activeSessionId,
        newSession: new_session,
        fork,
      });

      let result;
      try {
        result = await runOpenCode({
          projectPath,
          prompt,
          timeoutMs: config.delegateTimeoutMs,
          maxOutputBytes: config.maxOutputBytes,
          sessionId: activeSessionId || undefined,
          fork: Boolean(fork),
        });
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        const failure = {
          code: null,
          signal: null,
          stdout: "",
          stderr: message,
          timedOut: false,
          stdoutTruncated: false,
          stderrTruncated: false,
        };
        await appendAuditBlock(projectMdPath, failure, `Failed to start opencode: ${message}`, {
          sessionId: activeSessionId,
          fork,
        });
        return err({
          project: project_folder,
          path: projectPath,
          sessionId: activeSessionId,
          exitCode: null,
          signal: null,
          timedOut: false,
          summary: `Failed to start opencode: ${message}`,
        });
      }

      const events = parseJsonEvents(result.stdout);
      const returnedSessionId = extractSessionIdFromEvents(events) || activeSessionId || null;
      if (returnedSessionId) {
        await setProjectSessionId(config.sessionStorePath, project_folder, returnedSessionId);
      }

      const summary = buildResultSummary({
        stdout: result.stdout,
        stderr: result.stderr,
        code: result.code,
        timedOut: result.timedOut,
        timeoutMs: config.delegateTimeoutMs,
        events,
      });

      await appendAuditBlock(projectMdPath, result, summary, { sessionId: returnedSessionId, fork });

      const payload = {
        project: project_folder,
        path: projectPath,
        sessionId: returnedSessionId,
        exitCode: result.code,
        signal: result.signal,
        timedOut: result.timedOut,
        stdoutTruncated: result.stdoutTruncated,
        stderrTruncated: result.stderrTruncated,
        summary,
      };

      return result.code === 0 && !result.timedOut ? ok(payload) : err(payload);
    }
  );
}
