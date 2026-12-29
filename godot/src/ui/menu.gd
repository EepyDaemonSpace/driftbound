class_name Menu
extends Control
## Every menu (GDD 11.1, 11.3, 11.4; version 2, 7.1), for mouse, keyboard and gamepad. All share one frame: title and
## tabs over a list on the left, details of the focused row on the right, and what the buttons do at the bottom. It changes the player's save (settings, keys,
## setup and looks) and says so; what happens in the game is up to whoever listens.

## Drive off from a landmark, by id.
signal drive_asked(from: String)
signal resume_asked
signal challenge_asked(challenge: Challenge)
## The car should stand in the garage behind the menu.
signal show_asked
## The car on show should turn, as in ChaseCamera.turn().
signal turn_asked(stick: float, dt: float, drag: float)
signal exit_asked
signal settings_changed
signal setup_changed
signal looks_changed
## Something was chosen (`press`) or the focus moved (`move`).
signal sounded(kind: String)

const WIDTH := 720.0
const DETAILS := 540.0
const EDGE := 80.0
## Dark enough for long texts over a bright sky.

## The open screen: main, pause, result, places, challenges, garage or settings; empty while driving.
var screen := ""

## Why progress is not being saved, or empty. It stays on every page.
var trouble := "":
	set(words):
		trouble = words
		_trouble.text = words
		(_trouble.get_parent() as Control).visible = words != ""

var _all: Dictionary = JSON.parse_string(FileAccess.get_file_as_string(MapBuilder.TEXTS))
var _t: Dictionary = _all.menu
var _save: Dictionary
var _keys: PlayerInput
var _drive: Drive
var _challenges: Array[Challenge]
var _landmarks: Array
## Where Back leads in the end: the main menu, or the pause menu of a drive under way.
var _home := "main"
var _section := "graphics"
## The open tab of the garage, by its name in `garage_tabs`, and the group of tuning shown.
var _part := "setups"
var _group := 0
## The kind of event listed, "" for all.
var _kind := ""
var _frame := MarginContainer.new()
var _back_panel := Control.new()
var _column := VBoxContainer.new()
var _tally := Look.label("", Look.TEXT)
var _trouble := Look.label("", Look.TEXT, Look.RED_WORDS, 700)
var _details := PanelContainer.new()
var _foot := HBoxContainer.new()
## Goes that many tabs on; not valid on a screen without tabs.
var _turn := Callable()
## The tab open now, by its id.
var _tab := ""
## Fills the details again for the row in focus.
var _tell := Callable()
## Sets the changed tuning row in focus back, and the part of the bottom line that says so.
var _undo := Callable()
var _undo_foot: Control
## The row that led to the open screen, for the way back.
var _came := ""
var _scroll: ScrollContainer
## The question that covers the open screen, or empty: { words, does, row, top }.
var _asked := {}
var _drawing := false
## Seconds for which nothing pressed counts.
var _deaf := 0.0
## What the last drawing showed: the screen, and whether a question covered it.
var _drawn := []


func _init(save: Dictionary, input: PlayerInput, drive: Drive, landmarks: Array) -> void:
	_save = save
	_keys = input
	_drive = drive
	_challenges = drive.challenges
	_landmarks = landmarks
	process_mode = Node.PROCESS_MODE_ALWAYS
	theme = Look.theme()
	visible = false
	set_anchors_preset(PRESET_FULL_RECT)
	_back_panel.set_anchors_preset(PRESET_FULL_RECT)
	_back_panel.mouse_filter = MOUSE_FILTER_IGNORE
	_back_panel.draw.connect(_draw_back)
	add_child(_back_panel)
	_frame.set_anchors_preset(PRESET_FULL_RECT)
	_frame.add_theme_constant_override("margin_top", 48)
	_frame.add_theme_constant_override("margin_bottom", 36)
	add_child(_frame)
	var rows := VBoxContainer.new()
	rows.add_theme_constant_override("separation", 20)
	_frame.add_child(rows)
	var body := HBoxContainer.new()
	body.size_flags_vertical = SIZE_EXPAND_FILL
	rows.add_child(body)
	_column.custom_minimum_size.x = WIDTH
	body.add_child(_column)
	var side := VBoxContainer.new()
	side.size_flags_horizontal = SIZE_EXPAND | SIZE_SHRINK_END
	side.add_theme_constant_override("separation", 24)
	body.add_child(side)
	var tally := PanelContainer.new()
	tally.size_flags_horizontal = SIZE_SHRINK_END
	tally.add_theme_stylebox_override("panel", Look.slant(Look.PAGE))
	tally.add_child(_tally)
	side.add_child(tally)
	var alarm := PanelContainer.new()
	alarm.add_theme_stylebox_override("panel", Look.panel(Look.PAGE, 28.0))
	_trouble.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	alarm.add_child(_trouble)
	alarm.visible = false
	side.add_child(alarm)
	_details.custom_minimum_size.x = DETAILS
	_details.add_theme_stylebox_override("panel", Look.panel(Look.PAGE, 28.0))
	side.add_child(_details)
	_foot.add_theme_constant_override("separation", 12)
	rows.add_child(_foot)
	resized.connect(_fit)
	input.device_changed.connect(_rename)
	_fit()


