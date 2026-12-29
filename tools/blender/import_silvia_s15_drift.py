"""Fits "Nissan S15 Drift [FREE]" by autoNgraphic (CC BY 4.0, see assets/provenance.yaml) to the game.

Run: blender --background --python tools/blender/import_silvia_s15_drift.py

This keeps everything a player can see at full detail: shell, lamps, cockpit, exhaust, intercooler and wheels. It adds a hood
(the download has none), a floor and a plain plate, and drops the hidden engine, badges, printed logos, a cushion with a real
person's photo, and the parts whose names point at commercial games (nfsframe, vehicle_generic_detail2).
"""
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
import surface_maps as maps
from pipeline import ROOT, clear_scene, finish, material, mesh_object, select, vehicle_data

ID = "silvia_s15_drift"
data = vehicle_data("vehicle_coupe")
RADIUS, BASE = data["wheel_radius_m"], data["wheelbase_m"]
FRONT_AXLE, REAR_AXLE, HUB_Z = 1.36, -1.55, -0.2375  # in the download's own units
RIDE_LIFT = 0.052  # the download sits almost on the ground; suspension travel needs the room

clear_scene()
bpy.ops.import_scene.gltf(filepath=str(ROOT / "assets/source/downloaded/nissan_s15_drift_free.glb"))
source = {}
for o in [o for o in bpy.data.objects if o.type == "MESH"]:
    o.data.transform(o.matrix_world)
    o.parent, o.matrix_world = None, Matrix()
    source[int(o.name.split("_")[1])] = o



def textured(mat, number, size, tint=None):
    """Gives a material a downloaded part's color image, multiplied by `tint` when there is one."""
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    tex = nodes.new("ShaderNodeTexImage")
    tex.image = next(n.image for n in source[number].data.materials[0].node_tree.nodes if n.type == "TEX_IMAGE" and n.outputs["Color"].links)
    if tex.image.size[0] > size:
        tex.image.scale(size, size)
    color = next(n for n in nodes if n.type == "BSDF_PRINCIPLED").inputs["Base Color"]
    out = tex.outputs["Color"]
    if tint:
        mix = nodes.new("ShaderNodeMix")
        mix.data_type, mix.blend_type = "RGBA", "MULTIPLY"
        mix.inputs["Factor"].default_value = 1
        links.new(out, mix.inputs["A"])
        mix.inputs["B"].default_value = color.default_value
        out = mix.outputs["Result"]
    links.new(out, color)
    return mat


def color_image(number):
    return next(n.image for n in source[number].data.materials[0].node_tree.nodes if n.type == "TEX_IMAGE" and n.outputs["Color"].links)


def original(number, name, roughness, metallic=0.0):
    """A material that keeps a downloaded part's own picture."""
    return textured(material(name, "#ffffff", roughness, metallic), number, 1024)


def paint_over(number, left, top, right, bottom, color):
    """Covers a printed logo in a part's picture. The edges are fractions of the picture from its top left."""
    img = color_image(number)
    w, h = img.size
    px = np.empty(w * h * 4, np.float32)
    img.pixels.foreach_get(px)
    px = px.reshape(h, w, 4)
    px[int((1 - bottom) * h):int((1 - top) * h), int(left * w):int(right * w), :3] = color
    img.pixels.foreach_set(px.ravel())
    img.pack()


