// @vitest-environment node
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  checkBakes,
  checkManifest,
  findManifests,
  readConstant,
  readImageSize,
} from "./check-bakes.ts";

const root = fileURLToPath(new URL("..", import.meta.url));

describe("bake manifests", () => {
  it("match their pictures and the app's constants", () => {
    expect(findManifests(join(root, "src", "assets")).length).toBeGreaterThan(
      10
    );
    expect(checkBakes(root)).toEqual([]);
  });

  it("reads constants from TypeScript, WGSL and object literals", () => {
    expect(readConstant("export const FOLD_CELL = 1.5;", "FOLD_CELL")).toBe(
      1.5
    );
    expect(
      readConstant("const CURL_MAP_MARGIN = 0.18;", "CURL_MAP_MARGIN")
    ).toBe(0.18);
    expect(readConstant("{ GAP: 10_000 }", "GAP")).toBe(10_000);
    expect(readConstant("const OTHER = 1;", "MISSING")).toBeUndefined();
  });

  it("reads a PNG's size from its header", () => {
    const png = readFileSync(join(root, "src/assets/swag/bag-wrinkles.png"));
    expect(readImageSize(png)).toEqual({ height: 161, width: 121 });
  });

  it("reports a picture changed by hand and a constant that drifted", () => {
    const dir = mkdtempSync(join(tmpdir(), "bakes-"));
    mkdirSync(join(dir, "tools"));
    writeFileSync(join(dir, "tools", "bake.py"), "");
    writeFileSync(join(dir, "config.ts"), "export const CELL = 2;");
    const png = readFileSync(join(root, "src/assets/swag/bag-wrinkles.png"));
    writeFileSync(join(dir, "map.png"), png);
    const manifest = join(dir, "map.png.bake.json");
    writeFileSync(
      manifest,
      JSON.stringify({
        asset: "map.png",
        bake: "tools/bake.py",
        height: 161,
        sha256: "0".repeat(64),
        shared: { cell: { file: "config.ts", name: "CELL", value: 1.5 } },
        version: 1,
        width: 121,
      })
    );
    const problems = checkManifest(dir, manifest);
    expect(problems).toHaveLength(2);
    expect(problems[0]).toContain("not the picture baked");
    expect(problems[1]).toContain("baked with 1.5");
  });
});
