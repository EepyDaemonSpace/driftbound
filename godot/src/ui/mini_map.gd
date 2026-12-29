class_name MiniMap
extends Control
## The roads around the car, turned so that the way it travels is up. The arrow shows where its nose points, so in a
## drift it leans. The event at hand is amber; its start, and during a run its finish, waits at the rim when far away.

const SIZE := 240.0
const PX_PER_M := 0.7
const RIM := 6.0
## Below this speed, m/s, and in reverse the nose decides what is up, not the travel.
const SLOW := 4.0
const TURN_RATE := 5.0
## The car was put somewhere else if it moved this far, m, in one picture.
const JUMP_M := 20.0

var solid := false:
	set(on):
		solid = on
		queue_redraw()
## The event to show, or null.
var event: Challenge

var _drive: Drive
var _window := Control.new()
## The roads. Not a Control: the engine hides one as soon as its own box is off the screen, whatever it draws.
var _ground := Node2D.new()
var _marks := Control.new()
var _shown: Route
var _up := 0.0
var _at := Vector2.INF


func _init(drive: Drive) -> void:
	_drive = drive
	size = Vector2(SIZE, SIZE)
	_window.size = size
	_window.clip_children = CanvasItem.CLIP_CHILDREN_ONLY
	_window.draw.connect(func() -> void: _window.draw_circle(size / 2.0, SIZE / 2.0 - RIM, Color.WHITE, true, -1.0, true))
	add_child(_window)
	# Drawn once and then only moved.
	_ground.draw.connect(_draw_ground)
	_window.add_child(_ground)
	_marks.draw.connect(_draw_marks)
	add_child(_marks)


func _process(dt: float) -> void:
	var car := _drive.car
	var at := Vector2(car.global_position.x, car.global_position.z)
	var v := car.linear_velocity
	var up := atan2(-v.x, -v.z) if car.forward_speed > SLOW else _drive.heading()
	_up = up if at.distance_to(_at) > JUMP_M or not _at.is_finite() else lerp_angle(_up, up, 1.0 - exp(-TURN_RATE * dt))
	_at = at
	_ground.rotation = _up
	_ground.position = place(Vector2.ZERO)
	var route := event.route if event else null
	if route != _shown:
		_shown = route
		_ground.queue_redraw()
	_marks.queue_redraw()


## Where a point of the world, x and z, stands on the map.
func place(point: Vector2) -> Vector2:
	return size / 2.0 + ((point - _at) * PX_PER_M).rotated(_up)


func _draw() -> void:
	draw_circle(size / 2.0, SIZE / 2.0 - RIM, Color.BLACK if solid else Look.INK, true, -1.0, true)
	draw_circle(size / 2.0, SIZE / 2.0 - RIM, Color.WHITE if solid else Color(Look.CREAM, 0.35), false, 3.0, true)


func _draw_ground() -> void:
	var course := _drive.course
	for p: Dictionary in course.data.pads:
		_ground.draw_rect(Rect2((Vector2(p.x, p.z) - Vector2(p.width, p.depth) / 2.0) * PX_PER_M, Vector2(p.width, p.depth) * PX_PER_M), Color(Look.CREAM, 0.22))
	for road in course.roads:
		_ground.draw_polyline(_line(road.line, road.closed), Color(Look.CREAM, 0.75), road.half_width * 2.0 * PX_PER_M, true)
	if _shown and _shown.line.is_empty():
		_ground.draw_circle(Vector2(_shown.start.x, _shown.start.z) * PX_PER_M, _shown.half_width * PX_PER_M, Look.AMBER, false, 4.0, true)
	elif _shown:
		_ground.draw_polyline(_line(_shown.line, false), Look.AMBER, _shown.half_width * 2.0 * PX_PER_M, true)
	for c in _drive.challenges:
		_dot(_ground, Vector2(c.route.start.x, c.route.start.z) * PX_PER_M, Look.AMBER)


func _draw_marks() -> void:
	var north := size / 2.0 + Vector2(0.0, -SIZE / 2.0 + RIM).rotated(_up)
	_marks.draw_circle(north, 13.0, Look.DARK, true, -1.0, true)
	Look.words(_marks, "N", north + Vector2(0, 7), Look.SMALL, Look.CREAM, 700, 0.5, false, false)
	if event:
		var to := event.route.finish if event.running else event.route.start
		var away := place(Vector2(to.x, to.z)) - size / 2.0
		_dot(_marks, size / 2.0 + away.limit_length(SIZE / 2.0 - RIM), Color.WHITE if event.running else Look.AMBER)
	var nose := Transform2D(_up - _drive.heading(), size / 2.0)
	var arrow := PackedVector2Array([Vector2(0, -15), Vector2(11, 12), Vector2(0, 6), Vector2(-11, 12)])
	_marks.draw_colored_polygon(nose.scaled_local(Vector2(1.35, 1.35)) * arrow, Look.DARK)
	_marks.draw_colored_polygon(nose * arrow, Color.WHITE)


static func _dot(on: CanvasItem, at: Vector2, color: Color) -> void:
	on.draw_circle(at, 9.0, Look.DARK, true, -1.0, true)
	on.draw_circle(at, 6.0, color, true, -1.0, true)


static func _line(points: PackedVector3Array, closed: bool) -> PackedVector2Array:
	var out := PackedVector2Array()
	for p in points:
		out.append(Vector2(p.x, p.z) * PX_PER_M)
	if closed:
		out.append(out[0])
	return Look.spaced(out)
