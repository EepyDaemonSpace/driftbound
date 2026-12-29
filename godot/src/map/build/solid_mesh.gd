class_name SolidMesh
extends RefCounted
## Builds flat-sided concrete and steel shapes that wear the buildings' trim sheet: gates, sign frames, retaining walls.

## Meters of wall that a strip of the trim sheet covers, both ways.
const TILE_M := 2.0
const SHEET_ROWS := 2048.0
## Rows on each side of a strip that repeat its far end.
const GUTTER := 16.0
## First row and number of rows on the sheet.
const STRIPS := { "concrete": Vector2(1200, 400), "plain": Vector2(1600, 384) }
const DARK := Color("2a3138")
const RED := Color("d9542f")
const STEEL := Color("8b9299")
## Half the width of a route sign's board, its lower and upper edge, and the way to each post, m.
const BOARD_HALF := 1.6
const BOARD_LOW := 1.7
const BOARD_HIGH := 3.3
const SIGN_POST := 1.2
## How far the earth behind a wall sinks toward its back edge, into the hill, m.
const WALL_SINK := 0.4

var _tool := SurfaceTool.new()
var _count := 0


func _init() -> void:
	_tool.begin(Mesh.PRIMITIVE_TRIANGLES)


func finish() -> ArrayMesh:
	_tool.generate_tangents()
	return _tool.commit()


## A flat face; its corners run counterclockwise seen from outside. The color is linear, as in the building models.
func face(strip: String, corners: PackedVector3Array, color: Color) -> void:
	var normal := (corners[1] - corners[0]).cross(corners[2] - corners[0]).normalized()
	var level := absf(normal.y) > 0.8
	var across_x := level or absf(normal.x) <= absf(normal.z)
	var points: Array[Array] = []
	var low := Vector2(INF, INF)
	var high := -low
	for p in corners:
		var uv := Vector2(p.x if across_x else p.z, p.z if level else p.y) / TILE_M
		points.append([p, uv])
		low = low.min(uv)
		high = high.max(uv)
	# A strip repeats only sideways: a narrow or low face takes one stretch of it, a larger one is cut into rows.
	if high.y - low.y < 0.5 or high.x - low.x < 0.3:
		for q in points:
			q[1] = Vector2(q[1].x, (q[1].y - low.y) / maxf(1.0, high.y - low.y))
		_piece(strip, points, normal, color)
		return
	for row in range(floori(low.y + 1e-6), ceili(high.y - 1e-6)):
		var piece := _cut(_cut(points, -1.0, -row), 1.0, row + 1.0)
		for i in piece.size():
			piece[i] = [piece[i][0], Vector2(piece[i][1].x, piece[i][1].y - row)]
		_piece(strip, piece, normal, color)


func box(strip: String, from: Vector3, to: Vector3, color: Color) -> void:
	var a := from
	var b := to
	face(strip, [Vector3(b.x, a.y, a.z), a, Vector3(a.x, b.y, a.z), Vector3(b.x, b.y, a.z)], color)
	face(strip, [Vector3(a.x, a.y, b.z), Vector3(b.x, a.y, b.z), b, Vector3(a.x, b.y, b.z)], color)
	face(strip, [a, Vector3(a.x, a.y, b.z), Vector3(a.x, b.y, b.z), Vector3(a.x, b.y, a.z)], color)
	face(strip, [Vector3(b.x, a.y, b.z), Vector3(b.x, a.y, a.z), Vector3(b.x, b.y, a.z), b], color)
	face(strip, [Vector3(a.x, b.y, b.z), b, Vector3(b.x, b.y, a.z), Vector3(a.x, b.y, a.z)], color)
	face(strip, [a, Vector3(b.x, a.y, a.z), Vector3(b.x, a.y, b.z), Vector3(a.x, a.y, b.z)], color)


## A square upright bar.
func post(foot: Vector3, top: float, thick: float, yaw: float, color: Color) -> void:
	var turn := Basis(Vector3.UP, yaw)
	for i in 4:
		var a := foot + turn * Vector3(cos(i * PI / 2.0 + PI / 4.0), 0.0, sin(i * PI / 2.0 + PI / 4.0)) * thick * 0.7071
		var b := foot + turn * Vector3(cos(i * PI / 2.0 + PI * 0.75), 0.0, sin(i * PI / 2.0 + PI * 0.75)) * thick * 0.7071
		face("plain", [b, a, Vector3(a.x, top, a.z), Vector3(b.x, top, b.z)], color)