## On a very wide screen everything stays within the middle 16:9.
func _fit() -> void:
	for side: String in ["margin_left", "margin_right"]:
		_frame.add_theme_constant_override(side, roundi(_side()))


func _side() -> float:
	return maxf(0.0, size.x / 2.0 - size.y * 8.0 / 9.0) + EDGE


func _draw_back() -> void:
	var foot := _side() + WIDTH + 24.0
	var head := foot + size.y * Look.LEAN * 0.6
	_back_panel.draw_colored_polygon(PackedVector2Array([Vector2.ZERO, Vector2(head, 0), Vector2(foot, size.y), Vector2(0, size.y)]), Look.PAGE)
	_back_panel.draw_line(Vector2(head, 0), Vector2(foot, size.y), Look.AMBER, 5.0, true)


## Opens a screen, on its first row or on the one named.
func open(to: String, row := "") -> void:
	_seen()
	if screen == _home and not to in ["main", "pause"]:
		_came = _focused()
	if to in ["main", "pause"]:
		_home = to
	_asked = {}
	screen = to
	if not visible:
		_drawn = []
		Look.enter(_back_panel, Vector2(-80, 0), _save.settings.motion)
	visible = true
	_keys.cancel_catch()
	if to in ["main", "garage"]:
		show_asked.emit()
	_redraw(true, row)


func close() -> void:
	_seen()
	_asked = {}
	screen = ""
	visible = false
	_keys.cancel_catch()


## Whoever leaves the colors has seen what is new there.
func _seen() -> void:
	if screen == "garage" and _part == "colors":
		_save.fresh.clear()


## One step back; from a question, without doing it; from the pause menu, on with the drive.
func back() -> void:
	if _asked:
		_unask()
	elif screen in ["pause", "result"]:
		resume_asked.emit()
	elif screen != "main":
		open(_home, _came)


## Asks before something is lost, in the words of `ask` in ui_strings.json. The safe answer has the focus.
func _ask(about: String, called: String, does: Callable) -> void:
	_asked = { words = _t.ask[about], called = called, does = does, row = _focused(), top = _scroll.scroll_vertical if _scroll else 0 }
	_redraw(true)


## Asks whether to leave the game, and says so if progress would be lost.
func ask_exit() -> void:
	_ask("exit_unsaved" if trouble else "exit", "", func() -> void: exit_asked.emit())


## Shows the screen under the question again, as it was.
func _unask() -> void:
	var was := _asked
	_asked = {}
	_redraw(true, was.row)
	if _scroll:
		_scroll.set_deferred("scroll_vertical", was.top)


func _draw_question() -> void:
	_column.add_child(_wrapped(_asked.words[1].format({ name = _asked.called }), Look.TEXT, Look.CREAM))
	_column.add_child(_button(_asked.words[3], back, "no"))
	_column.add_child(_button(_asked.words[2], func() -> void:
		var does: Callable = _asked.does
		_unask()
		does.call(), "yes"))


## Does what ends the event under way, but asks first if one is.
func _end_run(does: Callable, about := "leave") -> void:
	var c := _drive.chosen
	if c and c.running:
		_ask(about, c.name, does)
	else:
		does.call()


## Ignores keys and buttons for a moment, when the menu opens by itself while the player still drives.
func go_deaf(seconds: float) -> void:
	_deaf = seconds


func _input(event: InputEvent) -> void:
	if visible and _deaf > 0.0 and (event is InputEventKey or event is InputEventJoypadButton or event is InputEventJoypadMotion):
		get_viewport().set_input_as_handled()


func _unhandled_input(event: InputEvent) -> void:
	if visible and event.is_action_pressed("ui_cancel"):
		get_viewport().set_input_as_handled()
		sounded.emit("press")
		back()
	elif visible and _undo.is_valid() and event.is_pressed() and not event.is_echo() \
			and ((event is InputEventKey and event.physical_keycode == KEY_R) or (event is InputEventJoypadButton and event.button_index == JOY_BUTTON_Y)):
		get_viewport().set_input_as_handled()
		sounded.emit("press")
		_undo.call()
	elif visible and _turn.is_valid() and event.is_pressed() and not event.is_echo():
		var step := 0
		if event is InputEventKey:
			step = int(event.physical_keycode == KEY_E) - int(event.physical_keycode == KEY_Q)
		elif event is InputEventJoypadButton:
			step = int(event.button_index == JOY_BUTTON_RIGHT_SHOULDER) - int(event.button_index == JOY_BUTTON_LEFT_SHOULDER)
		if step:
			get_viewport().set_input_as_handled()
			sounded.emit("press")
			_turn.call(step)


## The player took up the gamepad or the keyboard: names its buttons instead.
func _rename() -> void:
	if visible:
		_draw_foot()
		if _details.visible:
			_tell.call()


## A drag beside the rows turns the car on show, and so does the right stick.
func _gui_input(event: InputEvent) -> void:
	if event is InputEventMouseMotion and event.button_mask & MOUSE_BUTTON_MASK_LEFT:
		turn_asked.emit(0.0, 0.0, event.relative.x)


