class_name GroundMesh
extends RefCounted
## Everything flat that is drawn on the land: the hills, the roads, the pads and the painted lines. It is kept in
## squares of land for each material, so those out of view cost nothing.

const SQUARE_M := 100.0
## How far each layer lies below where cars drive, m. The layers share the ground's triangles, so little is enough.
const BASE := -0.02
const ROAD := -0.008
const PAD := -0.004
const PAINT := 0.0
## How far flat land goes on around the map.
const FAR := 2500.0

## Material name to squares; each square to the arrays of its mesh.
var layers: Dictionary[String, Dictionary] = {}

var _course: Course


class Patch:
	var points := PackedVector3Array()
	var normals := PackedVector3Array()
	var colors := PackedColorArray()
	var indices := PackedInt32Array()


func _init(course: Course) -> void:
	_course = course
	_land()
	for r in course.roads.size():
		_road(r)
	for i in course.data.pads.size():
		_pad(course.data.pads[i], PAD + i * 0.0005)
	for route in course.routes:
		if route.length > 0.0:
			for g: Vector3 in [route.start, route.finish]:
				_line_across(g, route.half_width - 0.35)
		for c in route.clips:
			for radius: float in [0.5, 1.2]:
				_ring(c.x, c.y, radius, 0.35, PAINT + 0.001, "paint_orange")
	for ring: Array in course.data.get("rings", []):
		_ring(ring[0], ring[1], ring[2], 0.2, PAINT, "paint")


## The finished meshes: { material, mesh } for each square.
func meshes() -> Array[Dictionary]:
	var out: Array[Dictionary] = []
	for material in layers:
		for key: Vector2i in layers[material]:
			var g: Patch = layers[material][key]
			var arrays := []
			arrays.resize(Mesh.ARRAY_MAX)
			arrays[Mesh.ARRAY_VERTEX] = g.points
			arrays[Mesh.ARRAY_NORMAL] = g.normals
			if material == "grass":
				arrays[Mesh.ARRAY_COLOR] = g.colors
			arrays[Mesh.ARRAY_INDEX] = g.indices
			var mesh := ArrayMesh.new()
			mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arrays)
			out.append({ material = material, mesh = mesh, name = "%s_%d_%d" % [material, key.x, key.y] })
	return out


## Broad patches of drier and lusher grass, so the ground does not look like one repeated tile.
static func land_tint(x: float, z: float) -> Color:
	var wave := sin(x * 0.031 + 2.0 * sin(z * 0.023)) + sin(z * 0.043 + 2.3 * sin(x * 0.019)) + 0.6 * sin(x * 0.11 + z * 0.07) + 0.4 * sin(z * 0.17 - x * 0.13)
	var dry := 0.5 + wave / 8.0
	return Color((205.0 + 50.0 * dry) / 255.0, (225.0 + 22.0 * dry) / 255.0, (215.0 - 40.0 * dry) / 255.0)


func _land() -> void:
	var t := _course.terrain
	var surface: String = _course.data.base_surface
	var x1 := t.x0 + t.columns * t.cell
	var z1 := t.z0 + t.rows * t.cell
	for r: Rect2 in [Rect2(t.x0 - FAR, t.z0 - FAR, FAR, z1 - t.z0 + 2.0 * FAR), Rect2(x1, t.z0 - FAR, FAR, z1 - t.z0 + 2.0 * FAR), Rect2(t.x0, t.z0 - FAR, x1 - t.x0, FAR), Rect2(t.x0, z1, x1 - t.x0, FAR)]:
		_quad(r, BASE, surface)
	var wide := t.columns + 1
	var points := PackedVector3Array()
	var indices := PackedInt32Array()
	for i in t.heights.size():
		var c := i % wide
		var r := i / wide
		points.append(Vector3(t.x0 + c * t.cell, t.heights[i] + BASE, t.z0 + r * t.cell))
		if c < t.columns and r < t.rows: # the same triangles as Terrain.at
			indices.append_array([i, i + wide, i + 1, i + 1, i + wide, i + wide + 1])
	_add(points, indices, surface)


func _road(number: int) -> void:
	var r := _course.roads[number]
	var line := _flat(r.line)
	var free := func(x: float, z: float) -> bool: return not _course.on_any_road(x, z, number) and not _course.on_any_pad(x, z) # no lines across a junction
	_ribbon(line, 0.0, r.half_width * 2.0, ROAD, r.surface, r.closed)
	for side: float in [-1.0, 1.0]:
		_ribbon(line, side * (r.half_width - 0.35), 0.16, PAINT, "paint", r.closed, func(x: float, z: float, _i: int) -> bool: return free.call(x, z))
	if r.center_line:
		_ribbon(line, 0.0, 0.14, PAINT, "paint", r.closed, func(x: float, z: float, i: int) -> bool: return i % 4 < 2 and free.call(x, z))


func _pad(p: Dictionary, y: float) -> void:
	var r := Rect2(p.x - p.width / 2.0, p.z - p.depth / 2.0, p.width, p.depth)
	_quad(r, y + p.get("height", 0.0), p.surface)
	if p.surface == "gravel":
		return
	var corners := [r.position, Vector2(r.end.x, r.position.y), r.end, Vector2(r.position.x, r.end.y)]
	for i in 4:
		var a: Vector2 = corners[i]
		var b: Vector2 = corners[(i + 1) % 4]
		var steps := ceili(a.distance_to(b))
		var side := PackedVector2Array()
		for k in steps + 1:
			side.append(a.lerp(b, float(k) / steps))
		_ribbon(side, 0.0, 0.2, PAINT, "paint", false, func(x: float, z: float, _i: int) -> bool: return not _course.on_any_road(x, z))


