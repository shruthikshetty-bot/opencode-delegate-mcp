import fs from "node:fs/promises";
import path from "node:path";
import { spawnProcess, parseJsonEvents } from "./runner.js";
import { ensureDir, pathExists } from "./paths.js";

const writeQueues = new Map();

function withWriteLock(storePath, task) {
  const current = writeQueues.get(storePath) || Promise.resolve();
  const next = current.catch(() => {}).then(task);
  writeQueues.set(storePath, next);
  next.finally(() => {
    if (writeQueues.get(storePath) === next) writeQueues.delete(storePath);
  }).catch(() => {});
  return next;
}

export async function loadSessionStore(storePath) {
  if (!(await pathExists(storePath))) return { version: 1, projects: {} };
  try {
    const raw = await fs.readFile(storePath, "utf8");
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || typeof parsed.projects !== "object") {
      return { version: 1, projects: {} };
    }
    return { version: 1, projects: parsed.projects };
  } catch {
    return { version: 1, projects: {} };
  }
}

export async function saveSessionStore(storePath, store) {
  await ensureDir(path.dirname(storePath));
  const suffix = `${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2)}`;
  const tmp = `${storePath}.${suffix}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(store, null, 2), "utf8");
  await fs.rename(tmp, storePath);
}

export async function getProjectSessionId(storePath, projectFolder) {
  const store = await loadSessionStore(storePath);
  const id = store.projects?.[projectFolder]?.sessionId;
  return typeof id === "string" && id.trim() ? id : null;
}

export async function setProjectSessionId(storePath, projectFolder, sessionId) {
  if (!sessionId || typeof sessionId !== "string") return;
  return withWriteLock(storePath, async () => {
    const store = await loadSessionStore(storePath);
    store.projects = store.projects && typeof store.projects === "object" ? store.projects : {};
    store.projects[projectFolder] = {
      ...(store.projects[projectFolder] || {}),
      sessionId,
      updatedAt: new Date().toISOString(),
    };
    await saveSessionStore(storePath, store);
  });
}

function normalizeSession(raw) {
  if (!raw || typeof raw !== "object") return null;
  const id = raw.id || raw.sessionID || raw.sessionId;
  if (!id || typeof id !== "string") return null;
  return {
    id,
    title: raw.title ?? raw.name ?? null,
    createdAt: raw.createdAt ?? raw.created_at ?? null,
    updatedAt: raw.updatedAt ?? raw.updated_at ?? null,
    directory: raw.directory ?? raw.cwd ?? null,
  };
}

export async function listOpencodeSessions({ cwd, timeoutMs = 30000, maxOutputBytes = 1024 * 1024 }) {
  const result = await spawnProcess("opencode", ["session", "list", "--format", "json"], {
    cwd,
    env: process.env,
    timeoutMs,
    maxOutputBytes,
  });
  if (result.code !== 0 || result.timedOut) {
    const errorPart = result.error
      ? `${result.error.message || String(result.error)}${result.error.code ? ` (${result.error.code})` : ""}`
      : "";
    const msg = [errorPart, (result.stderr || result.stdout || "").trim()].filter(Boolean).join(" - ") ||
      `opencode session list failed (code ${result.code}, timedOut ${result.timedOut})`;
    throw new Error(msg);
  }
  if (result.stdoutTruncated) {
    throw new Error("opencode session list output was truncated; increase OPENCODE_MAX_OUTPUT_BYTES");
  }

  let parsed;
  try {
    parsed = JSON.parse(result.stdout || "[]");
  } catch {
    const events = parseJsonEvents(result.stdout);
    parsed = events;
    if (events.length === 0 && (result.stdout || "").trim()) {
      throw new Error("Unable to parse opencode session list output");
    }
  }
  const items = Array.isArray(parsed) ? parsed : parsed?.sessions || parsed?.data || [];
  return items.map(normalizeSession).filter(Boolean);
}
