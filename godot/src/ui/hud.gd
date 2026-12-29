class_name Hud
extends Control
## Driving display, help, tips and telemetry (GDD 11.2; version 2, 7.1). It reads the drive and never changes it.

## The challenge's card shows within this distance of its start, m, and keeps a result this long, s.
const CARD_M := 60.0
const RESULT_S := 12.0
## Room between the display and the screen's edges.
const GAP := 32.0

## A hint about what is beside the car, or empty.
var prompt := ""

var _text: Dictionary = JSON.parse_string(FileAccess.get_file_as_string(MapBuilder.TEXTS))
var _scoring: Dictionary = JSON.parse_string(FileAccess.get_file_as_string(Drive.DATA)).scoring
var _drive: Drive
var _car: Car
var _input: PlayerInput
var _own: Dictionary
var _boxes: Array[PanelContainer] = []
## Holds what the display level Small keeps.
var _gauges := Control.new()
var _dash := Dash.new()
var _meter := DriftMeter.new()
var _card := EventCard.new()
var _map: MiniMap
var _lesson := _box(Look.TEXT)
## The one place for messages: what is urgent, else the news in turn.
var _found := _box(Look.HEAD, 700)
var _volume := _box(Look.TEXT)
var _telemetry := _box(Look.SMALL)
var _help := PanelContainer.new()
var _shown_result: Challenge.Outcome
var _result_until := 0.0
var _last_result := DriftScoring.Result.NONE
var _knocks := 0
var _links := 0
var _multiplier := 1.0
## Announcements still to be shown, each [words, seconds].
var _news: Array[Array] = []
var _told := ""
var _found_until := 0.0
var _volume_until := 0.0
var _help_until := 0.0
var _warning := ""
var _warn_until := 0.0
var _clock := 0.0


func _init(drive: Drive, input: PlayerInput, own: Dictionary) -> void:
	_drive = drive
	_car = drive.car
	_input = input
	_own = own
	mouse_filter = MOUSE_FILTER_IGNORE
	_dash.unit = _text.speed_unit
	_meter.ideal = Vector2(_scoring.angle_ideal_low_deg, _scoring.angle_ideal_high_deg)
	_meter.edge_words = "%s +%d%%" % [_text.edge, roundi((_scoring.edge_bonus - 1.0) * 100.0)]
	_map = MiniMap.new(drive)
	add_child(_map)
	add_child(_gauges)
	for part: Control in [_dash, _meter, _card]:
		_gauges.add_child(part)
	for box: Label in [_lesson, _found, _volume, _telemetry]:
		add_child(box.get_parent())
	_lesson.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_lesson.custom_minimum_size.x = 860.0
	_telemetry.horizontal_alignment = HORIZONTAL_ALIGNMENT_LEFT
	_telemetry.add_theme_font_override("font", _even_font())
	_telemetry.get_parent().visible = false
	_help.visible = false
	add_child(_help)
	_help.add_theme_stylebox_override("panel", Look.panel())
	input.device_changed.connect(apply)
	# From the edge each stands at.
	for part: Array in [[_card, Vector2(-32, 0)], [_help, Vector2(-32, 0)], [_volume.get_parent(), Vector2(32, 0)],
			[_found.get_parent(), Vector2(0, -24)], [_lesson.get_parent(), Vector2(0, 24)]]:
		var what: Control = part[0]
		what.visibility_changed.connect(func() -> void:
			if what.is_visible_in_tree():
				Look.enter(what, part[1], _own.motion))
	for node: Node in find_children("*", "Control", true, false):
		(node as Control).mouse_filter = MOUSE_FILTER_IGNORE


## Puts the display settings and the player's keys in force.
func apply() -> void:
	scale = Vector2.ONE * _own.hud_scale
	_gauges.visible = _own.hud != "off"
	_map.visible = _own.hud == "full" and _own.mini_map
	var solid: bool = _own.high_contrast
	for box in _boxes:
		box.add_theme_stylebox_override("panel", Look.solid() if solid else Look.slant(Look.INK))
	for box in [_help, _telemetry.get_parent()] as Array[PanelContainer]:
		box.add_theme_stylebox_override("panel", Look.solid() if solid else Look.panel())
	_dash.solid = solid
	_meter.solid = solid
	_card.solid = solid
	_map.solid = solid
	_meter.moves = _own.motion
	for old in _help.get_children():
		old.free()
	_help.add_child(key_list(_text, _input))


