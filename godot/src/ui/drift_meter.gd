class_name DriftMeter
extends Control
## The open combo at the top of the screen (GDD version 2, 7.1): drift angle on an arc with the best range marked,
## points, multiplier, the time left to link, and a word for whatever just changed the multiplier.

const SIZE := Vector2(416, 215)
## Angles up to this far to each side are shown, over this much of the arc, degrees.
const MOST_DEG := 90.0
const SWEEP_DEG := 48.0
const MIDDLE := Vector2(208, 262)
const RADIUS := 232.0
## The plate under the arc narrows to this far from the middle, at this height.
const FOOT := Vector2(122, 164)
const WORD_S := 1.1
const END_S := 2.6

## The best scoring range, degrees.
var ideal := Vector2(30, 55)
var angle_deg := 0.0
var points := 0.0
var multiplier := 1.0
## Time left to link, 0 to 1.
var link_share := 0.0
var drifting := false
## Which side the road's edge pays on: -1 left, 1 right, 0 neither.
var edge := 0.0
var edge_words := ""
var solid := false
## Off, everything appears and goes at once.
var moves := true

var _word := ""
var _word_color := Look.CREAM
var _word_age := INF
var _end := ""
var _end_small := ""
var _end_color := Look.CREAM
var _end_age := INF
var _pop := 0.0
var _shown := 0.0


func _init() -> void:
	size = SIZE
	custom_minimum_size = SIZE


## Names what just changed the multiplier.
func step(words: String, color: Color) -> void:
	_word = words
	_word_color = color
	_word_age = 0.0
	_pop = 1.0


## Shows how the combo ended, in place of its points.
func finish(words: String, small: String, color: Color) -> void:
	_end = words
	_end_small = small
	_end_color = color
	_end_age = 0.0
	_word_age = INF


func _process(dt: float) -> void:
	_word_age += dt
	_end_age += dt
	_pop = maxf(0.0, _pop - dt * 5.0)
	if points > 0.0:
		_end_age = INF
	var wanted := 1.0 if points > 0.0 or _end_age < END_S else 0.0
	_shown = move_toward(_shown, wanted, dt * (8.0 if wanted else 4.0)) if moves else wanted
	modulate.a = _shown
	visible = _shown > 0.0
	queue_redraw()


