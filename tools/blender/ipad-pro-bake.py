"""
Offline Cycles bake of the real 3D Apple iPad Pro (12.9-inch, 6th generation,
the USDZ in `ipad-pro-pre-2025/` under `$BAKE_SOURCES`, default ~/Downloads)
in true 90° top-down orthographic landscape view for Moss World. Only the
iPad is kept (the Magic Keyboard is dropped) and every part gets our own
Space Black materials.

Outputs (one framing, sprite rect in ipad-pro.json):
  src/assets/moss-world/ipad-pro.webp          studio beauty, straight alpha
  src/assets/moss-world/ipad-pro-albedo.webp   rgb base colour (sRGB), a ambient occlusion
  src/assets/moss-world/ipad-pro-surface.webp  rg shading normal xy (x right, y down, *0.5+0.5),
                                               b roughness, a metallic
  src/assets/moss-world/ipad-pro.json          sprite, body, glass and screen rects in world px
and rewrites the iPad's geometry in floor.json to match.

Usage:
  blender -b --factory-startup --python tools/blender/ipad-pro-bake.py -- [--usdz path]
"""

import json
import math
import os
import re
import shutil
import subprocess
import sys
import time

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bake_common  # noqa: E402

ARGS = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []


def opt(flag, default):
    if flag in ARGS:
        idx = ARGS.index(flag)
        if idx + 1 < len(ARGS):
            return ARGS[idx + 1]
    return default


SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
SOURCE_DIR = "ipad-pro-pre-2025"
OUT_DIR = opt("--out", os.path.join(REPO_ROOT, "src/assets/moss-world"))
FLOOR_JSON = os.path.join(REPO_ROOT, "src/assets/moss-world/floor.json")
TMP_DIR = opt("--tmp", os.path.join(SCRIPT_DIR, ".ipad-pro-tmp"))
SAMPLES = int(opt("--samples", "192"))
TEXELS_PER_PX = float(opt("--tpp", "2.4"))
M_PER_PX = 0.0004  # 0.40 mm / world px (matches Moss World 1:1 physical scale)
PAD_PX = 14.0
AO_DISTANCE_M = 0.004
CWEBP = shutil.which("cwebp") or "/opt/homebrew/bin/cwebp"

# Parts of the USDZ, by its object names.
ROOT_OBJ = "aUIAxSkrLcAdaqB"
SCREEN_OBJ = "lINRlMVQacpcRLy"
BEZEL_FACE_OBJ = "DaWDmGLdiPSnUbV"
GLASS_OBJS = {"CsqdDbKscLBeQFE", BEZEL_FACE_OBJ}
CAMERA_WINDOW_OBJS = {"IRhJJSUWmRqMzGD", "mDSmmcFvtcdEoTg"}
ALU_OBJS = {"advDPwlutjQnSHE", "wHsHHOTaFGImrlA", "VYzTpdUYwWOxEYx"}
TRIM_OBJS = {"FyRaSrDeuYIkjJL", "QAWcqwRspDYoCIq", "ZvydWRzSzWuHhsj", "UtyuNUeAgDvRPko", "XPCjmHkDIAmsVdN"}
GASKET_OBJS = {"yWnXVyDNXOVGNqp", "xIOBrSKzoWmYkes"}


def log(*a):
    print("[ipad-pro-bake]", *a, flush=True)


def find_usdz():
    given = opt("--usdz", None)
    if given:
        return given
    folder = bake_common.source_path(SOURCE_DIR)
    for root_dir, _, files in os.walk(folder):
        for f in sorted(files):
            if f.endswith(".usdz"):
                return os.path.join(root_dir, f)
    raise SystemExit(f"No .usdz inside {folder}")


