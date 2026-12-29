class_name Road
extends RefCounted
## One road of the course: a middle line of points (x, height, z), sampled from the course data's curve.

const PER_SEGMENT := 36

var name: String
var surface: String
var half_width: float
var closed: bool
var center_line: bool
var line := PackedVector3Array()


func _init(d: Dictionary) -> void:
	name = d.name
	surface = d.surface
	half_width = d.width / 2.0
	closed = d.closed
	center_line = d.center_line
	line = sample(d.points, closed)


## The number of straight pieces; a closed road has one more, back to its start.
func pieces() -> int:
	return line.size() if closed else line.size() - 1


## Which way piece `i` runs, radians.
func heading(i: int) -> float:
	var a := line[i]
	var b := line[i + 1 if i + 1 < line.size() else 0]
	return atan2(a.x - b.x, a.z - b.z)


## The nearest point of the middle line: how far away (x), and how high the road is there (y).
func nearest(x: float, z: float) -> Vector2:
	var least := INF
	var height := 0.0
	var n := line.size()
	for i in pieces():
		var a := line[i]
		var b := line[i + 1 if i + 1 < n else 0]
		var dx := b.x - a.x
		var dz := b.z - a.z
		var size := dx * dx + dz * dz
		var t := clampf(((x - a.x) * dx + (z - a.z) * dz) / size, 0.0, 1.0) if size > 0.0 else 0.0
		var ex := x - a.x - dx * t
		var ez := z - a.z - dz * t
		var d := ex * ex + ez * ez
		if d < least:
			least = d
			height = a.y + (b.y - a.y) * t
	return Vector2(sqrt(least), height)


## The number of the point nearest to x, z.
func nearest_point(x: float, z: float) -> int:
	var best := 0
	var least := INF
	for i in line.size():
		var d := (line[i].x - x) ** 2 + (line[i].z - z) ** 2
		if d < least:
			least = d
			best = i
	return best


## The point `by` further along; an open road stops at its ends.
func step(i: int, by: int) -> int:
	return posmod(i + by, line.size()) if closed else clampi(i + by, 0, line.size() - 1)


## Samples a Catmull-Rom curve through points of x, z and height.
static func sample(points: Array, is_closed: bool) -> PackedVector3Array:
	var out := PackedVector3Array()
	var n := points.size()
	var at := func(i: int) -> Vector3:
		var p: Array = points[posmod(i, n) if is_closed else clampi(i, 0, n - 1)]
		return Vector3(p[0], p[2] if p.size() > 2 else 0.0, p[1])
	for i in (n if is_closed else n - 1):
		var a: Vector3 = at.call(i - 1)
		var b: Vector3 = at.call(i)
		var c: Vector3 = at.call(i + 1)
		var d: Vector3 = at.call(i + 2)
		for k in PER_SEGMENT:
			out.append(b.cubic_interpolate(c, a, d, float(k) / PER_SEGMENT))
	if not is_closed:
		out.append(at.call(n - 1))
	return out
