"""Draws the plants' pictures: a fir spray and a leafy twig rendered from modeled needles and leaves, bark, and the flat
pictures that stand in for whole trees far away.

Run: blender --background --python-exit-code 1 --python tools/blender/plants.py, then import and rebuild the map.

Writes godot/assets/textures/plants/. The shapes in plants.glb set where each picture goes: quarters for needles, leaves,
bark and stone, with v running down the picture and a spray's stem starting at the top.
"""
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import bpy
import numpy as np
from mathutils import Matrix
import surface_maps as maps
from pipeline import ROOT, clear_scene

OUT = ROOT / "godot/assets/textures/plants"
TMP = Path(bpy.app.tempdir)
CELL, CARD = 1024, 512
rng = np.random.default_rng(29)
clear_scene()
scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.cycles.samples, scene.cycles.use_denoising = 32, False
scene.render.film_transparent = True
scene.render.image_settings.color_mode = "RGBA"
camera = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
camera.data.type, camera.data.clip_end = "ORTHO", 100
scene.collection.objects.link(camera)
scene.camera = camera


def load(path):
    """A picture's stored values from 0 to 1, top row first."""
    img = bpy.data.images.load(str(path), check_existing=False)
    img.colorspace_settings.name, img.alpha_mode = "Non-Color", "CHANNEL_PACKED"
    px = np.empty(img.size[0] * img.size[1] * 4, np.float32)
    img.pixels.foreach_get(px)
    px = px.reshape(img.size[1], img.size[0], 4)[::-1].copy()
    bpy.data.images.remove(img)
    return px


def save(px, name):
    img = bpy.data.images.new(name, px.shape[1], px.shape[0], alpha=True)
    img.colorspace_settings.name, img.alpha_mode = "Non-Color", "CHANNEL_PACKED"
    img.pixels.foreach_set(np.clip(px[::-1], 0, 1).astype(np.float32).ravel())
    img.filepath_raw, img.file_format = str(OUT / f"{name}.png"), "PNG"
    img.save()


def fill_holes(px):
    """Runs the color on under the holes, so edges keep their color when the picture shrinks."""
    levels = [np.dstack([px[..., :3] * px[..., 3:], px[..., 3]])]
    while levels[-1].shape[0] > 1:
        p = levels[-1]
        levels.append((p[::2, ::2] + p[1::2, ::2] + p[::2, 1::2] + p[1::2, 1::2]) / 4)
    under = levels[-1][..., :3] / np.maximum(levels[-1][..., 3:], 1e-6)
    for p in levels[-2::-1]:
        under = under.repeat(2, 0).repeat(2, 1)
        a = np.minimum(1, p[..., 3:] * 4)
        under = under * (1 - a) + p[..., :3] / np.maximum(p[..., 3:], 1e-6) * a
    return np.dstack([under, px[..., 3]])


def mesh(name, verts, faces, colors=None, uvs=None):
    me = bpy.data.meshes.new(name)
    me.vertices.add(len(verts))
    me.vertices.foreach_set("co", np.asarray(verts, np.float32).ravel())
    n = faces.shape[1]
    me.loops.add(faces.size)
    me.loops.foreach_set("vertex_index", faces.ravel())
    me.polygons.add(len(faces))
    me.polygons.foreach_set("loop_start", np.arange(0, faces.size, n))
    me.polygons.foreach_set("use_smooth", np.ones(len(faces), bool))
    me.update(calc_edges=True)
    layer = me.color_attributes.new("tone", "FLOAT_COLOR", "POINT")
    layer.data.foreach_set("color", np.c_[colors, np.ones(len(verts))].astype(np.float32).ravel())
    if uvs is not None:
        me.uv_layers.new(name="UVMap").data.foreach_set("uv", uvs[faces.ravel()].astype(np.float32).ravel())
    o = bpy.data.objects.new(name, me)
    scene.collection.objects.link(o)
    return o


def glow(build):
    """A material that shows exactly the color `build` returns."""
    m = bpy.data.materials.new("glow")
    m.use_nodes = True
    nodes, links = m.node_tree.nodes, m.node_tree.links
    nodes.clear()
    light, out = nodes.new("ShaderNodeEmission"), nodes.new("ShaderNodeOutputMaterial")
    links.new(build(nodes, links), light.inputs["Color"])
    links.new(light.outputs[0], out.inputs["Surface"])
    return m