def filmic_srgb(rgb_lin):
    """The studio render's tone curve (ACES fit, then sRGB), unchanged."""
    x = np.maximum(rgb_lin, 0.0) * 1.05
    mapped = np.clip((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0)
    return linear_to_srgb(mapped)


def linear_to_srgb(v):
    v = np.clip(v, 0.0, 1.0)
    return np.where(v <= 0.0031308, v * 12.92, 1.055 * (v ** (1.0 / 2.4)) - 0.055)


def to_u8(v):
    return np.clip(np.round(v * 255.0), 0, 255).astype(np.uint8)


def configure_cycles(scene):
    scene.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    scene.cycles.device = "CPU"
    for kind in ("METAL", "OPTIX", "CUDA", "HIP"):
        try:
            prefs.compute_device_type = kind
        except TypeError:
            continue
        prefs.get_devices()
        if any(d.type == kind for d in prefs.devices):
            for d in prefs.devices:
                d.use = d.type == kind
            scene.cycles.device = "GPU"
            break
    log("device:", scene.cycles.device, "samples:", SAMPLES)

    scene.cycles.samples = SAMPLES
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.008
    scene.cycles.use_denoising = True
    scene.cycles.denoiser = "OPENIMAGEDENOISE"
    scene.cycles.denoising_input_passes = "RGB_ALBEDO_NORMAL"
    if hasattr(scene.cycles, "denoising_prefilter"):
        scene.cycles.denoising_prefilter = "ACCURATE"
    if hasattr(scene.cycles, "denoising_use_gpu"):
        scene.cycles.denoising_use_gpu = scene.cycles.device == "GPU"

    scene.cycles.pixel_filter_type = "BLACKMAN_HARRIS"
    scene.cycles.filter_width = 1.2
    scene.cycles.max_bounces = 8
    scene.cycles.diffuse_bounces = 3
    scene.cycles.glossy_bounces = 4
    scene.cycles.transmission_bounces = 6
    scene.cycles.transparent_max_bounces = 8
    scene.cycles.sample_clamp_direct = 18.0
    scene.cycles.sample_clamp_indirect = 8.0

    scene.render.film_transparent = True
    scene.render.image_settings.file_format = "OPEN_EXR"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.image_settings.color_depth = "32"
    scene.view_settings.view_transform = "Standard"


def make_space_black_alu():
    """Space Black / Space Gray bead-blasted anodized CNC aluminum with a bright
    diamond-cut chamfer edge catching overhead meadow sky & afternoon sun."""
    m = bpy.data.materials.new("ipad-space-black-alu")
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    geom = nt.nodes.new("ShaderNodeNewGeometry")
    sep_n = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(geom.outputs["Normal"], sep_n.inputs["Vector"])

    # Highlight angled 45-degree perimeter CNC chamfer
    mr1 = nt.nodes.new("ShaderNodeMapRange")
    mr1.inputs["From Min"].default_value = 0.14
    mr1.inputs["From Max"].default_value = 0.36
    mr1.clamp = True
    nt.links.new(sep_n.outputs["Z"], mr1.inputs["Value"])

    mr2 = nt.nodes.new("ShaderNodeMapRange")
    mr2.inputs["From Min"].default_value = 0.85
    mr2.inputs["From Max"].default_value = 0.97
    mr2.inputs["To Min"].default_value = 1.0
    mr2.inputs["To Max"].default_value = 0.0
    mr2.clamp = True
    nt.links.new(sep_n.outputs["Z"], mr2.inputs["Value"])

    chamfer = nt.nodes.new("ShaderNodeMath")
    chamfer.operation = "MULTIPLY"
    nt.links.new(mr1.outputs["Result"], chamfer.inputs[0])
    nt.links.new(mr2.outputs["Result"], chamfer.inputs[1])

    tc = nt.nodes.new("ShaderNodeTexCoord")
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 2200.0
    noise.inputs["Detail"].default_value = 4.0
    nt.links.new(tc.outputs["Object"], noise.inputs["Vector"])

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.02
    bump.inputs["Distance"].default_value = 0.0001
    nt.links.new(noise.outputs["Fac"], bump.inputs["Height"])

    col_mix = nt.nodes.new("ShaderNodeMix")
    col_mix.data_type = "RGBA"
    col_mix.inputs["A"].default_value = (0.14, 0.15, 0.168, 1.0)
    # This model's sides are rounded and show from above: a duller, greyer
    # edge than a polished chamfer keeps them from reading as a white line.
    col_mix.inputs["B"].default_value = (0.30, 0.32, 0.36, 1.0)
    nt.links.new(chamfer.outputs["Value"], col_mix.inputs["Factor"])

    rgh_mix = nt.nodes.new("ShaderNodeMapRange")
    rgh_mix.inputs["To Min"].default_value = 0.22
    rgh_mix.inputs["To Max"].default_value = 0.2
    nt.links.new(chamfer.outputs["Value"], rgh_mix.inputs["Value"])

    nt.links.new(col_mix.outputs["Result"], bsdf.inputs["Base Color"])
    bsdf.inputs["Metallic"].default_value = 0.96
    nt.links.new(rgh_mix.outputs["Result"], bsdf.inputs["Roughness"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return m


def make_mat(name, color, metallic=0.0, roughness=0.2, coat=0.0, coat_rough=0.015, ior=1.5, spec=0.5):
    m = bpy.data.materials.new(name)
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1.0)
    b.inputs["Metallic"].default_value = metallic
    b.inputs["Roughness"].default_value = roughness
    b.inputs["IOR"].default_value = ior
    if "Specular IOR Level" in b.inputs:
        b.inputs["Specular IOR Level"].default_value = spec
    if coat > 0.0:
        b.inputs["Coat Weight"].default_value = coat
        b.inputs["Coat Roughness"].default_value = coat_rough
    return m


def make_camera_lens_glass():
    m = bpy.data.materials.new("ipad-cam-lens")
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (0.012, 0.024, 0.048, 1.0)
    b.inputs["Metallic"].default_value = 0.25
    b.inputs["Roughness"].default_value = 0.03
    b.inputs["IOR"].default_value = 1.62
    b.inputs["Coat Weight"].default_value = 0.85
    b.inputs["Coat Roughness"].default_value = 0.015
    if "Coat Tint" in b.inputs:
        b.inputs["Coat Tint"].default_value = (0.55, 0.72, 1.0, 1.0)
    return m


def setup_meadow_studio_world(scene):
    """Natural outdoor afternoon meadow lighting:
    - Overhead zenith is soft dark foliage/deep-blue sky so flat obsidian glass stays deep black
    - Mid-elevation rings give crisp directional sky reflections on the 45° CNC chamfer & curved glass rim
    - Subtle warm upper-left sun + gentle verdant meadow ground bounce below the horizon
    """
    world = bpy.data.worlds.new("meadow-ipad-studio")
    scene.world = world
    nt = world.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputWorld")
    bg = nt.nodes.new("ShaderNodeBackground")
    bg.inputs["Strength"].default_value = 1.0
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])

    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Generated"], sep.inputs["Vector"])

    # Upper-left directional sky brilliance
    dot_ul = nt.nodes.new("ShaderNodeVectorMath")
    dot_ul.operation = "DOT_PRODUCT"
    dot_ul.inputs[1].default_value = (-0.68, 0.73, 0.0)
    nt.links.new(tc.outputs["Generated"], dot_ul.inputs[0])

    dir_gain = nt.nodes.new("ShaderNodeMapRange")
    dir_gain.inputs["From Min"].default_value = -0.8
    dir_gain.inputs["From Max"].default_value = 0.85
    dir_gain.inputs["To Min"].default_value = 0.65
    dir_gain.inputs["To Max"].default_value = 1.85
    dir_gain.clamp = True
    nt.links.new(dot_ul.outputs["Value"], dir_gain.inputs["Value"])

    # Mid-sky cool luminous ring
    sky_scale = nt.nodes.new("ShaderNodeVectorMath")
    sky_scale.operation = "SCALE"
    sky_scale.inputs[0].default_value = (1.65, 1.82, 1.98)
    nt.links.new(dir_gain.outputs["Result"], sky_scale.inputs["Scale"])

    # Lower horizon cool alpine-sky bounce (gives metallic chamfer & side buttons authentic sky reflection!)
    hor_fac = nt.nodes.new("ShaderNodeMapRange")
    hor_fac.inputs["From Min"].default_value = -0.05
    hor_fac.inputs["From Max"].default_value = 0.24
    hor_fac.clamp = True
    nt.links.new(sep.outputs["Z"], hor_fac.inputs["Value"])

    low_mid = nt.nodes.new("ShaderNodeMix")
    low_mid.data_type = "RGBA"
    low_mid.inputs["A"].default_value = (0.28, 0.48, 0.78, 1.0)
    nt.links.new(hor_fac.outputs["Result"], low_mid.inputs["Factor"])
    nt.links.new(sky_scale.outputs["Vector"], low_mid.inputs["B"])

    # Darker zenith so flat cover glass stays deep obsidian black
    zen_fac = nt.nodes.new("ShaderNodeMapRange")
    zen_fac.inputs["From Min"].default_value = 0.82
    zen_fac.inputs["From Max"].default_value = 0.94
    zen_fac.clamp = True
    nt.links.new(sep.outputs["Z"], zen_fac.inputs["Value"])

    final_col = nt.nodes.new("ShaderNodeMix")
    final_col.data_type = "RGBA"
    final_col.inputs["B"].default_value = (0.014, 0.020, 0.028, 1.0)
    nt.links.new(zen_fac.outputs["Result"], final_col.inputs["Factor"])
    nt.links.new(low_mid.outputs["Result"], final_col.inputs["A"])
    nt.links.new(final_col.outputs["Result"], bg.inputs["Color"])

    # Soft directional upper-left afternoon sun key
    sun_d = bpy.data.lights.new("afternoon-sun", "SUN")
    sun_d.energy = 4.2
    sun_d.angle = math.radians(3.5)
    sun_d.color = (1.0, 0.96, 0.88)
    sun = bpy.data.objects.new("afternoon-sun", sun_d)
    az = math.radians(132.0)
    el = math.radians(48.0)
    sv = Vector((math.cos(az) * math.cos(el), math.sin(az) * math.cos(el), math.sin(el))).normalized()
    sun.rotation_euler = sv.to_track_quat("Z", "Y").to_euler()
    scene.collection.objects.link(sun)

    # Crisp raking rim strip light from upper-left to make the CNC bevel & side buttons gleam
    rim_d = bpy.data.lights.new("chamfer-rim", "AREA")
    rim_d.shape = "RECTANGLE"
    rim_d.size = 0.45
    rim_d.size_y = 0.08
    rim_d.energy = 14.0
    rim_d.color = (0.94, 0.98, 1.0)
    rim = bpy.data.objects.new("chamfer-rim", rim_d)
    rim.location = (-0.26, 0.24, 0.20)
    rim.rotation_euler = (Vector((0.0, 0.0, 0.0)) - rim.location).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(rim)



