class_name Dash
extends Control
## The round rev counter with gear and speed.

const SIZE := 300.0
const FROM := deg_to_rad(140.0)
const SWEEP := deg_to_rad(250.0)
const TOP_RPM := 8000.0

var speed_kmh := 0.0
var rpm := 0.0
var redline := 7000.0
var gear := ""
var unit := ""
var mode := ""


func _init() -> void:
	custom_minimum_size = Vector2(SIZE, SIZE)


func _process(_dt: float) -> void:
	queue_redraw()


func _draw() -> void:
	var c := size / 2.0
	var r := SIZE / 2.0
	var hot := rpm > redline * 0.92
	draw_circle(c, r, Look.INK, true, -1.0, true)
	draw_arc(c, r - 20.0, FROM, FROM + SWEEP, 72, Color(1, 1, 1, 0.16), 14.0, true)
	draw_arc(c, r - 20.0, _angle(redline * 0.92), FROM + SWEEP, 24, Color(Look.RED, 0.55), 14.0, true)
	draw_arc(c, r - 20.0, FROM, _angle(rpm), 72, Look.RED if hot else Look.CREAM, 14.0, true)
	for k in 9:
		var way := Vector2.from_angle(_angle(k * 1000.0))
		draw_line(c + way * (r - 38.0), c + way * (r - 30.0), Look.QUIET, 2.0, true)
		_words(str(k), c + way * (r - 52.0) + Vector2(0, 6), 17, Look.QUIET, 400)
	_words(str(roundi(speed_kmh)), c + Vector2(0, 34), 92, Look.CREAM, 700)
	_words(unit, c + Vector2(0, 58), 20, Look.QUIET, 400)
	_words(gear, c + Vector2(0, 108), 50, Look.RED if hot else Look.AMBER, 700)
	_words(mode, c + Vector2(0, 134), 17, Look.QUIET, 400)


func _angle(at_rpm: float) -> float:
	return FROM + SWEEP * clampf(at_rpm / TOP_RPM, 0.0, 1.0)


func _words(words: String, foot: Vector2, letters: int, color: Color, weight: int) -> void:
	draw_string(Look.font(weight), foot - Vector2(SIZE / 2.0, 0), words, HORIZONTAL_ALIGNMENT_CENTER, SIZE, letters, color)
