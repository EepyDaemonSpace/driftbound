class_name Dash
extends Control
## Speed, gear and an open ring of rev lights that change color toward the limit.

const SIZE := 250.0
const FROM := deg_to_rad(135.0)
const SWEEP := deg_to_rad(240.0)
const LIGHTS := 44
## From this share of the redline the lights turn amber, then red: time to shift.
const SOON := 0.8
const NOW := 0.92

var speed_kmh := 0.0
var rpm := 0.0
var redline := 7000.0
var gear := ""
var unit := ""
var mode := ""
var solid := false

var _haze := GradientTexture2D.new()


func _init() -> void:
	size = Vector2(SIZE, SIZE)
	custom_minimum_size = size
	_haze.gradient = Gradient.new()
	_haze.gradient.offsets = PackedFloat32Array([0.0, 0.8, 1.0])
	_haze.gradient.colors = PackedColorArray([Color(Look.INK, 0.8), Color(Look.INK, 0.62), Color(Look.INK, 0.0)])
	_haze.fill = GradientTexture2D.FILL_RADIAL
	_haze.fill_from = Vector2(0.5, 0.5)
	_haze.fill_to = Vector2(1.0, 0.5)


func _process(_dt: float) -> void:
	queue_redraw()


func _draw() -> void:
	var c := size / 2.0
	var r := SIZE / 2.0
	if solid:
		draw_circle(c, r + 6.0, Color.WHITE, true, -1.0, true)
		draw_circle(c, r + 4.0, Color.BLACK, true, -1.0, true)
	else:
		draw_texture_rect(_haze, Rect2(-22, -22, SIZE + 44, SIZE + 44), false)
	var late := rpm > redline * NOW
	for k in LIGHTS:
		var at := (k + 0.5) / LIGHTS
		var share := at * 1.04 # the last lights are past the redline
		var way := Vector2.from_angle(FROM + SWEEP * at)
		var lean := way.rotated(0.05)
		var color := Look.RED if share >= NOW or late else Look.AMBER if share >= SOON else Look.CREAM
		if share * redline > rpm:
			color = Color(Look.RED, 0.45) if share >= NOW else Color(1, 1, 1, 0.22)
		draw_line(c + way * (r - 25.0), c + lean * (r - 5.0), color, 7.0, true)
	Look.words(self, str(roundi(speed_kmh)), c + Vector2(-4, 26), 84, Look.CREAM, 700, 0.5, true)
	Look.words(self, unit, c + Vector2(0, 50), 20, Look.QUIET, 400, 0.5)
	draw_style_box(Look.slant(Look.RED if late else Look.AMBER), Rect2(c.x - 26, c.y + 62, 52, 46))
	Look.words(self, gear, c + Vector2(0, 98), 38, Look.DARK, 700, 0.5, true, false)
	Look.words(self, mode, c + Vector2(40, 98), 20, Look.QUIET)
