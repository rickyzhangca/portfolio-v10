"""Bake how paper lies on the desk with Blender's cloth solver, then Cycles.

Two sheets settle under gravity onto a collision desk, each remembering the
shape it was stored in (the cloth's rest shape key): stiff to bend, they
cannot lie flat, and what they keep is a natural curl rather than the old
analytic cubic.

  sheet   a 240 x 300 px stock that was kept rolled at its bottom-right
          corner: the corner rises off the desk and the rest of the
          sheet lies flat
  sticky  a 200 px sticky note, its adhesive strip pinned along the top,
          whose foot curls up the way a note peeled off a pad does

Each settled sheet's height is read off its vertices by where they lie on
the flat paper (the DOM page stays a flat rectangle, so a corner that curls
in toward the middle must still read as lifted where the page draws it).
Cycles then renders the desk top down with the sheet hidden from the camera
but not from the occlusion rays: the desk's ambient occlusion beside the
sheet, its contact shadow. The frame spans the sheet plus MARGIN of its
width and height on every side.

Writes `paper-curl.webp` (lossless RGBA) to --out: the two tiles side by
side, RES x RES each, R and G the height over its maximum as 16 bits (high,
low byte; 0 outside the sheet), B the desk's AO, A 255. The shader scales
the height by each sheet's own lift and mirrors the sheet tile to the corner
that sheet curls. Rerun after changing the stock or MARGIN, and keep MARGIN
in step with CURL_MAP_MARGIN in paper-shader.wgsl.

Usage (about 25s):

  blender -b --factory-startup --python tools/blender/paper-curl-bake.py -- \
    [--out src/assets/paper] [--tmp <dir>] [--samples 128] [--cpu]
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


OUT_DIR = opt("--out", "src/assets/paper")
TMP_DIR = opt("--tmp", tempfile.mkdtemp(prefix="paper-curl-"))
SAMPLES = int(opt("--samples", "128"))
USE_CPU = "--cpu" in ARGS
CWEBP = shutil.which("cwebp") or "/opt/homebrew/bin/cwebp"

PX = 0.01  # Blender units per local px
RES = 192
MARGIN = 0.18  # share of the sheet's width and height past each edge
FRAMES = 90
CONTACT_REACH = 24.0  # px the desk's AO looks for the sheet

STOCKS = {
    # name: size in px, subdivisions, rest roll radius (px), share of the
    # diagonal the roll spans, pinned share at the top (sticky's adhesive),
    # bending stiffness
    "sheet": {"size": (240.0, 300.0), "cuts": (48, 60), "radius": 110.0, "span": 0.25, "pin": 0.0, "bend": 30.0},
    "sticky": {"size": (200.0, 200.0), "cuts": (48, 48), "radius": 70.0, "span": 0.32, "pin": 0.22, "bend": 60.0},
}


# --- Scene --------------------------------------------------------------------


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
    scene.frame_start = 1
    scene.frame_end = FRAMES
    # Paper is light and stiff: many small steps keep it from tunnelling.
    scene.gravity = (0.0, 0.0, -9.81)


def desk():
    bpy.ops.mesh.primitive_plane_add(size=20.0, location=(0.0, 0.0, 0.0))
    plane = bpy.context.active_object
    plane.name = "Desk"
    plane.modifiers.new("Collision", "COLLISION")
    plane.collision.thickness_outer = 0.002
    plane.collision.cloth_friction = 20.0
    return plane


def rest_shape(stock, x, y):
    """The stored shape, wrapped onto a cylinder of the stock's radius past
    its bend line without stretching: a roll toward the bottom-right corner
    (sheet) or the foot (sticky). Returns the (dx, dy, z) in px that move the
    flat point (x right, y down) there."""
    w, h = stock["size"]
    r = stock["radius"]
    if stock["pin"] > 0.0:
        toward = (0.0, 1.0)
        s = max(y - h * (1.0 - stock["span"]), 0.0)
    else:
        diag = math.hypot(w, h)
        toward = (w / diag, h / diag)
        along = x * toward[0] + y * toward[1]
        corner = w * toward[0] + h * toward[1]
        s = max(along - (corner - diag * stock["span"]), 0.0)
    angle = min(s / r, math.pi * 0.6)
    # Arc length s lands r sin(angle) along and r (1 - cos) up (straight on
    # past the cap, so long sheets do not roll right over).
    cap = angle * r
    shorten = (s - cap) * (1.0 - math.cos(angle)) + cap - r * math.sin(angle)
    lift = r * (1.0 - math.cos(angle)) + (s - cap) * math.sin(angle)
    return -shorten * toward[0], -shorten * toward[1], lift


def sheet(stock):
    w, h = stock["size"]
    cx, cy = stock["cuts"]
    bpy.ops.mesh.primitive_grid_add(
        x_subdivisions=cx, y_subdivisions=cy, size=1.0, location=(0.0, 0.0, 0.0)
    )
    obj = bpy.context.active_object
    obj.name = "Paper"
    obj.scale = (w * PX, h * PX, 1.0)
    bpy.ops.object.transform_apply(scale=True)
    obj.location = (w * PX / 2, -h * PX / 2, 0.004)
    bpy.ops.object.transform_apply(location=True)

    obj.shape_key_add(name="Basis")
    rest = obj.shape_key_add(name="Rest")
    pins = obj.vertex_groups.new(name="Pin")
    for index, vertex in enumerate(obj.data.vertices):
        x, y = vertex.co.x / PX, -vertex.co.y / PX
        dx, dy, dz = rest_shape(stock, x, y)
        rest.data[index].co.x = vertex.co.x + dx * PX
        rest.data[index].co.y = vertex.co.y - dy * PX
        rest.data[index].co.z = vertex.co.z + dz * PX
        if y <= h * stock["pin"]:
            pins.add([index], 1.0, "REPLACE")

    cloth = obj.modifiers.new("Cloth", "CLOTH")
    settings = cloth.settings
    settings.quality = 20
    settings.mass = 0.02
    settings.air_damping = 4.0
    settings.bending_model = "ANGULAR"
    # Paper does not stretch: in-plane far stiffer than bending.
    settings.tension_stiffness = 5000.0
    settings.compression_stiffness = 5000.0
    settings.shear_stiffness = 2000.0
    settings.bending_stiffness = stock["bend"]
    settings.bending_damping = 2.0
    settings.rest_shape_key = rest
    if stock["pin"] > 0.0:
        settings.vertex_group_mass = "Pin"
    cloth.collision_settings.use_collision = True
    cloth.collision_settings.distance_min = 0.002
    cloth.collision_settings.collision_quality = 4
    cloth.point_cache.frame_start = 1
    cloth.point_cache.frame_end = FRAMES
    return obj


def settle(scene, obj):
    # Where each vertex lies on the flat sheet: the grid keeps its order.
    flat = np.array([tuple(v.co) for v in obj.data.vertices]) / PX
    for frame in range(1, FRAMES + 1):
        scene.frame_set(frame)
    depsgraph = bpy.context.evaluated_depsgraph_get()
    evaluated = obj.evaluated_get(depsgraph)
    mesh = bpy.data.meshes.new_from_object(evaluated)
    settled = bpy.data.objects.new("Settled", mesh)
    bpy.context.collection.objects.link(settled)
    bpy.data.objects.remove(obj, do_unlink=True)
    for polygon in mesh.polygons:
        polygon.use_smooth = True
    co = np.array([tuple(v.co) for v in mesh.vertices]) / PX
    z = co[:, 2]
    if os.environ.get("PAPER_CURL_DEBUG"):
        for label, k in (("tl", np.argmin(co[:, 0] - co[:, 1])), ("tr", np.argmax(co[:, 0] + co[:, 1])),
                         ("bl", np.argmin(co[:, 0] + co[:, 1])), ("br", np.argmax(co[:, 0] - co[:, 1]))):
            print(f"[paper-curl] corner {label}: {co[k].round(1)}", flush=True)
    print(f"[paper-curl] settled: z {z.min():.2f}..{z.max():.2f} px, "
          f"{(z > 1.0).mean() * 100:.0f}% of the sheet above 1px", flush=True)
    return settled, flat[:, 0], -flat[:, 1], z


def camera(scene, stock):
    w, h = stock["size"]
    data = bpy.data.cameras.new("Camera")
    data.type = "ORTHO"
    # Square render: a non-square sheet stretches to fill it (the shader
    # maps the frame back onto the sheet's own size).
    span = max(w, h) * (1.0 + 2.0 * MARGIN) * PX
    data.ortho_scale = span
    data.clip_start = 0.01
    data.clip_end = 100.0
    cam = bpy.data.objects.new("Camera", data)
    cam.location = (w * PX / 2, -h * PX / 2, 20.0)
    bpy.context.collection.objects.link(cam)
    scene.camera = cam
    sx = (w * (1.0 + 2.0 * MARGIN) * PX) / span
    sy = (h * (1.0 + 2.0 * MARGIN) * PX) / span
    cam.scale = (1.0, 1.0, 1.0)
    scene.render.pixel_aspect_x = 1.0
    scene.render.pixel_aspect_y = 1.0
    return cam, sx, sy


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


def build_ao(nodes, links, emit):
    ao = nodes.new("ShaderNodeAmbientOcclusion")
    ao.samples = 64
    ao.inputs["Distance"].default_value = CONTACT_REACH * PX
    links.new(ao.outputs["AO"], emit.inputs["Strength"])
    emit.inputs["Color"].default_value = (1.0, 1.0, 1.0, 1.0)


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


def crop(pixels, sx, sy):
    """The frame's own box inside the square render, resampled to RES."""
    rows = int(round(RES * sy))
    cols = int(round(RES * sx))
    top = (RES - rows) // 2
    left = (RES - cols) // 2
    box = pixels[top : top + rows, left : left + cols]
    ys = np.linspace(0, rows - 1, RES)
    xs = np.linspace(0, cols - 1, RES)
    y0 = np.floor(ys).astype(int)
    x0 = np.floor(xs).astype(int)
    y1 = np.minimum(y0 + 1, rows - 1)
    x1 = np.minimum(x0 + 1, cols - 1)
    extra = (None,) * (box.ndim - 2)
    fy = (ys - y0)[(slice(None), None, *extra)]
    fx = (xs - x0)[(None, slice(None), *extra)]
    top_row = box[y0][:, x0] * (1 - fx) + box[y0][:, x1] * fx
    bottom_row = box[y1][:, x0] * (1 - fx) + box[y1][:, x1] * fx
    return top_row * (1 - fy) + bottom_row * fy