def multiply(nodes, links, a, b):
    mix = nodes.new("ShaderNodeMix")
    mix.data_type, mix.blend_type = "RGBA", "MULTIPLY"
    mix.inputs["Factor"].default_value = 1
    links.new(a, mix.inputs["A"])
    links.new(b, mix.inputs["B"])
    return mix.outputs["Result"]


def tone(nodes, name="tone"):
    n = nodes.new("ShaderNodeAttribute")
    n.attribute_name = name
    return n.outputs["Color"]


def shaded(picture=None, reach=0.05):
    """Own color, darker where neighbors shut out the light."""
    def build(nodes, links):
        color, ao = tone(nodes), nodes.new("ShaderNodeAmbientOcclusion")
        ao.inputs["Distance"].default_value = reach
        color = multiply(nodes, links, color, ao.outputs["Color"])
        if picture:
            tex = nodes.new("ShaderNodeTexImage")
            tex.image = picture
            color = multiply(nodes, links, color, tex.outputs["Color"])
        return color
    return glow(build)


def direction(nodes, links):
    """Which way the surface faces: red to the right, green down the picture, blue to the viewer."""
    geo, scale, move = nodes.new("ShaderNodeNewGeometry"), nodes.new("ShaderNodeVectorMath"), nodes.new("ShaderNodeVectorMath")
    scale.operation, move.operation = "MULTIPLY", "ADD"
    scale.inputs[1].default_value, move.inputs[1].default_value = (0.5, -0.5, 0.5), (0.5, 0.5, 0.5)
    links.new(geo.outputs["Normal"], scale.inputs[0])
    links.new(scale.outputs[0], move.inputs[0])
    return move.outputs[0]


def render(objects, mats, transform, size, name):
    for o in [o for o in scene.objects if o.type == "MESH"]:
        o.hide_render = o not in objects
    for o, m in zip(objects, mats):
        o.data.materials.clear()
        o.data.materials.append(m)
        o.data.polygons.foreach_set("material_index", np.zeros(len(o.data.polygons), np.int32))
    scene.view_settings.view_transform = transform
    scene.render.resolution_x, scene.render.resolution_y = size, size
    scene.render.filepath = str(TMP / f"{name}.png")
    bpy.ops.render.render(write_still=True)
    return load(scene.render.filepath)


def from_above():
    camera.location, camera.rotation_euler, camera.data.ortho_scale = (0.5, -0.5, 10), (0, 0, 0), 1.0


unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


# --- Fir spray. The picture is about 1.6 m across on a grown tree. x runs right, y up, and the stem goes down from the top.
segments = []  # start, end, radius, age from 0 (old wood) to 1 (this year's tip)


def twig(at, way, long, radius, level, young):
    steps = max(3, int(long / 0.012))
    bend = rng.normal(0, 0.35 if level else 0.06)
    for q in range(steps):
        f = q / steps
        nxt = at + way * long / steps
        segments.append((at, nxt, radius * (1 - 0.7 * f), young + (1 - young) * f))
        yield f, at, way
        way = unit(way + np.array([way[1], -way[0], 0]) * bend / steps + rng.normal(0, 0.035, 3) * (1, 1, 0.3))
        at = nxt


def side_way(way, side, angle):
    c, s = math.cos(angle), math.sin(angle) * side
    return unit(np.array([way[0] * c - way[1] * s, way[0] * s + way[1] * c, way[2] + rng.normal(0, 0.16)]))


side = 1
for f, at, way in twig(np.array([0.5, 0.0, 0.0]), np.array([0.0, -1.0, 0.0]), 0.93, 0.0055, 0, 0.0):
    for _ in range(1 if rng.random() < 0.5 else 0):
        side = -side
        reach = 0.5 * (0.42 + 0.58 * math.sin(math.pi * min(1, 0.2 + f * 0.62))) * (1 - f ** 3) * rng.uniform(0.68, 1.08) + 0.03
        turn = 0
        for f2, at2, way2 in twig(at.copy() + (0, 0, rng.normal(0, 0.012)), side_way(way, side, rng.uniform(0.75, 1.15) - 0.2 * f), reach, 0.0028, 1, 0.25):
            turn += 1
            if 0.1 < f2 < 0.93 and rng.random() < 0.5:
                s2 = 1 if turn % 2 else -1
                for _ in twig(at2.copy(), side_way(way2, s2, rng.uniform(0.6, 0.95)), 0.115 * (1 - f2 * 0.72) * rng.uniform(0.5, 1.15) * min(1, reach / 0.25) + 0.008, 0.0014, 2, 0.5):
                    pass
