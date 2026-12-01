import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { appendAuditBlock, ensureProjectMd } from "../src/lib/projectMd.js";

async function mkProject() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "odm-md-"));
  await ensureProjectMd(dir, "proj");
  return path.join(dir, "PROJECT.md");
}

const baseResult = { code: 0, signal: null, timedOut: false, stdout: "ok", stderr: "", stdoutTruncated: false, stderrTruncated: false };

test("appendAuditBlock creates section on first run", async () => {
  const md = await mkProject();
  await appendAuditBlock(md, baseResult, "done");
  const content = await fs.readFile(md, "utf8");
  assert.match(content, /## Execution Audit/);
  assert.match(content, /### Run /);
  assert.match(content, /done/);
});

test("appendAuditBlock appends on repeat runs", async () => {
  const md = await mkProject();
  await appendAuditBlock(md, baseResult, "first");
  await appendAuditBlock(md, { ...baseResult, code: 1 }, "second");
  const content = await fs.readFile(md, "utf8");
  const runs = content.match(/### Run /g) || [];
  assert.equal(runs.length, 2);
  assert.match(content, /first/);
  assert.match(content, /second/);
});
