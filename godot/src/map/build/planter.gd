class_name Planter
extends RefCounted
## Scatters the course's groves and the grass beside its roads, the same way every time, clear of roads, pads,
## buildings and barriers.

const KINDS := ["cedar", "broadleaf", "rock", "bush"]

## Each { kind, x, y, z, yaw, size, solid }: `size` is its height, m (a rock's is its width), and `solid` the radius
## that stops a car, 0 for none.
var plants: Array[Dictionary] = []

var _course: Course
var _side: Roadside
var _seed := 0


func _init(course: Course, side: Roadside) -> void:
	_course = course
	_side = side


## Repeatable random numbers from 0 to 1, so the map looks the same every time it is built.
func _random() -> float:
	_seed = _seed * 16807 % 2147483647
	return _seed / 2147483647.0


func plant_groves() -> void:
	_seed = 29
	var cfg := _side.cfg
	var b: Dictionary = _course.data.bounds
	var tight := _tight_corners()
	var trunks: Dictionary[Vector2i, Array] = {} # by squares of 8 m
	for grove: Dictionary in _course.data.get("groves", []):
		for kind: String in KINDS:
			var k: Dictionary = cfg.kinds[kind]
			for _i in int(grove.get(kind, 0)):
				var turn := _random() * TAU
				var far: float = sqrt(_random()) * grove.radius
				var share := _random()
				var yaw := _random() * TAU
				var x: float = grove.x + cos(turn) * far
				var z: float = grove.z + sin(turn) * far
				var size: float = k.size[0] + (k.size[1] - k.size[0]) * pow(share, 1.5)
				if x < b.min_x + 4.0 or x > b.max_x - 4.0 or z < b.min_z + 4.0 or z > b.max_z - 4.0:
					continue
				var up := _course.normal(x, z).y
				if sqrt(1.0 - up * up) / up > k.max_slope or _course.road_gap(x, z) < k.road_gap_m or _course.on_any_pad(x, z, k.road_gap_m):
					continue
				if _near_building(x, z, k.tall) or _side.blocked(x, z, cfg.gate_clearing_m, cfg.gate_clearing_m, 4.0) or _side.near_wall(x, z, 0.5):
					continue
				if k.tall and (_inside(tight, x, z) or _hides_landmark(x, z)):
					continue
				var solid: float = k.trunk_radius * size
				var square := Vector2i(floori(x / 8.0), floori(z / 8.0))
				if solid > 0.0:
					if _crowded(trunks, square, x, z, 2.6 + solid):
						continue # a car always fits between two trunks
					trunks.get_or_add(square, []).append(Vector2(x, z))
				plants.append({ kind = kind, x = x, y = _course.height(x, z), z = z, yaw = yaw, size = size, solid = solid })


## Tufts of grass beside every road, as transforms that lie along the slope with the blades upright.
func roadside_grass() -> Array[Transform3D]:
	_seed = 83
	var out: Array[Transform3D] = []
	var g: Dictionary = _side.cfg.grass
	for road in _course.roads:
		for i in range(1, road.line.size()):
			var a := road.line[i - 1]
			var p := road.line[i]
			var along := Vector2(p.x - a.x, p.z - a.z)
			var length := along.length()
			for side: float in [-1.0, 1.0]:
				var left: float = length * g.per_m
				while left > _random():
					left -= 1.0
					var t := _random()
					var off: float = side * (road.half_width + g.nearest_m + (g.farthest_m - g.nearest_m) * pow(_random(), 1.5))
					var x := a.x + along.x * t - along.y / length * off
					var z := a.z + along.y * t + along.x / length * off
					var share := _random()
					var turn := _random() * TAU
					if _course.road_gap(x, z) < g.nearest_m or _course.on_any_pad(x, z, 0.4) or _side.near_wall(x, z, 0.0):
						continue
					var n := _course.normal(x, z)
					if Vector2(n.x, n.z).length() / n.y > g.max_slope:
						continue
					var size: float = g.size[0] + (g.size[1] - g.size[0]) * share * share
					var c := cos(turn) * size
					var s := sin(turn) * size
					var sx := -n.x / n.y
					var sz := -n.z / n.y
					out.append(Transform3D(Vector3(c, c * sx - s * sz, -s), Vector3(0.0, size, 0.0), Vector3(s, s * sx + c * sz, c), Vector3(x, _course.height(x, z), z)))
	return out


func _near_building(x: float, z: float, tall: bool) -> bool:
	for o: Dictionary in _course.data.get("blocks", []):
		if absf(x - o.x) < o.width / 2.0 + 4.0 and absf(z - o.z) < o.depth / 2.0 + 4.0:
			return true
	if tall:
		for o: Dictionary in _course.data.get("buildings", []):
			if Vector2(o.x - x, o.z - z).length() < maxf(o.width, o.depth) / 2.0 + _side.cfg.landmark_clearing_m:
				return true
	return false


## True where a tree would stand between a landmark and a place it should be seen from.
func _hides_landmark(x: float, z: float) -> bool:
	for b: Dictionary in _course.data.get("buildings", []):
		for from: Array in b.get("seen_from", []):
			var eye := Vector2(from[0], from[1])
			var nearest := Geometry2D.get_closest_point_to_segment(Vector2(x, z), eye, Vector2(b.x, b.z))
			if nearest.distance_to(Vector2(x, z)) < _side.cfg.sight_line_m:
				return true
	return false


static func _crowded(trunks: Dictionary[Vector2i, Array], square: Vector2i, x: float, z: float, gap: float) -> bool:
	for sx in range(square.x - 1, square.x + 2):
		for sz in range(square.y - 1, square.y + 2):
			for o: Vector2 in trunks.get(Vector2i(sx, sz), []):
				if o.distance_to(Vector2(x, z)) < gap:
					return true
	return false


static func _inside(circles: Array[Vector3], x: float, z: float) -> bool:
	for c in circles:
		if Vector2(c.x - x, c.z - z).length() < c.y:
			return true
	return false


## The turning circle at every tight point of the roads, as Vector3(x, radius, z): a driver looks across the inside of
## a hairpin.
func _tight_corners() -> Array[Vector3]:
	var out: Array[Vector3] = []
	var reach := 12
	for road in _course.roads:
		var n := road.line.size()
		for i in range(0, n, 4):
			if not road.closed and (i < reach or i >= n - reach):
				continue
			var p := road.line[i]
			var a := road.line[posmod(i - reach, n)]
			var b := road.line[posmod(i + reach, n)]
			var d := 2.0 * (a.x * (p.z - b.z) + p.x * (b.z - a.z) + b.x * (a.z - p.z))
			if is_zero_approx(d):
				continue
			var qa := a.x * a.x + a.z * a.z
			var qp := p.x * p.x + p.z * p.z
			var qb := b.x * b.x + b.z * b.z
			var x := (qa * (p.z - b.z) + qp * (b.z - a.z) + qb * (a.z - p.z)) / d
			var z := (qa * (b.x - p.x) + qp * (a.x - b.x) + qb * (p.x - a.x)) / d
			var radius := Vector2(x - p.x, z - p.z).length()
			if radius < _side.cfg.tight_corner_radius_m:
				out.append(Vector3(x, radius, z))
	return out