## A line right across a road, in steps so that it follows the ground.
func _line_across(gate: Vector3, half: float) -> void:
	var line := PackedVector2Array()
	for i in 13:
		line.append(Vector2(gate.x + cos(gate.y) * half * (i / 6.0 - 1.0), gate.z - sin(gate.y) * half * (i / 6.0 - 1.0)))
	_ribbon(line, 0.0, 0.7, PAINT + 0.001, "paint", false)


func _ring(x: float, z: float, radius: float, width: float, y: float, material: String) -> void:
	var line := PackedVector2Array()
	for i in 72:
		line.append(Vector2(x + cos(i * PI / 36.0) * radius, z + sin(i * PI / 36.0) * radius))
	_ribbon(line, 0.0, width, y, material, true)


func _quad(r: Rect2, y: float, material: String) -> void:
	_add([Vector3(r.position.x, y, r.position.y), Vector3(r.position.x, y, r.end.y), Vector3(r.end.x, y, r.end.y), Vector3(r.end.x, y, r.position.y)], [0, 1, 2, 0, 2, 3], material)


static func _flat(line: PackedVector3Array) -> PackedVector2Array:
	var out := PackedVector2Array()
	for p in line:
		out.append(Vector2(p.x, p.z))
	return out


## A strip `width` wide, `offset` meters to the right of a line, laid over the ground. Pieces where `keep` says no are left out.
func _ribbon(line: PackedVector2Array, offset: float, width: float, y: float, material: String, closed: bool, keep := Callable()) -> void:
	var points := PackedVector2Array()
	var indices := PackedInt32Array()
	var n := line.size()
	for i in n:
		var a := line[posmod(i - 1, n) if closed else maxi(0, i - 1)]
		var b := line[(i + 1) % n if closed else mini(n - 1, i + 1)]
		var out := (b - a).orthogonal().normalized() * -1.0 # to the right
		points.append(line[i] + out * (offset - width / 2.0))
		points.append(line[i] + out * (offset + width / 2.0))
		var middle := line[i] + out * offset
		if (not closed and i == n - 1) or (keep.is_valid() and not keep.call(middle.x, middle.y, i)):
			continue
		var p := i * 2
		var q := (i + 1) % n * 2
		indices.append_array([p, p + 1, q, p + 1, q + 1, q])
	_drape(points, indices, y, material)


## Cuts flat triangles along the ground's grid, so they follow it exactly.
func _drape(flat: PackedVector2Array, indices: PackedInt32Array, above: float, material: String) -> void:
	var t := _course.terrain
	var points := PackedVector3Array()
	var out := PackedInt32Array()
	var origin := Vector2(t.x0, t.z0)
	for i in range(0, indices.size(), 3):
		var tri := PackedVector2Array([(flat[indices[i]] - origin) / t.cell, (flat[indices[i + 1]] - origin) / t.cell, (flat[indices[i + 2]] - origin) / t.cell])
		var low := tri[0].min(tri[1]).min(tri[2]).floor()
		var high := tri[0].max(tri[1]).max(tri[2])
		for c in range(int(low.x), ceili(high.x)):
			var column := _cut(_cut(tri, -1.0, 0.0, -c), 1.0, 0.0, c + 1.0)
			for r in range(int(low.y), ceili(high.y)):
				var square := _cut(_cut(column, 0.0, -1.0, -r), 0.0, 1.0, r + 1.0)
				for half: PackedVector2Array in [_cut(square, 1.0, 1.0, c + r + 1.0), _cut(square, -1.0, -1.0, -(c + r + 1.0))]:
					if half.size() < 3:
						continue
					var first := points.size()
					for p in half:
						var at := origin + p * t.cell
						points.append(Vector3(at.x, t.at(at.x, at.y) + above, at.y))
					for k in range(2, half.size()):
						out.append_array([first, first + k - 1, first + k])
	_add(points, out, material)


## Keeps the part of a shape where a * x + b * y <= c.
static func _cut(shape: PackedVector2Array, a: float, b: float, c: float) -> PackedVector2Array:
	var out := PackedVector2Array()
	for i in shape.size():
		var p := shape[i]
		var q := shape[i + 1 if i + 1 < shape.size() else 0]
		var dp := a * p.x + b * p.y - c
		var dq := a * q.x + b * q.y - c
		if dp <= 0.0:
			out.append(p)
		if (dp < 0.0 and dq > 0.0) or (dp > 0.0 and dq < 0.0):
			out.append(p.lerp(q, dp / (dp - dq)))
	return out


## Adds triangles to the squares of land they lie on.
func _add(points: PackedVector3Array, indices: PackedInt32Array, material: String) -> void:
	var squares: Dictionary = layers.get_or_add(material, {})
	var corners: Dictionary[Vector2i, Dictionary] = {}
	for i in range(0, indices.size(), 3):
		var a := indices[i]
		var b := indices[i + 1]
		var c := indices[i + 2]
		var turn := (points[b].z - points[a].z) * (points[c].x - points[a].x) - (points[b].x - points[a].x) * (points[c].z - points[a].z)
		if absf(turn) < 1e-7:
			continue
		if turn > 0.0: # every flat piece faces up, and Godot's front faces run clockwise
			var swap := b
			b = c
			c = swap
		var middle := (points[a] + points[b] + points[c]) / 3.0
		var key := Vector2i(floori(middle.x / SQUARE_M), floori(middle.z / SQUARE_M))
		var g: Patch = squares.get_or_add(key, Patch.new())
		var mine: Dictionary = corners.get_or_add(key, {})
		for p: int in [a, b, c]:
			if not mine.has(p):
				mine[p] = g.points.size()
				g.points.append(points[p])
				g.normals.append(_course.normal(points[p].x, points[p].z))
				g.colors.append(land_tint(points[p].x, points[p].z))
			g.indices.append(mine[p])