def descendants(ob):
    out = [ob]
    for c in ob.children:
        out += descendants(c)
    return out


def import_ipad():
    """Import the USDZ, keep only the iPad and lay it flat, screen up, landscape."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.wm.usd_import(filepath=find_usdz())
    root = bpy.data.objects[ROOT_OBJ]
    bpy.context.view_layer.update()
    mw = root.matrix_world.copy()
    keep = set(descendants(root))
    for ob in list(bpy.data.objects):
        if ob not in keep:
            bpy.data.objects.remove(ob, do_unlink=True)
    root.parent = None
    root.matrix_world = mw
    bpy.context.view_layer.update()

    screen = bpy.data.objects[SCREEN_OBJ]
    smw = screen.matrix_world
    pts = [smw @ v.co for v in screen.data.vertices]
    centre = sum(pts, Vector()) / len(pts)
    normal = (smw.to_3x3().inverted_safe().transposed() @ screen.data.polygons[0].normal).normalized()
    pa = np.array([[p.x, p.y, p.z] for p in pts]) - np.array(centre)
    _, _, vt = np.linalg.svd(pa, full_matrices=False)
    right = Vector(vt[0]).normalized()
    right = (right - normal * right.dot(normal)).normalized()
    up = normal.cross(right).normalized()
    src = Matrix(((right.x, up.x, normal.x), (right.y, up.y, normal.y), (right.z, up.z, normal.z)))
    root.matrix_world = src.transposed().to_4x4() @ Matrix.Translation(-centre) @ root.matrix_world
    bpy.context.view_layer.update()

    meshes = [o for o in descendants(root) if o.type == "MESH"]
    zs = [(o.matrix_world @ v.co).z for o in meshes for v in o.data.vertices]
    if abs(max(zs)) > abs(min(zs)):
        root.matrix_world = Matrix.Rotation(math.pi, 4, "X") @ root.matrix_world
        bpy.context.view_layer.update()
    if half_extent(screen)[1] > half_extent(screen)[0]:
        root.matrix_world = Matrix.Rotation(math.pi / 2, 4, "Z") @ root.matrix_world
        bpy.context.view_layer.update()

    # Centre on the aluminium body.
    alu = bpy.data.objects["advDPwlutjQnSHE"]
    apts = [alu.matrix_world @ v.co for v in alu.data.vertices]
    cx = 0.5 * (min(p.x for p in apts) + max(p.x for p in apts))
    cy = 0.5 * (min(p.y for p in apts) + max(p.y for p in apts))
    root.matrix_world = Matrix.Translation((-cx, -cy, 0.0)) @ root.matrix_world
    bpy.context.view_layer.update()
    return meshes


def points(objs):
    return [o.matrix_world @ v.co for o in objs for v in o.data.vertices]


def half_extent(ob_or_pts):
    pts = points([ob_or_pts]) if hasattr(ob_or_pts, "data") else ob_or_pts
    return (
        0.5 * (max(p.x for p in pts) - min(p.x for p in pts)),
        0.5 * (max(p.y for p in pts) - min(p.y for p in pts)),
    )


def corner_radius(pts, hw, hh):
    """A rounded rectangle's corner radius from its outline: the curve passes
    r * (sqrt 2 - 1) from the box's corner. Averaged over the four corners."""
    cx = 0.5 * (max(p.x for p in pts) + min(p.x for p in pts))
    cy = 0.5 * (max(p.y for p in pts) + min(p.y for p in pts))
    radii = []
    for sx in (-1, 1):
        for sy in (-1, 1):
            d = min(math.hypot(p.x - cx - sx * hw, p.y - cy - sy * hh) for p in pts)
            radii.append(d / (math.sqrt(2.0) - 1.0))
    return sum(radii) / len(radii)