lights, rotor = color_image(17), color_image(69)
# The body, wheel and disc images hold baked shading, no logos.
paint = textured(material("paint", "#123a9c", 0.28, 0.45), 27, 2048, tint=True)
coat = next(n for n in paint.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
coat.inputs["Coat Weight"].default_value, coat.inputs["Coat Roughness"].default_value = 1, 0.04
trim = material("trim", "#121316", 0.6)
plate = material("plate", "#d6d8d6", 0.5)
interior = material("interior", "#24262b", 0.85)
glass = material("glass", "#0c1116", 0.05, 0.0, 0.42)
lens = material("lens", "#aab4ba", 0.03, 0.0, 0.12)
rim = textured(material("rim", "#a9adb3", 0.25, 0.75), 37, 1024, tint=True)
metal = material("metal", "#b4b8bd", 0.3, 0.85)
disc = textured(material("disc", "#ffffff", 0.3, 0.6), 69, 512)
lamp, brake_light = textured(material("lamp", "#ffffff", 0.2, 0.2), 17, 1024), textured(material("brake_light", "#ffffff", 0.2), 17, 1024)


tire = material("tire", "#ffffff", 0.8)
tire_color, tire_normal, tire_rough = maps.tire_maps()
shader = next(n for n in tire.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
node = tire.node_tree.nodes.new("ShaderNodeTexImage")
node.image = tire_color
tire.node_tree.links.new(node.outputs["Color"], shader.inputs["Base Color"])
maps.add_maps(tire, tire_normal, tire_rough)
hide = abs(maps.noise(256, 9, 22, 1))  # leather: rounded pads between creases
maps.add_maps(interior, maps.normal_image("interior_normal", np.minimum(hide, 1.1), 1.6), maps.roughness_image("interior_rough", 0.88 - 0.16 * np.minimum(hide, 1.1)))
plastic = maps.noise(256, 26, 60, 2)
maps.add_maps(trim, maps.normal_image("trim_normal", plastic, 0.22), maps.roughness_image("trim_rough", np.clip(0.6 + 0.05 * plastic, 0, 1)))
flake = maps.noise(256, 3, 8, 3) * 0.12 + maps.noise(256, 50, 120, 4) * 0.02  # a faint orange peel and metal flake
maps.add_maps(paint, maps.normal_image("paint_normal", flake, 0.5), tiles=40)
lamp_normal = maps.normal_image("lamp_normal", maps.blur(maps.luminance(lights), 2), 2.5)
maps.add_maps(lamp, lamp_normal)
maps.add_maps(brake_light, lamp_normal)
maps.add_maps(disc, maps.normal_image("disc_normal", maps.blur(maps.luminance(rotor), 1), 2.0))


paint_over(8, 0.46, 0.04, 0.58, 0.48, (0.72, 0.74, 0.77))  # the intercooler's maker
paint_over(22, 0.5, 0.46, 0.8, 0.9, (0.02, 0.02, 0.03))  # the seat's sponsors
suede, leather, carpet = original(35, "suede", 0.95), original(58, "leather", 0.55), original(56, "carpet", 1.0)
dashboard, panels, seat = original(15, "dashboard", 0.8), original(65, "panels", 0.85), original(22, "seat", 0.9)
wheel_suede, harness, belt = original(21, "wheel_suede", 0.75), original(7, "harness", 0.8), original(4, "belt", 0.8)
gauges, pedals, switches = original(11, "gauges", 0.4), original(12, "pedals", 0.35, 0.6), original(57, "switches", 0.6)
indicators, dice, cooler = original(64, "indicators", 0.25), original(20, "dice", 0.7), original(8, "cooler", 0.35, 0.8)
screen, mirror, red = material("screen", "#0a0d14", 0.1), material("mirror", "#dfe3e6", 0.03, 1.0), material("red", "#8a1210", 0.45)
# shortcut: the dice hang still, give them their own object when small things in the cockpit should swing.


def take(number, mat, triangles=10**9, smallest=0.0, where=None, name=None):
    """A reduced copy of one downloaded part. Drops loose pieces under `smallest` and faces outside `where`."""
    mesh = source[number].data.copy()
    bm = bmesh.new()
    bm.from_mesh(mesh)
    if where:
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if not where(f.calc_center_median())], context="FACES")
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0003)
    seen, small = set(), []
    for start in bm.verts:
        if start in seen or not smallest:
            continue
        seen.add(start)
        island, queue = [], [start]
        while queue:
            v = queue.pop()
            island.append(v)
            for e in v.link_edges:
                w = e.other_vert(v)
                if w not in seen:
                    seen.add(w)
                    queue.append(w)
        size = Vector(max(v.co[i] for v in island) - min(v.co[i] for v in island) for i in range(3)).length
        small += island if size < smallest else []
    bmesh.ops.delete(bm, geom=small, context="VERTS")
    bmesh.ops.triangulate(bm, faces=bm.faces)
    count = len(bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    if mesh.has_custom_normals:
        mesh.attributes.remove(mesh.attributes["custom_normal"])
    mesh.materials.clear()
    mesh.materials.append(mat)
    obj = bpy.data.objects.new(name or f"part_{number}", mesh)
    bpy.context.scene.collection.objects.link(obj)
    if count > triangles:
        d = obj.modifiers.new("reduce", "DECIMATE")
        d.ratio = triangles / count
    return obj


def box(name, low, high, mat, bevel=0.0):
    x, y, z = zip(low, high)
    verts = [(x[i], y[j], z[k]) for i in (0, 1) for j in (0, 1) for k in (0, 1)]
    return mesh_object(name, verts, [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)], mat, bevel, 1)


