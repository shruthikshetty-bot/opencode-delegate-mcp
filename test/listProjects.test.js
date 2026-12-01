import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { registerListProjects } from "../src/tools/listProjects.js";
import { createFakeServer, parseResponse } from "./testUtils.js";

const tempDirs = [];

async function mkRoot() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "odm-list-"));
  tempDirs.push(dir);
  return dir;
}

after(async () => {
  await Promise.all(tempDirs.map((dir) => fs.rm(dir, { recursive: true, force: true })));
});

async function setup() {
  const rootDir = await mkRoot();
  for (const name of ["alpha", "beta", "gamma"]) {
    await fs.mkdir(path.join(rootDir, name));
  }
  await fs.writeFile(path.join(rootDir, "hidden-file"), "x", "utf8");
  const server = createFakeServer();
  registerListProjects(server, { rootDir, ignoredEntries: new Set(["node_modules", ".git"]) });
  return { rootDir, tool: server.get("list_projects") };
}

test("list_projects paginates and filters by query", async () => {
  const { tool } = await setup();
  const page = parseResponse(await tool.handler({ query: "a", limit: 2, offset: 0, sort_by: "name_asc" }));
  assert.equal(page.total, 3);
  assert.equal(page.limit, 2);
  assert.equal(page.offset, 0);
  assert.equal(page.hasMore, true);
  assert.equal(page.nextOffset, 2);
  assert.deepEqual(page.projects.map((p) => p.name), ["alpha", "beta"]);
});

test("list_projects sorts by updated_desc", async () => {
  const { rootDir, tool } = await setup();
  const now = Date.now();
  const older = new Date(now - 100000);
  const newest = new Date(now + 100000);
  for (const name of ["alpha", "beta"]) {
    await fs.utimes(path.join(rootDir, name), older, older);
  }
  await fs.utimes(path.join(rootDir, "gamma"), newest, newest);
  const page = parseResponse(await tool.handler({ limit: 20, offset: 0, sort_by: "updated_desc" }));
  assert.equal(page.projects[0].name, "gamma");
});

test("list_projects handles invalid root", async () => {
  const rootDir = await mkRoot();
  const blocker = path.join(rootDir, "blocker");
  await fs.writeFile(blocker, "not a directory", "utf8");
  const server = createFakeServer();
  registerListProjects(server, { rootDir: path.join(blocker, "child"), ignoredEntries: new Set() });
  const response = await server.get("list_projects").handler({ limit: 20, offset: 0, sort_by: "name_asc" });
  assert.equal(response.isError, true);
  assert.ok(parseResponse(response).error);
});
