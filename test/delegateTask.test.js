import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { registerDelegateTask } from "../src/tools/delegateTask.js";
import { createFakeServer, parseResponse } from "./testUtils.js";

const tempDirs = [];

async function mkRoot() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "odm-delegate-"));
  tempDirs.push(dir);
  return dir;
}

after(async () => {
  await Promise.all(tempDirs.map((dir) => fs.rm(dir, { recursive: true, force: true })));
});

function makeTool(rootDir) {
  const server = createFakeServer();
  registerDelegateTask(server, {
    rootDir,
    delegateTimeoutMs: 1000,
    maxOutputBytes: 1024,
    sessionStorePath: path.join(rootDir, ".state", "sessions.json"),
  }, () => {});
  return server.get("delegate_task");
}

test("delegate_task rejects new_session with session_id", async () => {
  const tool = makeTool(await mkRoot());
  const response = await tool.handler({
    project_folder: "proj",
    task_plan: "do work",
    session_id: "sess_1",
    new_session: true,
  });
  assert.equal(response.isError, true);
  assert.match(parseResponse(response).error, /mutually exclusive/);
});

test("delegate_task rejects fork without a session", async () => {
  const rootDir = await mkRoot();
  await fs.mkdir(path.join(rootDir, "proj"));
  const tool = makeTool(rootDir);
  const response = await tool.handler({
    project_folder: "proj",
    task_plan: "do work",
    fork: true,
  });
  assert.equal(response.isError, true);
  assert.match(parseResponse(response).error, /fork requires an existing session_id/);
});

test("delegate_task zod schema rejects whitespace-only task_plan", async () => {
  const tool = makeTool(await mkRoot());
  const parsed = tool.schema.task_plan.safeParse("   \n");
  assert.equal(parsed.success, false);
  assert.equal(tool.schema.task_plan.safeParse("real plan").success, true);
});
