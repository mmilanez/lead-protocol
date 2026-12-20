// Lists the entry paths of a gzipped tarball (such as `npm pack` output)
// using only Node built-ins. The package smoke runs on Linux, macOS and
// Windows runners whose system `tar` differs (GNU tar from Git for Windows
// reads `C:\...` as a remote host), so it must not depend on one.
//
// Handles ustar names split into prefix + name, PAX `path` records and GNU
// long names; anything else falls back to the header name.
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";

const BLOCK = 512;

function field(buffer, offset, length) {
  const raw = buffer.subarray(offset, offset + length);
  const end = raw.indexOf(0);
  return raw.subarray(0, end === -1 ? length : end).toString("utf8");
}

function paxPath(data) {
  let path;
  let offset = 0;
  while (offset < data.length) {
    const space = data.indexOf(0x20, offset);
    if (space === -1) break;
    const length = Number.parseInt(data.subarray(offset, space).toString("utf8"), 10);
    if (!Number.isInteger(length) || length <= 0) break;
    const record = data.subarray(space + 1, offset + length - 1).toString("utf8");
    const equals = record.indexOf("=");
    if (record.slice(0, equals) === "path") path = record.slice(equals + 1);
    offset += length;
  }
  return path;
}

export function listTarballEntries(tgzPath) {
  const archive = gunzipSync(readFileSync(tgzPath));
  const entries = [];
  let pendingPath;
  for (let offset = 0; offset + BLOCK <= archive.length;) {
    const header = archive.subarray(offset, offset + BLOCK);
    if (header.every((byte) => byte === 0)) break;
    const size = Number.parseInt(field(header, 124, 12).trim() || "0", 8);
    const type = String.fromCharCode(header[156] || 0x30);
    const data = archive.subarray(offset + BLOCK, offset + BLOCK + size);
    offset += BLOCK + Math.ceil(size / BLOCK) * BLOCK;
    if (type === "x") {
      pendingPath = paxPath(data) ?? pendingPath;
      continue;
    }
    if (type === "L") {
      pendingPath = field(data, 0, data.length);
      continue;
    }
    if (type === "g") continue;
    const prefix = field(header, 257, 6).startsWith("ustar") ? field(header, 345, 155) : "";
    const name = field(header, 0, 100);
    entries.push(pendingPath ?? (prefix ? `${prefix}/${name}` : name));
    pendingPath = undefined;
  }
  return entries;
}
