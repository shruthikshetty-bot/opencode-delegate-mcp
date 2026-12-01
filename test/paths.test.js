import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { resolveSafeProjectPath } from "../src/lib/paths.js";

async function mkRoot() {
  return fs.mkdtemp(path.join(os.tmpdir(), "odm-paths-"));
}

test("resolveSafeProjectPath allows simple folder", async () => {
  const root = await mkRoot();
  const { projectPath } = await resolveSafeProjectPath(root, "my-project");
  assert.equal(projectPath, path.join(await fs.realpath(root), "my-project"));
});

test("rejects dot and traversal and separators", async () => {
  const root = await mkRoot();
  await assert.rejects(() => resolveSafeProjectPath(root, "."), /outside ROOT_DIR|must not be/);
  await assert.rejects(() => resolveSafeProjectPath(root, ".."), /must not be/);
  await assert.rejects(() => resolveSafeProjectPath(root, "a/b"), /single folder name/);
  await assert.rejects(() => resolveSafeProjectPath(root, "../x"), /single folder name|must not be/);
});

test("rejects symlink escaping root when mustExist", async () => {
  const root = await mkRoot();
  const outside = await mkRoot();
  const linkPath = path.join(root, "escape");
  await fs.symlink(outside, linkPath);
  await assert.rejects(() => resolveSafeProjectPath(root, "escape", { mustExist: true }), /escapes ROOT_DIR/);
});
