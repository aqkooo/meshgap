"""Blender 5.2. Run from the repository root. All inputs are local GLBs."""
from pathlib import Path
import sys

import bpy
from mathutils import Matrix, Vector

ROOT = Path(__file__).resolve().parent
OUTPUT = Path.cwd() / "coverage" / "renders"
OUTPUT.mkdir(parents=True, exist_ok=True)
QUICK = "--quick" in sys.argv
GPU = "--gpu" in sys.argv


def aim(obj, target):
    obj.rotation_euler = (Vector(target) - obj.location).to_track_quat("-Z", "Y").to_euler()


def area(location, size, height, power, color):
    bpy.ops.object.light_add(type="AREA", location=location)
    lamp = bpy.context.object
    lamp.data.shape = "RECTANGLE"
    lamp.data.size = size
    lamp.data.size_y = height
    lamp.data.energy = power
    lamp.data.color = color
    aim(lamp, (0, 0, 0.15))


def render(scene, name, height):
    scene.render.resolution_x = 1040
    scene.render.resolution_y = height
    scene.render.filepath = str(OUTPUT / (name + ".png"))
    bpy.ops.render.render(write_still=True)


def studio(state):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(ROOT / (state + ".glb")))
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    if GPU:
        prefs = bpy.context.preferences.addons["cycles"].preferences
        prefs.compute_device_type = "OPTIX"
        prefs.refresh_devices()
        for device in prefs.devices:
            device.use = device.type == "OPTIX"
        scene.cycles.device = "GPU"
    scene.cycles.samples = 12 if QUICK else 96
    scene.cycles.use_denoising = True
    scene.cycles.seed = 21
    scene.cycles.max_bounces = 6
    scene.render.resolution_percentage = 50 if QUICK else 100
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
    scene.world = bpy.data.worlds.new("Softbox")
    scene.world.use_nodes = True
    world = next(n for n in scene.world.node_tree.nodes if n.type == "BACKGROUND")
    world.inputs["Color"].default_value = (0.18, 0.21, 0.26, 1)
    bpy.ops.mesh.primitive_plane_add(size=100)
    floor = bpy.context.object
    floor_mat = bpy.data.materials.new("Studio paper")
    floor_mat.diffuse_color = (0.47, 0.53, 0.595, 1)
    floor.data.materials.append(floor_mat)
    area((-0.36, -0.38, 0.59), 0.29, 0.48, 7, (1, 0.94, 0.88))
    area((0.42, -0.18, 0.32), 0.1, 0.39, 2.4, (0.78, 0.88, 1))
    area((0.10, 0.28, 0.51), 0.35, 0.18, 8, (0.88, 0.97, 1))
    bpy.ops.object.camera_add(location=(0.34, -0.96, 0.37))
    cam = scene.camera = bpy.context.object
    cam.data.clip_start = 0.001
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = 0.48
    aim(cam, (0, 0, 0.155))
    render(scene, state, 816)

    # Side profile of the two complete nodes. No section cut or displacement.
    for obj in scene.objects:
        if obj.type == "MESH":
            obj.hide_render = obj.name not in ("Chest | blue status indicator", "Chest | recessed control panel")
    assert sum(o.type == "MESH" and not o.hide_render for o in scene.objects) == 2
    tree = scene.world.node_tree
    path = tree.nodes.new("ShaderNodeLightPath")
    mix = tree.nodes.new("ShaderNodeMixRGB")
    mix.inputs[1].default_value = (0.13, 0.16, 0.20, 1)
    mix.inputs[2].default_value = (0.9, 1.1, 1.35, 1)
    tree.links.new(path.outputs["Is Camera Ray"], mix.inputs[0])
    tree.links.new(mix.outputs[0], world.inputs["Color"])
    cam.location = (0.12, -0.04795, 0.114)
    cam.rotation_euler = Matrix(((0, 0, 1), (0, -1, 0), (1, 0, 0))).to_euler()
    cam.data.ortho_scale = 0.0195
    render(scene, state + "-profile", 410)


for version in ("before", "after"):
    studio(version)
    if QUICK:
        break
