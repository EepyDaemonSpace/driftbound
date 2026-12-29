"""Exports a car for Godot: the same .blend, without the mesh compression Godot's importer does not list.

    blender -b assets/source/blender/vehicles/vehicle_silvia_s15_drift.blend --python-exit-code 1 --python tools/blender/export_godot_glb.py -- godot/assets/vehicles/vehicle_silvia_s15_drift.glb
"""
import sys

import bpy

cars = [o for o in bpy.data.objects if o.type == "MESH" and o.name.startswith("VEH_")]
assert len(cars) == 5, f"expected a body and four wheels, found {[o.name for o in cars]}"
for o in bpy.data.objects:
    o.select_set(o in cars)
# The same options as save() in pipeline.py.
bpy.ops.export_scene.gltf(filepath=sys.argv[sys.argv.index("--") + 1], export_format="GLB", use_selection=True, export_apply=True, export_yup=True, export_image_format="AUTO", export_image_quality=90)
