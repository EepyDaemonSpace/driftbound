class_name Course
extends RefCounted
## Answers what ground is where, from the course data (GDD 4 and 6.11). Later pads lie on top of earlier ones.

const DATA := "res://data/world_sandbox.json"
const SURFACES := "res://data/surface_types.json"
## How far a clipping point lies inside the road's edge, m.
const CLIP_INSET := 1.5
## From the road's edge to the middle of a gate post, m.
const GATE_POST_GAP := 1.4
## Road pieces are listed by squares this wide, together with those up to REACH beyond the road's edge.
const SQUARE := 8.0
const REACH := 8.0

var data: Dictionary
var surfaces: Dictionary
var roads: Array[Road] = []
## The hills, or null on a flat course.
var terrain: Terrain
## Where each of the course's challenges runs, in the same order.
var routes: Array[Route] = []

var _pads: Array[Rect2] = []
## Per square: road number, point number, road number, point number...
var _squares: Dictionary[Vector2i, PackedInt32Array] = {}


## `ground` is the finished terrain; without one the course is flat.
func _init(course: Dictionary, ground: Terrain = null) -> void:
	data = course
	terrain = ground
	surfaces = JSON.parse_string(FileAccess.get_file_as_string(SURFACES))
	for p: Dictionary in data.pads:
		_pads.append(Rect2(p.x - p.width / 2.0, p.z - p.depth / 2.0, p.width, p.depth))
	for d: Dictionary in data.roads:
		roads.append(Road.new(d))
	for r in roads.size():
		_list_pieces(r)
	for c: Dictionary in data.get("challenges", []):
		routes.append(_route(c))


static func read(path := DATA) -> Dictionary:
	return JSON.parse_string(FileAccess.get_file_as_string(path))


## Height of the ground, m.
func height(x: float, z: float) -> float:
	return terrain.at(x, z) if terrain else 0.0


func normal(x: float, z: float) -> Vector3:
	return terrain.normal(x, z) if terrain else Vector3.UP


## The name of the surface at a point.
func surface_at(x: float, z: float) -> String:
	for i in range(_pads.size() - 1, -1, -1):
		if _in_pad(_pads[i], x, z, 0.0):
			return data.pads[i].surface
	var r := _road_at(x, z, -1)
	return roads[r].surface if r >= 0 else data.base_surface


## True where a road other than number `except` runs.
func on_any_road(x: float, z: float, except := -1) -> bool:
	return _road_at(x, z, except) >= 0


## True on a pad, or within `gap` meters of one.
func on_any_pad(x: float, z: float, gap := 0.0) -> bool:
	for p in _pads:
		if _in_pad(p, x, z, gap):
			return true
	return false


## Meters from the nearest road's edge, negative on a road; INF when that is more than REACH away.
func road_gap(x: float, z: float) -> float:
	var least := INF
	var near: PackedInt32Array = _squares.get(Vector2i(floori(x / SQUARE), floori(z / SQUARE)), PackedInt32Array())
	for i in range(0, near.size(), 2):
		var road := roads[near[i]]
		least = minf(least, sqrt(_away_squared(road, near[i + 1], x, z)) - road.half_width)
	return least if least <= REACH else INF


## The road (x) and its piece (y) under a point, the nearest middle line first; -1, -1 on a pad or off the road.
func piece_at(x: float, z: float) -> Vector2i:
	var best := Vector2i(-1, -1)
	if on_any_pad(x, z):
		return best
	var least := INF
	var near: PackedInt32Array = _squares.get(Vector2i(floori(x / SQUARE), floori(z / SQUARE)), PackedInt32Array())
	for i in range(0, near.size(), 2):
		var away := _away_squared(roads[near[i]], near[i + 1], x, z)
		if away < least and away <= roads[near[i]].half_width ** 2:
			least = away
			best = Vector2i(near[i], near[i + 1])
	return best


## The nearest place to put the car back, as Vector3(x, heading, z): the middle of a road, or one of the course's own
## places. On a road it follows the direction nearest to `facing`.
func nearest_respawn(x: float, z: float, facing: float) -> Vector3:
	var best := Vector3.ZERO
	var least := INF
	for p: Dictionary in [data.spawn] + data.get("respawns", []):
		var d := Vector2(p.x - x, p.z - z).length_squared()
		if d < least:
			least = d
			best = Vector3(p.x, deg_to_rad(p.heading_deg), p.z)
	for r in roads:
		for i in r.pieces():
			var p := r.line[i]
			var d := Vector2(p.x - x, p.z - z).length_squared()
			if d < least:
				least = d
				var next := r.line[r.step(i, 1)]
				var along := atan2(p.x - next.x, p.z - next.z)
				best = Vector3(p.x, along if cos(along - facing) >= 0.0 else along + PI, p.z)
	return best


