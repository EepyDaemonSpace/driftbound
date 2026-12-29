class_name RouteMap
extends Control
## The shape of an event's road from above, north up: the start in amber, the finish as a flag, clipping points as rings.

const ROOM := 24.0
const HIGH := 200.0

var _route: Route
## How far a run has come, 0 to 1; the road still ahead is drawn dim. Below 0 for none.
var _share: float


func _init(route: Route, share := -1.0) -> void:
	_route = route
	_share = share
	custom_minimum_size.y = HIGH


func _draw() -> void:
	var line := PackedVector2Array()
	for p in _route.line:
		line.append(Vector2(p.x, p.z))
	if line.is_empty(): # a round area
		draw_circle(size / 2.0, HIGH / 2.0 - ROOM, Color(Look.CREAM, 0.12))
		draw_circle(size / 2.0, HIGH / 2.0 - ROOM, Look.CREAM, false, 6.0, true)
		_start(size / 2.0)
		return
	var box := Rect2(line[0], Vector2.ZERO)
	for p in line:
		box = box.expand(p)
	var zoom := minf((size.x - 2.0 * ROOM) / box.size.x, (size.y - 2.0 * ROOM) / box.size.y)
	var put := Transform2D(0.0, Vector2.ONE * zoom, 0.0, size / 2.0 - box.get_center() * zoom)
	# Every few pixels is enough; closer points make the thick line ragged.
	var drawn := PackedVector2Array([put * line[0]])
	for p in line:
		if drawn[-1].distance_to(put * p) > 4.0:
			drawn.append(put * p)
	drawn.append(put * line[-1])
	draw_polyline(drawn, Color(Look.DARK, 0.9), 13.0, true)
	if _share < 0.0:
		draw_polyline(drawn, Look.CREAM, 7.0, true)
	else:
		draw_polyline(drawn, Color(Look.CREAM, 0.3), 7.0, true)
		var covered := PackedVector2Array()
		for i in _route.line.size():
			if _route.at[i] <= _share * _route.length:
				covered.append(put * line[i])
		if covered.size() > 1:
			draw_polyline(covered, Look.AMBER, 7.0, true)
	for clip in _route.clips:
		draw_circle(put * clip, 7.0, Look.AMBER, false, 3.0, true)
	var way := (drawn[mini(3, drawn.size() - 1)] - drawn[0]).angle()
	# On a lap both ends meet, so the flag stands beside the road.
	_flag(drawn[-1] if drawn[-1].distance_to(drawn[0]) > 30.0 else drawn[-1] + Vector2(0.0, -26.0).rotated(way))
	_start(drawn[0], way)
	if _share > 0.0:
		var here := put * line[clampi(_route.at.bsearch(_share * _route.length), 0, line.size() - 1)]
		draw_circle(here, 11.0, Look.DARK, true, -1.0, true)
		draw_circle(here, 8.0, Color.WHITE, true, -1.0, true)


## An arrow the way the run goes.
func _start(at: Vector2, way := -PI / 2.0) -> void:
	var shape := PackedVector2Array([Vector2(15, 0), Vector2(-10, 11), Vector2(-5, 0), Vector2(-10, -11)])
	for grown: Array in [[1.35, Look.DARK], [1.0, Look.AMBER]]:
		draw_colored_polygon(Transform2D(way, Vector2.ONE * grown[0], 0.0, at) * shape, grown[1])


## A checkered square.
func _flag(at: Vector2) -> void:
	draw_rect(Rect2(at - Vector2(11, 11), Vector2(22, 22)), Look.DARK)
	for x in 3:
		for y in 3:
			if (x + y) % 2 == 0:
				draw_rect(Rect2(at + Vector2(x * 6 - 9, y * 6 - 9), Vector2(6, 6)), Color.WHITE)
