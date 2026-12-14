"""
Bakes the desk's laminate: a tileable normal and roughness map.

A matte white laminate takes its surface from the steel plate it is pressed
against while the resin cures. Three scales are modelled, each a 4D noise on
a Clifford torus (cos u, sin u, cos v, sin v) so the tile repeats with no seam:

- flatness: a board is never quite flat, a slow swell a few hundred px across
- plate: the press plate's fine "suede" grain, a few px across

Each is scaled to an RMS slope (what light responds to), not a height.
- stipple: grain finer than a desk px. It cannot be drawn as a normal at the
  desk's scale, so, as in a microfacet model, its slope variance becomes
  roughness: where the plate's stipple is stronger, the desk is rougher.

The heights are rendered as emission by Cycles through a straight-down
orthographic camera (one sample per texel, no filter), the slopes and the
roughness worked out here, and written to one lossless WebP:

  R, G  slope x, y:  (v - 128) / 127 * MAX_SLOPE   (desk px per desk px)
  B     roughness:   v / 255                       (GGX alpha's root)

  blender -b --factory-startup --python tools/blender/desk-laminate-bake.py \\
    -- [--out src/assets/desk/desk-laminate.webp]
"""

import math
import os
import sys

import bpy
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bake_common  # noqa: E402

OUT = bake_common.opt("--out", bake_common.repo_path("src", "assets", "desk", "desk-laminate.webp"))
TMP_DIR = bake_common.opt("--tmp", "/tmp/desk-laminate-bake")

TILE = 512  # texels, one per desk px
STIPPLE_OVERSAMPLE = 4  # the stipple is rendered finer, then pooled

# (features across the tile, RMS slope, noise detail). The slopes are what
# light sees: 0.012 tilts the light on a patch ~2% under a lamp 30 degrees up,
# more as it drops toward the desk, all but nothing overhead.
FLATNESS = (3.0, 0.003, 2.0)
PLATE = (90.0, 0.012, 3.0)
STIPPLE = (700.0, 1.0, 1.0)

ROUGHNESS_BASE = 0.62  # the laminate's matte finish
ROUGHNESS_SPREAD = 0.035  # one standard deviation of the stipple's pooled RMS
MAX_SLOPE = 0.08  # encoding range; checked against the baked slopes


def configure(scene, res):
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 1
    scene.cycles.use_adaptive_sampling = False
    scene.cycles.use_denoising = False
    scene.cycles.filter_width = 0.01
    scene.render.resolution_x = res
    scene.render.resolution_y = res
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "OPEN_EXR"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.image_settings.color_depth = "32"
    scene.view_settings.view_transform = "Raw"


def torus_noise(nodes, links, uv, features, detail, seed):
    """A noise that repeats on the unit square, `features` across it."""
    sep = nodes.new("ShaderNodeSeparateXYZ")
    links.new(uv.outputs["UV"], sep.inputs[0])
    angles = []
    for axis in ("X", "Y"):
        turn = nodes.new("ShaderNodeMath")
        turn.operation = "MULTIPLY"
        turn.inputs[1].default_value = 2.0 * math.pi
        links.new(sep.outputs[axis], turn.inputs[0])
        cos = nodes.new("ShaderNodeMath")
        cos.operation = "COSINE"
        sin = nodes.new("ShaderNodeMath")
        sin.operation = "SINE"
        links.new(turn.outputs[0], cos.inputs[0])
        links.new(turn.outputs[0], sin.inputs[0])
        angles.append((cos, sin))
    vec = nodes.new("ShaderNodeCombineXYZ")
    links.new(angles[0][0].outputs[0], vec.inputs["X"])
    links.new(angles[0][1].outputs[0], vec.inputs["Y"])
    links.new(angles[1][0].outputs[0], vec.inputs["Z"])
    # A seed offsets the torus inside the noise's 4D field.
    shift = nodes.new("ShaderNodeVectorMath")
    shift.operation = "ADD"
    shift.inputs[1].default_value = (seed * 7.31, seed * 3.17, seed * 5.53)
    links.new(vec.outputs[0], shift.inputs[0])
    w = nodes.new("ShaderNodeMath")
    w.operation = "ADD"
    w.inputs[1].default_value = seed * 11.7
    links.new(angles[1][1].outputs[0], w.inputs[0])
    noise = nodes.new("ShaderNodeTexNoise")
    noise.noise_dimensions = "4D"
    # One noise feature per unit; the torus's circumference is 2 pi.
    noise.inputs["Scale"].default_value = features / (2.0 * math.pi)
    noise.inputs["Detail"].default_value = detail
    noise.inputs["Roughness"].default_value = 0.5
    links.new(shift.outputs[0], noise.inputs["Vector"])
    links.new(w.outputs[0], noise.inputs["W"])
    return noise.outputs["Fac"]