def hood():
    """The missing hood: a smooth surface through the fenders, bumper and lamps around the opening."""
    def tree(*numbers):
        verts, faces = [], []
        for n in numbers:
            base = len(verts)
            verts += [v.co for v in source[n].data.vertices]
            faces += [tuple(base + i for i in p.vertices) for p in source[n].data.polygons]
        return BVHTree.FromPolygons(verts, faces)

    shell, around = tree(27, 28), tree(27, 28, 34)
    down = lambda t, x, y: t.ray_cast(Vector((x, y, 2)), Vector((0, 0, -1)))[0]
    is_edge = lambda t, x, y: (h := down(t, x, y)) is not None and h.z > -0.13

    def reach(test, start, stop, step=0.002):
        v = start
        while v < stop and not test(v):
            v += step
        return v

    gap = 0.006
    ys = np.linspace(0.9, 1.94, 27)
    side = np.array([min(reach(lambda x: is_edge(shell, s * x, y), 0.6, 0.84) for s in (-1, 1)) for y in ys])
    half = lambda y: float(np.interp(y, ys, side)) - gap
    front = lambda x: min(reach(lambda y: is_edge(around, s * abs(x), y), 1.9, 2.42) for s in (-1, 1)) - gap
    rear = lambda x: 0.985 - 0.09 * (x / 0.8) ** 2

    known = []
    for y in np.arange(0.86, 1.95, 0.09):
        for extra in (0.012, 0.035, 0.06):
            x = half(y) + gap + extra
            z = np.mean([down(shell, s * x, y).z for s in (-1, 1)])
            known += [(x, y, z), (-x, y, z)]
    for x in np.arange(0, 0.36, 0.07):
        for extra in (0.012, 0.03):
            y = front(x) + gap + extra
            hit = down(shell, x, y)
            known += [(x, y, hit.z), (-x, y, hit.z)][: 2 if x else 1]
    known += [(0, 2.05, 0.085), (0, 1.75, 0.165), (0, 1.4, 0.222), (0, 1.1, 0.262), (0, 0.93, 0.282)]
    known += [(s * 0.45, 0.92, 0.272) for s in (-1, 1)]
    known = np.array(known)

    def kernel(a, b):  # thin-plate spline: the smoothest sheet through the known points
        r2 = ((a[:, None] - b[None]) ** 2).sum(-1)
        return 0.5 * r2 * np.log(r2 + 1e-12)

    p, n = known[:, :2], len(known)
    flat = np.c_[np.ones(n), p]
    system = np.block([[kernel(p, p) + 2e-4 * np.eye(n), flat], [flat.T, np.zeros((3, 3))]])
    weights = np.linalg.solve(system, np.r_[known[:, 2], 0, 0, 0])
    nu, nv = 36, 30
    grid = []
    for u in np.linspace(-1, 1, nu + 1):
        end = front(u * 0.78)
        for t in np.linspace(0, 1, nv + 1):
            y = rear(u * 0.8) + (end - rear(u * 0.8)) * t
            grid.append((u * half(y), y))
    grid = np.array(grid)
    z = np.c_[kernel(grid, p), np.ones(len(grid)), grid] @ weights + 0.002
    verts = [(x, y, h) for (x, y), h in zip(grid, z)]
    at = lambda i, k: i * (nv + 1) + k
    faces = [(at(i, k), at(i + 1, k), at(i + 1, k + 1), at(i, k + 1)) for i in range(nu) for k in range(nv)]
    ring = [at(i, 0) for i in range(nu)] + [at(nu, k) for k in range(nv)] + [at(i, nv) for i in range(nu, 0, -1)] + [at(0, k) for k in range(nv, 0, -1)]
    base = len(verts)
    verts += [(verts[i][0], verts[i][1], verts[i][2] - 0.03) for i in ring]  # a folded edge, so the gap reads as a panel line
    faces += [(ring[j], base + j, base + (j + 1) % len(ring), ring[(j + 1) % len(ring)]) for j in range(len(ring))]
    print("HOOD", {round(y, 2): round(half(y), 3) for y in (0.95, 1.4, 1.9)}, {x: round(front(x), 3) for x in (0, 0.3, 0.45, 0.6, 0.75)})
    obj = mesh_object("hood", verts, faces, paint)
    for corner in obj.data.uv_layers.new(name="UVMap").data:
        corner.uv = (0.5, 0.5)  # an unshaded spot of the body image
    return obj


