"""
Bakes the company folders' logo processes as real relief: each mark is built
as the surface its process leaves in 0.45 mm polypropylene, displaced into a
fine mesh and rendered in Cycles through a straight-down orthographic camera,
so the folder shader lights a stamped wall, a foil's wrinkles or a resin dome
instead of guessing one from the artwork's alpha.

  blender -b --factory-startup --python tools/blender/folder-logo-bake.py -- \
    [--out src/assets/logos] [--only github,rbc] [--samples 64] [--cpu]

Every logo is an 84 x 84 SVG drawn into the folder's logo box (about one CSS
px per SVG unit), baked at RES texels across. The surface each process leaves,
in CSS px (positive up, the sheet at 0):

  deboss    GitHub: the light disc pressed 1.5 px into the sheet, the dark
            cat left level. A rounded tool shoulder at the rim, a fillet at
            the floor, a faint lip of displaced polymer outside and a floor
            that springs back a little toward the middle.
  foil      Wealthsimple: silver foil stamped 0.25 px in, a crisp wall, a fine
            burr where the foil broke off the carrier and the foil's own
            micro-wrinkles over the mark.
  glass     Mintlify: a clear resin dome 0.6 px high, wetting the sheet at
            ~30° (a parabolic meniscus 2.4 px wide) with a slight crown, so
            narrow strokes stay lower than wide ones, as poured resin does.
  hot-foil  RBC: gold foil pressed 0.4 px in by a heated die, a softer wall,
            a burr and a coarser grain than cold foil.
  print     Mosaic: a 0.08 px screen-printed ink layer with a slight bead at
            its edge and the screen's mesh left in it.

Writes `<name>-relief.webp` to --out: a grey strip of four RES x RES tiles,
single-channel so no chroma subsampling touches it (as the PRT strips):
  0: desk normal x * 0.5 + 0.5 (x right)
  1: desk normal y * 0.5 + 0.5 (y down the screen)
  2: Cycles ambient occlusion over RELIEF_AO_DISTANCE px
  3: height * 0.25 + 0.5 (so +-2 px)
`folder-renderer-textures.ts` unpacks it into one RGBA texture (`logoRelief`
in `folder-shader.wgsl`). Rerun it after changing a logo's SVG or process.
"""

import math
import os
import shutil
import struct
import subprocess
import sys
import tempfile
import zlib

import bpy
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bake_common  # noqa: E402

ARGS = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []


def opt(flag, default):
    return ARGS[ARGS.index(flag) + 1] if flag in ARGS else default


OUT_DIR = opt("--out", "src/assets/logos")
TMP_DIR = opt("--tmp", tempfile.mkdtemp(prefix="logo-bake-"))
SAMPLES = int(opt("--samples", "64"))
ONLY = [name for name in opt("--only", "").split(",") if name]
USE_CPU = "--cpu" in ARGS
RSVG = shutil.which("rsvg-convert") or "/opt/homebrew/bin/rsvg-convert"
CWEBP = shutil.which("cwebp") or "/opt/homebrew/bin/cwebp"

SVG_SIZE = 84.0
RES = 336
TPX = RES / SVG_SIZE  # texels per CSS px
HEIGHT_RANGE = 2.0  # +- CSS px stored in the height tile
RELIEF_AO_DISTANCE = 2.0  # CSS px

LOGOS = {
    "github": "deboss",
    "wealthsimple": "foil",
    "mintlify": "glass",
    "rbc": "hot-foil",
    "mosaic": "print",
}


# --- Rasterising and fields ---------------------------------------------------


def rasterize(name):
    """The SVG as straight-alpha RGBA floats, row 0 at the top."""
    svg = os.path.join("src/assets/logos", f"{name}.svg")
    png = os.path.join(TMP_DIR, f"{name}.png")
    subprocess.run([RSVG, "-w", str(RES), "-h", str(RES), svg, "-o", png], check=True)
    image = bpy.data.images.load(png)
    image.colorspace_settings.name = "Non-Color"
    pixels = np.array(image.pixels[:], np.float32).reshape(RES, RES, 4)[::-1].copy()
    bpy.data.images.remove(image)
    return pixels


