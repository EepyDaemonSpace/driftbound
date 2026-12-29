class_name Look
extends RefCounted
## The one look of every screen: letters, colors and the shapes of buttons, sliders and panels.

## The only sizes of letters, at 1080p. The speed on the gauge is the one exception.
const SMALL := 20
const TEXT := 26
const HEAD := 32
const BIG := 44
const TITLE := 64

## Panels while driving, and darker ones behind the longer texts of menus.
const INK := Color(0.055, 0.067, 0.086, 0.8)
const PAGE := Color(INK, 0.92)
const DARK := Color("16181c")
const CREAM := Color("f4f0e4")
const QUIET := Color("b9bcc0")
const AMBER := Color("ffc46b")
const RED := Color("ff5a3c")
## Red for words: light enough to read on a panel in front of a bright sky.
const RED_WORDS := Color("ff8d74")
const TIERS := { "": Color("9aa4af"), "bronze": Color("cd8a52"), "silver": Color("dfe5ea"), "gold": Color("ffc93d"), "elite": Color("6fe3ff") }

## Each medal has its own shape, so that color is not the only sign: corners, size and how far below the middle it
## sits, both as shares of the picture's half width.
const SHAPES := { "bronze": Vector3(3, 0.98, 0.18), "silver": Vector3(4, 0.88, 0.0), "gold": Vector3(5, 0.88, 0.05), "elite": Vector3(6, 0.88, 0.0) }
const ROUND := 4
## How long panels and rows take to come in, s.
const MOTION_S := 0.15
## How far slanted panels and numbers lean.
const LEAN := 0.16

static var _fonts: Dictionary[int, Font] = {}
static var _leaning: Dictionary[int, Font] = {}
static var _slants: Dictionary[Color, StyleBoxFlat] = {}
static var _solid: StyleBoxFlat
## Kept here, because drawing a picture does not keep it loaded.
static var _medals: Dictionary[String, Texture2D] = {}


## The game's letters at a weight, 300 to 700. shortcut: Windows' own Bahnschrift, else the engine's font; ship a font
## file with a licence for a build that must look the same everywhere.
static func font(weight := 400) -> Font:
	if not _fonts.has(weight):
		var f := SystemFont.new()
		f.font_names = PackedStringArray(["Bahnschrift", "Segoe UI", "sans-serif"])
		f.font_weight = weight
		_fonts[weight] = f
	return _fonts[weight]


## The same letters leaning forward, for numbers and calls.
static func leaning(weight := 700) -> Font:
	if not _leaning.has(weight):
		var f := FontVariation.new()
		f.base_font = font(weight)
		f.variation_transform = Transform2D(Vector2(1.0, LEAN), Vector2(0.0, 1.0), Vector2.ZERO)
		_leaning[weight] = f
	return _leaning[weight]


## A leaning panel. It is shared, so do not change it.
static func slant(color: Color) -> StyleBoxFlat:
	if not _slants.has(color):
		_slants[color] = _leaned(panel(color))
	return _slants[color]


## The high contrast panel. It is shared, so do not change it.
static func solid() -> StyleBoxFlat:
	if _solid == null:
		_solid = panel(Color.BLACK)
		_solid.set_border_width_all(2)
		_solid.border_color = Color.WHITE
	return _solid


## Draws words with their foot at `at`; `side` 0 starts there, 0.5 centers, 1 ends there. The dark outline keeps them
## readable on a bright sky.
static func words(on: CanvasItem, text: String, at: Vector2, letters: int, color: Color, weight := 400, side := 0.0, lean := false, outline := true) -> void:
	if text == "":
		return
	var f := leaning(weight) if lean else font(weight)
	var from := at - Vector2(width(text, letters, weight, lean) * side, 0.0)
	if outline:
		on.draw_string_outline(f, from, text, HORIZONTAL_ALIGNMENT_LEFT, -1, letters, 6, Color(DARK, 0.75 * color.a))
	on.draw_string(f, from, text, HORIZONTAL_ALIGNMENT_LEFT, -1, letters, color)


## The line's points at least 4 pixels apart, both ends kept. Closer ones make a thick line ragged.
static func spaced(line: PackedVector2Array) -> PackedVector2Array:
	var out := PackedVector2Array([line[0]])
	for p in line:
		if out[-1].distance_to(p) > 4.0:
			out.append(p)
	if out.size() > 1:
		out[-1] = line[-1]
	return out


static func width(text: String, letters: int, weight := 400, lean := false) -> float:
	return (leaning(weight) if lean else font(weight)).get_string_size(text, HORIZONTAL_ALIGNMENT_LEFT, -1, letters).x


## Lets something fade and slide into its place, or puts it there at once. Only the picture moves: its layout, the
## focus and the mouse work from the first moment.
static func enter(what: Control, from: Vector2, moves: bool) -> void:
	if what.has_meta("enter"):
		(what.get_meta("enter") as Tween).kill()
	what.offset_transform_enabled = moves
	what.offset_transform_position = from if moves else Vector2.ZERO
	what.modulate.a = 0.0 if moves else 1.0
	if not moves:
		return
	var t := what.create_tween().set_parallel().set_trans(Tween.TRANS_CUBIC).set_ease(Tween.EASE_OUT)
	t.tween_property(what, "offset_transform_position", Vector2.ZERO, MOTION_S)
	t.tween_property(what, "modulate:a", 1.0, MOTION_S)
	what.set_meta("enter", t)


