import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { registerGetProjectProgress } from "../src/tools/getProjectProgress.js";
import { ensureProgressMd } from "../src/lib/projectMd.js";
import { createFakeServer, parseResponse } from "./testUtils.js";

const tempDirs = [];

async function mkRoot() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "odm-progress-"));
  tempDirs.push(dir);
  return dir;
}

after(async () => {
  await Promise.all(tempDirs.map((dir) => fs.rm(dir, { recursive: true, force: true })));
});

function makeTool(rootDir) {
  const server = createFakeServer();
  registerGetProjectProgress(server, {
    rootDir,
    sessionStorePath: path.join(rootDir, ".state", "sessions.json"),
  });
  return server.get("get_project_progress");
}

test("get_project_progress reads PROGRESS.md and last updated", async () => {
  const rootDir = await mkRoot();
  await fs.mkdir(path.join(rootDir, "proj"));
  await ensureProgressMd(path.join(rootDir, "proj"), "proj");
  const result = parseResponse(await makeTool(rootDir).handler({ project_folder: "proj", max_chars: 8000 }));
  assert.equal(result.hasProgressMd, true);
  assert.equal(result.truncated, false);
  assert.match(result.progressMd, /## Current Status/);
  assert.ok(result.lastUpdatedAt);
});

test("get_project_progress handles missing PROGRESS.md", async () => {
  const rootDir = await mkRoot();
  await fs.mkdir(path.join(rootDir, "proj"));
  const result = parseResponse(await makeTool(rootDir).handler({ project_folder: "proj", max_chars: 8000 }));
  assert.equal(result.hasProgressMd, false);
  assert.equal(result.progressMd, null);
});

test("get_project_progress truncates long content", async () => {
  const rootDir = await mkRoot();
  await fs.mkdir(path.join(rootDir, "proj"));
  await fs.writeFile(path.join(rootDir, "proj", "PROGRESS.md"), "x".repeat(2000), "utf8");
  const result = parseResponse(await makeTool(rootDir).handler({ project_folder: "proj", max_chars: 500 }));
  assert.equal(result.truncated, true);
  assert.equal(result.progressMd.length, 500);
});