func _process(dt: float) -> void:
	_deaf -= dt
	if not visible:
		return
	for pad in Input.get_connected_joypads():
		var push := PlayerInput.shape_stick(Input.get_joy_axis(pad, JOY_AXIS_RIGHT_X), _save.settings.dead_zone, 1.0)
		if push:
			turn_asked.emit(push, dt, 0.0)


func _focused() -> String:
	var held := get_viewport().gui_get_focus_owner()
	return held.get_meta("id", "") if held else ""


## Draws the open screen again, and keeps the focus and the scroll where they were unless it is a new one.
func _redraw(fresh := false, row := "") -> void:
	var id := row if fresh else _focused()
	var top := _scroll.scroll_vertical if _scroll else 0
	_drawing = true
	_scroll = null
	_turn = Callable()
	_undo = Callable()
	_tab = ""
	_details.visible = false
	for old in _column.get_children():
		_column.remove_child(old)
		old.queue_free()
	var p := _progress()
	_tally.text = "%s %d/%d   ·   %s %d/%d" % [_t.medals, p.medals, _challenges.size(), _t.landmarks, p.found, _landmarks.size()]
	var soon := Rewards.nearest(p) if screen in ["main", "pause", "result"] else {}
	if soon:
		var more: Array = _t.more[soon.need]
		_tally.text += "\n%s: %s (%s), %s" % [_t.next_unlock, soon.item.name, _t[soon.part], more[0] if soon.missing == 1 else more[1] % soon.missing]
	var title := Look.label(_asked.words[0] if _asked else { main = _t.title, pause = _t.paused, result = _drive.chosen.name if _drive.chosen else "" }.get(screen, _t.get(screen, "")), Look.TITLE, Look.CREAM, 700)
	title.add_theme_font_override("font", Look.leaning())
	_column.add_child(title)
	if _asked:
		_draw_question()
	else:
		call("_draw_" + screen)
	_draw_foot()
	# A new screen starts in its list, not on its tabs; with nothing to choose there, on the open tab.
	var places: Array[Control] = [_column, _foot]
	if _scroll:
		places.push_front(_scroll)
	var to: Control
	for place in places:
		for c: Control in place.find_children("*", "Control", true, false):
			if c.focus_mode == FOCUS_ALL and not (c is BaseButton and (c as BaseButton).disabled):
				if to == null or (id and c.get_meta("id", "") == id):
					to = c
		if to == null and id == "":
			id = _tab
	if to:
		to.grab_focus()
	if _scroll and not fresh:
		_scroll.set_deferred("scroll_vertical", top)
	_drawing = false
	if fresh:
		_come_in()


## The new rows slide in, and the details with them. On another tab of the same screen, title and tabs stay put.
func _come_in() -> void:
	var now := [screen, _asked.is_empty()]
	var kept := 2 if now == _drawn and _turn.is_valid() else 0
	_drawn = now
	for c: Control in _column.get_children().slice(kept):
		Look.enter(c, Vector2(-32, 0), _save.settings.motion)
	Look.enter(_details, Vector2(32, 0), _save.settings.motion)


## Says what the buttons do, by their names on whatever was used last.
func _draw_foot() -> void:
	var held := _focused() == "back"
	for old in _foot.get_children():
		_foot.remove_child(old)
		old.queue_free()
	var part := func(caps: Array, what: Control) -> void:
		for words: String in caps:
			var cap := Look.cap(words)
			cap.size_flags_vertical = SIZE_SHRINK_CENTER
			_foot.add_child(cap)
		_foot.add_child(what)
		var gap := Control.new()
		gap.custom_minimum_size.x = 16.0
		_foot.add_child(gap)
	part.call([PlayerInput.PAD_NAMES[JOY_BUTTON_A] if _keys.on_pad else PlayerInput.key_name("Enter")], Look.label(_t.start if screen == "challenges" and not _asked else _t.choose, Look.TEXT))
	if _turn.is_valid():
		part.call([PlayerInput.PAD_NAMES[JOY_BUTTON_LEFT_SHOULDER], PlayerInput.PAD_NAMES[JOY_BUTTON_RIGHT_SHOULDER]] if _keys.on_pad else [PlayerInput.key_name("Q"), PlayerInput.key_name("E")], Look.label(_t.next_tab, Look.TEXT))
	if screen != "main" or _asked:
		var b := _button(_t.back if _asked else { pause = _t.resume, result = _t.drive_on }.get(screen, _t.back), back, "back")
		part.call([PlayerInput.PAD_NAMES[JOY_BUTTON_B] if _keys.on_pad else "Esc"], b)
		if held:
			b.grab_focus()
	_undo_foot = null
	if screen == "garage" and _part == "tuning" and not _asked:
		_undo_foot = HBoxContainer.new()
		_undo_foot.visible = _undo.is_valid()
		var cap := Look.cap(PlayerInput.PAD_NAMES[JOY_BUTTON_Y] if _keys.on_pad else PlayerInput.key_name("R"))
		cap.size_flags_vertical = SIZE_SHRINK_CENTER
		_undo_foot.add_child(cap)
		_undo_foot.add_child(Look.label(_t.undo, Look.TEXT))
		_foot.add_child(_undo_foot)
	if screen == "garage" and not _asked:
		var plate := PanelContainer.new() # it lies over the picture, not over the dark panel
		plate.size_flags_horizontal = SIZE_EXPAND | SIZE_SHRINK_END
		plate.mouse_filter = MOUSE_FILTER_IGNORE
		plate.add_theme_stylebox_override("panel", Look.slant(Look.PAGE))
		var line := HBoxContainer.new()
		var cap := Look.cap(_t.right_stick if _keys.on_pad else _t.drag)
		cap.size_flags_vertical = SIZE_SHRINK_CENTER
		line.add_child(cap)
		line.add_child(Look.label(_t.turn, Look.TEXT))
		plate.add_child(line)
		_foot.add_child(plate)


