import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";

/**
 * Checks the Blender bakes' manifests (`<asset>.bake.json`, written by
 * `tools/blender/bake_common.py`) against their pictures and the app: the
 * picture is the one baked (hash and size), its bake still exists, and every
 * constant the app repeats still has the bake's value.
 */

export interface SharedConstant {
  file: string;
  name: string;
  value: number;
}

export interface BakeManifest {
  asset: string;
  bake: string;
  height: number;
  sha256: string;
  shared: Record<string, SharedConstant>;
  version: number;
  width: number;
}

const PNG_SIGNATURE = "89504e470d0a1a0a";
/** WebP keeps sizes in 14-bit fields. */
const FIELD_14 = 16_384;
const BYTE = 256;

/** Width and height from a PNG or WebP header. */
export const readImageSize = (bytes: Uint8Array) => {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const text = (start: number, end: number) =>
    String.fromCharCode(...bytes.subarray(start, end));
  if (Buffer.from(bytes.subarray(0, 8)).toString("hex") === PNG_SIGNATURE) {
    return { height: view.getUint32(20), width: view.getUint32(16) };
  }
  if (text(0, 4) !== "RIFF" || text(8, 12) !== "WEBP") {
    throw new Error("neither PNG nor WebP");
  }
  const kind = text(12, 16);
  const u24 = (at: number) =>
    (bytes[at] ?? 0) +
    (bytes[at + 1] ?? 0) * BYTE +
    (bytes[at + 2] ?? 0) * BYTE * BYTE;
  if (kind === "VP8X") {
    return { height: 1 + u24(27), width: 1 + u24(24) };
  }
  if (kind === "VP8L") {
    const bits = view.getUint32(21, true);
    return {
      height: 1 + (Math.floor(bits / FIELD_14) % FIELD_14),
      width: 1 + (bits % FIELD_14),
    };
  }
  if (kind === "VP8 ") {
    return {
      height: view.getUint16(28, true) % FIELD_14,
      width: view.getUint16(26, true) % FIELD_14,
    };
  }
  throw new Error(`unknown WebP chunk ${kind}`);
};

const escapeRegExp = (text: string) =>
  text.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");

/** A numeric constant's value in source: `NAME = 1.5` or `NAME: 1.5`. */
export const readConstant = (source: string, name: string) => {
  const match = source.match(
    new RegExp(
      `\\b${escapeRegExp(name)}\\s*[=:]\\s*(-?[\\d_.]+(?:e-?\\d+)?)`,
      "u"
    )
  );
  return match?.[1] ? Number(match[1].replaceAll("_", "")) : undefined;
};

export const findManifests = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      return findManifests(path);
    }
    return entry.name.endsWith(".bake.json") ? [path] : [];
  });

const TOLERANCE = 1e-9;

/** Every way a manifest disagrees with its picture or the app. */
export const checkManifest = (root: string, path: string) => {
  const problems: string[] = [];
  const at = relative(root, path);
  const manifest = JSON.parse(readFileSync(path, "utf8")) as BakeManifest;
  const asset = join(dirname(path), manifest.asset);
  if (!existsSync(asset)) {
    return [`${at}: ${manifest.asset} is missing`];
  }
  const bytes = readFileSync(asset);
  const sha = createHash("sha256").update(bytes).digest("hex");
  if (sha !== manifest.sha256) {
    problems.push(
      `${at}: ${manifest.asset} is not the picture baked (rebake it, or rerun python3 tools/blender/bake_manifests.py)`
    );
  }
  const size = readImageSize(bytes);
  if (size.width !== manifest.width || size.height !== manifest.height) {
    problems.push(
      `${at}: ${size.width} x ${size.height}, manifest says ${manifest.width} x ${manifest.height}`
    );
  }
  if (!existsSync(join(root, manifest.bake))) {
    problems.push(`${at}: its bake ${manifest.bake} is gone`);
  }
  for (const [key, shared] of Object.entries(manifest.shared)) {
    const file = join(root, shared.file);
    const value = existsSync(file)
      ? readConstant(readFileSync(file, "utf8"), shared.name)
      : undefined;
    if (value === undefined) {
      problems.push(`${at}: ${shared.name} not found in ${shared.file}`);
    } else if (Math.abs(value - shared.value) > TOLERANCE) {
      problems.push(
        `${at}: ${key} was baked with ${shared.value}, ${shared.file} has ${shared.name} = ${value}`
      );
    }
  }
  return problems;
};

export const checkBakes = (root: string) =>
  findManifests(join(root, "src", "assets")).flatMap((path) =>
    checkManifest(root, path)
  );
