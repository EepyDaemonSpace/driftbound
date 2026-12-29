class_name Roadside
extends RefCounted
## Works out what stands beside the roads: route signs with their arrows (GDD 4.3), retaining walls along steep banks,
## guardrail pieces and marker posts.

const DATA := "res://data/scenery.json"

var cfg: Dictionary = JSON.parse_string(FileAccess.get_file_as_string(DATA))
## Each { x, y, z, heading, rows: [[name, arrow]] }; `heading` is the way its readers drive.
var signs: Array[Dictionary] = []
## Each wall is a list of slices { x, z, back_x, back_z, foot, top }. Seen from the road it runs from right to left.
var walls: Array[Array] = []
## Guardrails in short pieces that follow the ground: { x, y, z, length, yaw, pitch }.
var rails: Array[Dictionary] = []
## Marker posts, as transforms.
var posts: Array[Transform3D] = []

var _course: Course
var _gates: PackedVector3Array


func _init(course: Course) -> void:
	_course = course
	_gates = course.gate_posts()
	_lay_rails()
	for d: Dictionary in course.data.get("signs", []):
		signs.append(_sign(d))
	for road in course.roads:
		for side: float in [-1.0, 1.0]:
			_wall_along(road, side)
	for road in course.roads:
		_posts_along(road)


## True when anything in the way stands within `gap` meters: `gates`, `signs` and `rails` say what to look at.
func blocked(x: float, z: float, gate_gap: float, sign_gap: float, rail_gap: float) -> bool:
	for g in _gates:
		if Vector2(g.x - x, g.z - z).length() < gate_gap:
			return true
	for s in signs:
		if Vector2(s.x - x, s.z - z).length() < sign_gap:
			return true
	for r in rails:
		if Vector2(r.x - x, r.z - z).length() < rail_gap:
			return true
	return false


## True within `gap` meters of a retaining wall.
func near_wall(x: float, z: float, gap: float) -> bool:
	for w: Array in walls:
		# The ends first: this is asked for every tuft of grass, and slices are 2 m apart.
		var a: Dictionary = w[0]
		if Vector2(a.x - x, a.z - z).length() > w.size() * 2.6 + 8.0:
			continue
		for p: Dictionary in w:
			var half := Vector2(p.back_x - p.x, p.back_z - p.z).length() / 2.0
			if Vector2((p.x + p.back_x) / 2.0 - x, (p.z + p.back_z) / 2.0 - z).length() < half + gap:
				return true
	return false


func _lay_rails() -> void:
	for b: Dictionary in _course.data.barriers:
		var n := ceili(b.length / 4.0) if _course.terrain else 1
		var length: float = b.length / n
		var yaw := deg_to_rad(b.heading_deg)
		var run := Vector2(sin(yaw), cos(yaw)) * length
		for i in n:
			var k := i - (n - 1) / 2.0
			var x: float = b.x + run.x * k
			var z: float = b.z + run.y * k
			var from := _course.height(x - run.x / 2.0, z - run.y / 2.0)
			var to := _course.height(x + run.x / 2.0, z + run.y / 2.0)
			rails.append({ x = x, y = (from + to) / 2.0, z = z, length = Vector2(length, to - from).length(), yaw = yaw, pitch = -atan2(to - from, length) })


## The place `meters` along a road from point `i`, the way `dir` runs, and how far it got (z) if the road ends first.
static func _walk(road: Road, i: int, dir: int, meters: float) -> Vector3:
	var far := 0.0
	while far < meters:
		var next := road.step(i, dir)
		if next == i:
			break
		far += Vector2(road.line[next].x - road.line[i].x, road.line[next].z - road.line[i].z).length()
		i = next
	return Vector3(road.line[i].x, far, road.line[i].z)


func _road(name: String) -> Road:
	for r in _course.roads:
		if r.name == name:
			return r
	assert(false, "A route sign names an unknown road %s" % name)
	return null