def render_layer(scene, plane, name, features, detail, seed, res):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    nodes, links = material.node_tree.nodes, material.node_tree.links
    nodes.clear()
    out = nodes.new("ShaderNodeOutputMaterial")
    emit = nodes.new("ShaderNodeEmission")
    uv = nodes.new("ShaderNodeTexCoord")
    fac = torus_noise(nodes, links, uv, features, detail, seed)
    links.new(fac, emit.inputs["Strength"])
    emit.inputs["Color"].default_value = (1.0, 1.0, 1.0, 1.0)
    links.new(emit.outputs[0], out.inputs["Surface"])
    plane.data.materials.clear()
    plane.data.materials.append(material)
    configure(scene, res)
    path = os.path.join(TMP_DIR, f"{name}.exr")
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    image = bpy.data.images.load(path)
    image.colorspace_settings.name = "Non-Color"
    pixels = np.array(image.pixels[:], np.float32).reshape(res, res, 4)[::-1, :, 0].copy()
    bpy.data.images.remove(image)
    # Noise centres on 0.5; spread it to about +-1.
    return (pixels - pixels.mean()) / max(pixels.std(), 1e-6)


def slopes(height, texel):
    """Periodic central differences: the tile wraps."""
    sx = (np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)) / (2.0 * texel)
    sy = (np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)) / (2.0 * texel)
    return sx, sy


def main():
    os.makedirs(TMP_DIR, exist_ok=True)
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene

    bpy.ops.mesh.primitive_plane_add(size=1.0)
    plane = bpy.context.object
    bpy.ops.object.camera_add(location=(0.0, 0.0, 2.0))
    cam = bpy.context.object
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = 1.0
    scene.camera = cam

    flat = render_layer(scene, plane, "flatness", FLATNESS[0], FLATNESS[2], 1, TILE)
    plate = render_layer(scene, plane, "plate", PLATE[0], PLATE[2], 2, TILE)
    fine_res = TILE * STIPPLE_OVERSAMPLE
    stipple = render_layer(scene, plane, "stipple", STIPPLE[0], STIPPLE[2], 3, fine_res)

    def rms_slope(layer):
        lx, ly = slopes(layer, 1.0)
        return float(np.sqrt((lx * lx + ly * ly).mean()))

    height = flat * (FLATNESS[1] / rms_slope(flat)) + plate * (PLATE[1] / rms_slope(plate))
    sx, sy = slopes(height, 1.0)
    # The stipple's slopes, pooled to one texel: their RMS is the roughness
    # a desk px cannot resolve.
    fx, fy = slopes(stipple * STIPPLE[1], 1.0 / STIPPLE_OVERSAMPLE)
    energy = (fx * fx + fy * fy).reshape(TILE, STIPPLE_OVERSAMPLE, TILE, STIPPLE_OVERSAMPLE).mean(axis=(1, 3))
    rms = np.sqrt(energy)
    roughness = np.clip(ROUGHNESS_BASE + (rms - rms.mean()) / rms.std() * ROUGHNESS_SPREAD, 0.0, 1.0)

    peak = float(max(np.abs(sx).max(), np.abs(sy).max()))
    rms_all = float(np.sqrt((sx * sx + sy * sy).mean()))
    print(f"slope rms {rms_all:.4f} peak {peak:.4f} (range {MAX_SLOPE}), roughness {roughness.min():.3f}..{roughness.max():.3f}")
    if peak > MAX_SLOPE:
        raise SystemExit(f"slopes reach {peak:.4f}, past MAX_SLOPE {MAX_SLOPE}: raise it here and in the shader")

    rgba = np.empty((TILE, TILE, 4), np.uint8)
    rgba[..., 0] = np.round(128.0 + sx / MAX_SLOPE * 127.0)
    rgba[..., 1] = np.round(128.0 + sy / MAX_SLOPE * 127.0)
    rgba[..., 2] = np.round(roughness * 255.0)
    rgba[..., 3] = 255
    bake_common.encode_webp(rgba, OUT, lossless=True)
    bake_common.write_manifests(__file__, {"slopePeak": round(peak, 5), "slopeRms": round(rms_all, 5)})


main()