## Breaks a text into lines that fit. Letters never shrink to make room.
static func lines(text: String, letters: int, room: float) -> PackedStringArray:
	var all := PackedStringArray()
	for word in text.split(" ", false):
		if all and width(all[-1] + " " + word, letters) <= room:
			all[-1] += " " + word
		else:
			all.append(word)
	return all


## Draws a medal: its picture, dark with a bright outline until it is won.
static func medal(on: CanvasItem, at: Vector2, radius: float, tier: String, won: bool) -> void:
	if not _medals.has(tier):
		_medals[tier] = load("res://assets/ui/medal_%s.png" % tier)
	on.draw_texture_rect(_medals[tier], Rect2(at - Vector2.ONE * radius, Vector2.ONE * radius * 2.0), false, Color.WHITE if won else Color(0.3, 0.32, 0.36))
	if won:
		return
	var shape: Vector3 = SHAPES[tier]
	var corners := PackedVector2Array()
	for k in int(shape.x) + 1:
		corners.append(at + (Vector2(0.0, shape.z) + Vector2.UP.rotated(TAU * k / shape.x) * shape.y) * radius)
	on.draw_polyline(corners, TIERS[tier], 2.0, true)


static func panel(color := INK, margin := 16.0) -> StyleBoxFlat:
	var b := StyleBoxFlat.new()
	b.bg_color = color
	b.set_corner_radius_all(ROUND)
	b.content_margin_left = margin
	b.content_margin_right = margin
	b.content_margin_top = margin * 0.5
	b.content_margin_bottom = margin * 0.5
	return b


static func label(text: String, size: int, color := CREAM, weight := 400) -> Label:
	var l := Label.new()
	l.text = text
	l.add_theme_font_override("font", font(weight))
	l.add_theme_font_size_override("font_size", size)
	l.add_theme_color_override("font_color", color)
	return l


## A key drawn as a key.
static func cap(words: String) -> Label:
	var l := label(words, SMALL, CREAM, 700)
	var edge := panel(Color(1, 1, 1, 0.1), 8.0)
	edge.content_margin_top = 0.0
	edge.content_margin_bottom = 0.0
	edge.set_border_width_all(2)
	edge.border_color = QUIET
	l.add_theme_stylebox_override("normal", edge)
	return l


static func _leaned(b: StyleBoxFlat) -> StyleBoxFlat:
	b.skew = Vector2(LEAN * 0.6, 0.0)
	return b


## The theme of the menus.
static func theme() -> Theme:
	var t := Theme.new()
	t.default_font = font()
	t.default_font_size = TEXT
	# Where you are is outlined in cream; what is chosen is filled with amber.
	var focus := panel(Color(1, 1, 1, 0.12))
	focus.set_border_width_all(3)
	focus.border_color = CREAM
	focus.set_expand_margin_all(4)
	for kind: String in ["LineEdit", "HSlider"]:
		t.set_stylebox("focus", kind, focus)
	t.set_stylebox("focus", "Button", _leaned(focus.duplicate()))
	t.set_stylebox("normal", "Button", _leaned(panel(Color(1, 1, 1, 0.07))))
	t.set_stylebox("hover", "Button", _leaned(panel(Color(1, 1, 1, 0.17))))
	t.set_stylebox("disabled", "Button", _leaned(panel(Color(1, 1, 1, 0.03))))
	t.set_stylebox("pressed", "Button", _leaned(panel(AMBER)))
	t.set_stylebox("hover_pressed", "Button", _leaned(panel(AMBER.lightened(0.2))))
	t.set_color("font_color", "Button", CREAM)
	t.set_color("font_hover_color", "Button", Color.WHITE)
	t.set_color("font_focus_color", "Button", Color.WHITE)
	t.set_color("font_pressed_color", "Button", DARK)
	t.set_color("font_hover_pressed_color", "Button", DARK)
	t.set_color("font_disabled_color", "Button", Color(CREAM, 0.6))
	t.set_stylebox("normal", "LineEdit", panel(Color(0, 0, 0, 0.45)))
	t.set_color("font_color", "LineEdit", CREAM)
	t.set_color("font_placeholder_color", "LineEdit", QUIET)
	var groove := panel(Color(1, 1, 1, 0.2), 0.0)
	groove.content_margin_top = 4.0
	groove.content_margin_bottom = 4.0
	t.set_stylebox("slider", "HSlider", groove)
	t.set_stylebox("grabber_area", "HSlider", panel(AMBER, 0.0))
	t.set_stylebox("grabber_area_highlight", "HSlider", panel(AMBER, 0.0))
	t.set_constant("separation", "VBoxContainer", 10)
	t.set_constant("separation", "HBoxContainer", 10)
	t.set_constant("h_separation", "HFlowContainer", 10)
	t.set_constant("v_separation", "HFlowContainer", 10)
	t.set_stylebox("scroll", "VScrollBar", panel(Color(1, 1, 1, 0.08), 5.0))
	for part: String in ["grabber", "grabber_highlight", "grabber_pressed"]:
		t.set_stylebox(part, "VScrollBar", panel(Color(1, 1, 1, 0.4), 5.0))
	return t
