"""
Cycles' half of the laminate comparison (tools/compare-bakes.ts runs it).

Lays the baked laminate (src/assets/desk/desk-laminate.webp) on a 512 x 512
px plane as a real object-space normal map, one texel per pixel, and renders
it top down in Cycles under a point light, once with the map and once flat.
Their ratio less one is the relief the light finds: the same quantity the
desk shadow shader draws (`relief` in desk-shadow-shader.wgsl), so the two
can be compared pixel for pixel. Lambert under a point light and direct light
only: the ratio cancels the light's falloff and leaves the slopes.

  blender -b --factory-startup --python tools/blender/compare-laminate.py \\
    -- --out <dir> --light 'x,y,z'

`--light` is in screen px over the tile (x right, y down, z up). Writes
<dir>/cycles-relief.f32 (512 x 512 little-endian float32, rows top down).
"""

import os
import sys

import bpy
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bake_common  # noqa: E402

OUT_DIR = bake_common.opt("--out", "/tmp/compare-bakes")
LIGHT = [float(v) for v in bake_common.opt("--light", "-600,256,200").split(",")]
OAK = bake_common.has_flag("--oak")
ASSET = bake_common.repo_path("src", "assets", "desk", "white-oak.webp" if OAK else "desk-laminate.webp")
TILE = 512
MAX_SLOPE = 0.08  # as bake_registry and the shader


def load_normals():
    image = bpy.data.images.load(ASSET)
    image.colorspace_settings.name = "Non-Color"
    pixels = np.empty(len(image.pixels), np.float32)
    image.pixels.foreach_get(pixels)
    px = pixels.reshape(image.size[1], image.size[0], 4)[::-1]
    bpy.data.images.remove(image)
    # The bake's bytes, as the shader reads them (rows top down, y down).
    slopes = (np.round(px[..., :2] * 255.0) - 128.0) * (1 / 1600 if OAK else MAX_SLOPE / 127)
    if OAK:
        # Reconstruct the first two cuts at pixel centres with linear filtering.
        y, x = np.indices((TILE, TILE))
        cut = ((y // 384 + 17) * 0.618034) % 1
        u = (x + 0.5) * (1 + 0.18 * (cut - 0.5)) + cut * 3072 - 0.5
        a = np.floor(u).astype(int)
        t = (u - a)[..., None]
        slopes = slopes[y, a % 3072] * (1 - t) + slopes[y, (a + 1) % 3072] * t
    sx, sy = slopes[..., 0], slopes[..., 1]
    # Blender's y runs up the screen: a slope down the screen is -dh/dY.
    n = np.stack([-sx, sy, np.ones_like(sx)], axis=-1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    rgba = np.ones((TILE, TILE, 4), np.float32)
    rgba[..., :3] = n * 0.5 + 0.5
    normals = bpy.data.images.new("laminate-normals", TILE, TILE, float_buffer=True, alpha=False)
    normals.colorspace_settings.name = "Non-Color"
    normals.pixels = rgba[::-1].ravel()
    return normals


def material(normals):
    mat = bpy.data.materials.new("laminate")
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    nodes.clear()
    out = nodes.new("ShaderNodeOutputMaterial")
    diffuse = nodes.new("ShaderNodeBsdfDiffuse")
    diffuse.inputs["Color"].default_value = (1.0, 1.0, 1.0, 1.0)
    links.new(diffuse.outputs[0], out.inputs["Surface"])
    if normals is not None:
        tex = nodes.new("ShaderNodeTexImage")
        tex.image = normals
        tex.interpolation = "Closest"
        normal_map = nodes.new("ShaderNodeNormalMap")
        normal_map.space = "OBJECT"
        links.new(tex.outputs["Color"], normal_map.inputs["Color"])
        links.new(normal_map.outputs["Normal"], diffuse.inputs["Normal"])
    return mat


def render(scene, plane, mat, name):
    plane.data.materials.clear()
    plane.data.materials.append(mat)
    path = os.path.join(OUT_DIR, f"{name}.exr")
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    image = bpy.data.images.load(path)
    image.colorspace_settings.name = "Non-Color"
    px = np.array(image.pixels[:], np.float32).reshape(TILE, TILE, 4)[::-1, :, 0].copy()
    bpy.data.images.remove(image)
    return px


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 4
    scene.cycles.max_bounces = 0
    scene.cycles.use_denoising = False
    scene.cycles.use_adaptive_sampling = False
    scene.cycles.filter_width = 0.01
    scene.render.resolution_x = scene.render.resolution_y = TILE
    scene.render.image_settings.file_format = "OPEN_EXR"
    scene.render.image_settings.color_depth = "32"
    scene.view_settings.view_transform = "Raw"

    bpy.ops.mesh.primitive_plane_add(size=TILE)
    plane = bpy.context.object
    bpy.ops.object.camera_add(location=(0.0, 0.0, 4000.0))
    cam = bpy.context.object
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = TILE
    cam.data.clip_end = 10000.0
    scene.camera = cam
    lx, ly, lz = LIGHT
    bpy.ops.object.light_add(type="POINT", location=(lx - TILE / 2, TILE / 2 - ly, lz))
    light = bpy.context.object
    light.data.shadow_soft_size = 0.0
    light.data.energy = 1.0e7

    lit = render(scene, plane, material(load_normals()), "laminate")
    flat = render(scene, plane, material(None), "flat")
    relief = lit / np.maximum(flat, 1e-12) - 1.0
    relief.astype("<f4").tofile(os.path.join(OUT_DIR, "cycles-relief.f32"))
    print(f"cycles relief {relief.min():.4f}..{relief.max():.4f}, rms {np.sqrt((relief**2).mean()):.4f}")


main()
