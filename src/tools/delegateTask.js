import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { err, ok, WRITE_ANNOTATIONS } from "../lib/mcpResponse.js";
import { ensureDir, resolveSafeProjectPath } from "../lib/paths.js";
import { appendAuditBlock, buildDelegatePrompt, ensureProgressMd, ensureProjectMd } from "../lib/projectMd.js";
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
    "Delegate a task plan to OpenCode in a project folder in the configured workspace root directory, persist session, and record execution audit in PROJECT.md.",
    {
      project_folder: z.string().trim().min(1).describe("Single project folder name inside the configured workspace root directory"),
      task_plan: z.string().trim().min(1).describe("Full task plan for OpenCode to execute"),
      session_id: z.string().trim().min(1).optional().describe("Target a specific OpenCode session ID"),
      new_session: z.boolean().optional().describe("Force a fresh session instead of reusing the stored session"),
      fork: z.boolean().optional().describe("Fork the resolved session before continuing"),
    },
    WRITE_ANNOTATIONS,
    async ({ project_folder, task_plan, session_id, new_session = false, fork = false }) => {
      if (new_session && session_id && session_id.trim()) {
        return err({ error: "new_session and session_id are mutually exclusive" });
      }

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
      await ensureProgressMd(projectPath, path.basename(projectPath));

      let activeSessionId = null;
      if (session_id && session_id.trim()) {
        activeSessionId = session_id.trim();
      } else if (!new_session) {
        activeSessionId = await getProjectSessionId(config.sessionStorePath, project_folder);
      }

      if (fork && !activeSessionId) {
        return err({
          error: "fork requires an existing session_id or a saved active session; retry with new_session: true or check list_sessions",
        });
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
        fork: Boolean(fork && activeSessionId),
      });

      let result;
      try {
        result = await runOpenCode({
          projectPath,
          prompt,
          timeoutMs: config.delegateTimeoutMs,
          maxOutputBytes: config.maxOutputBytes,
          sessionId: activeSessionId || undefined,
          fork: Boolean(fork && activeSessionId),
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
          fork: false,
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
      const succeeded = result.code === 0 && !result.timedOut;
      const returnedSessionId = succeeded ? (extractSessionIdFromEvents(events) || null) : null;
      if (returnedSessionId) {
        await setProjectSessionId(config.sessionStorePath, project_folder, returnedSessionId);
      }

      const staleSessionHint =
        !succeeded && activeSessionId && !returnedSessionId
          ? "The reused session may be stale; retry with new_session: true or check list_sessions."
          : null;
      const summary = buildResultSummary({
        stdout: result.stdout,
        stderr: result.stderr,
        code: result.code,
        timedOut: result.timedOut,
        timeoutMs: config.delegateTimeoutMs,
        events,
      });
      const finalSummary = staleSessionHint ? `${summary}\n\n${staleSessionHint}` : summary;

      await appendAuditBlock(projectMdPath, result, finalSummary, {
        sessionId: returnedSessionId || activeSessionId,
        fork: Boolean(fork && activeSessionId),
      });

      const payload = {
        project: project_folder,
        path: projectPath,
        sessionId: returnedSessionId || activeSessionId,
        reusedSession: Boolean(activeSessionId),
        sessionPersisted: Boolean(returnedSessionId),
        exitCode: result.code,
        signal: result.signal,
        timedOut: result.timedOut,
        stdoutTruncated: result.stdoutTruncated,
        stderrTruncated: result.stderrTruncated,
        summary: finalSummary,
      };

      return succeeded ? ok(payload) : err(payload);
    }
  );
}