def bake(scene, name, stock, ao_mat):
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    plane = desk()
    paper, fx, fy, z = settle(scene, sheet(stock))
    cam, sx, sy = camera(scene, stock)
    height = sheet_height(stock, fx, fy, z)

    plane.data.materials.append(ao_mat)
    paper.visible_camera = False
    ao = crop(render(scene, f"{name}-ao", SAMPLES), sx, sy)[..., 0]
    bpy.data.objects.remove(cam, do_unlink=True)
    peak = float(height.max())
    print(f"[paper-curl] {name}: peak {peak:.2f} px, desk AO min {ao.min():.3f}", flush=True)
    return height / max(peak, 1e-4), np.clip(ao, 0.0, 1.0)


def smooth(grid, sigma):
    radius = int(math.ceil(sigma * 3))
    taps = np.exp(-0.5 * (np.arange(-radius, radius + 1) / sigma) ** 2)
    taps /= taps.sum()
    padded = np.pad(grid, radius, mode="edge")
    rows = np.apply_along_axis(lambda r: np.convolve(r, taps, "valid"), 1, padded)
    return np.apply_along_axis(lambda c: np.convolve(c, taps, "valid"), 0, rows)


def sheet_height(stock, fx, fy, z):
    """Height over the frame by position on the paper, not on the desk: the
    DOM sheet stays a flat rectangle, so a curled corner that pulls inward
    in plan must still read as lifted where the page draws it. 0 outside."""
    w, h = stock["size"]
    xs = np.unique(np.round(fx, 3))
    ys = np.unique(np.round(fy, 3))
    grid = np.zeros((ys.size, xs.size), np.float32)
    grid[np.searchsorted(ys, np.round(fy, 3)), np.searchsorted(xs, np.round(fx, 3))] = z
    # Measured from where the sheet rests (the collision gap, a fraction of
    # a px), so the flat part reads 0.
    grid = np.maximum(grid - float(np.percentile(grid, 20)), 0.0)
    # The solver leaves sub-pixel noise and faint buckles; paper bends
    # smoothly, so keep only its broad shape (a ~6px Gaussian).
    grid = smooth(grid, 1.2)
    t = (np.arange(RES) + 0.5) / RES * (1.0 + 2.0 * MARGIN) - MARGIN
    u = np.clip(t * (xs.size - 1), 0, xs.size - 1)
    v = np.clip(t * (ys.size - 1), 0, ys.size - 1)
    u0 = np.minimum(np.floor(u).astype(int), xs.size - 2)
    v0 = np.minimum(np.floor(v).astype(int), ys.size - 2)
    du = (u - u0)[None, :]
    dv = (v - v0)[:, None]
    g = grid
    out = (
        g[v0][:, u0] * (1 - du) * (1 - dv)
        + g[v0][:, u0 + 1] * du * (1 - dv)
        + g[v0 + 1][:, u0] * (1 - du) * dv
        + g[v0 + 1][:, u0 + 1] * du * dv
    )
    inside = ((t >= 0) & (t <= 1))
    return out * inside[:, None] * inside[None, :]