def close_bezel_pinhole(bezel):
    """Continue the flat cover glass across the USDZ's chamfered pinhole."""
    center = Vector((0.13532, -0.00659))  # metres, after import_ipad lays the iPad flat
    world = bezel.matrix_world
    bm = bmesh.new()
    try:
        bm.from_mesh(bezel.data)
        rim = [
            edge
            for edge in bm.edges
            if edge.is_boundary
            and all(((world @ vert.co).xy - center).length < 0.0006 for vert in edge.verts)
        ]
        if len(rim) != 24 or len(bmesh.ops.holes_fill(bm, edges=rim)["faces"]) != 1:
            raise RuntimeError("Could not fill the iPad bezel's 24-edge pinhole")
        bm.to_mesh(bezel.data)
    finally:
        bm.free()


def assign_materials(meshes):
    alu = make_space_black_alu()
    glass = make_mat(
        "ipad-obsidian-bezel",
        (0.0025, 0.003, 0.0038),
        metallic=0.0,
        roughness=0.025,
        coat=0.38,
        coat_rough=0.012,
        ior=1.50,
        spec=0.22,
    )
    display = make_mat("ipad-display-black", (0.002, 0.0024, 0.003), roughness=0.08, spec=0.02)
    trim = make_mat("ipad-trim", (0.28, 0.30, 0.33), metallic=0.95, roughness=0.14)
    gasket = make_mat("ipad-gasket", (0.010, 0.011, 0.014), roughness=0.55)
    dark = make_mat("ipad-dark", (0.02, 0.022, 0.026), metallic=0.25, roughness=0.40)
    for o in meshes:
        if o.name == SCREEN_OBJ:
            mat = display
        elif o.name in GLASS_OBJS or o.name in CAMERA_WINDOW_OBJS:
            # The TrueDepth sensors sit under the cover glass: show only the glass.
            mat = glass
        elif o.name in ALU_OBJS:
            mat = alu
        elif o.name in TRIM_OBJS:
            mat = trim
        elif o.name in GASKET_OBJS:
            mat = gasket
        else:
            mat = dark
        o.data.materials.clear()
        o.data.materials.append(mat)
        for p in o.data.polygons:
            p.use_smooth = True