## The list of keys, or of gamepad buttons when one is in use.
static func key_list(text: Dictionary, input: PlayerInput) -> Control:
	var rows := GridContainer.new()
	rows.columns = 2
	rows.add_theme_constant_override("h_separation", 18)
	for line: Array in text.help:
		var names: Array[String] = []
		for action: String in line[0]:
			if input.on_pad and action in ["steer_left", "steer_right"]:
				names = [text.menu.left_stick]
			elif not input.on_pad or input.button(action) >= 0:
				names.append(input.short(action))
		if names.is_empty():
			continue
		var caps := HBoxContainer.new()
		caps.add_theme_constant_override("separation", 6)
		for words in names:
			caps.add_child(Look.cap(words))
		rows.add_child(caps)
		rows.add_child(Look.label(line[1], Look.SMALL))
	return rows


## Shows a driving tip, or none.
func show_lesson(number: int) -> void:
	_say(_lesson, _input.fill(_text.lessons[number]) if number < _text.lessons.size() and _own.hud == "full" else "")


## Shows words above the car for a while, after any that came before.
func announce(words: String, seconds: float) -> void:
	_news.append([words, seconds])


## Shows the list of keys for a while. 0 hides it.
func show_keys(seconds: float) -> void:
	_help.visible = seconds > 0.0
	_help_until = _clock + seconds


## Shows the list of keys until asked again, or hides it.
func toggle_keys() -> void:
	show_keys(0.0 if _help.visible else INF)


## Shows words before all others, at every display level.
func warn(words: String, seconds: float) -> void:
	_warning = words
	_warn_until = _clock + seconds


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
	_follow_combo(s)
	_update_card()
	_tell(dt)
	if _clock > _volume_until:
		_say(_volume, "")
	if _clock > _help_until or (_own.hud != "full" and _help_until != INF): # asked for by its key, it stays
		_help.visible = false
	if _telemetry.is_visible_in_tree():
		_telemetry.text = _report()
	_place(get_viewport_rect().size / scale)


func _follow_combo(s: DriftScoring) -> void:
	_meter.points = s.pending
	_meter.multiplier = s.multiplier
	_meter.angle_deg = rad_to_deg(_car.drift_angle)
	_meter.drifting = s.drifting
	_meter.link_share = 1.0 if s.drifting else s.grace / _scoring.grace_s
	_meter.edge = _drive.edge_side() if s.on_edge else 0.0
	if s.knocks != _knocks:
		_knocks = s.knocks
		_meter.step("%s  −%.1f" % [_text.knock, _scoring.knock_cost], Look.RED_WORDS)
	elif s.links > maxi(_links, 1):
		var more := s.multiplier - _multiplier
		_meter.step((_text.corner if s.corner else _text.link) + ("  +%.1f" % more if more > 0.01 else ""), Look.AMBER if s.corner else Look.CREAM)
	_links = s.links
	_multiplier = s.multiplier
	if s.pending > 0.0:
		_last_result = DriftScoring.Result.NONE
	elif s.last_result != _last_result:
		_last_result = s.last_result
		if s.last_result == DriftScoring.Result.LOST:
			_meter.finish(_text.lost, "", Look.RED_WORDS)
		elif s.last_result == DriftScoring.Result.BANKED:
			_meter.finish("+" + Rewards.grouped(s.last_total), "%s %s\n%s %s" % [_text.banked, Rewards.grouped(s.banked), _text.best, Rewards.grouped(s.best)], Look.AMBER)


## Shows what cannot wait, else the news one after the other. News waits while something urgent is up. The display
## level Small shows only what cannot wait, and Off neither; news that nobody saw is not kept for later.
func _tell(dt: float) -> void:
	var urgent := ""
	var warning := _warning if _clock < _warn_until else ""
	# On its roof or side it will not drive on by itself.
	if warning:
		urgent = warning
	elif _car.up.y < 0.4 and _car.speed < 2.0:
		urgent = _input.fill(_text.stuck)
	elif prompt:
		urgent = _input.fill(prompt)
	if urgent:
		_found_until += dt
	elif _clock > _found_until:
		var next: Array = _news.pop_front() if _news else ["", 0.0]
		_told = next[0]
		_found_until = _clock + next[1]
	var words := urgent if urgent else _told if _own.hud == "full" else ""
	_say(_found, words if _own.hud != "off" else warning)


