import { readFile } from "node:fs/promises";
import { basename, join } from "node:path";
import {
  captureShaderGraph,
  type Reflection,
  resolveShader,
} from "@vgpu/wgsl/runtime";
import type { Plugin } from "vite";
import {
  OUTLINE_SLICES,
  RECEIVER_HEADER_FLOATS,
  RECEIVER_PROXIES_FLOATS,
  SHADOW_PAIRS,
} from "../src/components/lighting/desk-proxies-types.ts";
import {
  CLOUD_DETAIL_SIZE,
  CLOUD_VOL_SIZE,
  WAKE_GRID_H,
  WAKE_GRID_W,
} from "../src/components/moss-world/moss-shaders.ts";
import { MOSS_LIGHT_GRID_CEILING } from "../src/lib/moss-cloud-quality.ts";
import {
  getMossEyeZ,
  MOSS_CLOUD_SEAL,
  MOSS_CLOUD_TOP_Z,
  MOSS_EXTRA_DEPTH,
  MOSS_FLIGHT_EYE_DISTANCE,
  MOSS_IPAD_ALTITUDE,
  MOSS_WORLD_SPAN_RATE,
} from "../src/lib/moss-flight.ts";

const components = join(import.meta.dirname, "../src/components");
export const lighting = join(components, "lighting");
export const moss = join(components, "moss-world/shaders");
const receiver = join(lighting, "receiver-shadows.wgsl");
const marker = "// @receiver-shadows";
const math = join(moss, "common-math.wgsl");
const gridHeight = getMossEyeZ(MOSS_LIGHT_GRID_CEILING) + MOSS_EXTRA_DEPTH;
const literals = {
  CLOUD_DETAIL_SIZE: `${CLOUD_DETAIL_SIZE}u`,
  CLOUD_VOL_SIZE: `${CLOUD_VOL_SIZE}u`,
  MOSS_CLOUD_SEAL,
  MOSS_CLOUD_TOP_Z: MOSS_CLOUD_TOP_Z.toFixed(1),
  MOSS_EXTRA_DEPTH: MOSS_EXTRA_DEPTH.toFixed(1),
  MOSS_FLIGHT_EYE_DISTANCE: MOSS_FLIGHT_EYE_DISTANCE.toFixed(3),
  MOSS_GRID_HEIGHT: gridHeight.toFixed(3),
  MOSS_IPAD_ALTITUDE: MOSS_IPAD_ALTITUDE.toFixed(1),
  MOSS_LIGHT_GRID_CEILING,
  MOSS_WORLD_SPAN_RATE,
  WAKE_GRID_H: `${WAKE_GRID_H}u`,
  WAKE_GRID_W: `${WAKE_GRID_W}u`,
};

export async function compileEntry(
  entry: string,
  minify: boolean,
  watch?: (path: string) => void,
  validate = false
) {
  const graph = await captureShaderGraph({
    rootDir: components,
    entries: { main: entry },
    onDependency: watch,
  });
  const modules: Record<string, string> = {};
  for (const { physicalPath, module } of graph.inputs) {
    modules[physicalPath] = graph.modules[module].source;
  }
  let source = modules[entry];
  // Each receiver supplies its own outlinePair accessor into its uniform.
  // Keep it in the same module: WGSL imports cannot depend on their caller.
  if (source.includes(marker)) {
    watch?.(receiver);
    const shadows = (await readFile(receiver, "utf8")).replace(
      "SHADOW_PAIRS",
      String(SHADOW_PAIRS)
    );
    source = source.replace(
      marker,
      () => `
const SHADOW_SLICES = ${OUTLINE_SLICES}u;
${shadows}`
    );
  }
  if (source.includes("// @common-math")) {
    // The math helpers read the entry's frame binding.
    watch?.(math);
    const helpers = await readFile(math, "utf8");
    source = source.replace("// @common-math", () => helpers);
  }
  if (entry.startsWith(moss)) {
    for (const [key, value] of Object.entries(literals)) {
      source = source.replaceAll(key, String(value));
    }
  }
  modules[entry] = source;
  const shader = await resolveShader({
    entry,
    minify,
    modules,
    rootDir: components,
    validate,
  });
  return {
    ...shader,
    wgsl: `// ${basename(entry)}\n${shader.wgsl}`,
  };
}

export async function loadShader(name: string, minify = false) {
  return (await compileEntry(join(lighting, `${name}.wgsl`), minify)).wgsl;
}

// Emit just the scalar offsets used by the CPU packers, never the reflection graph.
export function receiverLayout({ bindings }: Reflection) {
  const layout = bindings.find((b) => b.group === 0 && b.binding === 0)?.layout;
  const member = (name: string) =>
    layout?.members?.find((m) => m.name === name);
  const rig = member("rig");
  const casters = member("casters");
  const outlines = member("outlines");
  const stride = Float32Array.BYTES_PER_ELEMENT;
  if (
    !(layout?.size && rig?.size && casters && outlines?.size) ||
    rig.offset + rig.size !== casters.offset ||
    casters.size !== RECEIVER_HEADER_FLOATS * stride ||
    casters.offset + casters.size !== outlines.offset ||
    casters.size + outlines.size !== RECEIVER_PROXIES_FLOATS * stride
  ) {
    throw new Error("Receiver uniform does not match packReceiverProxies");
  }
  return {
    RIG_OFFSET: rig.offset / stride,
    CASTERS_OFFSET: casters.offset / stride,
    UNIFORM_FLOATS: layout.size / stride,
  };
}

export function shaderPlugin(): Plugin {
  let minify = false;
  return {
    name: "portfolio-wgsl",
    enforce: "pre",
    configResolved(config) {
      minify = config.isProduction;
    },
    async load(id) {
      const isReceiver = id.endsWith(".wgsl?receiver");
      if (!(isReceiver || id.endsWith(".wgsl?shader"))) {
        return null;
      }
      const { wgsl, reflection } = await compileEntry(
        id.split("?")[0],
        minify,
        (path) => this.addWatchFile(path)
      );
      const exports = isReceiver
        ? Object.entries(receiverLayout(reflection))
            .map(([name, value]) => `export const ${name}=${value};`)
            .join("\n")
        : "";
      return `${exports}\nexport default ${JSON.stringify(wgsl)};`;
    },
  };
}
