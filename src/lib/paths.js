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

export async function resolveSafeProjectPath(rootDir, folderName, { mustExist = false } = {}) {
  assertSimpleFolderName(folderName);
  await fs.mkdir(rootDir, { recursive: true });
  const rootReal = await fs.realpath(rootDir);
  const resolved = path.resolve(rootReal, folderName);
  const rel = path.relative(rootReal, resolved);
  if (rel === "" || rel.startsWith("..") || path.isAbsolute(rel)) {
    throw new Error("Resolved path is outside ROOT_DIR");
  }

  if (mustExist) {
    if (!(await pathExists(resolved))) {
      throw new Error(`Project folder does not exist: ${folderName}`);
    }
    const stat = await fs.lstat(resolved);
    if (stat.isSymbolicLink()) {
      const linkReal = await fs.realpath(resolved);
      const linkRel = path.relative(rootReal, linkReal);
      if (linkRel.startsWith("..") || path.isAbsolute(linkRel)) {
        throw new Error("Resolved path escapes ROOT_DIR via symlink");
      }
      const linkStat = await fs.stat(resolved);
      if (!linkStat.isDirectory()) throw new Error(`Not a directory: ${folderName}`);
    } else if (!stat.isDirectory()) {
      throw new Error(`Not a directory: ${folderName}`);
    }
  }

  // For existing path, verify realpath; for non-existing, verify nearest existing ancestor.
  let probe = resolved;
  while (!(await pathExists(probe))) {
    const parent = path.dirname(probe);
    if (parent === probe) break;
    probe = parent;
  }
  const probeReal = await fs.realpath(probe);
  const probeRel = path.relative(rootReal, probeReal);
  if (probeRel.startsWith("..") || path.isAbsolute(probeRel)) {
    throw new Error("Resolved path escapes ROOT_DIR via symlink");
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