a, b, radius, age = (np.array(v) for v in zip(*segments))
print("FIR segments", len(a), "length", round(float(np.linalg.norm(b - a, axis=1).sum()), 1))

per = np.maximum(1, (np.linalg.norm(b - a, axis=1) / 0.00055).astype(int))
which = np.repeat(np.arange(len(a)), per)
n = len(which)
way = unit(b - a)[which]
root = a[which] + (b - a)[which] * rng.random((n, 1))
across = unit(np.cross(way, (0, 0, 1)))
over = np.cross(across, way)
roll = rng.uniform(-0.6, math.pi + 0.6, n)[:, None]  # few needles underneath
outward = across * np.cos(roll) + over * np.sin(roll)
lean = rng.uniform(0.55, 1.05, n)[:, None]
point = unit(way * np.cos(lean) + outward * np.sin(lean) + rng.normal(0, 0.08, (n, 3)))
long = (rng.uniform(0.0105, 0.0165, n) * (1.08 - 0.35 * age[which]))[:, None]
flat = unit(np.cross(point, np.where(rng.random((n, 1)) < 0.75, (0.0, 0.0, 1.0), outward) + rng.normal(0, 0.3, (n, 3))))
half = 0.00085
root = root + outward * radius[which][:, None]
verts = np.stack([root, root + point * long * 0.45 + flat * half, root + point * long, root + point * long * 0.45 - flat * half], 1).reshape(-1, 3)
faces = np.arange(4 * n).reshape(-1, 4)
old, new = np.array([0.40, 0.50, 0.37]), np.array([0.66, 0.74, 0.40])
fresh = np.clip((age[which] - 0.55) / 0.45, 0, 1)[:, None] ** 1.5 * rng.uniform(0.4, 1, (n, 1))
colors = (old * (1 - fresh) + new * fresh) * rng.uniform(0.62, 1.25, (n, 1)) * np.where(rng.random((n, 1)) < 0.012, (1.5, 0.95, 0.6), 1.0)
needles = mesh("needles", verts, faces, colors.repeat(4, 0))
sides = 5
ring = np.arange(sides) / sides * 2 * math.pi
w = unit(b - a)
u = unit(np.cross(w, (0, 0, 1)))
o = np.cross(u, w)
circle = u[:, None] * np.cos(ring)[None, :, None] + o[:, None] * np.sin(ring)[None, :, None]
verts = np.concatenate([a[:, None] + circle * radius[:, None, None], b[:, None] + circle * radius[:, None, None]], 1).reshape(-1, 3)
base = np.arange(len(a))[:, None] * 2 * sides
i = np.arange(sides)
faces = np.stack([base + i, base + (i + 1) % sides, base + sides + (i + 1) % sides, base + sides + i], -1).reshape(-1, 4)
wood = mesh("wood", verts, faces, np.repeat(np.array([[0.50, 0.33, 0.24]]) * rng.uniform(0.7, 1.1, (len(a), 1)), 2 * sides, 0))
from_above()
fir = render([needles, wood], [shaded(reach=0.07)] * 2, "Standard", CELL, "fir")
fir_way = render([needles, wood], [glow(direction)] * 2, "Raw", CELL, "fir_way")

# --- Leafy twigs. One leaf's own picture first: midrib, side veins, blotches. u runs along the leaf, v across it.
size = 256
v, u = np.mgrid[0:size, 0:size] / size
off = np.abs(v - 0.5)
veins = np.abs((((u - off * 0.75) * 8.5) % 1) - 0.5)
blotch = maps.noise(size, 3, 14, 5)
light = 0.86 + 0.07 * blotch + 0.05 * maps.noise(size, 20, 60, 6)
light += 0.22 * np.exp(-((veins / 0.055) ** 2)) * np.clip(1 - off * 1.7, 0, 1) + 0.3 * np.exp(-((off / 0.016) ** 2))
light *= 1 - 0.18 * np.exp(-(((veins - 0.12) / 0.06) ** 2))
leaf_px = np.dstack([light * (1.0 + 0.05 * blotch), light, light * (0.92 - 0.05 * blotch), np.ones_like(light)])
leaf_picture = bpy.data.images.new("leaf", size, size)
leaf_picture.colorspace_settings.name = "Non-Color"
leaf_picture.pixels.foreach_set(np.clip(leaf_px, 0, 1).astype(np.float32).ravel())

