"""Fits "Nissan S15 Drift [FREE]" by autoNgraphic (CC BY 4.0, see assets/provenance.yaml) to the game.

Run: blender --background --python-exit-code 1 --python tools/blender/import_silvia_s15_drift.py

The car is the download as it is: its meshes, normals, materials and pictures. This only scales it, makes the wheels parts of
their own, and leaves out what the user did not want: logos, a cushion with a real person's photo, and the parts of doubtful
origin (nfsframe, vehicle_generic_detail2, and the steering wheel, which gets a plain replacement).
"""
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from pipeline import ROOT, clear_scene, material, mesh_object, select, vehicle_data

ID = "silvia_s15_drift"
data = vehicle_data("vehicle_coupe")
RADIUS, BASE = data["wheel_radius_m"], data["wheelbase_m"]
FRONT_AXLE, REAR_AXLE, HUB_Z = 1.36, -1.55, -0.2375  # in the download's own units
SCALE = BASE / (FRONT_AXLE - REAR_AXLE)
RIDE_LIFT = 0.01  # nearly as low as the download
LEFT_OUT = {"logo", "enginetags", "thrash", "pillownaoki", "nfsframe", "vehicle_generic_detail2", "red_steeringwheel", "licensePlatejp"}
WHEEL = {"blitz03", "blitz_bolts", "blitz_bolts_gold", "blitz_cap", "tire__spec", "tire2__spec", "rotor"}
GAME_NAMES = {"BODY": "paint", "blitz03": "rim", "lights_lod0": "lamp", "WINDOWS": "glass"}  # godot/src/vehicle/car_model.gd looks for these

clear_scene()
bpy.ops.import_scene.gltf(filepath=str(ROOT / "assets/source/downloaded/nissan_s15_drift_free.glb"))
parts = {}
for o in [o for o in bpy.data.objects if o.type == "MESH"]:
    o.data.transform(o.matrix_world)
    o.parent, o.matrix_world = None, Matrix()
    parts.setdefault(o.data.materials[0].name, []).append(o)


def cover(name, left, top, right, bottom, color=None):
    """Paints over a printed logo in a material's picture. The edges are fractions of the picture from its top left.
    Without a color, each row runs on from its left edge to its right one."""
    img = next(n.image for n in parts[name][0].data.materials[0].node_tree.nodes if n.type == "TEX_IMAGE" and n.outputs["Color"].links)
    w, h = img.size
    px = np.empty(w * h * 4, np.float32)
    img.pixels.foreach_get(px)
    px = px.reshape(h, w, 4)
    rows, a, b = slice(int((1 - bottom) * h), int((1 - top) * h)), int(left * w), int(right * w)
    share = np.linspace(0, 1, b - a)[None, :, None]
    px[rows, a:b, :3] = color or px[rows, a - 1:a, :3] * (1 - share) + px[rows, b:b + 1, :3] * share
    img.pixels.foreach_set(px.ravel())
    img.pack()


cover("intercooler_mishimoto", 0.46, 0.04, 0.58, 0.48, (0.86, 0.87, 0.93))
cover("seatdriver", 0.5, 0.46, 0.8, 0.9, (0.02, 0.02, 0.03))
cover("seatdriver", 0.75, 0.38, 0.95, 0.45, (0.02, 0.02, 0.03))
cover("exh_hks", 0.52, 0.76, 0.66, 0.94)
cover("pedals", 0.3, 0.33, 0.5, 0.41, (0.3, 0.3, 0.3))
cover("turboisolation", 0.31, 0.49, 0.4, 0.6, (0.03, 0.03, 0.03))
cover("tire__spec", 0.25, 0.0, 0.75, 0.075, (0.05, 0.05, 0.05))
cover("tire__spec", 0.25, 0.92, 0.75, 1.0, (0.05, 0.05, 0.05))
cover("blitz_cap", 0, 0, 1, 1, (0.01, 0.01, 0.012))
cover("pioneer_avh", 0, 0, 1, 1, (0.012, 0.014, 0.02))


def only(o, where):
    """Keeps the faces whose middle passes, with their normals."""
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if not where(f.calc_center_median())], context="FACES")
    bm.to_mesh(o.data)
    bm.free()
    return o


def copy(o):
    n = bpy.data.objects.new(o.name + "_copy", o.data.copy())
    bpy.context.scene.collection.objects.link(n)
    return n


def join(objects, name):
    select(objects)
    bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = o.data.name = name
    return o


def axle(objects):
    """The middle of a wheel and the direction of its axle, pointing right."""
    co = np.array([v.co for o in objects for v in o.data.vertices])
    middle = (co.min(0) + co.max(0)) / 2
    axis = Vector(np.linalg.svd(co - co.mean(0), full_matrices=False)[2][2])
    return Vector(middle), axis if axis.x > 0 else -axis


def corner(x, y):
    return lambda c: c.x * x > 0.6 and c.y * y > 0


for x, y, tag in ((1, 1, "FR"), (1, -1, "RR")):
    middle, axis = axle([only(copy(o), corner(x, y)) for o in parts["blitz03"] if (o.data.vertices[0].co.x > 0) == (x > 0) and (o.data.vertices[0].co.y > 0) == (y > 0)])
    print("STANCE", tag, "track", round(2 * middle.x * SCALE, 3), "camber", round(math.degrees(math.asin(axis.z)), 2), "toe", round(math.degrees(math.asin(axis.y)), 2))

