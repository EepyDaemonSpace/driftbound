class_name Hud
extends Control
## Driving display, help, tips and telemetry (GDD 11.2). It reads the drive and never changes it.

## The challenge's card shows within this distance of its start, m, and keeps a result this long, s.
const CARD_M := 60.0
const RESULT_S := 12.0
## The angle guide runs this far to each side, degrees.
const GUIDE_DEG := 90.0
const GUIDE := Vector2(360, 16)

## A hint about what is beside the car, or empty.
var prompt := ""

var _text: Dictionary = JSON.parse_string(FileAccess.get_file_as_string(MapBuilder.TEXTS))
var _scoring: Dictionary = JSON.parse_string(FileAccess.get_file_as_string(Drive.DATA)).scoring
var _drive: Drive
var _car: Car
var _input: PlayerInput
var _own: Dictionary
var _boxes: Array[PanelContainer] = []
var _dash := Dash.new()
var _bank := _box(26)
var _combo := _box(46, 700)
var _note := _box(28)
var _lesson := _box(27)
var _found := _box(40, 700)
var _volume := _box(26)
var _telemetry := _box(20)
var _card := PanelContainer.new()
var _card_edge := Look.panel(Look.INK, 6, 20.0)
var _card_title := Look.label("", 34, Look.CREAM, 700)
var _card_line := Look.label("", 25)
var _card_bar := ProgressBar.new()
var _card_hint := Look.label("", 22, Look.QUIET)
var _help := PanelContainer.new()
var _guide := Control.new()
var _shown_result: Challenge.Outcome
var _result_until := 0.0
var _last_result := DriftScoring.Result.NONE
var _note_until := 0.0
var _found_until := 0.0
var _volume_until := 0.0
var _clock := 0.0


func _init(drive: Drive, input: PlayerInput, own: Dictionary) -> void:
	_drive = drive
	_car = drive.car
	_input = input
	_own = own
	mouse_filter = MOUSE_FILTER_IGNORE
	_dash.unit = _text.speed_unit
	add_child(_dash)
	for box: Label in [_bank, _combo, _note, _lesson, _found, _volume, _telemetry]:
		add_child(box.get_parent())
	_lesson.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_lesson.custom_minimum_size.x = 860.0
	_telemetry.horizontal_alignment = HORIZONTAL_ALIGNMENT_LEFT
	_telemetry.add_theme_font_override("font", _even_font())
	_telemetry.get_parent().visible = false
	var rows := VBoxContainer.new()
	_card_edge.border_width_left = 6
	_card.add_theme_stylebox_override("panel", _card_edge)
	_card_bar.show_percentage = false
	_card_bar.max_value = 1.0
	_card_bar.custom_minimum_size = Vector2(380, 8)
	_card_bar.add_theme_stylebox_override("background", Look.panel(Color(1, 1, 1, 0.18), 4, 0.0))
	_card_bar.add_theme_stylebox_override("fill", Look.panel(Look.CREAM, 4, 0.0))
	for row: Control in [_card_title, _card_line, _card_bar, _card_hint]:
		rows.add_child(row)
	_card.add_child(rows)
	add_child(_card)
	add_child(_help)
	_help.add_theme_stylebox_override("panel", Look.panel())
	_guide.size = GUIDE
	_guide.draw.connect(_draw_guide)
	add_child(_guide)
	for node: Node in find_children("*", "Control", true, false):
		(node as Control).mouse_filter = MOUSE_FILTER_IGNORE


## Puts the display settings and the player's keys in force.
func apply() -> void:
	scale = Vector2.ONE * _own.hud_scale
	for box in _boxes + [_help] as Array[PanelContainer]:
		var plain := Look.panel(Color.BLACK if _own.high_contrast else Look.INK)
		if _own.high_contrast:
			plain.set_border_width_all(2)
			plain.border_color = Color.WHITE
		box.add_theme_stylebox_override("panel", plain)
	_card_edge.bg_color = Color.BLACK if _own.high_contrast else Look.INK
	_guide.visible = _own.drift_guide
	_help.visible = _own.help
	for old in _help.get_children():
		old.free()
	var rows := GridContainer.new()
	rows.columns = 2
	rows.add_theme_constant_override("h_separation", 18)
	for line: Array in _text.help:
		rows.add_child(Look.label("  ".join(line[0].map(func(a: String) -> String: return _input.short(a))), 20, Look.AMBER, 700))
		rows.add_child(Look.label(line[1], 20))
	_help.add_child(rows)


## Shows a driving tip, or none.
func show_lesson(number: int) -> void:
	_say(_lesson, _input.fill(_text.lessons[number]) if number < _text.lessons.size() else "")


