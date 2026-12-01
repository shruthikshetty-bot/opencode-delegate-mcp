import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { getProjectSessionId, setProjectSessionId, loadSessionStore } from "../src/lib/sessions.js";

const tempDirs = [];

async function mkDir() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "odm-sess-"));
  tempDirs.push(dir);
  return dir;
}

after(async () => {
  await Promise.all(tempDirs.map((dir) => fs.rm(dir, { recursive: true, force: true })));
});

test("session store persists and retrieves per project", async () => {
  const dir = await mkDir();
  const storePath = path.join(dir, "sessions.json");
  assert.equal(await getProjectSessionId(storePath, "proj-a"), null);
  await setProjectSessionId(storePath, "proj-a", "sess_1");
  await setProjectSessionId(storePath, "proj-b", "sess_2");
  assert.equal(await getProjectSessionId(storePath, "proj-a"), "sess_1");
  assert.equal(await getProjectSessionId(storePath, "proj-b"), "sess_2");
  const store = await loadSessionStore(storePath);
  assert.equal(store.projects["proj-a"].sessionId, "sess_1");
});

test("session store writes serialize without losing entries", async () => {
  const dir = await mkDir();
  const storePath = path.join(dir, "sessions.json");
  await Promise.all(
    Array.from({ length: 20 }, (_, i) => setProjectSessionId(storePath, `proj-${i}`, `sess_${i}`))
  );
  const store = await loadSessionStore(storePath);
  assert.equal(Object.keys(store.projects).length, 20);
});
