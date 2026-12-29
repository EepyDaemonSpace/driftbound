class_name Menu
extends Control
## Every menu (GDD 11.1, 11.3, 11.4), for mouse, keyboard and gamepad. It changes the player's save (settings, keys,
## setup and looks) and says so; what happens in the game is up to whoever listens.

## Drive off from a landmark, by id.
signal drive_asked(from: String)
signal resume_asked
signal challenge_asked(challenge: Challenge)
## The car should stand in the garage behind the menu.
signal show_asked
signal exit_asked
signal settings_changed
signal setup_changed
signal looks_changed
## Something was chosen (`press`) or the focus moved (`move`).
signal sounded(kind: String)

const WIDTH := 760.0

## The open screen: main, pause, places, challenges, garage, settings, controls or credits; empty while driving.
var screen := ""

var _all: Dictionary = JSON.parse_string(FileAccess.get_file_as_string(MapBuilder.TEXTS))
var _t: Dictionary = _all.menu
var _save: Dictionary
var _input: PlayerInput
var _challenges: Array[Challenge]
var _landmarks: Array
## Where Back leads in the end: the main menu, or the pause menu of a drive under way.
var _home := "main"
var _section := "graphics"
var _looks := false
var _column := VBoxContainer.new()
var _scroll: ScrollContainer
var _drawing := false


func _init(save: Dictionary, input: PlayerInput, challenges: Array[Challenge], landmarks: Array) -> void:
	_save = save
	_input = input
	_challenges = challenges
	_landmarks = landmarks
	process_mode = Node.PROCESS_MODE_ALWAYS
	theme = Look.theme()
	visible = false
	set_anchors_preset(PRESET_FULL_RECT)
	var shade := TextureRect.new()
	var fade := GradientTexture2D.new()
	fade.gradient = Gradient.new()
	fade.gradient.offsets = PackedFloat32Array([0.0, 0.42, 0.66])
	fade.gradient.colors = PackedColorArray([Color(0.047, 0.063, 0.078, 0.9), Color(0.047, 0.063, 0.078, 0.7), Color(0.047, 0.063, 0.078, 0.0)])
	shade.texture = fade
	shade.set_anchors_preset(PRESET_FULL_RECT)
	shade.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	add_child(shade)
	_column.set_anchors_preset(PRESET_LEFT_WIDE)
	_column.offset_left = 80.0
	_column.offset_right = 80.0 + WIDTH
	_column.offset_top = 60.0
	_column.offset_bottom = -50.0
	add_child(_column)


## Opens a screen.
func open(to: String) -> void:
	if to in ["main", "pause"]:
		_home = to
	screen = to
	visible = true
	_input.cancel_catch()
	if to in ["main", "garage"]:
		show_asked.emit()
	_redraw(true)


func close() -> void:
	screen = ""
	visible = false
	_input.cancel_catch()


## One step back; from the pause menu, on with the drive.
func back() -> void:
	if screen == "pause":
		resume_asked.emit()
	elif screen != "main":
		open(_home)


func _unhandled_input(event: InputEvent) -> void:
	if visible and event.is_action_pressed("ui_cancel"):
		get_viewport().set_input_as_handled()
		sounded.emit("press")
		back()


## Draws the open screen again, and keeps the focus and the scroll where they were unless it is a new one.
func _redraw(fresh := false) -> void:
	var held := get_viewport().gui_get_focus_owner()
	var id: String = held.get_meta("id", "") if held else ""
	var top := _scroll.scroll_vertical if _scroll else 0
	_drawing = true
	_scroll = null
	for old in _column.get_children():
		_column.remove_child(old)
		old.queue_free()
	var titles := { main = _t.title, pause = _t.paused }
	_column.add_child(Look.label(titles.get(screen, _t.get(screen, "")), 84 if screen == "main" else 60, Look.CREAM, 700))
	call("_draw_" + screen)
	if not screen in ["main", "pause"]:
		_column.add_child(_button(_t.back, back, "back"))
	var first: Control
	var same: Control
	for c: Control in _column.find_children("*", "Control", true, false):
		if c.focus_mode == FOCUS_ALL and not (c is BaseButton and (c as BaseButton).disabled):
			first = first if first else c
			if not fresh and id and c.get_meta("id", "") == id:
				same = c
	if same or first:
		(same if same else first).grab_focus()
	if _scroll and not fresh:
		_scroll.set_deferred("scroll_vertical", top)
	_drawing = false


