import os from "node:os";
import path from "node:path";

export function parsePositiveInt(value, fallback, name) {
  if (value === undefined || value === null || value === "") return fallback;
  const n = Number(value);
  if (!Number.isFinite(n) || !Number.isInteger(n) || n <= 0) {
    throw new Error(`${name} must be a positive integer`);
  }
  return n;
}

const ROOT_DIR = path.resolve(
  process.env.OPENCODE_ROOT_DIR || path.join(os.homedir(), "code")
);

const DELEGATE_TIMEOUT_MS = parsePositiveInt(
  process.env.OPENCODE_DELEGATE_TIMEOUT_MS,
  10 * 60 * 1000,
  "OPENCODE_DELEGATE_TIMEOUT_MS"
);

const MAX_OUTPUT_BYTES = parsePositiveInt(
  process.env.OPENCODE_MAX_OUTPUT_BYTES,
  256 * 1024,
  "OPENCODE_MAX_OUTPUT_BYTES"
);

const SESSION_STORE_PATH = path.resolve(
  process.env.OPENCODE_DELEGATE_SESSION_STORE ||
    path.join(os.homedir(), ".local", "state", "opencode-delegate-mcp", "sessions.json")
);

export const config = {
  rootDir: ROOT_DIR,
  delegateTimeoutMs: DELEGATE_TIMEOUT_MS,
  maxOutputBytes: MAX_OUTPUT_BYTES,
  sessionStorePath: SESSION_STORE_PATH,
  ignoredEntries: new Set(["node_modules", ".git"]),
};
