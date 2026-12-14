"""
Bakes the swag bag's manufacturing marks: what heat sealing leaves on the
front panel, as a height map the shader adds to its film.

Heat sealing melts the two films together under hot jaws. As the weld cools
it shrinks, and the free film beside it, which did not, is pulled into short
puckers running into the bag from every seal. Blender's cloth solver models
exactly that: the panel's weld vertices (side, bottom and top seals and the
zip's welded band) shrink by `SEAL_SHRINK` while the rest keeps its length,
and the film buckles out of plane where the two meet. The broad bow the
shrink also makes is taken off (the app's film solver makes the dome), and
only the puckers within `PUCKER_REACH` of a seal are kept: the free film's
own folds come from swag-bag-wrinkles.py.

Added on the same grid, at the sizes a real pouch has them:

- the jaw's edge: a pressed groove where the weld ends, and just inside it a
  bead of polymer the jaws squeezed out
- the corners: where two seals overlap, the weld is a layer thicker
- the window: the foil laminate stops at the clear PET window, a step down

Written as a grey lossless WebP, one texel per `STEP` local px of the
180 x 240 bag (texels on the grid points, as the folds' are): mid grey 128 is
0, `LEVELS` grey levels per px.

  blender -b --factory-startup --python tools/blender/swag-bag-process-bake.py \\
    -- [--out src/assets/swag/bag-process.webp]
"""

import os
import random
import sys

import bmesh
import bpy
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bake_common  # noqa: E402

OUT = bake_common.opt("--out", bake_common.repo_path("src", "assets", "swag", "bag-process.webp"))

# The bag, in local px (keep in step with src/lib/swag-bag-constants.ts).
WIDTH, HEIGHT = 180, 240
SIDE_SEAL, BOTTOM_SEAL, TOP_SEAL = 8, 10, 7
ZIP_Y, ZIP_GAP, ZIP_BAND = 19, 4, 2.5
BAND_TOP, BAND_BOTTOM = ZIP_Y - ZIP_BAND, ZIP_Y + ZIP_GAP + ZIP_BAND
WINDOW = {"x": 16, "y": 72, "width": 148, "height": 124, "radius": 12}

SIM_STEP = 1.25  # cloth grid, local px
STEP = 0.5  # output grid, local px
UNIT = 0.01  # Blender units per local px
FRAMES = 60
SEAL_SHRINK = 0.025  # a cooled polyolefin weld contracts a few per cent
# Stiff enough that the film buckles at a pouch's few-px wavelength rather
# than the cloth grid's.
FILM_BENDING = 0.6
WELD_BENDING = 2.0
PUCKER_REACH = 26.0  # px into the free film the puckers are kept
DOME_SIGMA = 5.0  # px: the bow taken off
PUCKER_RMS = 0.09  # px, over the band they are kept in: felt, not seen

GROOVE = (-0.22, 0.0, 0.4)  # height px, offset into the film px, width px
BEAD = (0.12, 0.9, 0.5)
CORNER_BUILD = (0.16, 3.5)  # height px, reach px
WINDOW_STEP = (-0.06, 0.35)  # height px, edge softness px
LEVELS = 110.0

random.seed(20261213)


def seal_depth(x, y):
    """How far (px) a point lies inside the free film; <= 0 on a weld."""
    sides = np.minimum(x - SIDE_SEAL, WIDTH - SIDE_SEAL - x)
    below = HEIGHT - BOTTOM_SEAL - y
    above = y - BAND_BOTTOM
    return np.minimum(np.minimum(sides, below), above)


def is_weld(x, y):
    on_side = (x < SIDE_SEAL) | (x > WIDTH - SIDE_SEAL)
    on_bottom = y > HEIGHT - BOTTOM_SEAL
    on_top = y < TOP_SEAL
    on_band = (y > BAND_TOP) & (y < BAND_BOTTOM)
    return on_side | on_bottom | on_top | on_band


def build_panel():
    cols = int(WIDTH / SIM_STEP) + 1
    rows = int(HEIGHT / SIM_STEP) + 1
    mesh = bpy.data.meshes.new("panel")
    bm = bmesh.new()
    verts = []
    for j in range(rows):
        for i in range(cols):
            x, y = i * SIM_STEP, j * SIM_STEP
            # A whisper out of plane, so the film can choose how to buckle.
            z = random.uniform(-0.004, 0.004)
            verts.append(bm.verts.new((x * UNIT, -y * UNIT, z * UNIT)))
    for j in range(rows - 1):
        for i in range(cols - 1):
            a = j * cols + i
            bm.faces.new((verts[a], verts[a + 1], verts[a + cols + 1], verts[a + cols]))
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("panel", mesh)
    bpy.context.scene.collection.objects.link(obj)
    weld = obj.vertex_groups.new(name="weld")
    for index, vert in enumerate(mesh.vertices):
        x, y = vert.co.x / UNIT, -vert.co.y / UNIT
        if is_weld(np.array(x), np.array(y)):
            weld.add([index], 1.0, "REPLACE")
    return obj, cols, rows