func _draw_main() -> void:
	var from: String = _landmarks[0].name
	for l: Dictionary in _landmarks:
		if l.id == _save.spawn and l.id in _save.found:
			from = l.name
	_column.add_child(_big(_t.drive, func() -> void: drive_asked.emit(_save.spawn), from))
	_links()
	_column.add_child(_button(_t.exit, ask_exit, "exit"))


func _draw_pause() -> void:
	_column.add_child(_big(_t.resume, func() -> void: resume_asked.emit()))
	var c := _drive.chosen
	if c and (c.running or c.result):
		_column.add_child(_noted(_button(_t.restart, _end_run.bind(func() -> void: challenge_asked.emit(c), "restart"), "restart"), c.name))
	else:
		c = null
	_links()
	_column.add_child(_button(_t.quit, _end_run.bind(open.bind("main")), "quit"))
	for row in _column.find_children("*", "Button", false, false):
		if c:
			_explain(row, c.name, _t.kinds[c.kind], "", _so_far.bind(c))
		else:
			_explain(row, _t.all_keys, "", "", func(rows: Control) -> void: rows.add_child(Hud.key_list(_all, _keys)))


## The event under way, or its result.
func _so_far(rows: Control, c: Challenge) -> void:
	rows.add_child(RouteMap.new(c.route, c.share))
	var score := c.score(_drive.scoring) if c.running else c.result.score
	rows.add_child(_scored(c, score, c.tier_for(score) if c.running and not c.low_wins else c.result.tier if c.result else ""))
	var best := Rewards.best_text(c, _all)
	if best:
		rows.add_child(_wrapped(best, Look.SMALL))


## A result with its medal.
func _scored(c: Challenge, score: float, tier: String) -> Control:
	var line := HBoxContainer.new()
	var value := Look.label(Rewards.result_text(c.kind, score, _all), Look.BIG, Look.CREAM, 700)
	value.add_theme_font_override("font", Look.leaning())
	value.size_flags_horizontal = SIZE_EXPAND_FILL
	line.add_child(value)
	if tier:
		line.add_child(Look.label(_all.zone[tier], Look.TEXT))
		line.add_child(_medal(tier, true))
	return line


## After a finished event: what it brought and what to do next.
func _draw_result() -> void:
	var c := _drive.chosen
	var r := c.result
	_column.add_child(_scored(c, r.score, r.tier))
	if r.record:
		_column.add_child(_heading(_all.zone.record))
	var next := Challenge.TIERS.find(r.tier) + 1
	_column.add_child(_hint(_t.next_medal % [_all.zone[Challenge.TIERS[next]], Rewards.result_text(c.kind, c.tiers[Challenge.TIERS[next]], _all)] if next < Challenge.TIERS.size() else _t.all_medals))
	var after := _challenges[(_challenges.find(c) + 1) % _challenges.size()]
	_column.add_child(_big(_t.again, func() -> void: challenge_asked.emit(c)))
	_column.add_child(_noted(_button(_t.next_event, func() -> void: challenge_asked.emit(after), "next"), after.name))
	_column.add_child(_button(_t.drive_on, func() -> void: resume_asked.emit(), "on"))
	for row in _column.find_children("*", "Button", false, false):
		if r.parts:
			_explain(row, _t.points_from, "", "", _origins.bind(r))
		else:
			_explain(row, c.name, _t.kinds[c.kind], "", _marks.bind(c))


## Where the points of a drift score came from, line by line down to the score.
func _origins(rows: Control, r: Challenge.Outcome) -> void:
	var parts := Rewards.whole_parts(r)
	var most := maxf(1.0, parts.values().max())
	for part: String in _t.parts:
		var n := parts[part]
		if part == "knocks" and n == 0:
			continue
		var color := Look.RED_WORDS if part == "knocks" else Look.CREAM if n else Look.QUIET
		var line := HBoxContainer.new()
		var name_of := Look.label(_t.parts[part], Look.TEXT, color)
		name_of.custom_minimum_size.x = 170.0
		line.add_child(name_of)
		var bar := Control.new()
		bar.size_flags_horizontal = SIZE_EXPAND_FILL
		bar.draw.connect(func() -> void: bar.draw_rect(Rect2(0, bar.size.y / 2.0 - 5.0, bar.size.x * n / most, 10), Look.RED if part == "knocks" else Look.AMBER))
		line.add_child(bar)
		line.add_child(_number(("−" if part == "knocks" else "") + Rewards.grouped(n), Look.TEXT, color))
		rows.add_child(line)
	rows.add_child(HSeparator.new())
	var sum := HBoxContainer.new()
	var says := Look.label(_t.total, Look.HEAD, Look.CREAM, 700)
	says.size_flags_horizontal = SIZE_EXPAND_FILL
	sum.add_child(says)
	sum.add_child(_number(Rewards.grouped(r.score), Look.HEAD, Look.CREAM))
	rows.add_child(sum)
	if parts.lost > 0:
		rows.add_child(_wrapped(_t.dropped % Rewards.grouped(parts.lost), Look.SMALL))