ALONG = np.linspace(0, 1, 9)
WIDE = 0.31 * np.sin(math.pi * ALONG ** 0.8) ** 0.85 * (1 - 0.25 * ALONG)
leaf_verts, leaf_colors, leaf_uvs, sticks = [], [], [], []


def leaf(at, way, long, shade):
    face = unit(np.array([rng.normal(0, 0.5), rng.normal(0, 0.5), 1.0]))
    across = unit(np.cross(face, way))
    face = np.cross(way, across)
    droop, fold, wave = rng.uniform(0.05, 0.3), rng.uniform(0.15, 0.55), rng.uniform(0, 6.3)
    kind = rng.random()
    color = np.array([0.40, 0.50, 0.26]) * rng.uniform(0.8, 1.2) * (1 + rng.normal(0, 0.05, 3))
    if kind > 0.975:
        color = np.array([0.85, 0.62, 0.22]) * rng.uniform(0.7, 1)
    elif kind > 0.86:
        color = np.array([0.56, 0.64, 0.27])
    for s in (-1, -0.5, 0, 0.5, 1):
        jag = 1 + (0.05 * np.sin(ALONG * 50 + wave) if abs(s) == 1 else 0)
        p = at + way * (ALONG * long)[:, None] + across * (s * WIDE * long * jag)[:, None]
        p = p + face * (abs(s) * WIDE * fold * long - droop * long * ALONG ** 2 + 0.02 * long * np.sin(ALONG * 9 + wave + s * 2))[:, None]
        leaf_verts.append(p)
        leaf_uvs.append(np.c_[ALONG, np.full(9, 0.5 + 0.49 * s)])
        leaf_colors.append(np.repeat(color[None] * shade, 9, 0))


for layer, count in enumerate((62, 56, 50)):  # dark ones underneath, sunlit ones on top
    for _ in range(count):
        turn, far = rng.uniform(0, 2 * math.pi), rng.random() ** 0.62 * 0.37
        at = np.array([0.5 + math.cos(turn) * far, -0.5 + math.sin(turn) * far, layer * 0.05 + rng.uniform(0, 0.03)])
        way = unit(np.array([math.cos(turn + rng.normal(0, 1.5)), math.sin(turn + rng.normal(0, 1.5)), rng.normal(0, 0.12)]))
        shade = (0.5, 0.78, 1.0)[layer] * rng.uniform(0.88, 1.12)
        for q in range(rng.integers(5, 9)):
            nxt = at + way * 0.0165
            if math.hypot(nxt[0] - 0.5, nxt[1] + 0.5) > 0.425:
                break
            sticks.append((at, nxt))
            at = nxt
            for s in (-1, 1):
                if rng.random() < 0.72:
                    leaf(at, side_way(way, s, rng.uniform(0.5, 1.15)), rng.uniform(0.042, 0.068), shade)
            way = unit(way + rng.normal(0, 0.13, 3) * (1, 1, 0.4))
        leaf(at, way, 0.06, shade)
count = len(leaf_verts) // 5
grid = np.array([[r * 9 + k, r * 9 + k + 1, r * 9 + k + 10, r * 9 + k + 9] for r in range(4) for k in range(8)])
faces = (np.arange(count)[:, None, None] * 45 + grid[None]).reshape(-1, 4)
leaves = mesh("leaves", np.concatenate(leaf_verts), faces, np.concatenate(leaf_colors), np.concatenate(leaf_uvs))
a, b = (np.array(v) for v in zip(*sticks))
u = unit(np.cross(b - a, (0, 0, 1))) * 0.0012
verts = np.stack([a - u, a + u, b + u, b - u], 1).reshape(-1, 3)
stems = mesh("stems", verts, np.arange(len(verts)).reshape(-1, 4), np.full((len(verts), 3), (0.36, 0.30, 0.20)))
print("LEAVES", count)
twigs = render([leaves, stems], [shaded(leaf_picture, 0.06), shaded(reach=0.06)], "Standard", CELL, "leaves")
twigs_way = render([leaves, stems], [glow(direction)] * 2, "Raw", CELL, "leaves_way")