def unpremultiply(v, alpha):
    a = alpha[..., None] if v.ndim == 3 else alpha
    return np.where(a > 1e-4, v / np.maximum(a, 1e-4), 0.0)


def encode(rgba_u8, name, lossless):
    out = os.path.join(OUT_DIR, name)
    bake_common.encode_webp(rgba_u8, out, lossless=lossless, quality=94)
    log(f"wrote {os.path.relpath(out, REPO_ROOT)} ({os.path.getsize(out) / 1024:.0f} KB)")


def load_exr(path):
    img = bpy.data.images.load(path)
    w, h = img.size
    px = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(px)
    bpy.data.images.remove(img)
    return px.reshape(h, w, 4)[::-1]


def render(scene, name):
    path = os.path.join(TMP_DIR, f"ipad-pro-{name}.exr")
    scene.render.filepath = path
    t0 = time.time()
    bpy.ops.render.render(write_still=True)
    log(f"rendered {name} in {time.time() - t0:.1f}s")
    return load_exr(path)


def source_of(bsdf, socket):
    """What feeds a BSDF input: its link, or a constant."""
    inp = bsdf.inputs[socket]
    return inp.links[0].from_socket if inp.is_linked else inp.default_value


def emit_everywhere(kind):
    """Swap every material's surface for an emission of one quantity: Cycles
    5 writes only the combined pass from a script render, so each pass is
    rendered on its own as plain emitted values."""
    for mat in bpy.data.materials:
        nt = mat.node_tree
        if nt is None:
            continue
        bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
        out = next((n for n in nt.nodes if n.type == "OUTPUT_MATERIAL"), None)
        if bsdf is None or out is None:
            continue
        emit = nt.nodes.new("ShaderNodeEmission")
        emit.inputs["Strength"].default_value = 1.0
        color = emit.inputs["Color"]
        if kind == "albedo":
            src = source_of(bsdf, "Base Color")
            if isinstance(src, bpy.types.NodeSocket):
                nt.links.new(src, color)
            else:
                color.default_value = src
        elif kind == "normal":
            geo = nt.nodes.new("ShaderNodeNewGeometry")
            normal = bsdf.inputs["Normal"].links[0].from_socket if bsdf.inputs["Normal"].is_linked else geo.outputs["Normal"]
            half = nt.nodes.new("ShaderNodeVectorMath")
            half.operation = "MULTIPLY_ADD"
            half.inputs[1].default_value = (0.5, 0.5, 0.5)
            half.inputs[2].default_value = (0.5, 0.5, 0.5)
            nt.links.new(normal, half.inputs[0])
            nt.links.new(half.outputs["Vector"], color)
        else:  # params: roughness, metallic, ambient occlusion
            combine = nt.nodes.new("ShaderNodeCombineXYZ")
            for axis, socket in (("X", "Roughness"), ("Y", "Metallic")):
                src = source_of(bsdf, socket)
                if isinstance(src, bpy.types.NodeSocket):
                    nt.links.new(src, combine.inputs[axis])
                else:
                    combine.inputs[axis].default_value = src
            ao = nt.nodes.new("ShaderNodeAmbientOcclusion")
            ao.inputs["Distance"].default_value = AO_DISTANCE_M
            ao.samples = 32
            nt.links.new(ao.outputs["AO"], combine.inputs["Z"])
            nt.links.new(combine.outputs["Vector"], color)
        nt.links.new(emit.outputs["Emission"], out.inputs["Surface"])


