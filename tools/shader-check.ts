import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { parseArgs } from "node:util";
import type { Reflection } from "@vgpu/wgsl/runtime";
import { WAVE } from "../src/components/lighting/desk-liquid.ts";
import {
  FIELD_FORMAT,
  LIQUID_GROUP,
  STEP_BYTES,
} from "../src/components/lighting/desk-liquid-pass.ts";
import {
  HEADER_FLOATS,
  TOTAL_FLOATS,
} from "../src/components/lighting/desk-shadow-plane-entrance.ts";
import {
  FRAME,
  FRAME_FLOATS,
} from "../src/components/moss-world/moss-shaders.ts";
import { compileEntry, lighting, moss, receiverLayout } from "./shaders.ts";

const { values } = parseArgs({ options: { gpu: { type: "boolean" } } });
const stage = /@(fragment|vertex|compute)\b/u;
const floatBytes = Float32Array.BYTES_PER_ELEMENT;

function checkLayout(file: string, reflection: Reflection) {
  const { bindings, entryPoints } = reflection;
  const [first] = bindings;
  const layout = first?.layout;
  const offsets = Object.fromEntries(
    (layout?.members ?? []).map(({ name, offset }) => [
      name,
      offset / floatBytes,
    ])
  );
  if (file === "desk-liquid.wgsl") {
    assert.deepEqual(entryPoints[0].workgroupSize, [
      LIQUID_GROUP,
      LIQUID_GROUP,
      1,
    ]);
    assert.equal(layout?.size, STEP_BYTES);
    assert.deepEqual(
      bindings.map((b) => [b.group, b.binding, b.name]),
      [
        [0, 0, "stepInfo"],
        [0, 1, "path"],
        [0, 2, "previous"],
        [0, 3, "surface"],
      ]
    );
    const output = bindings[3].bindingLayout;
    assert(output?.kind === "storageTexture");
    assert.equal(output.storageTexture.format, FIELD_FORMAT);
  }
  if (file === "desk-shadow-shader.wgsl") {
    assert.equal(layout?.size, TOTAL_FLOATS * floatBytes);
    assert.equal(offsets.casters, HEADER_FLOATS);
    assert.deepEqual(
      [WAVE.width, WAVE.height, WAVE.progress, WAVE.direction],
      [0, 1, 2, 3].map((i) => offsets.wave + i)
    );
  }
  if (first?.name === "frame") {
    assert.equal(layout?.size, FRAME_FLOATS * floatBytes);
    assert.deepEqual(offsets, FRAME);
  }
}

function contract({ bindings, entryPoints, overrides }: Reflection) {
  return {
    bindings: bindings.map(({ group, binding, name, bindingLayout }) => ({
      group,
      binding,
      name,
      bindingLayout,
    })),
    entryPoints: entryPoints.map(({ stage: kind, name, workgroupSize }) => ({
      kind,
      name,
      workgroupSize,
    })),
    overrides: overrides.map(({ name, id }) => ({ name, id })),
  };
}

async function check(entry: string) {
  const file = basename(entry);
  const deps = new Set<string>();
  const dev = await compileEntry(entry, false, undefined, values.gpu);
  const prod = await compileEntry(
    entry,
    true,
    (path) => deps.add(basename(path)),
    values.gpu
  );
  assert.deepEqual(contract(prod.reflection), contract(dev.reflection), file);
  checkLayout(file, prod.reflection);
  if (deps.has("receiver-shadows.wgsl")) {
    assert.deepEqual(
      receiverLayout(prod.reflection),
      receiverLayout(dev.reflection),
      file
    );
  }
  const { bindings, entryPoints } = prod.reflection;
  assert(entryPoints.length, `No entry point in ${file}`);
  const size = Buffer.byteLength(prod.wgsl);
  deps.delete(file);
  return {
    bytes: size,
    entries: entryPoints.length,
    summary: `${file}: ${size} B, ${bindings.length} bindings, ${entryPoints.map((e) => e.name).join(", ")}  ${[...deps].join(" ")}`,
  };
}
const modules = [lighting, moss].flatMap((directory) =>
  readdirSync(directory)
    .sort()
    .map((file) => join(directory, file))
    .filter(
      (file) => file.endsWith(".wgsl") && stage.test(readFileSync(file, "utf8"))
    )
);
assert(modules.length > 0, "No WGSL modules found");
let bytes = 0;
let entries = 0;
for (const result of await Promise.all(modules.map(check))) {
  bytes += result.bytes;
  entries += result.entries;
  console.log(result.summary);
}
console.log(
  `${modules.length} modules, ${entries} entry points, ${bytes} production WGSL bytes. ${values.gpu ? "GPU validated" : "Static checks only"}.`
);