def simulate(obj):
    scene = bpy.context.scene
    scene.frame_start = 1
    scene.frame_end = FRAMES
    scene.gravity = (0.0, 0.0, 0.0)
    cloth = obj.modifiers.new("cloth", "CLOTH")
    settings = cloth.settings
    settings.quality = 12
    settings.mass = 0.05
    settings.tension_stiffness = 400.0
    settings.compression_stiffness = 400.0
    settings.shear_stiffness = 400.0
    settings.bending_stiffness = FILM_BENDING
    settings.bending_stiffness_max = WELD_BENDING
    settings.vertex_group_bending = "weld"
    settings.shrink_min = SEAL_SHRINK
    settings.vertex_group_shrink = "weld"
    settings.air_damping = 2.0
    cloth.collision_settings.use_collision = False
    cloth.collision_settings.use_self_collision = False
    cloth.point_cache.frame_start = 1
    cloth.point_cache.frame_end = FRAMES
    for frame in range(1, FRAMES + 1):
        scene.frame_set(frame)
    evaluated = obj.evaluated_get(bpy.context.evaluated_depsgraph_get())
    co = np.array([v.co[:] for v in evaluated.data.vertices], np.float64) / UNIT
    return co


def gaussian(grid, sigma):
    radius = int(3 * sigma) + 1
    k = np.exp(-0.5 * (np.arange(-radius, radius + 1) / sigma) ** 2)
    k /= k.sum()
    padded = np.pad(grid, radius, mode="edge")
    rows = np.apply_along_axis(lambda r: np.convolve(r, k, mode="valid"), 1, padded)
    return np.apply_along_axis(lambda c: np.convolve(c, k, mode="valid"), 0, rows)


def resample(grid, cols, rows, xs, ys):
    """The sim's grid (rest positions) bilinearly at points xs, ys in px."""
    fx = np.clip(xs / SIM_STEP, 0, cols - 1.0001)
    fy = np.clip(ys / SIM_STEP, 0, rows - 1.0001)
    x0, y0 = np.floor(fx).astype(int), np.floor(fy).astype(int)
    tx, ty = fx - x0, fy - y0
    a = grid[y0, x0]
    b = grid[y0, x0 + 1]
    c = grid[y0 + 1, x0]
    d = grid[y0 + 1, x0 + 1]
    return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty


def window_distance(x, y):
    """Signed distance to the window's rounded rect: negative inside."""
    cx = WINDOW["x"] + WINDOW["width"] / 2
    cy = WINDOW["y"] + WINDOW["height"] / 2
    r = WINDOW["radius"]
    qx = np.abs(x - cx) - (WINDOW["width"] / 2 - r)
    qy = np.abs(y - cy) - (WINDOW["height"] / 2 - r)
    outside = np.hypot(np.maximum(qx, 0), np.maximum(qy, 0))
    return outside + np.minimum(np.maximum(qx, qy), 0) - r


def marks(x, y):
    """The jaw edge, the corners and the window step, in px."""
    depth = seal_depth(x, y)
    h = np.zeros_like(x)
    for amp, offset, width in (GROOVE, BEAD):
        h += amp * np.exp(-(((depth - offset) / width) ** 2))
    # Where two seals cross, the weld is one layer thicker: a soft rise.
    amp, reach = CORNER_BUILD
    corners = [
        (SIDE_SEAL, HEIGHT - BOTTOM_SEAL),
        (WIDTH - SIDE_SEAL, HEIGHT - BOTTOM_SEAL),
        (SIDE_SEAL, BAND_BOTTOM),
        (WIDTH - SIDE_SEAL, BAND_BOTTOM),
        (SIDE_SEAL, TOP_SEAL),
        (WIDTH - SIDE_SEAL, TOP_SEAL),
    ]
    for cx, cy in corners:
        h += amp * np.exp(-((x - cx) ** 2 + (y - cy) ** 2) / (2 * reach * reach))
    step, soft = WINDOW_STEP
    h += step / (1.0 + np.exp(window_distance(x, y) / soft))
    return h


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    obj, cols, rows = build_panel()
    co = simulate(obj)
    z = co[:, 2].reshape(rows, cols)
    puckers = z - gaussian(z, DOME_SIGMA / SIM_STEP)

    out_cols = int(WIDTH / STEP) + 1
    out_rows = int(HEIGHT / STEP) + 1
    ys, xs = np.mgrid[0:out_rows, 0:out_cols].astype(np.float64) * STEP
    depth = seal_depth(xs, ys)
    keep = np.clip(1.0 - depth / PUCKER_REACH, 0.0, 1.0) * (depth > 0)
    kept = resample(puckers, cols, rows, xs, ys) * keep * keep
    band = keep > 0.5
    kept *= PUCKER_RMS / max(float(np.sqrt((kept[band] ** 2).mean())), 1e-6)
    height = kept + marks(xs, ys)

    peak = float(np.abs(height).max())
    print(f"process height {height.min():.3f}..{height.max():.3f} px, puckers {np.abs(puckers).max():.3f}")
    if peak * LEVELS > 127:
        raise SystemExit(f"heights reach {peak:.3f} px, past the {127 / LEVELS:.3f} px LEVELS allow")
    grey = np.clip(np.round(128.0 + height * LEVELS), 0, 255).astype(np.uint8)
    rgba = np.stack([grey, grey, grey, np.full_like(grey, 255)], axis=-1)
    bake_common.encode_webp(rgba, OUT, lossless=True)
    bake_common.write_manifests(__file__)


main()