# --- Bark: long plates parted by deep cracks that join, flaking and fibrous on top. It repeats both ways, 1.2 m a side.
def cells(size, across, up, seed, warp_x, warp_y):
    """How far each spot is from the crack around its plate, and a number for the plate."""
    r = np.random.default_rng(seed)
    jx, jy, tag = r.random((up, across)), r.random((up, across)), r.random((up, across))
    y, x = np.mgrid[0:size, 0:size] / size
    x, y = (x + warp_x) * across, (y + warp_y) * up
    cx, cy = np.floor(x).astype(int), np.floor(y).astype(int)
    first, second, name = np.full(x.shape, 9.0), np.full(x.shape, 9.0), np.zeros(x.shape)
    for dy in (-2, -1, 0, 1, 2):
        for dx in (-2, -1, 0, 1, 2):
            gx, gy = (cx + dx) % across, (cy + dy) % up
            d = np.hypot(cx + dx + jx[gy, gx] - x, cy + dy + jy[gy, gx] - y)
            closer = d < first
            second = np.where(closer, first, np.minimum(second, d))
            name = np.where(closer, tag[gy, gx], name)
            first = np.where(closer, d, first)
    return second - first, name


smooth = lambda t: np.clip(t, 0, 1) ** 2 * (3 - 2 * np.clip(t, 0, 1))
wander, wobble = maps.noise(CELL, 1, 4, 31), maps.noise(CELL, 8, 40, 32)
edge, plate = cells(CELL, 16, 4, 33, 0.012 * wander + 0.0016 * wobble, 0.03 * maps.noise(CELL, 2, 8, 34))
small, flake = cells(CELL, 40, 7, 35, 0.012 * wander + 0.002 * wobble, 0.012 * wobble)
f = np.fft.fftfreq(CELL) * CELL
fy, fx = np.meshgrid(f, f, indexing="ij")
spread = np.hypot(fx / 90, fy / 9)  # fibers: fine across the trunk, long up it
fiber = np.fft.ifft2(np.fft.fft2(np.random.default_rng(36).normal(size=(CELL, CELL))) * np.exp(-spread ** 2)).real
fiber /= fiber.std()
grit = maps.noise(CELL, 60, 300, 37)
height = smooth(edge / 0.5) * (0.62 + 0.3 * plate) + 0.2 * smooth(small / 0.3) * (0.4 + flake) + 0.06 * fiber + 0.015 * grit + 0.04 * wander
depth = maps.blur(height, 14) - height  # above zero in cracks
gy, gx = (np.roll(height, -1, k) - np.roll(height, 1, k) for k in (0, 1))
way = np.dstack([-gx * 7, -gy * 7, np.ones_like(height)])
way /= np.linalg.norm(way, axis=2, keepdims=True)
crack = 1 - smooth(edge / 0.2)
tone_px = np.clip(0.6 + 0.12 * (plate - 0.5) + 0.16 * (flake - 0.5) + 0.06 * fiber + 0.05 * grit - 0.55 * np.clip(depth, -0.12, 0.6), 0.12, 0.95) * (1 - 0.55 * crack) * (0.82 + 0.18 * smooth(small / 0.22))
warm, cool = np.array([0.97, 0.98, 0.99]), np.array([0.88, 1.0, 1.1])
mix = smooth(0.5 + 0.35 * maps.noise(CELL, 2, 10, 38) + 0.5 * (flake - 0.5))[..., None]
bark = tone_px[..., None] * (warm * (1 - mix) + cool * mix)
moss = (smooth((maps.noise(CELL, 3, 24, 39) - 1.0) / 1.2) * (1 - crack) * 0.35)[..., None]
bark = bark * (1 - moss) + tone_px[..., None] * np.array([0.92, 1.12, 0.72]) * moss
solid = np.ones((CELL, CELL, 1))
bark_way = np.dstack([way * 0.5 + 0.5, solid])
bark = np.dstack([np.clip(bark, 0, 1), solid])
save(bark, "bark")
save(bark_way, "bark_normal")

