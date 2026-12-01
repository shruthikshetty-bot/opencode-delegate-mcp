import fs from "node:fs/promises";
import path from "node:path";

export async function ensureDir(dirPath) {
  await fs.mkdir(dirPath, { recursive: true });
}

export async function pathExists(targetPath) {
  try {
    await fs.access(targetPath);
    return true;
  } catch {
    return false;
  }
}

export async function realpathSafe(targetPath) {
  try {
    return await fs.realpath(targetPath);
  } catch {
    return path.resolve(targetPath);
  }
}

export function assertSimpleFolderName(folderName) {
  if (typeof folderName !== "string" || folderName.trim() === "") {
    throw new Error("project_folder must be a non-empty string");
  }
  if (folderName === "." || folderName === "..") {
    throw new Error("project_folder must not be '.' or '..'");
  }
  if (path.isAbsolute(folderName) || folderName.includes("/") || folderName.includes("\\")) {
    throw new Error("project_folder must be a single folder name without path separators");
  }
}

function assertInsideRoot(rootReal, candidateReal, label) {
  const rel = path.relative(rootReal, candidateReal);
  if (rel === "" || rel.startsWith("..") || path.isAbsolute(rel)) {
    throw new Error(`${label} is outside the configured workspace root directory`);
  }
}

export async function resolveSafeProjectPath(rootDir, folderName, { mustExist = false } = {}) {
  assertSimpleFolderName(folderName);
  await fs.mkdir(rootDir, { recursive: true });
  const rootReal = await fs.realpath(rootDir);
  const resolved = path.resolve(rootReal, folderName);
  assertInsideRoot(rootReal, resolved, "Resolved path");

  if (await pathExists(resolved)) {
    const lstat = await fs.lstat(resolved);
    if (lstat.isSymbolicLink()) {
      const linkReal = await fs.realpath(resolved);
      assertInsideRoot(rootReal, linkReal, "Symlink target");
      const linkStat = await fs.stat(resolved);
      if (!linkStat.isDirectory()) {
        throw new Error(`Not a directory: ${folderName}`);
      }
    } else if (!lstat.isDirectory()) {
      throw new Error(`Not a directory: ${folderName}`);
    }
  } else if (mustExist) {
    throw new Error(`Project folder does not exist: ${folderName}`);
  }

  let probe = resolved;
  while (!(await pathExists(probe))) {
    const parent = path.dirname(probe);
    if (parent === probe) break;
    probe = parent;
  }
  const probeReal = await fs.realpath(probe);
  if (probe !== rootReal || probeReal !== rootReal) {
    assertInsideRoot(rootReal, probeReal, "Resolved path");
  }

  return { rootReal, projectPath: resolved, projectRealPath: probeReal };
}

export async function listProjectFiles(dirPath, ignoredEntries) {
  const entries = await fs.readdir(dirPath, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    if (ignoredEntries.has(entry.name)) continue;
    files.push(`${entry.name}${entry.isDirectory() ? "/" : ""}`);
  }
  files.sort((a, b) => a.localeCompare(b));
  return files;
}