func _draw() -> void:
	_plate()
	if points <= 0.0:
		_ticks()
		if _end_age < END_S:
			Look.words(self, _end, Vector2(208, 106), Look.BIG, _end_color, 700, 0.5, true)
			var small := _end_small.split("\n")
			for k in small.size():
				Look.words(self, small[k], Vector2(208, 132 + 23 * k), Look.SMALL, Look.CREAM, 400, 0.5)
		return
	var good := absf(angle_deg) >= ideal.x and absf(angle_deg) <= ideal.y
	for side: float in [-1.0, 1.0]:
		var here := good and drifting and side == signf(angle_deg)
		_arc(ideal.x * side, ideal.y * side, 14.0, Look.AMBER if here else Color(Look.AMBER, 0.45))
	_ticks()
	if drifting:
		# From straight ahead to where the tail hangs, with a pointer under the arc.
		_arc(0.0, angle_deg, 5.0, Look.CREAM)
		var way := _way(angle_deg)
		var across := way.orthogonal() * 10.0
		var tip := MIDDLE + way * (RADIUS + 4.0)
		var foot := MIDDLE + way * (RADIUS - 20.0)
		draw_colored_polygon(PackedVector2Array([tip + way * 5.0, foot + across * 1.5 - way * 4.0, foot - across * 1.5 - way * 4.0]), Look.DARK)
		draw_colored_polygon(PackedVector2Array([tip, foot + across, foot - across]), Look.CREAM)
		Look.words(self, "%d°" % roundi(absf(angle_deg)), Vector2(212, 78), Look.TEXT, Look.AMBER if good else Look.CREAM, 700, 0.5)
	# Points and multiplier share one line, centered together.
	var left := Rewards.grouped(points)
	var right := "×%.1f" % multiplier
	var wide := Look.width(left, Look.BIG, 700, true)
	var chip := Look.width(right, Look.HEAD, 700, true) + 24.0
	var x := 208.0 - (wide + 14.0 + chip) / 2.0
	Look.words(self, left, Vector2(x, 127), Look.BIG, Look.CREAM, 700, 0.0, true)
	var grown := 1.0 + 0.2 * _pop * float(moves)
	draw_set_transform(Vector2(x + wide + 14.0 + chip / 2.0, 111), 0.0, Vector2.ONE * grown)
	draw_style_box(Look.slant(Look.RED if _pop > 0.0 and _word_color == Look.RED_WORDS else Look.AMBER), Rect2(-chip / 2.0, -20, chip, 40))
	Look.words(self, right, Vector2(0, 11), Look.HEAD, Look.DARK, 700, 0.5, true, false)
	draw_set_transform(Vector2.ZERO)
	# The time to link runs out from both ends.
	draw_rect(Rect2(108, 145, 200, 7), Color(1, 1, 1, 0.22))
	draw_rect(Rect2(208.0 - 100.0 * link_share, 145, 200.0 * link_share, 7), Look.CREAM if drifting else Look.AMBER if link_share > 0.35 else Look.RED)
	if edge:
		var at := 208.0 + edge * 194.0
		for k in 3:
			var tip := Vector2(at - edge * k * 11.0, 136)
			draw_polyline(PackedVector2Array([tip + Vector2(-edge * 8.0, -10), tip, tip + Vector2(-edge * 8.0, 10)]), Look.AMBER, 4.0, true)
		var lines := edge_words.split(" ", true, 1)
		var broad := maxf(Look.width(lines[0], Look.SMALL, 700), Look.width(lines[-1], Look.SMALL, 700)) + 20.0
		draw_style_box(Look.solid() if solid else Look.slant(Look.INK), Rect2(at + edge * 10.0 - (broad if edge > 0.0 else 0.0), 150, broad, 48))
		for k in lines.size():
			Look.words(self, lines[k], Vector2(at, 169.0 + 21.0 * k), Look.SMALL, Look.AMBER, 700, 0.0 if edge < 0.0 else 1.0)
	if _word_age < WORD_S:
		# What just changed drops out from under the plate.
		var fade := clampf((WORD_S - _word_age) / 0.3, 0.0, 1.0) if moves else 1.0
		var half := Look.width(_word, Look.TEXT, 700, true) / 2.0 + 16.0
		var y := 172.0 - 10.0 * (1.0 - minf(1.0, _word_age * 8.0)) * float(moves)
		draw_style_box(Look.solid() if solid else Look.slant(Color(Look.INK, snappedf(0.85 * fade, 0.05))), Rect2(208.0 - half, y, half * 2.0, 38))
		Look.words(self, _word, Vector2(208, y + 28.0), Look.TEXT, Color(_word_color, fade), 700, 0.5, true)


## One dark shape: its top follows the arc, its foot is narrower.
func _plate() -> void:
	var rim := PackedVector2Array()
	for k in 25:
		rim.append(MIDDLE + _way(lerpf(MOST_DEG + 2.0, -MOST_DEG - 2.0, k / 24.0)) * (RADIUS + 11.0))
	rim.append(Vector2(208.0 + FOOT.x + 14.0, FOOT.y - 14.0))
	rim.append(Vector2(208.0 + FOOT.x, FOOT.y))
	rim.append(Vector2(208.0 - FOOT.x, FOOT.y))
	rim.append(Vector2(208.0 - FOOT.x - 14.0, FOOT.y - 14.0))
	draw_colored_polygon(rim, Color.BLACK if solid else Look.INK)
	rim.append(rim[0])
	draw_polyline(rim, Color.WHITE if solid else Color(Look.INK, 0.5), 2.0, true)


func _ticks() -> void:
	for deg in range(-90, 91, 15):
		var way := _way(deg)
		draw_line(MIDDLE + way * (RADIUS + 7.0), MIDDLE + way * (RADIUS - (9.0 if deg % 45 == 0 else 2.0)), Color(1, 1, 1, 0.75 if deg % 45 == 0 else 0.45), 2.5, true)


## The way from the middle of the arc to an angle; the marker leans the way the tail hangs out.
func _way(deg: float) -> Vector2:
	return Vector2.from_angle(deg_to_rad(-90.0 - clampf(deg / MOST_DEG, -1.05, 1.05) * SWEEP_DEG))


func _arc(from: float, to: float, wide: float, color: Color) -> void:
	draw_arc(MIDDLE, RADIUS, _way(from).angle(), _way(to).angle(), 40, color, wide, true)