# --- The shared picture. The stone quarter is kept: rocks, posts and rails use it.
before = load(OUT / "plants.png")
half = before.shape[0] // 2
stone = before[half:, half:]
stone = stone.repeat(CELL // half, 0).repeat(CELL // half, 1)
plants = np.vstack([np.hstack([fill_holes(fir), fill_holes(twigs)]), np.hstack([bark, stone])])
flat_way = np.dstack([np.full((CELL, CELL, 2), 0.5), solid, solid])


def solid_way(px):
    a = px[..., 3:]
    return np.dstack([px[..., :3] * a + np.array([0.5, 0.5, 1.0]) * (1 - a), solid])


save(plants, "plants")
save(np.vstack([np.hstack([solid_way(fir_way), solid_way(twigs_way)]), np.hstack([bark_way, flat_way])]), "plants_normal")
print("SOLID needles", round(float((fir[..., 3] > 0.4).mean()), 2), "leaves", round(float((twigs[..., 3] > 0.4).mean()), 2))

# --- Far trees: every near shape seen from the side, lit a little from above, in the order of godot/data/plant_cards.json.
bpy.ops.import_scene.gltf(filepath=str(ROOT / "godot/assets/plants/plants.glb"))
picture = bpy.data.images.load(str(OUT / "plants.png"))


def far(nodes, links):
    tex = nodes.new("ShaderNodeTexImage")
    tex.image = picture
    clear, cut, color, both, out = (nodes.new(f"ShaderNode{k}") for k in ("BsdfTransparent", "Math", "Emission", "MixShader", "OutputMaterial"))
    cut.operation = "GREATER_THAN"
    cut.inputs[1].default_value = 0.4
    links.new(tex.outputs["Alpha"], cut.inputs[0])
    links.new(multiply(nodes, links, tex.outputs["Color"], tone(nodes, "lit")), color.inputs["Color"])
    links.new(cut.outputs[0], both.inputs["Fac"])
    links.new(clear.outputs[0], both.inputs[1])
    links.new(color.outputs[0], both.inputs[2])
    links.new(both.outputs[0], out.inputs["Surface"])


card = bpy.data.materials.new("card")
card.use_nodes = True
card.node_tree.nodes.clear()
far(card.node_tree.nodes, card.node_tree.links)
scene.cycles.transparent_max_bounces = 64
scene.cycles.samples = 16
sheet = np.zeros((CARD * 2, CARD * 4, 4), np.float32)
edge = CARD * 3 // 256
for k, (kind, seed) in enumerate((k, s) for k in ("cedar", "broadleaf", "bush", "rock") for s in (3, 8)):
    o = next(o for o in scene.objects if o.type == "MESH" and o.name.startswith(f"{kind}_{seed}_near"))
    o.data.transform(o.matrix_world)
    o.parent, o.matrix_world = None, Matrix()
    me = o.data
    normals = np.array([c.vector for c in me.corner_normals])
    source = me.color_attributes[0]
    own = np.empty(len(source.data) * 4, np.float32)
    source.data.foreach_get("color", own)
    own = own.reshape(-1, 4)[:, :3]
    if source.domain == "POINT":
        own = own[np.array([l.vertex_index for l in me.loops])]
    lit = 0.35 + 1.1 * np.maximum(0, normals @ np.array([0.45, -0.3, 0.65]))
    layer = me.color_attributes.new("lit", "FLOAT_COLOR", "CORNER")
    layer.data.foreach_set("color", np.c_[own * lit[:, None], np.ones(len(own))].astype(np.float32).ravel())
    co = np.array([v.co for v in me.vertices])
    wide, low, top = np.abs(co[:, 0]).max(), co[:, 2].min(), co[:, 2].max()
    inner = CARD - 2 * edge
    o.scale = (1 / (2 * wide), 1 / (2 * wide), 1 / (top - low))
    camera.location, camera.rotation_euler, camera.data.ortho_scale = (0, -20, (low + top) / 2 / (top - low)), (math.pi / 2, 0, 0), CARD / inner
    bpy.context.view_layer.update()
    px = fill_holes(render([o], [card], "Standard", CARD, f"card{k}"))
    y, x = k // 4 * CARD, k % 4 * CARD
    sheet[y:y + CARD, x:x + CARD] = px[::-1]  # the game's cards run bottom to top
save(sheet, "plant_cards")
print("PLANTS done")