def write_png(rgba_u8, path):
    h, w, _ = rgba_u8.shape
    rows = b"".join(b"\x00" + rgba_u8[y].tobytes() for y in range(h))

    def chunk(tag, data):
        return (
            struct.pack(">I", len(data))
            + tag
            + data
            + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)
        )

    header = struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0)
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
    ao_mat = emission("AO", build_ao)
    os.makedirs(OUT_DIR, exist_ok=True)

    tiles = []
    for name, stock in STOCKS.items():
        height, ao = bake(scene, name, stock, ao_mat)
        h16 = np.clip(np.round(height * 65535.0), 0, 65535).astype(np.uint32)
        tile = np.stack(
            [h16 >> 8, h16 & 255, np.round(ao * 255.0).astype(np.uint32), np.full_like(h16, 255)],
            -1,
        ).astype(np.uint8)
        tiles.append(tile)
    strip = np.concatenate(tiles, axis=1)
    png = os.path.join(TMP_DIR, "paper-curl.png")
    write_png(strip, png)
    out = os.path.join(OUT_DIR, "paper-curl.webp")
    subprocess.run([CWEBP, "-quiet", "-lossless", "-exact", "-z", "9", png, "-o", out], check=True)
    print(f"[paper-curl] wrote {out} ({os.path.getsize(out)} bytes)", flush=True)


main()
bake_common.write_manifests(__file__)