func _draw_main() -> void:
	_column.add_child(_big(_t.drive, func() -> void: drive_asked.emit(_save.spawn)))
	_links()
	_column.add_child(_button(_t.exit, func() -> void: exit_asked.emit(), "exit"))
	_tally()


func _draw_pause() -> void:
	_column.add_child(_big(_t.resume, func() -> void: resume_asked.emit()))
	_links()
	_column.add_child(_button(_t.quit, open.bind("main"), "quit"))
	_tally()


func _links() -> void:
	for to: String in ["places", "challenges", "garage", "settings", "controls", "credits"]:
		_column.add_child(_button(_t[to], open.bind(to), to))


func _progress() -> Dictionary:
	var medals: Array[String] = []
	for c in _challenges:
		medals.append(c.medal)
	return Rewards.progress(medals, _save.found.size())


func _tally() -> void:
	var p := _progress()
	_column.add_child(Look.label("%s %d/%d   ·   %s %d/%d" % [_t.medals, p.medals, _challenges.size(), _t.landmarks, p.found, _landmarks.size()], 24, Look.QUIET))


func _draw_places() -> void:
	_column.add_child(_hint(_t.places_hint))
	var list := _list()
	for l: Dictionary in _landmarks:
		var known: bool = l.id in _save.found or l.id == "garage"
		var b := _button(l.name if known else _t.undiscovered, func() -> void: drive_asked.emit(l.id), l.id)
		b.disabled = not known or not l.has("start")
		list.add_child(b)


func _draw_challenges() -> void:
	var list := _list()
	for c in _challenges:
		var plain := { links = "", points = "" }
		var marks := "   ".join(Challenge.TIERS.map(func(k: String) -> String: return "%s %s" % [_all.zone[k], Rewards.result_text(c.kind, c.tiers[k], plain).strip_edges()]))
		var best: String = _all.zone.none
		if c.best > 0.0:
			best = "%s %s  ·  %s" % [_all.zone.best, Rewards.result_text(c.kind, c.best, _all), _all.zone[c.medal] if c.medal else _all.zone.none]
		var card := _card([c.name, _t.kinds[c.kind], marks, best], func() -> void: challenge_asked.emit(c), c.name)
		for state: String in ["normal", "hover"]:
			var edge: StyleBoxFlat = theme.get_stylebox(state, "Button").duplicate()
			edge.border_width_left = 8
			edge.border_color = Look.TIERS[c.medal]
			card.add_theme_stylebox_override(state, edge)
		list.add_child(card)


func _draw_credits() -> void:
	var list := _list()
	for line: String in _all.credits:
		list.add_child(_hint(line, Look.CREAM))


func _draw_settings() -> void:
	var tabs := HBoxContainer.new()
	for s: String in _t.sections:
		tabs.add_child(_choice(_t.sections[s], s == _section, func() -> void:
			_section = s
			_redraw(), "tab." + s))
	_column.add_child(tabs)
	var list := _list()
	for s: Dictionary in Settings.sections()[_section]:
		_setting(list, s)
	list.add_child(_defaults(_section))


func _defaults(section: String, more := Callable()) -> Button:
	return _button(_t.defaults, func() -> void:
		var usual := Settings.read()
		for s: Dictionary in Settings.sections()[section]:
			_save.settings[s.id] = usual[s.id]
		if more.is_valid():
			more.call()
		settings_changed.emit()
		_redraw(), "defaults")