# One wheel, straightened (the download's lean) and used at all four corners.
wheel = join([only(copy(o), corner(1, -1)) for name in sorted(WHEEL) for o in parts[name]], "wheel")
rubber = [only(copy(o), corner(1, -1)) for o in parts["tire__spec"]]
middle, axis = axle(rubber)
track = 2 * middle.x * SCALE
wheel.data.transform(axis.rotation_difference(Vector((1, 0, 0))).to_matrix().to_4x4() @ Matrix.Translation(-middle))
co = np.array([v.co for v in wheel.data.vertices])
wheel.data.transform(Matrix.Translation(-Vector((0, (co[:, 1].min() + co[:, 1].max()) / 2, (co[:, 2].min() + co[:, 2].max()) / 2))))
reach = max(math.hypot(v.co.y, v.co.z) for v in wheel.data.vertices)
wheel.data.transform(Matrix.Diagonal((SCALE, RADIUS / reach, RADIUS / reach, 1)))

old = np.array([v.co for v in parts["red_steeringwheel"][0].data.vertices])
hub = Vector((old.min(0) + old.max(0)) / 2)
turn = Vector(np.linalg.svd(old - old.mean(0), full_matrices=False)[2][2])
turn = turn if turn.y < 0 else -turn  # toward the driver
grip = material("steering_wheel", "#141416", 0.85)
bpy.ops.mesh.primitive_torus_add(major_radius=0.185, minor_radius=0.016, major_segments=64, minor_segments=16)
steering = [bpy.context.object]
steering[0].data.materials.append(grip)
bpy.ops.object.shade_smooth()
for angle in (0, 120, 240):
    a = math.radians(angle - 90)
    way, side = Vector((math.cos(a), math.sin(a), 0)), Vector((-math.sin(a), math.cos(a), 0)) * 0.018
    corners = [way * r + side * s + Vector((0, 0, z)) for r, z0 in ((0.02, -0.03), (0.18, 0)) for s in (-1, 1) for z in (z0 - 0.003, z0 + 0.003)]
    steering.append(mesh_object(f"spoke{angle}", corners, [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)], grip))
bpy.ops.mesh.primitive_cylinder_add(radius=0.035, depth=0.05, location=(0, 0, -0.03))
steering.append(bpy.context.object)
steering[-1].data.materials.append(grip)
steering = join(steering, "steering")
up = (Vector((0, 0, 1)) - turn * turn.z).normalized()  # so one spoke points straight down
steering.data.transform(Matrix.Translation(hub) @ Matrix((up.cross(turn), up, turn)).transposed().to_4x4())

# The red lamps light up when braking: they are the top left of the lamps' picture.
lamps = parts["lights_lod0"][0]
glow = lamps.data.materials[0].copy()
glow.name = "brake_light"
lamps.data.materials.append(glow)
uv = lamps.data.uv_layers.active.data
for face in lamps.data.polygons:
    u, v = (sum(uv[i].uv[k] for i in face.loop_indices) / face.loop_total for k in (0, 1))
    face.material_index = int(u % 1 < 0.47 and v % 1 > 0.53)

plate = material("plate", "#d6d8d6", 0.5)
x, y, z = zip((-0.17, -2.672, -0.25), (0.17, -2.655, -0.09))
plate = mesh_object("plate", [(a, b, c) for a in x for b in y for c in z], [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)], plate)

body = [o for name, group in parts.items() if name not in LEFT_OUT | WHEEL for o in group]
hubs = lambda c: abs(c.x) < 0.7 or not (abs(c.y - FRONT_AXLE) < 0.35 or abs(c.y - REAR_AXLE) < 0.35)
for o in parts["brushed_metal"]:
    only(o, hubs)  # what sits inside the wheels would stay behind when they move
body = join([*body, steering, plate], f"VEH_{ID}_Body")
body.data.transform(Matrix.Translation((0, 0, RADIUS + RIDE_LIFT)) @ Matrix.Scale(SCALE, 4) @ Matrix.Translation((0, -(FRONT_AXLE + REAR_AXLE) / 2, -HUB_Z)))

wheels = []
for tag, x, y in (("FL", -1, 1), ("FR", 1, 1), ("RL", -1, -1), ("RR", 1, -1)):
    turned = data["track_width_front_m" if y > 0 else "track_width_rear_m"]
    mesh = wheel.data.copy()
    mesh.transform(Matrix.Translation(((track - turned) / 2, 0, 0)))  # as wide as the download; the physics keeps its own track
    if x < 0:
        mesh.transform(Matrix.Rotation(math.pi, 4, "Z"))
    o = bpy.data.objects.new(f"VEH_{ID}_Wheel_{tag}", mesh)
    o.location = (x * turned / 2, y * BASE / 2, RADIUS)
    bpy.context.scene.collection.objects.link(o)
    wheels.append(o)
for o in [o for o in bpy.data.objects if o not in (body, *wheels)]:
    bpy.data.objects.remove(o)
bpy.data.orphans_purge(do_recursive=True)
for m in bpy.data.materials:
    m.name = GAME_NAMES.get(m.name, m.name)
for img in bpy.data.images:
    print("IMAGE", img.name, tuple(img.size))

name = f"vehicle_{ID}"
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT / "assets/source/blender/vehicles" / f"{name}.blend"), compress=True)
select([body, *wheels])
out = ROOT / "godot/assets/vehicles" / f"{name}.glb"
bpy.ops.export_scene.gltf(filepath=str(out), export_format="GLB", use_selection=True, export_apply=True, export_yup=True, export_image_format="AUTO")
low = min(v.co.z for v in body.data.vertices)
print(f"ASSET {name}: {sum(len(p.vertices) - 2 for o in (body, *wheels) for p in o.data.polygons)} triangles, {out.stat().st_size / 1024:.0f} KB, clearance {low * 1000:.0f} mm")
