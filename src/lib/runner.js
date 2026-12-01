import { spawn } from "node:child_process";

function createCappedBuffer(maxBytes) {
  const chunks = [];
  let size = 0;
  let truncated = false;
  return {
    push(chunk) {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk));
      if (buf.length === 0) return;
      chunks.push(buf);
      size += buf.length;
      while (size > maxBytes && chunks.length > 0) {
        truncated = true;
        const overflow = size - maxBytes;
        const head = chunks[0];
        if (head.length <= overflow) {
          chunks.shift();
          size -= head.length;
        } else {
          chunks[0] = head.subarray(overflow);
          size -= overflow;
        }
      }
    },
    toString() {
      return Buffer.concat(chunks).toString("utf8");
    },
    truncated() {
      return truncated;
    },
  };
}

export function spawnProcess(command, args, { cwd, env, timeoutMs, maxOutputBytes, input }) {
  return new Promise((resolve, reject) => {
    let child;
    try {
      child = spawn(command, args, {
        cwd,
        env,
        stdio: ["pipe", "pipe", "pipe"],
      });
    } catch (err) {
      reject(Object.assign(err, { command, args }));
      return;
    }

    const stdout = createCappedBuffer(maxOutputBytes);
    const stderr = createCappedBuffer(maxOutputBytes);
    let timedOut = false;
    let killTimer = null;
    let settled = false;
    let timer;

    const clearTimers = () => {
      clearTimeout(timer);
      if (killTimer) clearTimeout(killTimer);
    };

    timer = setTimeout(() => {
      timedOut = true;
      try {
        child.kill("SIGTERM");
      } catch {}
      killTimer = setTimeout(() => {
        if (child.exitCode === null && child.signalCode === null) {
          try {
            child.kill("SIGKILL");
          } catch {}
        }
      }, 5000);
      if (typeof killTimer.unref === "function") killTimer.unref();
    }, timeoutMs);
    if (typeof timer.unref === "function") timer.unref();

    child.stdout.on("data", (chunk) => stdout.push(chunk));
    child.stderr.on("data", (chunk) => stderr.push(chunk));

    child.on("error", (err) => {
      if (settled) return;
      settled = true;
      clearTimers();
      reject(Object.assign(err, { command, args }));
    });

    child.on("close", (code, signal) => {
      if (settled) return;
      settled = true;
      clearTimers();
      resolve({
        code,
        signal,
        timedOut,
        stdout: stdout.toString(),
        stderr: stderr.toString(),
        stdoutTruncated: stdout.truncated(),
        stderrTruncated: stderr.truncated(),
      });
    });

    child.stdin.on("error", () => {});
    if (input !== undefined && input !== null) {
      child.stdin.write(String(input));
    }
    child.stdin.end();
  });
}

export function parseJsonEvents(text) {
  const events = [];
  for (const line of String(text).split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("{")) continue;
    try {
      events.push(JSON.parse(trimmed));
    } catch {}
  }
  return events;
}

export function extractSessionIdFromEvents(events) {
  for (let i = events.length - 1; i >= 0; i -= 1) {
    const ev = events[i];
    const id =
      ev?.sessionID ||
      ev?.sessionId ||
      ev?.session_id ||
      ev?.properties?.sessionID ||
      ev?.properties?.sessionId ||
      ev?.data?.sessionID ||
      ev?.data?.sessionId;
    if (typeof id === "string" && id.trim()) return id;
  }
  return null;
}

export function extractSummaryFromEvents(events) {
  const texts = [];
  for (const ev of events) {
    if (typeof ev?.text === "string") texts.push(ev.text);
    if (typeof ev?.content === "string") texts.push(ev.content);
    if (typeof ev?.message === "string") texts.push(ev.message);
    if (typeof ev?.part?.text === "string") texts.push(ev.part.text);
  }
  const joined = texts.join("\n").trim();
  return joined || null;
}

export function buildResultSummary({ stdout, stderr, code, timedOut, timeoutMs, events }) {
  const fromEvents = extractSummaryFromEvents(events || []);
  const base = (fromEvents || stdout || "").trim();
  if (base) {
    const lines = base.split(/\r?\n/).map((l) => l.trimEnd()).filter((l) => l.trim() !== "");
    const tail = lines.slice(-12).join("\n").trim();
    return tail.length > 1500 ? tail.slice(-1500) : tail;
  }
  if (timedOut) return `OpenCode timed out after ${timeoutMs}ms.`;
  if (stderr && stderr.trim()) {
    const err = stderr.trim();
    return err.length > 1500 ? err.slice(-1500) : err;
  }
  return `OpenCode exited with code ${code ?? "unknown"} and produced no output.`;
}