def data_render_settings(scene):
    scene.cycles.samples = 64
    scene.cycles.use_adaptive_sampling = False
    scene.cycles.use_denoising = False
    scene.cycles.sample_clamp_direct = 0.0
    scene.cycles.sample_clamp_indirect = 0.0
    for ob in scene.objects:
        if ob.type == "LIGHT":
            ob.hide_render = True


def write_maps(scene):
    beauty = render(scene, "beauty")
    alpha = np.clip(beauty[..., 3], 0.0, 1.0)
    rgb = filmic_srgb(unpremultiply(beauty[..., :3], alpha))
    encode(to_u8(np.concatenate([rgb, alpha[..., None]], axis=-1)), "ipad-pro.webp", False)

    data_render_settings(scene)
    passes = {}
    for kind in ("albedo", "normal", "params"):
        emit_everywhere(kind)
        img = render(scene, kind)
        passes[kind] = unpremultiply(img[..., :3], np.clip(img[..., 3], 0.0, 1.0))
    covered = alpha > 1e-4
    albedo = linear_to_srgb(passes["albedo"])
    ao = np.clip(passes["params"][..., 2], 0.0, 1.0)
    albedo_rgba = np.concatenate([albedo, ao[..., None]], axis=-1)
    albedo_rgba[~covered] = 0.0
    encode(to_u8(albedo_rgba), "ipad-pro-albedo.webp", True)

    n = passes["normal"] * 2.0 - 1.0
    n = n / np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-6)
    rough = np.clip(passes["params"][..., 0], 0.0, 1.0)
    metal = np.clip(passes["params"][..., 1], 0.0, 1.0)
    # World +Y is up on screen; the shader's local y runs down.
    surface = np.stack([n[..., 0] * 0.5 + 0.5, -n[..., 1] * 0.5 + 0.5, rough, metal], axis=-1)
    surface[~covered] = (0.5, 0.5, 0.0, 0.0)
    encode(to_u8(surface), "ipad-pro-surface.webp", True)
    solid = alpha > 0.99
    return {"aoMean": round(float(ao[solid].mean()), 4), "roughMean": round(float(rough[solid].mean()), 4)}