## Announces a landmark.
func show_found(place: String) -> void:
	_say(_found, "%s: %s" % [_text.found, place])
	_found_until = _clock + 5.0


func toggle_telemetry() -> void:
	var box: Control = _telemetry.get_parent()
	box.visible = not box.visible


## Shows the volume, 0 to 1, for a moment.
func show_volume(level: float) -> void:
	_say(_volume, "%s %d%%" % [_text.volume, roundi(level * 100.0)] if level > 0.0 else _text.muted)
	_volume_until = _clock + 1.5


func _process(dt: float) -> void:
	_clock += dt
	var s := _drive.scoring
	var gear := _car.transmission.gear
	_dash.speed_kmh = _car.speed * 3.6
	_dash.rpm = _car.drivetrain.rpm
	_dash.redline = _car.def.engine.redline_rpm
	_dash.gear = "R" if gear < 0 else "N" if gear == 0 else str(gear)
	_dash.mode = _text.automatic if _car.transmission.automatic else _text.manual
	_say(_bank, "%s %s   ·   %s %s" % [_text.banked, Rewards.grouped(s.banked), _text.best, Rewards.grouped(s.best)])
	_say(_combo, "%s × %.1f    %d°" % [Rewards.grouped(s.pending), s.multiplier, roundi(absf(rad_to_deg(_car.drift_angle)))] if s.pending > 0.0 else "")
	(_combo.get_parent() as Control).modulate.a = 1.0 if s.drifting else 0.6
	_update_note(s)
	_update_card()
	if _clock > _found_until:
		_say(_found, "")
	if _clock > _volume_until:
		_say(_volume, "")
	if _telemetry.is_visible_in_tree():
		_telemetry.text = _report()
	_guide.queue_redraw()
	_place()


func _update_note(s: DriftScoring) -> void:
	if s.pending > 0.0:
		_last_result = DriftScoring.Result.NONE
	elif s.last_result != _last_result:
		_last_result = s.last_result
		_say(_note, _text.lost if s.last_result == DriftScoring.Result.LOST else "%s  +%s" % [_text.saved, Rewards.grouped(s.last_total)])
		_note_until = _clock + 1.6
	# On its roof or side it will not drive on by itself.
	if _car.up.y < 0.4 and _car.speed < 2.0:
		_say(_note, _input.fill(_text.stuck))
	elif prompt:
		_say(_note, _input.fill(prompt))
		_note_until = 0.0
	elif _clock > _note_until:
		_say(_note, "")


## The challenge's card: its medals near the start, progress and score during a run, then the result.
func _update_card() -> void:
	var c := _drive.zone()
	if c == null:
		_card.visible = false
		return
	if c.result != _shown_result:
		_shown_result = c.result
		_result_until = _clock + RESULT_S
	var r := c.result if _clock < _result_until else null
	var away := Vector2(_car.global_position.x - c.route.start.x, _car.global_position.z - c.route.start.z).length()
	_card.visible = c.running or r != null or away < CARD_M
	if not _card.visible:
		return
	var t: Dictionary = _text.zone
	var say := func(n: float) -> String: return Rewards.result_text(c.kind, n, _text)
	var medal := func(tier: String) -> String: return t[tier] if tier else t.none
	var best := "%s %s (%s)" % [t.best, say.call(c.best), medal.call(c.medal)] if c.best > 0.0 else ""
	var word: String = { drift = t.score, chain = t.linked, hold = t.held, precision = t.hit, time = t.time }[c.kind]
	var tier := ""
	var title := c.name
	var line := "   ".join(Challenge.TIERS.map(func(k: String) -> String: return "%s %s" % [t[k], Rewards.result_text(c.kind, c.tiers[k], { links = "", points = "" }).strip_edges()]))
	var hint := "  ·  ".join([_input.fill(t.hint_hold if c.kind == "hold" else t.hint), best].filter(func(w: String) -> bool: return w != ""))
	if c.running:
		var score := c.score(_drive.scoring)
		var next := ""
		for k: String in Challenge.TIERS:
			if c.low_wins and c.reaches(score, c.tiers[k]):
				next = k # the best still within reach
			elif not c.low_wins and next == "" and not c.reaches(score, c.tiers[k]):
				next = k
		tier = next if c.low_wins else c.tier_for(score)
		line = "%s %s" % [word, say.call(score)]
		if next:
			line += "  ·  %s%s %s" % ["" if c.low_wins else t.next + " ", t[next], say.call(c.tiers[next])]
		hint = "%d %s" % [ceili(c.window_s - c.time), t.left_s] if c.kind == "hold" else best
	elif r:
		tier = r.tier
		title = "%s: %s" % [c.name, medal.call(r.tier)] if r.how == Challenge.End.FINISHED else t.left if r.how == Challenge.End.LEFT else t.stalled
		line = "%s %s" % [word, say.call(r.score)]
		if r.record or best:
			line += "  ·  " + (t.record if r.record else best)
		hint = _input.fill(t.retry)
	_card_title.text = title
	_card_line.text = line
	_card_hint.text = hint
	_card_hint.visible = hint != ""
	_card_bar.visible = c.running
	_card_bar.value = c.share
	_card_edge.border_color = Look.TIERS[tier]