rear_lamps = take(17, lamp)
rear_lamps.data.materials.append(brake_light)
uv = rear_lamps.data.uv_layers.active.data
for face in rear_lamps.data.polygons:  # the red reflector is the top left of the lamp texture
    u, v = (sum(uv[i].uv[k] for i in face.loop_indices) / face.loop_total for k in (0, 1))
    face.material_index = int(u % 1 < 0.47 and v % 1 > 0.53)

exhaust = take(10, metal)
exhaust.data.materials.append(trim)
shade = maps.luminance(color_image(10))
uv = exhaust.data.uv_layers.active.data
for face in exhaust.data.polygons:  # the download paints the inside of the pipe black
    u, v = (sum(uv[i].uv[k] for i in face.loop_indices) / face.loop_total % 1 for k in (0, 1))
    face.material_index = int(shade[int(v * shade.shape[0]), int(u * shade.shape[1])] < 0.12)

window = lambda c: -2.3 < c.y < 1.6
parts = [
    take(27, paint), take(28, paint), hood(),
    take(34, glass, where=window), take(34, lens, where=lambda c: not window(c)),
    take(30, trim, where=lambda c: c.y < 0.9),  # door frames and trunk walls, seen as dark panel gaps
    take(33, trim), take(68, trim), take(41, trim), take(42, trim), take(44, trim), take(45, trim), take(36, trim),
    take(59, metal), take(53, metal, where=lambda c: abs(c.x) < 0.7), take(31, metal, where=lambda c: c.y > 1.9), take(61, mirror), take(67, red),
    rear_lamps, take(18, brake_light), take(64, indicators), exhaust, take(8, cooler),
    take(35, suede), take(58, leather), take(56, carpet), take(9, carpet), take(15, dashboard), take(65, panels), take(66, panels), take(22, seat),
    take(5, interior), take(43, interior), take(2, trim, where=lambda c: c.y < 0.9), take(14, screen), take(11, gauges), take(12, pedals), take(57, switches),
    take(21, wheel_suede, 16000), take(7, harness), take(4, belt), take(20, dice),
    box("floor", (-0.72, -2.3, -0.47), (0.72, 2.1, -0.43), trim), box("engine_bay", (-0.6, 0.95, -0.44), (0.6, 1.95, -0.02), trim),
    box("nose_tray", (-0.62, 2.1, -0.45), (0.62, 2.33, -0.43), trim), box("nose_fill", (-0.72, 1.95, -0.44), (0.72, 2.12, -0.13), trim), box("rear_fill", (-0.62, -2.3, -0.44), (0.62, -1.1, -0.1), trim),
    box("plate", (-0.17, -2.672, -0.25), (0.17, -2.655, -0.09), plate, 0.004),
]
scale = BASE / (FRONT_AXLE - REAR_AXLE)
body = finish(parts, f"VEH_{ID}_Body", 32)
body.data.transform(Matrix.Translation((0, 0, RADIUS + RIDE_LIFT)) @ Matrix.Scale(scale, 4) @ Matrix.Translation((0, -(FRONT_AXLE + REAR_AXLE) / 2, -HUB_Z)))

def box_uv(obj, mats, size):
    """Maps grain straight on from the nearest side, one tile per `size` meters."""
    layer, me = obj.data.uv_layers["UVMap"].data, obj.data
    for face in me.polygons:
        if me.materials[face.material_index] in mats:
            skip = max(range(3), key=lambda i: abs(face.normal[i]))
            a, b = [i for i in range(3) if i != skip]
            for i in face.loop_indices:
                co = me.vertices[me.loops[i].vertex_index].co
                layer[i].uv = (co[a] / size, co[b] / size)