static func _number(words: String, letters: int, color: Color) -> Label:
	var l := Look.label(words, letters, color, 700)
	l.custom_minimum_size.x = 110.0
	l.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	return l


func _links() -> void:
	for to: String in ["challenges", "places", "garage", "settings"]:
		# The garage takes the car off the road.
		_column.add_child(_button(_t[to], _end_run.bind(open.bind(to)) if to == "garage" else open.bind(to), to))


func _progress() -> Dictionary:
	var medals: Array[String] = []
	for c in _challenges:
		medals.append(c.medal)
	return Rewards.progress(medals, _save.found.size())


func _draw_places() -> void:
	_column.add_child(_hint(_t.places_hint))
	var list := _list()
	var hidden := 0
	for l: Dictionary in _landmarks:
		if not l.id in _save.found and l.id != "garage":
			hidden += 1
			continue
		var b := _button(l.name, _end_run.bind(func() -> void: drive_asked.emit(l.id)), l.id)
		b.disabled = not l.has("start")
		list.add_child(_noted(b, _t.no_start if b.disabled else ""))
	var left: String = _t.to_find[mini(hidden, 2)]
	list.add_child(_hint(left % hidden if hidden > 1 else left))


func _draw_challenges() -> void:
	_tabs(_t.filters.values(), _t.filters.keys(), _kind, func(k: String) -> void: _kind = k)
	var list := _list()
	for c in _challenges:
		if _kind in ["", c.kind]:
			list.add_child(_event(c))
	if _save.scores.before.combo > 0.0:
		list.add_child(_hint("%s: %s %s" % [_all.zone.old, _all.best, Rewards.grouped(_save.scores.before.combo)]))


func _draw_credits() -> void:
	var list := _list()
	for line: String in _all.credits:
		list.add_child(_hint(line, Look.CREAM))


func _draw_settings() -> void:
	var ids: Array = _t.sections.keys()
	_tabs(ids.map(func(s: String) -> String: return _t.sections[s]), ids, _section, func(s: String) -> void: _section = s)
	if _section in ["controls", "credits"]:
		call("_draw_" + _section)
		return
	var list := _list()
	for s: Dictionary in Settings.sections()[_section]:
		_setting(list, s)
	list.add_child(_defaults(_section))


func _defaults(section: String, more := Callable()) -> Button:
	return _button(_t.defaults, _ask.bind("defaults", _t.sections[section], func() -> void:
		var usual := Settings.read()
		for s: Dictionary in Settings.sections()[section]:
			_save.settings[s.id] = usual[s.id]
		if more.is_valid():
			more.call()
		settings_changed.emit()
		_redraw()), "defaults")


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
	var usual: String
	if s.has("options"):
		usual = s.options.filter(func(o: Array) -> bool: return o[0] == s.default)[0][1]
	elif s.default is bool:
		usual = _t.on if s.default else _t.off
	else:
		usual = shown(s.default, s.get("unit", ""), s.step)
	list.add_child(_row(s.name, what))
	_explain(what, s.name, s.get("hint", ""), usual)


func _draw_controls() -> void:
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
		table.add_child(Look.label(head, Look.SMALL, Look.QUIET))
	for action: String in _keys.actions():
		var words := Look.label(_all.actions[action], Look.TEXT)
		words.size_flags_horizontal = SIZE_EXPAND_FILL
		table.add_child(words)
		for pad: bool in [false, true]:
			var b := _button(_keys.say(action, pad), Callable(), "%s.%s" % [action, pad])
			b.custom_minimum_size.x = 190.0
			b.alignment = HORIZONTAL_ALIGNMENT_CENTER
			b.pressed.connect(func() -> void:
				b.text = _t.waiting
				_keys.catch_for(action, func() -> void:
					settings_changed.emit()
					_redraw()))
			table.add_child(b)
			_explain(b, _all.actions[action], _t.controls_hint)
	list.add_child(table)
	list.add_child(_defaults("controls", func() -> void:
		_save.keys.clear()
		_save.pad.clear()
		_keys.rebind()))


func _draw_garage() -> void:
	var names: Dictionary = _t.garage_tabs.duplicate()
	if _save.fresh:
		names.colors += " · " + _t.new
	_tabs(names.values(), names.keys(), _part, func(to: String) -> void:
		if to != "colors":
			_seen()
		_part = to)
	call("_draw_" + _part)


func _put(setup: Dictionary) -> void:
	_save.setup = setup.duplicate()
	setup_changed.emit()
	_redraw()


