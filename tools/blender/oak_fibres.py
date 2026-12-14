"""Estimate the grain axis from the matched stock, one sample per 8 texels."""

import os
import sys

import bpy
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bake_common


def fibre_field(grain):
    def pool(a):
        cells = a.reshape(a.shape[0] // 8, 8, a.shape[1] // 8, 8).mean(axis=(1, 3))
        for axis in (1, 0):
            cells = (np.roll(cells, 1, axis) + cells * 2 + np.roll(cells, -1, axis)) / 4
        return cells

    fields = []
    for board in np.split(grain, 4):
        # The smaller eigenvector of the structure tensor runs along the grain.
        dy, dx = np.gradient(board)
        cross = 2 * pool(dx * dy)
        diff = pool(dy * dy - dx * dx)
        energy = pool(dx * dx + dy * dy)
        coherence = np.hypot(diff, cross) / np.maximum(energy, 1e-6)
        angle = -0.5 * np.arctan2(cross, np.maximum(diff, 0.001))
        # A single scan cannot measure the dive into the board. Approximate
        # it from the slow change of vessel density along each ribbon.
        ribbon = pool(board)
        dive = np.roll(ribbon, -6, 1) - np.roll(ribbon, 6, 1)
        field = np.stack([angle * coherence, dive * 1.2, coherence], axis=2)
        for radius in (1, 2, 3):
            field = (np.roll(field, radius, 1) + 2 * field + np.roll(field, -radius, 1)) / 4
        fields.append(field)
    return np.concatenate(fields)


def bake():
    image = bpy.data.images.load(bake_common.repo_path("src/assets/desk/white-oak.webp"))
    image.colorspace_settings.name = "Non-Color"
    pixels = np.empty(len(image.pixels), np.float32)
    image.pixels.foreach_get(pixels)
    grain = pixels.reshape(image.size[1], image.size[0], 4)[::-1, :, 2]
    field = fibre_field(grain)
    tile = np.full((*field.shape[:2], 4), 255, np.uint8)
    tile[:, :, :3] = np.clip(np.rint(field * [512, 1280, 255] + [128, 128, 0]), 0, 255)
    bake_common.encode_webp(tile, bake_common.repo_path("src/assets/desk/oak-fibres.webp"))
    bake_common.write_manifests(__file__)


if __name__ == "__main__":
    bake()