## The challenge's card: its medals near the start, progress and score during a run, then the result.
func _update_card() -> void:
	var c := _drive.zone()
	_map.event = c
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
	var say := func(n: float) -> String: return Rewards.result_text(c.kind, n, { links = "", points = "" }).strip_edges()
	var best := "%s %s" % [t.best, say.call(c.best)] if c.best > 0.0 else ""
	_card.title = c.name
	_card.corner = best
	_card.marks.assign(Challenge.TIERS.map(func(k: String) -> String: return say.call(c.tiers[k])))
	_card.held = c.medal
	_card.share = c.share if c.running else -1.0
	_card.value = ""
	_card.line = ""
	_card.hint = ""
	_card.goal = ""
	_card.goal_small = ""
	_card.tier = ""
	if c.running:
		var score := c.score(_drive.scoring)
		var got := c.tier_for(score)
		# In a time trial the best medal still within reach, else the next one up.
		var next := got if c.low_wins else Challenge.TIERS[mini(Challenge.TIERS.find(got) + 1, 3)]
		_card.value = say.call(score)
		_card.filled = EventCard.left(c, score) if c.low_wins else EventCard.along(c, score)
		_card.tier = next
		if next:
			_card.goal_small = t[next]
			_card.goal = say.call(c.tiers[next])
		if c.kind == "hold":
			_card.hint = "%d %s" % [ceili(c.window_s - c.time), t.left_s]
	elif r:
		_card.value = say.call(r.score)
		_card.filled = EventCard.along(c, r.score) if r.how == Challenge.End.FINISHED else 0.0
		_card.hint = _input.fill(t.retry)
		if r.how == Challenge.End.FINISHED:
			_card.tier = r.tier
			_card.goal = t[r.tier] if r.tier else t.none
			_card.goal_small = t.record if r.record else ""
		else:
			_card.line = t.left if r.how == Challenge.End.LEFT else t.stalled
	else:
		_card.line = _text.menu.kinds[c.kind]
		_card.hint = _input.fill(t.hint_hold if c.kind == "hold" else t.hint)


func _report() -> String:
	var lines := ["%d fps   GPU %.1f ms   physics %.1f ms   video %d MB" % [Engine.get_frames_per_second(), RenderingServer.viewport_get_measured_render_time_gpu(get_viewport().get_viewport_rid()),
			Performance.get_monitor(Performance.TIME_PHYSICS_PROCESS) * 1000.0, Performance.get_monitor(Performance.RENDER_VIDEO_MEM_USED) / 1048576.0],
		"%s   drift %4d°   yaw %4d°/s   steer %4d°" % [DriftDetector.State.keys()[_drive.detector.state].to_lower(), roundi(rad_to_deg(_car.drift_angle)), roundi(rad_to_deg(_car.yaw_rate)), roundi(-rad_to_deg(_car.steering.angle))],
		"      load N  long N   lat N  slip  ratio  angle  travel  ground"]
	for i in 4:
		var w := _car.wheels[i]
		lines.append("%s  %8d%8d%8d%6.1f%7.2f%6d°%5d mm  %s" % [CarModel.WHEELS[i], w.load_n, w.force_long, w.force_lat, w.slip, w.slip_ratio, roundi(rad_to_deg(w.slip_angle)), roundi(w.compression * 1000.0), w.surface_name if w.grounded else "air"])
	return "\n".join(lines)


## Where everything stands; each box is as large as its words. On a very wide screen it stays within the middle 16:9.
func _place(room: Vector2) -> void:
	size = room
	var middle := room.x / 2.0
	var left := maxf(0.0, middle - room.y * 8.0 / 9.0) + GAP
	var right := room.x - left
	_dash.position = Vector2(right, room.y) - Vector2(Dash.SIZE, Dash.SIZE + 20.0)
	_meter.position = Vector2(middle - DriftMeter.SIZE.x / 2.0, 14.0)
	_card.position = Vector2(left, 28.0)
	_map.position = Vector2(right - MiniMap.SIZE, 28.0)
	_fit(_found)
	_found.get_parent().position = Vector2(middle - _found.get_parent().size.x / 2.0, maxf(44.0 + MiniMap.SIZE, room.y * 0.3))
	_help.size = Vector2.ZERO
	_help.position = Vector2(left, room.y - _help.size.y - 28.0)
	# A tip wraps earlier rather than reach the key list or the gauge.
	var side := left + 20.0 + maxf(_help.size.x if _help.visible else 0.0, Dash.SIZE)
	_lesson.custom_minimum_size.x = minf(860.0, room.x - 2.0 * side - 32.0)
	_fit(_lesson)
	_lesson.get_parent().position = Vector2(middle - _lesson.get_parent().size.x / 2.0, room.y - _lesson.get_parent().size.y - 14.0)
	_fit(_volume)
	_volume.get_parent().position = Vector2(right - _volume.get_parent().size.x, 44.0 + MiniMap.SIZE if _map.visible else 28.0)
	(_telemetry.get_parent() as Control).position = Vector2(left, 230.0)


static func _fit(words: Label) -> void:
	(words.get_parent() as Control).size = Vector2.ZERO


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