func _draw_setups() -> void:
	var data := Setup.data()
	var list := _list()
	list.add_child(_hint(_t.car + "\n" + _t.car_about))
	var use := func(setup: Dictionary) -> void:
		if setup == _save.setup or _kept():
			_put(setup)
		else:
			_ask("unsaved", "", _put.bind(setup))
	list.add_child(_heading(_t.ready))
	for p: Dictionary in data.presets:
		var setup := Setup.read(p.values)
		var b := _choice(p.name, setup == _save.setup, use.bind(setup), "preset." + p.name)
		b.alignment = HORIZONTAL_ALIGNMENT_LEFT
		list.add_child(b)
		_explain(b, p.name, p.about)
	list.add_child(_heading(_t.yours))
	for own: Dictionary in _save.setups:
		var line := HBoxContainer.new()
		var b := _choice(own.name, own.setup == _save.setup, use.bind(own.setup), "own." + own.name)
		b.alignment = HORIZONTAL_ALIGNMENT_LEFT
		b.size_flags_horizontal = SIZE_EXPAND_FILL
		line.add_child(b)
		line.add_child(_button(_t.remove, _ask.bind("remove", own.name, func() -> void:
			_save.setups.erase(own)
			_redraw()), "remove." + own.name))
		list.add_child(line)
	list.add_child(_name_box())


## One group of settings at a time, so its rows need no scrolling.
func _draw_tuning() -> void:
	var data := Setup.data()
	var groups := HBoxContainer.new()
	groups.add_theme_constant_override("separation", 6)
	for g: int in data.groups.size():
		var b := _choice(data.groups[g], g == _group, func() -> void:
			_group = g
			_redraw(), "group.%d" % g)
		b.add_theme_font_size_override("font_size", Look.SMALL)
		b.custom_minimum_size.y = 44.0
		groups.add_child(b)
	# A dot on every group with a change in it.
	var mark := func() -> void:
		for g: int in data.groups.size():
			var differs: bool = data.knobs.any(func(k: Dictionary) -> bool: return k.group == g and not is_equal_approx(_save.setup[k.id], k.default))
			(groups.get_child(g) as Button).text = data.groups[g] + (" ●" if differs else "")
	mark.call()
	_column.add_child(groups)
	var list := _list()
	for k: Dictionary in data.knobs:
		if k.group == _group:
			var what := _range(k, _save.setup[k.id], func(v: float) -> void:
				_save.setup[k.id] = v
				setup_changed.emit()
				mark.call())
			_undoable(what, k.default)
			list.add_child(_row(k.name, what))
			_explain(what, k.name, k.hint, shown(k.default, k.get("unit", ""), k.step))
	list.add_child(_hint(_t.tuning_hint))
	list.add_child(_button(_t.defaults, _ask.bind("defaults", _t.garage_tabs.tuning, _put.bind(Setup.read())), "defaults"))


## Whether the present tuning can be had again: it is ready-made or saved.
func _kept() -> bool:
	return Setup.data().presets.any(func(p: Dictionary) -> bool: return Setup.read(p.values) == _save.setup) \
			or _save.setups.any(func(s: Dictionary) -> bool: return s.setup == _save.setup)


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
		if same and same[0].setup != _save.setup:
			_ask("replace", is_called, func() -> void:
				same[0].setup = _save.setup.duplicate()
				_redraw())
			return
		if same.is_empty():
			_save.setups.append({ name = is_called, setup = _save.setup.duplicate() })
		_redraw()
	name_box.text_submitted.connect(func(_words: String) -> void: keep.call())
	line.add_child(name_box)
	line.add_child(_button(_t.save, keep, "save"))
	return line


func _draw_colors() -> void:
	var list := _list()
	var done := _progress()
	for part: Array in [["paint", Setup.data().paints, _t.paint, Color("e9ebe8")], ["rims", Setup.data().rims, _t.rims, Color("aeb3ba")]]:
		list.add_child(_heading(part[2]))
		var row := GridContainer.new()
		row.columns = 3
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
			b.size_flags_horizontal = SIZE_EXPAND_FILL
			b.disabled = not open
			if not open:
				b.text += "\n%s %s" % [_t.need, ", ".join(i.needs.keys().map(func(k: String) -> String: return "%d %s" % [i.needs[k], _t.needs[k][int(i.needs[k] != 1)]]))]
				b.add_theme_font_size_override("font_size", Look.SMALL)
			elif "%s.%s" % [part[0], i.id] in _save.fresh:
				b.text += " · " + _t.new
				b.add_theme_color_override("font_color", Look.AMBER)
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


func _big(words: String, does: Callable, note := "") -> Button:
	var b := _button(words, does, "first")
	b.add_theme_font_override("font", Look.font(700))
	b.add_theme_font_size_override("font_size", Look.HEAD)
	for state: Array in [["normal", 0.0], ["hover", 0.2]]:
		b.add_theme_stylebox_override(state[0], Look.slant(Look.AMBER.lightened(state[1])))
	for color: String in ["font_color", "font_hover_color", "font_focus_color"]:
		b.add_theme_color_override(color, Look.DARK)
	return _noted(b, note, Look.DARK)