box_uv(body, (trim, interior), 0.08)


# One wheel, straightened (the download's are cambered) and used at all four corners.
corner = lambda c: c.x > 0 and c.y < 0
wheel_parts = [
    take(37, rim), take(72, tire, where=corner), take(71, tire, where=corner),
    take(47, metal, 7000), take(46, metal, where=corner), take(69, disc, where=corner),
]
rubber = np.array([v.co for o in wheel_parts[1:3] for v in o.data.vertices])
middle = (rubber.min(0) + rubber.max(0)) / 2
axis = Vector(np.linalg.svd(rubber - rubber.mean(0), full_matrices=False)[2][2])
axis = axis if axis.x > 0 else -axis
wheel = finish(wheel_parts, "wheel", 32)
wheel.data.transform(axis.rotation_difference(Vector((1, 0, 0))).to_matrix().to_4x4() @ Matrix.Translation(-Vector(middle)))
co = np.array([v.co for v in wheel.data.vertices])
wheel.data.transform(Matrix.Translation(-Vector((co.min(0) + co.max(0)) / 2)))
reach = max(math.hypot(v.co.y, v.co.z) for v in wheel.data.vertices)
wheel.data.transform(Matrix.Diagonal((scale, RADIUS / reach, RADIUS / reach, 1)))
print("WHEEL axis", tuple(round(a, 3) for a in axis), "width", round((co.max(0) - co.min(0))[0] * scale, 3))


def tire_uv(obj, pitches=36):
    """Wraps the tread and sidewall patterns around the wheel."""
    layer, me = obj.data.uv_layers["UVMap"].data, obj.data
    faces = [f for f in me.polygons if me.materials[f.material_index] == tire]
    spots = [me.vertices[i].co for f in faces for i in f.vertices]
    left, right = min(c.x for c in spots), max(c.x for c in spots)
    inner = min(math.hypot(c.y, c.z) for c in spots)
    for f in faces:
        c = f.center
        on_tread = (f.normal.y * c.y + f.normal.z * c.z) / math.hypot(c.y, c.z) > 0.72 and math.hypot(c.y, c.z) > inner + 0.6 * (RADIUS - inner)
        start = math.atan2(c.z, c.y)
        for i in f.loop_indices:
            co = me.vertices[me.loops[i].vertex_index].co
            turn = (math.atan2(co.z, co.y) - start + math.pi) % (2 * math.pi) - math.pi  # no jump across the seam
            v = 0.62 * (co.x - left) / (right - left) if on_tread else 0.66 + 0.33 * (math.hypot(co.y, co.z) - inner) / (RADIUS - inner)
            layer[i].uv = ((start + turn) / (2 * math.pi) * pitches, v)


tire_uv(wheel)
wheels = []
for tag, x, y in (("FL", -1, 1), ("FR", 1, 1), ("RL", -1, -1), ("RR", 1, -1)):
    mesh = wheel.data.copy()
    if x < 0:
        mesh.transform(Matrix.Rotation(math.pi, 4, "Z"))
    o = bpy.data.objects.new(f"VEH_{ID}_Wheel_{tag}", mesh)
    o.location = (x * data["track_width_front_m" if y > 0 else "track_width_rear_m"] / 2, y * BASE / 2, RADIUS)
    bpy.context.scene.collection.objects.link(o)
    wheels.append(o)
for o in [*source.values(), wheel, *[o for o in bpy.data.objects if o.type == "EMPTY"]]:
    bpy.data.objects.remove(o)
bpy.data.orphans_purge(do_recursive=True)
name = f"vehicle_{ID}"
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT / "assets/source/blender/vehicles" / f"{name}.blend"), compress=True)
select([body, *wheels])
out = ROOT / "godot/assets/vehicles" / f"{name}.glb"
bpy.ops.export_scene.gltf(filepath=str(out), export_format="GLB", use_selection=True, export_apply=True, export_yup=True, export_image_format="AUTO")
print(f"ASSET {name}: {sum(len(p.vertices) - 2 for o in (body, *wheels) for p in o.data.polygons)} triangles, {out.stat().st_size / 1024:.0f} KB")