func _report() -> String:
	var lines := ["%d fps   GPU %.1f ms   physics %.1f ms   video %d MB" % [Engine.get_frames_per_second(), RenderingServer.viewport_get_measured_render_time_gpu(get_viewport().get_viewport_rid()),
			Performance.get_monitor(Performance.TIME_PHYSICS_PROCESS) * 1000.0, Performance.get_monitor(Performance.RENDER_VIDEO_MEM_USED) / 1048576.0],
		"%s   drift %4d°   yaw %4d°/s   steer %4d°" % [DriftDetector.State.keys()[_drive.detector.state].to_lower(), roundi(rad_to_deg(_car.drift_angle)), roundi(rad_to_deg(_car.yaw_rate)), roundi(-rad_to_deg(_car.steering.angle))],
		"      load N  long N   lat N  slip  ratio  angle  travel  ground"]
	for i in 4:
		var w := _car.wheels[i]
		lines.append("%s  %8d%8d%8d%6.1f%7.2f%6d°%5d mm  %s" % [CarModel.WHEELS[i], w.load_n, w.force_long, w.force_lat, w.slip, w.slip_ratio, roundi(rad_to_deg(w.slip_angle)), roundi(w.compression * 1000.0), w.surface_name if w.grounded else "air"])
	return "\n".join(lines)


## Where everything stands; each box is as large as its words.
func _place() -> void:
	var room := get_viewport_rect().size / scale
	size = room
	var middle := room.x / 2.0
	_dash.position = room - Vector2(Dash.SIZE + 32.0, Dash.SIZE + 28.0)
	for at: Array in [[_bank, 28.0], [_combo, 84.0], [_note, 172.0], [_found, room.y * 0.32]]:
		var box: Control = at[0].get_parent()
		box.size = Vector2.ZERO
		box.position = Vector2(middle - box.size.x / 2.0, at[1])
	var tip: Control = _lesson.get_parent()
	tip.size = Vector2.ZERO
	tip.position = Vector2(middle - tip.size.x / 2.0, room.y - tip.size.y - 14.0)
	var sound: Control = _volume.get_parent()
	sound.size = Vector2.ZERO
	sound.position = Vector2(room.x - sound.size.x - 32.0, 28.0)
	_guide.position = Vector2(middle - GUIDE.x / 2.0, 236.0)
	_card.size = Vector2.ZERO
	_card.position = Vector2(32.0, 28.0)
	_help.size = Vector2.ZERO
	_help.position = Vector2(32.0, room.y - _help.size.y - 28.0)
	(_telemetry.get_parent() as Control).position = Vector2(32.0, 230.0)


func _draw_guide() -> void:
	_guide.draw_style_box(Look.panel(Look.INK, 8), Rect2(Vector2.ZERO, GUIDE))
	for side: float in [-1.0, 1.0]: # the best scoring range, either way
		var from: float = GUIDE.x / 2.0 * (1.0 + side * _scoring.angle_ideal_low_deg / GUIDE_DEG)
		var to: float = GUIDE.x / 2.0 * (1.0 + side * _scoring.angle_ideal_high_deg / GUIDE_DEG)
		_guide.draw_rect(Rect2(minf(from, to), 4.0, absf(to - from), GUIDE.y - 8.0), Look.AMBER)
	var at := GUIDE.x / 2.0 * (1.0 - clampf(rad_to_deg(_car.drift_angle) / GUIDE_DEG, -1.0, 1.0))
	_guide.draw_rect(Rect2(at - 2.5, -5.0, 5.0, GUIDE.y + 10.0), Color.WHITE)


## A boxed line of words, hidden while it is empty.
func _box(letters: int, weight := 400) -> Label:
	var words := Look.label("", letters, Look.CREAM, weight)
	var box := PanelContainer.new()
	words.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	box.add_child(words)
	box.visible = false
	_boxes.append(box)
	return words


static func _say(where: Label, words: String) -> void:
	where.text = words
	(where.get_parent() as Control).visible = words != ""


static func _even_font() -> Font:
	var f := SystemFont.new()
	f.font_names = PackedStringArray(["Consolas", "monospace"])
	return f
