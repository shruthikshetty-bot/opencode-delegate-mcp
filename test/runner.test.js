import test from "node:test";
import assert from "node:assert/strict";
import { spawnProcess, parseJsonEvents, extractSessionIdFromEvents } from "../src/lib/runner.js";

test("spawnProcess captures stdout and exit code", async () => {
  const r = await spawnProcess(process.execPath, ["-e", "console.log('hello')"], {
    cwd: process.cwd(),
    env: process.env,
    timeoutMs: 5000,
    maxOutputBytes: 1024,
  });
  assert.equal(r.code, 0);
  assert.match(r.stdout, /hello/);
  assert.equal(r.timedOut, false);
});

test("spawnProcess enforces timeout and kills process", async () => {
  const r = await spawnProcess(process.execPath, ["-e", "setTimeout(() => {}, 100000)"], {
    cwd: process.cwd(),
    env: process.env,
    timeoutMs: 100,
    maxOutputBytes: 1024,
  });
  assert.equal(r.timedOut, true);
  assert.notEqual(r.code, 0);
});

test("spawnProcess truncates large output", async () => {
  const r = await spawnProcess(process.execPath, ["-e", "process.stdout.write('a'.repeat(5000))"], {
    cwd: process.cwd(),
    env: process.env,
    timeoutMs: 5000,
    maxOutputBytes: 1024,
  });
  assert.equal(r.code, 0);
  assert.equal(r.stdoutTruncated, true);
  assert.ok(Buffer.byteLength(r.stdout, "utf8") <= 1024);
});

test("parseJsonEvents and extractSessionIdFromEvents", () => {
  const text = '{"type":"start"}\nnot json\n{"sessionID":"sess_123","type":"done"}\n';
  const events = parseJsonEvents(text);
  assert.equal(events.length, 2);
  assert.equal(extractSessionIdFromEvents(events), "sess_123");
});
