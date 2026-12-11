import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { PROJECT_EXTENSIONS } from "../project";
import type { DirectoryEntry, DirectoryListing } from "../types";

const HIDDEN_DIRECTORIES = new Set(["node_modules", "bin", "obj", "$RECYCLE.BIN", "System Volume Information"]);

/** Lists sub-directories and .sln/.slnx/.csproj files of a local directory. */
export async function listDirectory(requested?: string | null): Promise<DirectoryListing> {
  let directory = requested?.trim() ? path.resolve(requested.trim()) : os.homedir();
  const stat = await fs.stat(directory).catch(() => null);
  if (stat?.isFile()) directory = path.dirname(directory);
  else if (!stat) throw new Error(`The directory '${directory}' does not exist.`);

  const dirents = await fs.readdir(directory, { withFileTypes: true });
  const entries: DirectoryEntry[] = [];
  for (const dirent of dirents) {
    if (dirent.name.startsWith(".")) continue;
    const full = path.join(directory, dirent.name);
    if (dirent.isDirectory()) {
      if (!HIDDEN_DIRECTORIES.has(dirent.name)) entries.push({ name: dirent.name, path: full, type: "directory" });
    } else if (dirent.isFile() && PROJECT_EXTENSIONS.includes(path.extname(dirent.name).toLowerCase())) {
      entries.push({ name: dirent.name, path: full, type: "project" });
    }
  }
  entries.sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name) : a.type === "project" ? -1 : 1));

  const parent = path.dirname(directory);
  return { path: directory, parent: parent === directory ? null : parent, entries, roots: await roots() };
}

async function roots(): Promise<string[]> {
  if (process.platform !== "win32") return ["/", os.homedir()];
  const drives: string[] = [];
  for (const letter of "CDEFGHIJKLMNOPQRSTUVWXYZ") {
    const drive = `${letter}:\\`;
    if (await fs.stat(drive).then(() => true, () => false)) drives.push(drive);
  }
  return [os.homedir(), ...drives];
}
