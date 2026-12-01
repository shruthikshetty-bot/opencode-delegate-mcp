import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { resolveSafeProjectPath } from "../src/lib/paths.js";

const tempDirs = [];

async function mkRoot() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "odm-paths-"));
  tempDirs.push(dir);
  return dir;
}

after(async () => {
  await Promise.all(tempDirs.map((dir) => fs.rm(dir, { recursive: true, force: true })));
});

test("resolveSafeProjectPath allows simple folder", async () => {
  const root = await mkRoot();
  const { projectPath } = await resolveSafeProjectPath(root, "my-project");
  assert.equal(projectPath, path.join(await fs.realpath(root), "my-project"));
});

test("rejects dot and traversal and separators", async () => {
  const root = await mkRoot();
  await assert.rejects(() => resolveSafeProjectPath(root, "."), /outside the configured workspace root directory|must not be/);
  await assert.rejects(() => resolveSafeProjectPath(root, ".."), /must not be/);
  await assert.rejects(() => resolveSafeProjectPath(root, "a/b"), /single folder name/);
  await assert.rejects(() => resolveSafeProjectPath(root, "../x"), /single folder name|must not be/);
});

test("rejects symlink escaping root when mustExist", async () => {
  const root = await mkRoot();
  const outside = await mkRoot();
  const linkPath = path.join(root, "escape");
  await fs.symlink(outside, linkPath);
  await assert.rejects(() => resolveSafeProjectPath(root, "escape", { mustExist: true }), /outside the configured workspace root directory/);
});

test("rejects symlink resolving to root itself", async () => {
  const root = await mkRoot();
  await fs.symlink(root, path.join(root, "self"));
  await assert.rejects(() => resolveSafeProjectPath(root, "self", { mustExist: true }), /outside the configured workspace root directory/);
});

test("rejects existing regular file as project folder", async () => {
  const root = await mkRoot();
  await fs.writeFile(path.join(root, "afile.txt"), "x", "utf8");
  await assert.rejects(() => resolveSafeProjectPath(root, "afile.txt"), /Not a directory/);
});