def patch_floor(geometry):
    """Write the measured rects into floor.json's iPad, keeping its formatting."""
    with open(FLOOR_JSON) as f:
        text = f.read()
    for key, value in geometry.items():
        if isinstance(value, list):
            pattern = rf'("{key}": \[\s*)[-\d.]+(,\s*)[-\d.]+'
            repl = rf"\g<1>{value[0]}\g<2>{value[1]}"
        else:
            pattern = rf'("{key}": )[-\d.]+'
            repl = rf"\g<1>{value}"
        text, count = re.subn(pattern, repl, text, count=1)
        if count != 1:
            raise RuntimeError(f"floor.json has no {key}")
    with open(FLOOR_JSON, "w") as f:
        f.write(text)
    log("updated", os.path.relpath(FLOOR_JSON, REPO_ROOT))


def main():
    os.makedirs(TMP_DIR, exist_ok=True)
    os.makedirs(OUT_DIR, exist_ok=True)
    meshes = import_ipad()
    close_bezel_pinhole(bpy.data.objects[BEZEL_FACE_OBJ])
    assign_materials(meshes)

    screen_pts = points([bpy.data.objects[SCREEN_OBJ]])
    glass_pts = points([bpy.data.objects[n] for n in GLASS_OBJS])
    body_pts = points([bpy.data.objects["advDPwlutjQnSHE"]])
    scr_hw, scr_hh = half_extent(screen_pts)
    glass_hw, glass_hh = half_extent(glass_pts)
    body_hw, body_hh = half_extent(body_pts)
    all_pts = points(meshes)
    ext_hw = max(abs(p.x) for p in all_pts)
    ext_hh = max(abs(p.y) for p in all_pts)
    sprite_hw = math.ceil(ext_hw / M_PER_PX + PAD_PX)
    sprite_hh = math.ceil(ext_hh / M_PER_PX + PAD_PX)
    px = lambda m: round(m / M_PER_PX, 2)  # noqa: E731
    geometry = {
        "screenHalf": [px(scr_hw), px(scr_hh)],
        "glassHalf": [px(glass_hw), px(glass_hh)],
        "bodyHalf": [px(body_hw), px(body_hh)],
        "screenCornerPx": round(px(corner_radius(screen_pts, scr_hw, scr_hh)), 1),
        "glassCornerPx": round(px(corner_radius(glass_pts, glass_hw, glass_hh)), 1),
    }
    log("measured (world px):", geometry, f"sprite=({2 * sprite_hw}x{2 * sprite_hh})")

    scene = bpy.context.scene
    configure_cycles(scene)
    setup_meadow_studio_world(scene)

    cam_d = bpy.data.cameras.new("ipad-ortho")
    cam_d.type = "ORTHO"
    cam_d.clip_start = 0.01
    cam_d.clip_end = 5.0
    cam_d.ortho_scale = 2 * max(sprite_hw, sprite_hh) * M_PER_PX
    cam = bpy.data.objects.new("ipad-ortho", cam_d)
    cam.location = (0.0, 0.0, 1.0)
    scene.collection.objects.link(cam)
    scene.camera = cam
    res_x = int(round(2 * sprite_hw * TEXELS_PER_PX))
    res_y = int(round(2 * sprite_hh * TEXELS_PER_PX))
    scene.render.resolution_x = res_x
    scene.render.resolution_y = res_y
    scene.render.resolution_percentage = 100
    scene.render.pixel_aspect_x = scene.render.pixel_aspect_y = 1

    stats = write_maps(scene)

    manifest = {"spriteHalf": [sprite_hw, sprite_hh], **geometry, "texSize": [res_x, res_y]}
    text = json.dumps(manifest, indent=2)
    # Number pairs on one line, as Biome formats them.
    text = re.sub(r"\[\s*([-\d.]+),\s*([-\d.]+)\s*\]", r"[\1, \2]", text)
    with open(os.path.join(OUT_DIR, "ipad-pro.json"), "w") as f:
        f.write(text + "\n")
    patch_floor(geometry)
    return stats


if __name__ == "__main__":
    bake_stats = main()
    bake_common.write_manifests(__file__, extra_frame=bake_stats)