## Puts smaller words at the right end of a button.
func _noted(b: Button, note: String, color := Look.QUIET) -> Button:
	var l := Look.label(note, Look.SMALL, color)
	l.set_anchors_and_offsets_preset(PRESET_FULL_RECT)
	l.offset_right = -20.0
	l.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	l.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	l.mouse_filter = MOUSE_FILTER_IGNORE
	b.add_child(l)
	return b


## A button that stays down while its choice is the one in force.
func _choice(words: String, on: bool, does: Callable, id: String) -> Button:
	var b := _button(words, does, id)
	b.toggle_mode = true
	b.set_pressed_no_signal(on)
	b.alignment = HORIZONTAL_ALIGNMENT_CENTER
	return b


## The tabs of a screen. `pick` takes the id of the new one.
func _tabs(names: Array, ids: Array, now: Variant, pick: Callable) -> void:
	_tab = "tab.%s" % now
	var line := HBoxContainer.new()
	line.add_theme_constant_override("separation", 6)
	var go := func(id: Variant) -> void:
		pick.call(id)
		_redraw(true)
	for i in ids.size():
		var b := _choice(names[i], ids[i] == now, go.bind(ids[i]), "tab.%s" % ids[i])
		b.add_theme_font_size_override("font_size", Look.SMALL)
		b.custom_minimum_size.y = 44.0
		line.add_child(b)
	_column.add_child(line)
	_turn = func(step: int) -> void: go.call(ids[posmod(ids.find(now) + step, ids.size())])


## Shows this in the details while the control, or one inside it, has the focus. `more` may add to them.
func _explain(what: Control, title: String, words: String, usual := "", more := Callable()) -> void:
	var tell := func() -> void:
		for old in _details.get_children():
			_details.remove_child(old)
			old.queue_free()
		var rows := VBoxContainer.new()
		rows.add_child(_wrapped(title, Look.HEAD, Look.CREAM, 700))
		if words:
			rows.add_child(_wrapped(words, Look.TEXT, Look.CREAM))
		if usual:
			rows.add_child(Look.label("%s: %s" % [_t.standard, usual], Look.SMALL, Look.QUIET))
		if more.is_valid():
			more.call(rows)
		_details.add_child(rows)
		_details.visible = true
	for c: Control in [what] + what.find_children("*", "Control", true, false):
		if c.focus_mode == FOCUS_ALL:
			c.focus_entered.connect(func() -> void:
				_tell = tell
				tell.call())


## A challenge in the list: name, kind and the medal held. Its marks and records stand in the details.
func _event(c: Challenge) -> Button:
	var b := _button("", _end_run.bind(func() -> void: challenge_asked.emit(c)), c.name)
	b.custom_minimum_size.y = 74.0
	var line := HBoxContainer.new()
	var words := VBoxContainer.new()
	words.add_theme_constant_override("separation", -2)
	words.size_flags_horizontal = SIZE_EXPAND_FILL
	words.alignment = BoxContainer.ALIGNMENT_CENTER
	words.add_child(Look.label(c.name, Look.TEXT, Look.CREAM, 700))
	words.add_child(Look.label(_t.kinds[c.kind], Look.SMALL, Look.QUIET))
	line.add_child(words)
	if c.medal:
		line.add_child(Look.label(_all.zone[c.medal], Look.SMALL, Look.QUIET))
		line.add_child(_medal(c.medal, true))
	line.set_anchors_and_offsets_preset(PRESET_FULL_RECT)
	line.offset_left = 20.0
	line.offset_right = -20.0
	b.add_child(line)
	for part: Control in [line] + line.find_children("*", "Control", true, false):
		part.mouse_filter = MOUSE_FILTER_IGNORE
	_explain(b, c.name, _t.kinds[c.kind], "", func(rows: Control) -> void:
		rows.add_child(RouteMap.new(c.route))
		rows.add_child(_facts(c))
		_marks(rows, c))
	return b


## The four medals of an event with their marks, and the player's best.
func _marks(rows: Control, c: Challenge) -> void:
	for k in Challenge.TIERS:
		var mark := HBoxContainer.new()
		var won := Challenge.TIERS.find(c.medal) >= Challenge.TIERS.find(k)
		mark.add_child(_medal(k, won))
		var tier := Look.label(_all.zone[k], Look.TEXT, Look.CREAM if won else Look.QUIET)
		tier.size_flags_horizontal = SIZE_EXPAND_FILL
		mark.add_child(tier)
		mark.add_child(Look.label(Rewards.result_text(c.kind, c.tiers[k], { links = "", points = "" }).strip_edges(), Look.TEXT, Look.CREAM, 700))
		rows.add_child(mark)
	var best := Rewards.best_text(c, _all)
	rows.add_child(_wrapped(best if best else _all.zone.none, Look.SMALL))


