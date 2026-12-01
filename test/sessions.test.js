import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { getProjectSessionId, setProjectSessionId, loadSessionStore } from "../src/lib/sessions.js";

test("session store persists and retrieves per project", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "odm-sess-"));
  const storePath = path.join(dir, "sessions.json");
  assert.equal(await getProjectSessionId(storePath, "proj-a"), null);
  await setProjectSessionId(storePath, "proj-a", "sess_1");
  await setProjectSessionId(storePath, "proj-b", "sess_2");
  assert.equal(await getProjectSessionId(storePath, "proj-a"), "sess_1");
  assert.equal(await getProjectSessionId(storePath, "proj-b"), "sess_2");
  const store = await loadSessionStore(storePath);
  assert.equal(store.projects["proj-a"].sessionId, "sess_1");
});
