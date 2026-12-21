import { lstatSync } from "node:fs";
import path from "node:path";

/** Inspect existing components at and below the optional boundary. No writes. */
export function preflightPath(filePath: string, kind: "file" | "directory", boundary?: string): void {
  const absolute = path.resolve(filePath);
  const root = boundary === undefined ? path.parse(absolute).root : path.resolve(boundary);
  const relative = path.relative(root, absolute);
  if (relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
    throw new Error(`Unsafe path: outside preflight boundary ${root}: ${absolute}`);
  }
  const segments = relative.split(path.sep).filter(Boolean);
  // The boundary itself is protected; only its ancestors are caller-trusted.
  if (boundary !== undefined) segments.unshift("");
  let current = root;
  for (let i = 0; i < segments.length; i++) {
    current = path.join(current, segments[i]);
    const stat = lstatSync(current, { throwIfNoEntry: false });
    if (!stat) continue;
    if (stat.isSymbolicLink()) throw new Error(`Unsafe symbolic link: ${current}`);
    const directory = i < segments.length - 1 || kind === "directory";
    if (directory ? !stat.isDirectory() : !stat.isFile()) {
      throw new Error(`Unsafe path: expected ${directory ? "directory" : "regular file"}: ${current}`);
    }
  }
}

export function safeRelativePath(rel: string): void {
  if (!rel || rel.includes("\\") || rel.includes("\0") || path.isAbsolute(rel) ||
      rel.split("/").some((part) => !part || part === "." || part === "..") ||
      /^[A-Za-z]:/.test(rel) || rel.split("/")[0] === "local") {
    throw new Error(`Unsafe relative path (local is excluded): ${rel}`);
  }
}
