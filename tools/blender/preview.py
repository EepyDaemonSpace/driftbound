"""Renders review views of a .blend. Run: blender --background <file.blend> --python tools/blender/preview.py -- <output folder>"""
import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector

out = Path(sys.argv[sys.argv.index("--") + 1]).resolve()
scene = bpy.context.scene
scene.render.engine = "BLENDER_WORKBENCH"
scene.render.resolution_x, scene.render.resolution_y = 1200, 600
scene.view_settings.view_transform = "Standard"
scene.world = scene.world or bpy.data.worlds.new("preview")
scene.world.color = (0.75, 0.75, 0.75)
shading = scene.display.shading
shading.color_type, shading.light, shading.show_cavity = "MATERIAL", "STUDIO", True
camera = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
scene.collection.objects.link(camera)
scene.camera = camera
target = Vector((0, 0, 0.62))


def shot(name, direction, scale=4.7, lens=None):
    camera.data.type = "PERSP" if lens else "ORTHO"
    camera.data.ortho_scale = scale
    if lens:
        camera.data.lens = lens
    camera.location = target + Vector(direction)
    camera.rotation_euler = (-Vector(direction)).to_track_quat("-Z", "Y").to_euler()
    scene.render.filepath = str(out / f"{name}.png")
    bpy.ops.render.render(write_still=True)


shot("side", (10, 0, 0))
shot("front", (0, 10, 0))
shot("rear", (0, -10, 0))
shot("top", (0.001, 0, 10), 9)
shot("front_quarter", (5.4, 6.6, 1.9), lens=62)
shot("rear_quarter", (-5.2, -6.8, 2.4), lens=62)
shading.light, shading.color_type, shading.single_color, shading.show_cavity = "FLAT", "SINGLE", (0, 0, 0), False
shot("silhouette", (10, 0, 0))
