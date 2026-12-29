"""Shared Blender steps for Driftbound assets. Standards: design/art/asset-standards.md.

Author in meters with Z up and the car facing +Y; the glTF exporter turns that into the game's Y up, facing -Z.
"""
import json
import math
from pathlib import Path

import bmesh
import bpy

from quantize_glb import quantize

ROOT = Path(__file__).resolve().parents[2]


def vehicle_data(name):
    return json.loads((ROOT / "src/data" / f"{name}.json").read_text(encoding="utf-8"))


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.unit_settings.system = "METRIC"


def material(name, color, roughness=0.5, metallic=0.0, alpha=1.0):
    """color is sRGB hex; Blender stores linear. An alpha below 1 is see-through in the game."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    srgb = [int(color[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    linear = [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in srgb]
    shader = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    shader.inputs["Base Color"].default_value = (*linear, 1)
    shader.inputs["Roughness"].default_value = roughness
    shader.inputs["Metallic"].default_value = metallic
    shader.inputs["Alpha"].default_value = alpha
    m.diffuse_color = (*linear, alpha)
    return m


def mesh_object(name, verts, faces, mat, bevel=0.0, segments=2):
    """A mesh with outward normals, sharp edges kept above 30 degrees, and an optional bevel."""
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(mat)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    if bevel:
        b = obj.modifiers.new("bevel", "BEVEL")
        b.width, b.segments, b.limit_method, b.angle_limit = bevel, segments, "ANGLE", math.radians(30)
    return obj


def select(objects):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objects:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]


def finish(objects, name, smooth_angle=35):
    """Applies modifiers, joins the parts and sets smooth shading with sharp edges."""
    select(objects)
    bpy.ops.object.convert(target="MESH")
    if len(objects) > 1:
        bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    obj.name = obj.data.name = name
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(smooth_angle))
    return obj


def save(objects, folder, name, images="AUTO"):
    """Writes the .blend source and exports the GLB to staging, never to the runtime folder."""
    source = ROOT / "assets/source/blender" / folder / f"{name}.blend"
    staged = ROOT / "assets/staging" / folder / f"{name}.glb"
    bpy.context.preferences.filepaths.save_version = 3  # keeps older versions as .blend1 to .blend3
    bpy.ops.wm.save_as_mainfile(filepath=str(source))
    select(objects)
    bpy.ops.export_scene.gltf(filepath=str(staged), export_format="GLB", use_selection=True, export_apply=True, export_yup=True, export_image_format=images, export_image_quality=90)
    quantize(staged)
    print(f"ASSET {name}: {sum(len(p.vertices) - 2 for o in objects for p in o.data.polygons)} triangles, {staged.stat().st_size / 1024:.0f} KB, {staged}")
