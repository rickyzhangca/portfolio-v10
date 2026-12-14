"""Cycles material proof, in metres. Run with -- --out <directory>."""

import os
import sys

import bpy
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bake_common
from oak_fibres import fibre_field


def material(name, colour, roughness):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*colour, 1)
    bsdf.inputs["Roughness"].default_value = roughness
    return mat, bsdf.inputs


def texture(mat, target, rgb):
    h, w, _ = rgb.shape
    image = bpy.data.images.new(target.name, w, h, float_buffer=True)
    image.colorspace_settings.name = "Non-Color"
    rgba = np.ones((h, w, 4), np.float32)
    rgba[:, :, :3] = rgb
    image.pixels.foreach_set(rgba.ravel())
    tex = mat.node_tree.nodes.new("ShaderNodeTexImage")
    tex.image = image
    mat.node_tree.links.new(tex.outputs[0], target)


def oak():
    image = bpy.data.images.load(bake_common.repo_path("src/assets/desk/white-oak.webp"))
    image.colorspace_settings.name = "Non-Color"
    pixels = np.empty(len(image.pixels), np.float32)
    image.pixels.foreach_get(pixels)
    data = pixels.reshape(image.size[1], image.size[0], 4)
    mat, inputs = material("Quarter cut, satin", (1, 1, 1), 0.45)
    grain = data[:, :, 2:3] - 0.5
    texture(mat, inputs["Base Color"], (np.array([0.88, 0.805, 0.70]) + grain * 0.16) ** 2.2)
    texture(mat, inputs["Roughness"], 0.38 + (data[:, :, 3:4] - 0.62) * 0.56)
    slope = (data[:, :, :2] * 255 - 128) / 1600
    normal = np.ones((*data.shape[:2], 3), np.float32)
    normal[:, :, :2] = slope * [-1, 1]
    coat = normal.copy()
    coat[:, :, :2] *= 0.18
    texture(mat, inputs["Coat Normal"], coat)
    inputs["Coat Weight"].default_value = 0.38
    inputs["Coat Roughness"].default_value = 0.35
    inputs["Anisotropic"].default_value = 0.72
    inputs["Anisotropic Rotation"].default_value = 0.25
    field = fibre_field(grain[::-1, :, 0])[::-1]
    axis = np.ones_like(field)
    axis[:, :, 1] = -np.clip(field[:, :, 0], -0.24, 0.24)
    axis[:, :, 2] = np.clip(field[:, :, 1], -0.10, 0.10)
    texture(mat, inputs["Tangent"], axis)
    normal[:, :, 0] -= np.repeat(np.repeat(axis[:, :, 2], 8, 0), 8, 1)
    texture(mat, inputs["Normal"], normal)
    return mat


def block(mat, x, y, dimensions, bevel, angle):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x, y, dimensions[2] / 2))
    obj = bpy.context.object
    obj.dimensions = dimensions
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.rotation_euler.z = angle
    obj.data.materials.append(mat)
    edge = obj.modifiers.new("Edge", "BEVEL")
    edge.width = bevel
    edge.segments = 8
    obj.modifiers.new("Normals", "WEIGHTED_NORMAL")


def panel(x, y, height, width, depth, watts):
    bpy.ops.object.light_add(type="AREA", location=(x, y, height))
    light = bpy.context.object
    light.data.shape = "RECTANGLE"
    light.data.size = width
    light.data.size_y = depth
    light.data.energy = watts
    return light


def bake_room():
    # Flat probes isolate the broad room response from the live pores and key.
    scene.render.resolution_x = scene.render.resolution_y = 256
    scene.render.image_settings.file_format = "OPEN_EXR"
    scene.world.color = (0, 0, 0)
    bpy.ops.object.camera_add(location=(0, 0, 2))
    scene.camera = bpy.context.object
    scene.camera.data.type = "ORTHO"
    scene.camera.data.ortho_scale = 1.6
    bpy.ops.mesh.primitive_plane_add(size=2)
    probe, inputs = material("Room probe", (1, 1, 1), 0.35)
    bpy.context.object.data.materials.append(probe)
    window = panel(-0.46, 0.48, 0.95, 1.45, 0.62, 4)
    panel(0.85, -0.18, 0.65, 0.32, 1.35, 0.55)
    skylight = panel(0.18, 0.12, 1.65, 0.66, 1.6, 2.4)
    # White bounce wall on the left, black flag opposite it. Keep both
    # outside the orthographic footprint but in the probe's reflection.
    for name, x, value in [("Bounce", -0.86, 0.87), ("Flag", 0.82, 0.012)]:
        board, _ = material(name, (value,) * 3, 0.9)
        block(board, x, 0, (0.02, 1.9, 0.58), 0.002, 0)

    def capture(name):
        scene.render.filepath = os.path.join(out, name + ".exr")
        bpy.ops.render.render(write_still=True)
        image = bpy.data.images.load(scene.render.filepath)
        samples = np.empty(len(image.pixels), np.float32)
        image.pixels.foreach_get(samples)
        light = samples.reshape(256, 256, 4)[::-1, :, 0]
        return np.rint(255 * light / light.max())

    tile = np.full((256, 256, 4), 255, np.uint8)
    tile[:, :, 0] = capture("day")
    inputs["Metallic"].default_value = 1
    tile[:, :, 2] = capture("satin")
    inputs["Metallic"].default_value = 0
    skylight.data.energy = 0.28
    window.location = (-0.6, 0.87, 0.53)
    window.data.size_y = 0.24
    tile[:, :, 1] = capture("night")
    bake_common.encode_webp(tile, bake_common.repo_path("src/assets/desk/oak-room.webp"))
    bake_common.write_manifests(__file__)


out = bake_common.opt("--out", "/tmp/oak-studio")
os.makedirs(out, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = "CYCLES"
prefs = bpy.context.preferences.addons["cycles"].preferences
if sys.platform == "darwin":
    prefs.compute_device_type = "METAL"
    prefs.refresh_devices()
    for device in prefs.devices:
        device.use = device.type == "METAL"
    scene.cycles.device = "GPU"
scene.cycles.samples = 48
scene.cycles.use_denoising = True
scene.cycles.max_bounces = 5
scene.render.resolution_x, scene.render.resolution_y = 1800, 900
scene.view_settings.view_transform = "Standard"
scene.world = bpy.data.worlds.new("Studio")
scene.world.color = (1.0, 1.0, 1.0)
if "--room" in sys.argv:
    bake_room()
    sys.exit(0)
bpy.ops.mesh.primitive_plane_add(size=1)
desk = bpy.context.object
desk.scale.y = 0.5
desk.data.materials.append(oak())
silver, metal = material("Satin silver", (0.55, 0.58, 0.62), 0.44)
metal["Metallic"].default_value = 1
block(silver, -0.29, 0.12, (0.25, 0.07, 0.013), 0.004, 0)
paper, _ = material("Uncoated paper", (0.93, 0.93, 0.92), 0.78)
block(paper, -0.31, -0.18, (0.21, 0.297, 0.002), 0.0004, 0.10)
panel(-0.34, 0.36, 0.85, 1.4, 0.52, 3.6)
key = panel(0, 0.025, 0.47, 0.17, 0.38, 0.72)
bpy.ops.object.camera_add(location=(0, 0, 1.2))
scene.camera = bpy.context.object
scene.camera.data.type = "ORTHO"
scene.camera.data.ortho_scale = 0.92
for name, x in [("left", -0.18), ("right", 0.23)]:
    key.location.x = x
    scene.render.filepath = os.path.join(out, f"oak-{name}.png")
    bpy.ops.render.render(write_still=True)