## The lowest (x) and highest (y) ground under a building or block of the course data.
func footing(b: Dictionary) -> Vector2:
	var out := Vector2(INF, -INF)
	for i: float in [-0.5, 0.0, 0.5]:
		for k: float in [-0.5, 0.0, 0.5]:
			var y := height(b.x + i * b.width, b.z + k * b.depth)
			out = Vector2(minf(out.x, y), maxf(out.y, y))
	return out


## The posts that carry the gates, four for each challenge on a road, as Vector3(x, heading, z).
func gate_posts() -> PackedVector3Array:
	var out := PackedVector3Array()
	for route in routes:
		if route.length > 0.0:
			for g: Vector3 in [route.start, route.finish]:
				for side: float in [-1.0, 1.0]:
					var off := side * (route.half_width + GATE_POST_GAP)
					out.append(Vector3(g.x + cos(g.y) * off, g.y, g.z - sin(g.y) * off))
	return out


static func _in_pad(p: Rect2, x: float, z: float, gap: float) -> bool:
	return x >= p.position.x - gap and x <= p.end.x + gap and z >= p.position.y - gap and z <= p.end.y + gap


func _list_pieces(r: int) -> void:
	var road := roads[r]
	var reach := road.half_width + REACH
	for i in road.pieces():
		var a := road.line[i]
		var b := road.line[road.step(i, 1)]
		for sx in range(floori((minf(a.x, b.x) - reach) / SQUARE), floori((maxf(a.x, b.x) + reach) / SQUARE) + 1):
			for sz in range(floori((minf(a.z, b.z) - reach) / SQUARE), floori((maxf(a.z, b.z) + reach) / SQUARE) + 1):
				var key := Vector2i(sx, sz)
				if not _squares.has(key):
					_squares[key] = PackedInt32Array()
				_squares[key].append(r)
				_squares[key].append(i)


func _road_at(x: float, z: float, except: int) -> int:
	var near: PackedInt32Array = _squares.get(Vector2i(floori(x / SQUARE), floori(z / SQUARE)), PackedInt32Array())
	for i in range(0, near.size(), 2): # listed road by road, so the first road in the data wins
		var r := near[i]
		if r != except and _away_squared(roads[r], near[i + 1], x, z) <= roads[r].half_width ** 2:
			return r
	return -1


static func _away_squared(road: Road, i: int, x: float, z: float) -> float:
	var a := road.line[i]
	var b := road.line[i + 1 if i + 1 < road.line.size() else 0]
	var dx := b.x - a.x
	var dz := b.z - a.z
	var size := dx * dx + dz * dz
	var t := clampf(((x - a.x) * dx + (z - a.z) * dz) / size, 0.0, 1.0) if size > 0.0 else 0.0
	return (x - a.x - dx * t) ** 2 + (z - a.z - dz * t) ** 2


func _route(d: Dictionary) -> Route:
	var out := Route.new()
	if d.has("x"):
		out.half_width = d.radius
		out.surface = surface_at(d.x, d.z)
		out.start = Vector3(d.x, 0.0, d.z)
		out.finish = out.start
		out.run_up = out.start + Vector3(0.0, 0.0, d.radius / 2.0)
		return out
	var road: Road
	for r in roads:
		if r.name == d.road:
			road = r
	assert(road != null, "Challenge %s is on an unknown road" % d.name)
	var all := road.line
	var from := road.nearest_point(d.from[0], d.from[1])
	var to := road.nearest_point(d.to[0], d.to[1])
	# A closed road has one direction for events; on an open one they may also run from its far end.
	var way := 1 if road.closed or from < to else -1
	out.half_width = road.half_width
	out.surface = road.surface
	out.line.append(all[from])
	var i := from
	while i != to:
		var next := road.step(i, way)
		assert(next != i, "Challenge %s ends before it starts" % d.name)
		out.length += Vector2(all[next].x - all[i].x, all[next].z - all[i].z).length()
		out.line.append(all[next])
		out.at.append(out.length)
		i = next
	var back := from
	var left: float = d.run_up_m
	while left > 0.0 and road.step(back, -way) != back:
		var before := road.step(back, -way)
		left -= Vector2(all[before].x - all[back].x, all[before].z - all[back].z).length()
		back = before
	out.start = _gate(road, from, way)
	out.finish = _gate(road, to, way)
	out.run_up = Vector3(all[back].x, atan2(all[back].x - all[from].x, all[back].z - all[from].z), all[back].z) # facing the gate
	for clip: Array in d.get("clips", []):
		var k := 0
		while k < out.at.size() - 2 and out.at[k] < clip[0]:
			k += 1
		var p := out.line[k]
		var along := Vector2(out.line[k + 1].x - p.x, out.line[k + 1].z - p.z).normalized()
		var off: float = clip[1] * (road.half_width - CLIP_INSET)
		out.clips.append(Vector2(p.x - along.y * off, p.z + along.x * off))
	return out


static func _gate(road: Road, i: int, way: int) -> Vector3:
	var a := road.line[road.step(i, -way)]
	var b := road.line[road.step(i, way)]
	return Vector3(road.line[i].x, atan2(a.x - b.x, a.z - b.z), road.line[i].z)