func _setting(list: Control, s: Dictionary) -> void:
	var now: Variant = _save.settings[s.id]
	var put := func(v: Variant) -> void:
		_save.settings[s.id] = v
		settings_changed.emit()
	var what: Control
	if s.has("options"):
		what = HFlowContainer.new()
		for o: Array in s.options:
			what.add_child(_choice(o[1], o[0] == now, func() -> void:
				put.call(o[0])
				_redraw(), "%s.%s" % [s.id, o[0]]))
	elif s.default is bool:
		what = _choice(_t.on if now else _t.off, now, func() -> void:
			put.call(not now)
			_redraw(), s.id)
		what.size_flags_horizontal = SIZE_SHRINK_BEGIN
		what.custom_minimum_size.x = 110.0
	else:
		what = _range(s, now, put)
	list.add_child(_row(s.name, what))
	if s.has("hint"):
		list.add_child(_hint(s.hint))


func _draw_controls() -> void:
	_column.add_child(_hint(_t.controls_hint))
	var list := _list()
	for s: Dictionary in Settings.sections().controls:
		_setting(list, s)
	if Input.get_connected_joypads().is_empty():
		list.add_child(_hint(_t.no_pad))
	var table := GridContainer.new()
	table.columns = 3
	table.add_theme_constant_override("h_separation", 12)
	table.add_theme_constant_override("v_separation", 8)
	for head: String in ["", _t.keyboard, _t.gamepad]:
		table.add_child(Look.label(head, 22, Look.QUIET))
	for action: String in _input.actions():
		var words := Look.label(_all.actions[action], 25)
		words.size_flags_horizontal = SIZE_EXPAND_FILL
		table.add_child(words)
		for pad: bool in [false, true]:
			var b := _button(_input.say(action, pad), Callable(), "%s.%s" % [action, pad])
			b.custom_minimum_size.x = 190.0
			b.alignment = HORIZONTAL_ALIGNMENT_CENTER
			b.pressed.connect(func() -> void:
				b.text = _t.waiting
				_input.catch_for(action, func() -> void:
					settings_changed.emit()
					_redraw()))
			table.add_child(b)
	list.add_child(table)
	list.add_child(_defaults("controls", func() -> void:
		_save.keys.clear()
		_save.pad.clear()
		_input.rebind()))


func _draw_garage() -> void:
	_column.add_child(Look.label(_t.car, 30, Look.CREAM, 700))
	_column.add_child(_hint(_t.car_about))
	var tabs := HBoxContainer.new()
	for tab: bool in [false, true]:
		tabs.add_child(_choice(_t.looks if tab else _t.tuning, _looks == tab, func() -> void:
			_looks = tab
			_redraw(), "tab.%s" % tab))
	_column.add_child(tabs)
	if _looks:
		_draw_colors()
	else:
		_draw_tuning()


func _draw_tuning() -> void:
	var data := Setup.data()
	var list := _list()
	var use := func(setup: Dictionary) -> void:
		_save.setup = setup.duplicate()
		setup_changed.emit()
		_redraw()
	list.add_child(_heading(_t.ready))
	for p: Dictionary in data.presets:
		var setup := Setup.read(p.values)
		var b := _card([p.name, p.about], use.bind(setup), "preset." + p.name)
		b.toggle_mode = true
		b.set_pressed_no_signal(setup == _save.setup)
		list.add_child(b)
	list.add_child(_heading(_t.yours))
	for own: Dictionary in _save.setups:
		var line := HBoxContainer.new()
		var b := _choice(own.name, own.setup == _save.setup, use.bind(own.setup), "own." + own.name)
		b.size_flags_horizontal = SIZE_EXPAND_FILL
		line.add_child(b)
		line.add_child(_button(_t.remove, func() -> void:
			_save.setups.erase(own)
			_redraw(), "remove." + own.name))
		list.add_child(line)
	list.add_child(_name_box())
	for g: int in data.groups.size():
		list.add_child(_heading(data.groups[g]))
		for k: Dictionary in data.knobs:
			if k.group == g:
				list.add_child(_row(k.name, _range(k, _save.setup[k.id], func(v: float) -> void:
					_save.setup[k.id] = v
					setup_changed.emit())))
				list.add_child(_hint("%s %s: %s." % [k.hint, _t.standard, shown(k.default, k.get("unit", ""), k.step)]))
	list.add_child(_button(_t.defaults, use.bind(Setup.read()), "defaults"))


