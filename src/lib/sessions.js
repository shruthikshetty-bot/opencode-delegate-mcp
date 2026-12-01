import fs from "node:fs/promises";
import path from "node:path";
import { spawnProcess, parseJsonEvents } from "./runner.js";
import { ensureDir, pathExists } from "./paths.js";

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
  const tmp = `${storePath}.tmp`;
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
  const store = await loadSessionStore(storePath);
  store.projects = store.projects && typeof store.projects === "object" ? store.projects : {};
  store.projects[projectFolder] = {
    ...(store.projects[projectFolder] || {}),
    sessionId,
    updatedAt: new Date().toISOString(),
  };
  await saveSessionStore(storePath, store);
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

export async function listOpencodeSessions({ cwd, timeoutMs = 30000, maxOutputBytes = 64 * 1024 }) {
  const result = await spawnProcess("opencode", ["session", "list", "--format", "json"], {
    cwd,
    env: process.env,
    timeoutMs,
    maxOutputBytes,
  });
  if (result.code !== 0) {
    const msg = (result.stderr || result.stdout || "").trim() || `opencode session list failed (${result.code})`;
    throw new Error(msg);
  }
  let parsed;
  try {
    parsed = JSON.parse(result.stdout || "[]");
  } catch {
    // Some CLI versions may emit NDJSON-ish; try event parsing fallback
    const events = parseJsonEvents(result.stdout);
    parsed = events;
  }
  const items = Array.isArray(parsed) ? parsed : parsed?.sessions || parsed?.data || [];
  return items.map(normalizeSession).filter(Boolean);
}
