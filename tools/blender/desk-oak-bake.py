"""Straight-grain Oak Veneer 04 (Poly Haven, CC0), pale white oak finish.

BAKE_SOURCES contains Diffuse.jpg, nor_gl.jpg and Rough.jpg from
https://api.polyhaven.com/files/oak_veneer_04 (4k/jpg).
"""

import os
import sys

import bpy
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bake_common
import oak_fibres


def scan(name):
    image = bpy.data.images.load(bake_common.source_path(name + ".jpg"))
    image.colorspace_settings.name = "Non-Color"
    image.scale(3072, 3072)
    pixels = np.empty(len(image.pixels), np.float32)
    image.pixels.foreach_get(pixels)
    bpy.data.images.remove(image)
    return pixels.reshape(3072, 3072, 4)[::-1]


def cuts(name):
    # Four matched 125 mm boards, avoiding the two cathedral figures.
    source = scan(name)
    return np.concatenate([source[y:y + 384] for y in (50, 810, 1420, 1950)])


grain = cuts("Diffuse")[:, :, :3] @ np.array([0.22, 0.71, 0.07], np.float32)
normal = cuts("nor_gl")
rough = cuts("Rough")[:, :, 0]
# GL normals face up in Y, while desk Y points down.
slopes = (normal[:, :, :2] - 0.5) * np.array([-1.25, 1.25], np.float32)
slopes -= slopes.mean(axis=(0, 1))
tile = np.empty((1536, 3072, 4), np.uint8)
tile[:, :, :2] = 128 + np.clip(np.rint(slopes * 200), -16, 15) * 8
for start in range(0, 1536, 384):
    board = grain[start:start + 384]
    # Match the stock without flattening the fine earlywood vessels.
    board -= board.mean()
    board /= max(board.std(), 0.012)
tile[:, :, 2] = np.clip(np.rint(16 + grain * 4), 0, 31) * 8
# High alpha preserves slope precision when the browser premultiplies mips.
tile[:, :, 3] = 159 + np.clip(np.rint((rough - 0.42) * 12), 0, 6) * 16

bake_common.encode_webp(tile, bake_common.repo_path("src/assets/desk/white-oak.webp"))
bake_common.write_manifests(__file__)
oak_fibres.bake()