func _name_box() -> Control:
	var line := HBoxContainer.new()
	var name_box := LineEdit.new()
	var full: bool = _save.setups.size() >= Saves.SETUPS_MAX
	name_box.max_length = Saves.NAME_MAX
	name_box.placeholder_text = _t.full if full else _t.save_as
	name_box.size_flags_horizontal = SIZE_EXPAND_FILL
	name_box.set_meta("id", "setup-name")
	var keep := func() -> void:
		var is_called := name_box.text.strip_edges()
		var same: Array = _save.setups.filter(func(s: Dictionary) -> bool: return s.name == is_called)
		if is_called == "" or (full and same.is_empty()):
			return
		if same:
			same[0].setup = _save.setup.duplicate()
		else:
			_save.setups.append({ name = is_called, setup = _save.setup.duplicate() })
		_redraw()
	name_box.text_submitted.connect(func(_words: String) -> void: keep.call())
	line.add_child(name_box)
	line.add_child(_button(_t.save, keep, "save"))
	return line


func _draw_colors() -> void:
	var list := _list()
	var done := _progress()
	for part: Array in [["paint", Setup.data().paints, _t.paint, Color("1a3c99")], ["rims", Setup.data().rims, _t.rims, Color("aeb3ba")]]:
		list.add_child(_heading(part[2]))
		var row := HFlowContainer.new()
		for i: Dictionary in part[1]:
			var open := Rewards.unlocked(i, done)
			var b := _choice(i.name, _save.look[part[0]] == i.id, func() -> void:
				_save.look[part[0]] = i.id
				looks_changed.emit()
				_redraw(), "%s.%s" % [part[0], i.id])
			var dot := Image.create(32, 32, false, Image.FORMAT_RGB8)
			dot.fill(Look.CREAM)
			dot.fill_rect(Rect2i(3, 3, 26, 26), Color(i.color) if i.color else part[3])
			b.icon = ImageTexture.create_from_image(dot)
			b.custom_minimum_size.x = 235.0
			b.disabled = not open
			if not open:
				b.text += "\n%s %s" % [_t.need, ", ".join(i.needs.keys().map(func(k: String) -> String: return "%d %s" % [i.needs[k], _t.needs[k]]))]
				b.add_theme_font_size_override("font_size", 20)
			row.add_child(b)
		list.add_child(row)


# --- Parts

## A number as its setting shows it.
static func shown(v: float, unit := "", step := 1.0) -> String:
	if unit == "%":
		return "%d%%" % roundi(v * 100.0)
	return ("%d" % roundi(v) if step == floorf(step) else "%.2f" % v) + unit


func _button(words: String, does: Callable, id: String) -> Button:
	var b := Button.new()
	b.text = words
	b.alignment = HORIZONTAL_ALIGNMENT_LEFT
	b.set_meta("id", id)
	b.pressed.connect(func() -> void: sounded.emit("press"))
	if does.is_valid():
		b.pressed.connect(does)
	_listen(b)
	return b


func _big(words: String, does: Callable) -> Button:
	var b := _button(words, does, "first")
	b.add_theme_font_override("font", Look.font(700))
	b.add_theme_font_size_override("font_size", 40)
	for state: Array in [["normal", 0.0], ["hover", 0.2]]:
		b.add_theme_stylebox_override(state[0], Look.panel(Look.AMBER.lightened(state[1]), 4))
	for color: String in ["font_color", "font_hover_color", "font_focus_color"]:
		b.add_theme_color_override(color, Color("16181c"))
	return b


## A button that stays down while its choice is the one in force.
func _choice(words: String, on: bool, does: Callable, id: String) -> Button:
	var b := _button(words, does, id)
	b.toggle_mode = true
	b.set_pressed_no_signal(on)
	b.alignment = HORIZONTAL_ALIGNMENT_CENTER
	return b