def smoothstep(edge0, edge1, x):
    t = np.clip((x - edge0) / (edge1 - edge0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def box(a, r, axis):
    if r < 1:
        return a
    pad = [(0, 0), (0, 0)]
    pad[axis] = (r + 1, r)
    c = np.cumsum(np.pad(a, pad, mode="edge"), axis=axis)
    n = a.shape[axis]
    hi = np.take(c, np.arange(2 * r + 1, 2 * r + 1 + n), axis=axis)
    lo = np.take(c, np.arange(0, n), axis=axis)
    return (hi - lo) / (2 * r + 1)


def blur(a, sigma_px):
    """Three box passes: close to a Gaussian of `sigma_px` CSS px."""
    r = max(0, int(round(sigma_px * TPX * 0.8)))
    for _ in range(3):
        a = box(box(a, r, 0), r, 1)
    return a


def erode(mask, diagonal):
    m = mask.copy()
    p = np.pad(mask, 1, mode="constant", constant_values=False)
    for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
        m &= p[1 + dy : 1 + dy + RES, 1 + dx : 1 + dx + RES]
    if diagonal:
        for dy, dx in ((-1, -1), (-1, 1), (1, -1), (1, 1)):
            m &= p[1 + dy : 1 + dy + RES, 1 + dx : 1 + dx + RES]
    return m


def distance_inside(mask, limit):
    """Texels to the mask's edge (alternating 4/8 neighbours: octagonal)."""
    dist = np.zeros(mask.shape, np.float32)
    m = mask.copy()
    for step in range(limit):
        dist += m
        m = erode(m, step % 2 == 1)
        if not m.any():
            break
    return dist


def signed_distance(coverage):
    """Signed distance to the mark's edge in CSS px, positive inside."""
    mask = coverage > 0.5
    limit = int(8 * TPX)
    inside = distance_inside(mask, limit) - 0.5
    outside = distance_inside(~mask, limit) - 0.5
    sd = np.where(mask, inside, -outside)
    # Sub-texel edge position from the antialiased coverage.
    edge = np.abs(sd) < 1.0
    sd = np.where(edge, coverage - 0.5, sd)
    # The erosion distance steps a whole texel at a time; on a slope that
    # reads as ridges, so smooth it over about a texel.
    return blur(sd, 0.4) / TPX


def grain(seed, period_px):
    rng = np.random.default_rng(seed)
    g = blur(rng.normal(0.0, 1.0, (RES, RES)).astype(np.float32), period_px * 0.5)
    return g / max(float(g.std()), 1e-6)


# --- The processes ------------------------------------------------------------


def deboss(rgba):
    alpha = rgba[..., 3]
    luma = rgba[..., :3] @ np.array([0.2126, 0.7152, 0.0722], np.float32)
    # The disc is pressed, the cat left level (as `markDepth` reads it).
    pressed = alpha * smoothstep(0.18, 0.55, luma)
    sd = signed_distance(pressed)
    depth = 1.5
    wall = smoothstep(-0.18, 0.42, sd)
    spring = 0.08 * (1.0 - np.exp(-np.maximum(sd, 0.0) / 3.0))
    lip = 0.06 * np.exp(-(((sd + 0.55) / 0.5) ** 2))
    return -depth * wall * (1.0 - spring) + depth * lip


def foil(rgba):
    sd = signed_distance(rgba[..., 3])
    inside = smoothstep(-0.05, 0.2, sd)
    wrinkles = (grain(11, 1.6) * 0.7 + grain(12, 0.7) * 0.3) * 0.028 * inside
    burr = 0.035 * np.exp(-(((sd - 0.06) / 0.16) ** 2))
    return -0.25 * smoothstep(-0.1, 0.22, sd) + wrinkles + burr


def glass(rgba):
    # The artwork draws the leaf as tinted glass, mostly 10-40% opaque: the
    # resin covers its whole footprint, not just its denser parts.
    # Its faintest corner fades to a few percent: smooth before thresholding
    # so the resin's edge stays one clean pour.
    coverage = smoothstep(0.008, 0.03, blur(rgba[..., 3], 0.8))
    sd = signed_distance(coverage)
    t = np.clip(sd / 2.4, 0.0, 1.0)
    meniscus = 1.0 - (1.0 - t) ** 2
    crown = blur((coverage > 0.5).astype(np.float32), 6.0)
    return 0.6 * meniscus * (0.88 + 0.12 * crown) * (sd > 0)


def hot_foil(rgba):
    sd = signed_distance(rgba[..., 3])
    inside = smoothstep(-0.05, 0.25, sd)
    texture = grain(21, 1.1) * 0.018 * inside
    burr = 0.03 * np.exp(-(((sd - 0.08) / 0.2) ** 2))
    return -0.4 * smoothstep(-0.14, 0.32, sd) + texture + burr


def print_ink(rgba):
    sd = signed_distance(rgba[..., 3])
    ink = smoothstep(-0.1, 0.14, sd)
    bead = 0.016 * np.exp(-(((sd - 0.12) / 0.12) ** 2))
    y, x = np.mgrid[0:RES, 0:RES].astype(np.float32) / TPX
    mesh = np.sin(x * (2 * math.pi / 1.1)) * np.sin(y * (2 * math.pi / 1.1))
    texture = (mesh * 0.005 + grain(31, 0.6) * 0.004) * ink
    return 0.08 * ink + bead + texture


PROCESSES = {
    "deboss": deboss,
    "foil": foil,
    "glass": glass,
    "hot-foil": hot_foil,
    "print": print_ink,
}


# --- Cycles -------------------------------------------------------------------


def configure(scene):
    scene.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    scene.cycles.device = "CPU"
    if not USE_CPU:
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
    print("CYCLES DEVICE:", scene.cycles.device, flush=True)
    scene.cycles.use_adaptive_sampling = False
    scene.cycles.use_denoising = False
    scene.cycles.filter_width = 1.0
    scene.render.film_transparent = True
    scene.render.resolution_x = RES
    scene.render.resolution_y = RES
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "OPEN_EXR"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.image_settings.color_depth = "32"
    scene.view_settings.view_transform = "Raw"

    data = bpy.data.cameras.new("Camera")
    data.type = "ORTHO"
    data.ortho_scale = SVG_SIZE
    data.clip_start = 0.1
    data.clip_end = 100.0
    camera = bpy.data.objects.new("Camera", data)
    camera.location = (SVG_SIZE / 2, -SVG_SIZE / 2, 40.0)
    bpy.context.collection.objects.link(camera)
    scene.camera = camera


def emission(name, build):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    nodes, links = material.node_tree.nodes, material.node_tree.links
    nodes.clear()
    out = nodes.new("ShaderNodeOutputMaterial")
    emit = nodes.new("ShaderNodeEmission")
    build(nodes, links, emit)
    links.new(emit.outputs[0], out.inputs["Surface"])
    return material


def build_normal(nodes, links, emit):
    """Desk-space normal: x right, y down the screen, z up."""
    geometry = nodes.new("ShaderNodeNewGeometry")
    split = nodes.new("ShaderNodeSeparateXYZ")
    links.new(geometry.outputs["Normal"], split.inputs[0])
    combine = nodes.new("ShaderNodeCombineColor")
    for axis, sign, channel in (("X", 0.5, "Red"), ("Y", -0.5, "Green"), ("Z", 0.5, "Blue")):
        m = nodes.new("ShaderNodeMath")
        m.operation = "MULTIPLY_ADD"
        m.inputs[1].default_value = sign
        m.inputs[2].default_value = 0.5
        links.new(split.outputs[axis], m.inputs[0])
        links.new(m.outputs[0], combine.inputs[channel])
    links.new(combine.outputs[0], emit.inputs["Color"])


def build_ao(nodes, links, emit):
    ao = nodes.new("ShaderNodeAmbientOcclusion")
    ao.samples = 128
    ao.inputs["Distance"].default_value = RELIEF_AO_DISTANCE
    links.new(ao.outputs["AO"], emit.inputs["Strength"])
    emit.inputs["Color"].default_value = (1.0, 1.0, 1.0, 1.0)


# Texels the mesh runs past the frame on every side. Vertices sit at texel
# centres, so without it the outer half texel showed the black background
# and AO rays escaped off the edge: a square outline round every logo.
MESH_PAD = 12


def relief_mesh(height):
    """A height field with one vertex per texel centre, smooth shaded."""
    field = np.pad(height.astype(np.float32), MESH_PAD, mode="edge")
    side = RES + 2 * MESH_PAD
    ys, xs = np.mgrid[0:side, 0:side].astype(np.float32)
    verts = np.stack(
        [(xs - MESH_PAD + 0.5) / TPX, -(ys - MESH_PAD + 0.5) / TPX, field], -1
    ).reshape(-1, 3)
    i = (ys[:-1, :-1] * side + xs[:-1, :-1]).astype(np.int64).ravel()
    # Counter-clockwise seen from +z (Blender y up): normals face the camera.
    faces = np.stack([i, i + side, i + side + 1, i + 1], -1)
    mesh = bpy.data.meshes.new("Relief")
    mesh.vertices.add(len(verts))
    mesh.vertices.foreach_set("co", verts.ravel())
    mesh.loops.add(faces.size)
    mesh.loops.foreach_set("vertex_index", faces.ravel().astype(np.int32))
    mesh.polygons.add(len(faces))
    mesh.polygons.foreach_set("loop_start", np.arange(0, faces.size, 4, dtype=np.int32))
    mesh.polygons.foreach_set("loop_total", np.full(len(faces), 4, np.int32))
    mesh.update(calc_edges=True)
    mesh.validate()
    mesh.shade_smooth()
    obj = bpy.data.objects.new("Relief", mesh)
    bpy.context.collection.objects.link(obj)
    assert mesh.polygons[0].normal.z > 0.0, "relief winding inverted"
    return obj


def render(scene, name, samples):
    scene.cycles.samples = samples
    path = os.path.join(TMP_DIR, f"{name}.exr")
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    image = bpy.data.images.load(path)
    image.colorspace_settings.name = "Non-Color"
    pixels = np.array(image.pixels[:], np.float32).reshape(RES, RES, 4)[::-1].copy()
    bpy.data.images.remove(image)
    return pixels


# --- Output -------------------------------------------------------------------


def write_png(gray_u8, path):
    h, w = gray_u8.shape
    rows = b"".join(b"\x00" + gray_u8[y].tobytes() for y in range(h))

    def chunk(tag, data):
        return (
            struct.pack(">I", len(data))
            + tag
            + data
            + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)
        )

    header = struct.pack(">IIBBBBB", w, h, 8, 0, 0, 0, 0)
    with open(path, "wb") as f:
        f.write(
            b"\x89PNG\r\n\x1a\n"
            + chunk(b"IHDR", header)
            + chunk(b"IDAT", zlib.compress(rows, 6))
            + chunk(b"IEND", b"")
        )


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    configure(scene)
    normal_material = emission("Normal", build_normal)
    ao_material = emission("AO", build_ao)
    os.makedirs(OUT_DIR, exist_ok=True)

    for name, process in LOGOS.items():
        if ONLY and name not in ONLY:
            continue
        rgba = rasterize(name)
        height = PROCESSES[process](rgba).astype(np.float32)
        print(
            f"[logo-bake] {name} ({process}): height {height.min():.3f}..{height.max():.3f} px",
            flush=True,
        )
        obj = relief_mesh(height)
        obj.data.materials.append(normal_material)
        normals = render(scene, f"{name}-normal", 16)
        obj.data.materials[0] = ao_material
        ao = render(scene, f"{name}-ao", SAMPLES)
        bpy.data.objects.remove(obj, do_unlink=True)

        tiles = [
            normals[..., 0],
            normals[..., 1],
            ao[..., 0],
            np.clip(height / (2.0 * HEIGHT_RANGE) + 0.5, 0.0, 1.0),
        ]
        strip = np.concatenate(tiles, axis=1)
        u8 = np.clip(np.round(strip * 255.0), 0, 255).astype(np.uint8)
        png = os.path.join(TMP_DIR, f"{name}-relief.png")
        write_png(u8, png)
        out = os.path.join(OUT_DIR, f"{name}-relief.webp")
        subprocess.run(
            [CWEBP, "-quiet", "-m", "6", "-q", "94", "-sharp_yuv", png, "-o", out],
            check=True,
        )
        print(f"[logo-bake] wrote {out} ({os.path.getsize(out)} bytes)", flush=True)


main()
bake_common.write_manifests(__file__)
