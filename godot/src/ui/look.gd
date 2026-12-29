class_name Look
extends RefCounted
## The one look of every screen: letters, colors and the shapes of buttons, sliders and panels.

const INK := Color(0.055, 0.067, 0.086, 0.8)
const CREAM := Color("f4f0e4")
const QUIET := Color("b9bcc0")
const AMBER := Color("ffc46b")
const RED := Color("ff5a3c")
const TIERS := { "": Color("9aa4af"), "bronze": Color("cd8a52"), "silver": Color("dfe5ea"), "gold": Color("ffc93d"), "elite": Color("6fe3ff") }

static var _fonts: Dictionary[int, Font] = {}


## The game's letters at a weight, 300 to 700. shortcut: Windows' own Bahnschrift, else the engine's font; ship a font
## file with a licence for a build that must look the same everywhere.
static func font(weight := 400) -> Font:
	if not _fonts.has(weight):
		var f := SystemFont.new()
		f.font_names = PackedStringArray(["Bahnschrift", "Segoe UI", "sans-serif"])
		f.font_weight = weight
		_fonts[weight] = f
	return _fonts[weight]


static func panel(color := INK, radius := 6, margin := 16.0) -> StyleBoxFlat:
	var b := StyleBoxFlat.new()
	b.bg_color = color
	b.set_corner_radius_all(radius)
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


## The theme of the menus.
static func theme() -> Theme:
	var t := Theme.new()
	t.default_font = font()
	t.default_font_size = 26
	var focus := panel(Color(0, 0, 0, 0), 4)
	focus.set_border_width_all(3)
	focus.border_color = AMBER
	focus.set_expand_margin_all(3)
	for kind: String in ["Button", "LineEdit", "HSlider"]:
		t.set_stylebox("focus", kind, focus)
	t.set_stylebox("normal", "Button", panel(Color(1, 1, 1, 0.07), 4))
	t.set_stylebox("hover", "Button", panel(Color(1, 1, 1, 0.17), 4))
	t.set_stylebox("disabled", "Button", panel(Color(1, 1, 1, 0.03), 4))
	t.set_stylebox("pressed", "Button", panel(AMBER, 4))
	t.set_stylebox("hover_pressed", "Button", panel(AMBER.lightened(0.2), 4))
	t.set_color("font_color", "Button", CREAM)
	t.set_color("font_hover_color", "Button", Color.WHITE)
	t.set_color("font_focus_color", "Button", Color.WHITE)
	t.set_color("font_pressed_color", "Button", Color("16181c"))
	t.set_color("font_hover_pressed_color", "Button", Color("16181c"))
	t.set_color("font_disabled_color", "Button", Color(CREAM, 0.45))
	t.set_stylebox("normal", "LineEdit", panel(Color(0, 0, 0, 0.45), 4))
	t.set_color("font_color", "LineEdit", CREAM)
	t.set_color("font_placeholder_color", "LineEdit", QUIET)
	var groove := panel(Color(1, 1, 1, 0.2), 4, 0.0)
	groove.content_margin_top = 4.0
	groove.content_margin_bottom = 4.0
	t.set_stylebox("slider", "HSlider", groove)
	t.set_stylebox("grabber_area", "HSlider", panel(AMBER, 4, 0.0))
	t.set_stylebox("grabber_area_highlight", "HSlider", panel(AMBER, 4, 0.0))
	t.set_constant("separation", "VBoxContainer", 10)
	t.set_constant("separation", "HBoxContainer", 10)
	t.set_constant("h_separation", "HFlowContainer", 10)
	t.set_constant("v_separation", "HFlowContainer", 10)
	t.set_stylebox("scroll", "VScrollBar", panel(Color(1, 1, 1, 0.08), 4, 5.0))
	for part: String in ["grabber", "grabber_highlight", "grabber_pressed"]:
		t.set_stylebox(part, "VScrollBar", panel(Color(1, 1, 1, 0.4), 4, 5.0))
	return t