## A button with a name and smaller lines below it.
func _card(lines: Array, does: Callable, id: String) -> Button:
	var b := _button("", does, id)
	var rows := VBoxContainer.new()
	rows.mouse_filter = MOUSE_FILTER_IGNORE
	rows.add_theme_constant_override("separation", 0)
	for i in lines.size():
		var l := Look.label(lines[i], 28 if i == 0 else 21, Look.CREAM if i == 0 else Look.QUIET, 700 if i == 0 else 400)
		l.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		l.mouse_filter = MOUSE_FILTER_IGNORE
		rows.add_child(l)
	b.add_child(rows)
	rows.set_anchors_and_offsets_preset(PRESET_FULL_RECT)
	rows.offset_left = 20.0
	rows.offset_right = -16.0
	rows.offset_top = 8.0
	var fit := func() -> void: b.custom_minimum_size.y = rows.get_combined_minimum_size().y + 18.0
	rows.minimum_size_changed.connect(fit)
	fit.call()
	b.toggled.connect(func(_on: bool) -> void: pass)
	b.add_theme_stylebox_override("pressed", _chosen_card())
	b.add_theme_stylebox_override("hover_pressed", _chosen_card())
	return b


static func _chosen_card() -> StyleBoxFlat:
	var s := Look.panel(Color(Look.AMBER, 0.25), 4)
	s.border_width_left = 8
	s.border_color = Look.AMBER
	return s


func _range(s: Dictionary, now: float, put: Callable) -> Control:
	var line := HBoxContainer.new()
	var slide := HSlider.new()
	var says := Look.label("", 24)
	slide.min_value = s.min
	slide.max_value = s.max
	slide.step = s.step
	slide.value = now
	slide.size_flags_horizontal = SIZE_EXPAND_FILL
	slide.size_flags_vertical = SIZE_SHRINK_CENTER
	slide.custom_minimum_size = Vector2(240, 32)
	slide.set_meta("id", s.id)
	says.custom_minimum_size.x = 105.0
	says.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	says.text = shown(now, s.get("unit", ""), s.step)
	slide.value_changed.connect(func(v: float) -> void:
		says.text = shown(v, s.get("unit", ""), s.step)
		put.call(snappedf(v, 0.0001)))
	_listen(slide)
	line.add_child(slide)
	line.add_child(says)
	return line


func _row(words: String, what: Control) -> Control:
	var line := HBoxContainer.new()
	var name_label := Look.label(words, 26)
	name_label.custom_minimum_size.x = 300.0
	name_label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	name_label.size_flags_vertical = SIZE_SHRINK_CENTER
	line.add_child(name_label)
	if not what is Button:
		what.size_flags_horizontal = SIZE_EXPAND_FILL
	line.add_child(what)
	return line


func _heading(words: String) -> Label:
	return Look.label(words, 30, Look.AMBER, 700)


func _hint(words: String, color := Look.QUIET) -> Label:
	var l := Look.label(words, 21, color)
	l.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	l.custom_minimum_size.x = WIDTH - 40.0
	return l


## The part of a screen that scrolls.
func _list() -> VBoxContainer:
	var rows := VBoxContainer.new()
	var room := MarginContainer.new() # so the focus ring is not cut off
	_scroll = ScrollContainer.new()
	_scroll.follow_focus = true
	_scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	_scroll.size_flags_vertical = SIZE_EXPAND_FILL
	for side: String in ["margin_left", "margin_top", "margin_bottom"]:
		room.add_theme_constant_override(side, 6)
	room.add_theme_constant_override("margin_right", 20)
	room.size_flags_horizontal = SIZE_EXPAND_FILL
	rows.size_flags_horizontal = SIZE_EXPAND_FILL
	room.add_child(rows)
	_scroll.add_child(room)
	_column.add_child(_scroll)
	return rows


func _listen(c: Control) -> void:
	c.focus_entered.connect(func() -> void:
		if not _drawing:
			sounded.emit("move"))
	c.mouse_entered.connect(func() -> void:
		if c.focus_mode == FOCUS_ALL and not (c is BaseButton and (c as BaseButton).disabled):
			c.grab_focus())