func _sign(d: Dictionary) -> Dictionary:
	var s: Dictionary = cfg.signs
	var own := _road(d.road)
	var dir := int(d.dir)
	var here := own.nearest_point(d.at[0], d.at[1])
	var junction := own.line[here]
	var before := _walk(own, here, -dir, s.look_m)
	var into := Vector2(junction.x - before.x, junction.z - before.z)
	var rows: Array[Array] = []
	for to: Array in d.to:
		var way: String = to[1]
		var by := -1 if way.begins_with("-") else 1
		var road := _road(way.trim_prefix("-"))
		var out := _walk(road, road.nearest_point(d.at[0], d.at[1]), by, s.look_m)
		assert(out.y >= s.look_m / 2.0, "A route sign on %s points along %s, which ends there" % [d.road, way])
		var turn := into.angle_to(Vector2(out.x - junction.x, out.z - junction.z)) # above 0 is right
		var arrow := "ahead" if (road == own and by == dir) or absf(turn) < 0.6 else "right" if turn > 0.0 else "left"
		rows.append([_landmark(to[0]), arrow])
	for back: float in s.back_m:
		for side: float in [-1.0, 1.0]: # on the left if it can be, where these roads are driven
			var p := _walk(own, here, -dir, back)
			var q := _walk(own, here, -dir, back - 4.0)
			var along := Vector2(q.x - p.x, q.z - p.z).normalized()
			var x: float = p.x - along.y * side * (own.half_width + s.gap_m)
			var z: float = p.z + along.x * side * (own.half_width + s.gap_m)
			if p.y < back or _course.road_gap(x, z) < s.gap_m - 0.2 or _course.on_any_pad(x, z, 2.0) or blocked(x, z, 4.0, 0.0, 4.0):
				continue
			return { x = x, y = _course.height(x, z), z = z, heading = atan2(-along.x, -along.y), rows = rows }
	assert(false, "No room for the route sign on %s" % d.road)
	return {}


func _landmark(id: String) -> String:
	for l: Dictionary in _course.data.landmarks:
		if l.id == id:
			return l.name
	assert(false, "A route sign names an unknown landmark %s" % id)
	return ""


func _wall_along(road: Road, side: float) -> void:
	var w: Dictionary = cfg.walls
	var run: Array[Dictionary] = []
	var left := 0.0
	for i in range(1, road.line.size()):
		var a := road.line[i - 1]
		var p := road.line[i]
		var along := Vector2(p.x - a.x, p.z - a.z)
		left -= along.length()
		if left > 0.0:
			continue
		left += w.step_m
		var out := Vector2(-along.y, along.x).normalized() * side
		var front: Vector2 = Vector2(p.x, p.z) + out * (road.half_width + w.gap_m)
		var back: Vector2 = front + out * w.depth_m
		var ground := _course.height(front.x, front.y)
		var behind := _course.height(back.x, back.y)
		if behind - ground < w.least_rise_m or not _clear(front, w.gap_m) or not _clear(back, w.gap_m) or blocked(front.x, front.y, 2.5, 2.5, 2.5):
			_finish_wall(run, side)
			run = []
			continue
		run.append({ x = front.x, z = front.y, back_x = back.x, back_z = back.y, foot = ground - 0.6, top = minf(behind, ground + w.tallest_m) })
	_finish_wall(run, side)


func _clear(p: Vector2, gap: float) -> bool:
	return _course.road_gap(p.x, p.y) > gap - 0.15 and not _course.on_any_pad(p.x, p.y, 1.0)


## Evens out the top, and steps it down to the ground at both ends.
func _finish_wall(run: Array[Dictionary], side: float) -> void:
	var w: Dictionary = cfg.walls
	if run.size() * w.step_m < w.shortest_m:
		return
	var tops := run.map(func(p: Dictionary) -> float: return p.top)
	for i in run.size():
		var p := run[i]
		var sum := 0.0
		var some := tops.slice(maxi(0, i - 5), i + 6)
		for top: float in some:
			sum += top
		var end := mini(i, run.size() - 1 - i)
		p.top = minf(minf(sum / some.size(), _course.height(p.back_x, p.back_z) + 0.3), _course.height(p.x, p.z) + w.end_m + end * 0.5)
	if side < 0.0:
		run.reverse()
	walls.append(run)


func _posts_along(road: Road) -> void:
	var gap: float = cfg.post_gap_m
	var left: float = cfg.post_spacing_m / 2.0
	for i in range(1, road.line.size()):
		var a := road.line[i - 1]
		var p := road.line[i]
		var along := Vector2(p.x - a.x, p.z - a.z)
		left -= along.length()
		if left > 0.0:
			continue
		left += cfg.post_spacing_m
		var out := Vector2(-along.y, along.x).normalized()
		for side: float in [-1.0, 1.0]:
			var x := p.x + out.x * (road.half_width + gap) * side
			var z := p.z + out.y * (road.half_width + gap) * side
			if _course.road_gap(x, z) < gap * 0.8 or _course.on_any_pad(x, z, 1.0) or blocked(x, z, 3.0, 3.0, 3.0):
				continue
			posts.append(Transform3D(Basis(Vector3.UP, atan2(out.y, -out.x)), Vector3(x, _course.height(x, z), z)))