## What the road of an event is like, in two columns.
func _facts(c: Challenge) -> Control:
	var r := c.route
	var known := { length = Rewards.grouped(r.length) + " m", corners = str(r.corners()), width = "%d m" % roundi(r.half_width * 2.0) }
	if r.line.is_empty():
		known = { across = known.width, lasts = "%d s" % roundi(c.window_s) }
	known.surface = _t.surfaces[r.surface]
	var table := GridContainer.new()
	table.columns = 4
	table.add_theme_constant_override("h_separation", 14)
	for f: String in known:
		var name_of := Look.label(_t.facts[f], Look.SMALL, Look.QUIET)
		var is_so := Look.label(known[f], Look.SMALL, Look.CREAM, 700)
		is_so.size_flags_horizontal = SIZE_EXPAND_FILL
		table.add_child(name_of)
		table.add_child(is_so)
	return table


static func _medal(tier: String, won: bool) -> Control:
	var m := Control.new()
	m.custom_minimum_size = Vector2(36, 36)
	m.texture_filter = TEXTURE_FILTER_LINEAR_WITH_MIPMAPS
	m.draw.connect(func() -> void: Look.medal(m, m.size / 2.0, 18.0, tier, won))
	return m


func _range(s: Dictionary, now: float, put: Callable) -> Control:
	var line := HBoxContainer.new()
	var slide := HSlider.new()
	var says := Look.label("", Look.TEXT)
	slide.min_value = s.min
	slide.max_value = s.max
	slide.step = s.step
	slide.value = now
	slide.size_flags_horizontal = SIZE_EXPAND_FILL
	slide.size_flags_vertical = SIZE_SHRINK_CENTER
	slide.custom_minimum_size = Vector2(200, 32)
	slide.set_meta("id", s.id)
	slide.draw.connect(func() -> void: # Godot draws no focus on a slider by itself
		if slide.has_focus():
			slide.draw_style_box(slide.get_theme_stylebox("focus"), Rect2(Vector2.ZERO, slide.size)))
	says.custom_minimum_size.x = 105.0
	says.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	says.text = shown(now, s.get("unit", ""), s.step)
	slide.value_changed.connect(func(v: float) -> void:
		says.text = shown(v, s.get("unit", ""), s.step)
		# Exactly the standard value, so a setup slid back to it equals the ready-made one.
		put.call(float(s.default) if is_equal_approx(v, s.default) else snappedf(v, 0.0001)))
	_listen(slide)
	line.add_child(slide)
	line.add_child(says)
	return line


## Marks the standard value on a slider line from _range(). While another is set, its number is amber and Undo shows.
func _undoable(line: Control, usual: float) -> void:
	var slide: HSlider = line.get_child(0)
	var says: Label = line.get_child(1)
	slide.custom_minimum_size.x = 160.0
	slide.draw.connect(func() -> void:
		var knob := slide.get_theme_icon("grabber").get_width()
		var at := knob / 2.0 + (usual - slide.min_value) / (slide.max_value - slide.min_value) * (slide.size.x - knob)
		for side: float in [-1.0, 1.0]:
			slide.draw_line(Vector2(at, slide.size.y / 2.0 + side * 7.0), Vector2(at, slide.size.y / 2.0 + side * 15.0), Look.CREAM, 3.0))
	var back_to := func() -> void:
		slide.value = usual
		slide.grab_focus()
	var undo := _button(_t.undo, back_to, "undo." + slide.get_meta("id"))
	undo.focus_mode = FOCUS_NONE # left and right move the slider; without a mouse, a button at the bottom does this
	undo.add_theme_font_size_override("font_size", Look.SMALL)
	line.add_child(undo)
	var show_it := func() -> void:
		var differs := not is_equal_approx(slide.value, usual)
		says.add_theme_color_override("font_color", Look.AMBER if differs else Look.CREAM)
		undo.disabled = not differs
		undo.modulate.a = float(differs) # keeps its room, so the slider does not jump
		if slide.has_focus():
			_offer(back_to if differs else Callable())
	slide.value_changed.connect(func(_v: float) -> void: show_it.call())
	slide.focus_entered.connect(show_it)
	show_it.call()


func _offer(undo: Callable) -> void:
	_undo = undo
	if _undo_foot:
		_undo_foot.visible = undo.is_valid()


func _row(words: String, what: Control) -> Control:
	var line := HBoxContainer.new()
	var name_label := Look.label(words, Look.TEXT)
	name_label.custom_minimum_size.x = 300.0
	name_label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	name_label.size_flags_vertical = SIZE_SHRINK_CENTER
	line.add_child(name_label)
	if not what is Button:
		what.size_flags_horizontal = SIZE_EXPAND_FILL
	line.add_child(what)
	return line


func _heading(words: String) -> Label:
	return Look.label(words, Look.HEAD, Look.AMBER, 700)


func _hint(words: String, color := Look.QUIET) -> Label:
	var l := _wrapped(words, Look.SMALL, color)
	l.custom_minimum_size.x = WIDTH - 40.0
	return l


static func _wrapped(words: String, letters: int, color := Look.QUIET, weight := 400) -> Label:
	var l := Look.label(words, letters, color, weight)
	l.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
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
		_details.visible = false # whoever has some shows them next
		_offer(Callable())
		if not _drawing:
			sounded.emit("move"))
	c.mouse_entered.connect(func() -> void:
		if c.focus_mode == FOCUS_ALL and not (c is BaseButton and (c as BaseButton).disabled):
			c.grab_focus())