## A challenge's gate across a road, its board toward -z.
static func gate(road_half: float) -> ArrayMesh:
	var m := SolidMesh.new()
	var x := road_half + Course.GATE_POST_GAP
	for s: float in [-x, x]:
		m.box("plain", Vector3(s - 0.2, -1.0, -0.2), Vector3(s + 0.2, 7.0, 0.2), DARK)
		m.box("plain", Vector3(s - 0.22, 0.5, -0.22), Vector3(s + 0.22, 1.3, 0.22), RED)
	m.box("plain", Vector3(-x, 5.2, -0.12), Vector3(x, 6.8, 0.12), DARK)
	return m.finish()


## A route sign's posts and the back of its board, which its readers see facing +z.
static func sign_frame() -> ArrayMesh:
	var m := SolidMesh.new()
	for s: float in [-SIGN_POST, SIGN_POST]:
		m.post(Vector3(s, -0.5, -0.06), BOARD_HIGH - 0.1, 0.11, 0.0, STEEL)
	m.box("plain", Vector3(-BOARD_HALF, BOARD_LOW, -0.02), Vector3(BOARD_HALF, BOARD_HIGH, 0.0), STEEL)
	return m.finish()


## A concrete wall with a coping, and the earth filled in behind it, where it stands in the world.
static func retaining_wall(slices: Array) -> ArrayMesh:
	var m := SolidMesh.new()
	var stone := Color("a5a198")
	var coping := Color("c2beb3")
	var lip := 0.08
	var thick := 0.2
	var cope := 0.4
	for i in range(1, slices.size()):
		var a: Dictionary = slices[i - 1]
		var q: Dictionary = slices[i]
		m.face("concrete", [_into(q, 0.0, q.foot), _into(a, 0.0, a.foot), _into(a, 0.0, a.top - thick), _into(q, 0.0, q.top - thick)], stone)
		m.face("concrete", [_into(q, -lip, q.top - thick), _into(a, -lip, a.top - thick), _into(a, -lip, a.top), _into(q, -lip, q.top)], coping)
		m.face("concrete", [_into(q, 0.0, q.top - thick), _into(a, 0.0, a.top - thick), _into(a, -lip, a.top - thick), _into(q, -lip, q.top - thick)], coping)
		m.face("concrete", [_into(q, -lip, q.top), _into(a, -lip, a.top), _into(a, cope, a.top), _into(q, cope, q.top)], coping)
		m.face("plain", [_into(q, cope, q.top - 0.04), _into(a, cope, a.top - 0.04), _into(a, _depth(a), a.top - WALL_SINK), _into(q, _depth(q), q.top - WALL_SINK)], Color("2a4f14"))
		if i % 2 == 0:
			m.post(_into(a, 0.0, a.foot), a.top - thick, 0.05, atan2(a.back_x - a.x, a.back_z - a.z), Color("55524b"))
	for last: bool in [false, true]:
		var p: Dictionary = slices[-1 if last else 0]
		var end := PackedVector3Array([_into(p, 0.0, p.foot), _into(p, 0.0, p.top), _into(p, _depth(p), p.top - WALL_SINK), _into(p, _depth(p), p.foot)])
		if not last:
			end.reverse()
		m.face("concrete", end, stone)
	return m.finish()


static func _depth(p: Dictionary) -> float:
	return Vector2(p.back_x - p.x, p.back_z - p.z).length()


static func _into(p: Dictionary, meters: float, y: float) -> Vector3:
	var way := Vector2(p.back_x - p.x, p.back_z - p.z).normalized() * meters
	return Vector3(p.x + way.x, y, p.z + way.y)


func _piece(strip: String, points: Array[Array], normal: Vector3, color: Color) -> void:
	var rows: Vector2 = STRIPS[strip]
	for q in points:
		_tool.set_normal(normal)
		_tool.set_color(color)
		_tool.set_uv(Vector2(q[1].x, (rows.x + GUTTER + q[1].y * (rows.y - 2.0 * GUTTER)) / SHEET_ROWS))
		_tool.add_vertex(q[0])
	for i in range(2, points.size()): # Godot's front faces run clockwise
		_tool.add_index(_count)
		_tool.add_index(_count + i)
		_tool.add_index(_count + i - 1)
	_count += points.size()


## The part of a flat face where side * v <= limit.
static func _cut(points: Array[Array], side: float, limit: float) -> Array[Array]:
	var out: Array[Array] = []
	for i in points.size():
		var p := points[i]
		var q := points[(i + 1) % points.size()]
		var dp: float = side * p[1].y - limit
		var dq: float = side * q[1].y - limit
		if dp <= 0.0:
			out.append(p)
		if (dp < 0.0 and dq > 0.0) or (dp > 0.0 and dq < 0.0):
			var t := dp / (dp - dq)
			out.append([p[0].lerp(q[0], t), p[1].lerp(q[1], t)])
	return out
