extends GdUnitTestSuite
## The whole game, played through its menus with key presses: starting, pausing, settings, saving, effects.

const FILE := "user://test_game.json"

var _game: Game
var _text: Dictionary = JSON.parse_string(FileAccess.get_file_as_string(MapBuilder.TEXTS))


func before() -> void:
	_forget()
	_game = load("res://src/main/game.tscn").instantiate()
	_game.save_file = FILE
	add_child(_game)
	while _game.menu == null or _game.menu.screen == "":
		await get_tree().process_frame
	await _steps(5)


func after() -> void:
	get_tree().paused = false
	_game.free()
	_forget()


func _forget() -> void:
	for end: String in ["", ".old", ".new", ".damaged"]:
		if FileAccess.file_exists(FILE + end):
			DirAccess.remove_absolute(FILE + end)


func _steps(n: int) -> void:
	for i in n:
		await get_tree().physics_frame


func _key(key_name: String, down: bool) -> void:
	var e := InputEventKey.new()
	e.physical_keycode = OS.find_keycode_from_string(key_name)
	e.keycode = e.physical_keycode
	e.pressed = down
	Input.parse_input_event(e)
	Input.flush_buffered_events()


func _tap(key_name: String) -> void:
	_key(key_name, true)
	await _steps(2)
	_key(key_name, false)
	await _steps(2)


## Drives from the garage, whatever screen was open.
func _drive() -> void:
	_game.start_from("garage")
	await _steps(30)


func test_the_game_opens_on_the_main_menu_with_the_car_on_show() -> void:
	_game.menu.open("main")
	assert_bool(_game.camera.showcase).is_true()
	assert_bool(_game.hud.visible).is_false()
	assert_float(Vector2(_game.car.global_position.x, _game.car.global_position.z - 63.0).length()).is_less(1.0)


func test_enter_starts_the_drive_the_keys_drive_the_car_and_escape_stops_everything() -> void:
	_game.menu.open("main")
	await _steps(2)
	await _tap("Enter")
	assert_str(_game.menu.screen).is_empty()
	assert_int(_game.car.transmission.gear).is_equal(1)
	_key("W", true)
	await _steps(90)
	_key("W", false)
	assert_float(_game.car.forward_speed).is_greater(4.0)
	await _tap("Escape")
	assert_str(_game.menu.screen).is_equal("pause")
	var at := _game.car.global_position
	await _steps(20)
	assert_vector(_game.car.global_position).is_equal(at)
	await _tap("Escape")
	assert_str(_game.menu.screen).is_empty()
	assert_bool(get_tree().paused).is_false()


func test_every_screen_opens_with_something_chosen_and_goes_back() -> void:
	for screen: String in ["places", "challenges", "garage", "settings"]:
		_game.menu.open("main")
		_game.menu.open(screen)
		await _steps(1)
		var chosen := get_viewport().gui_get_focus_owner()
		assert_object(chosen).override_failure_message(screen).is_not_null()
		assert_bool(_game.menu.is_ancestor_of(chosen)).is_true()
		await _tap("Escape")
		assert_str(_game.menu.screen).is_equal("main")


func test_the_arrow_keys_reach_every_choice_of_a_screen() -> void:
	_game.menu.open("main")
	_game.menu.open("settings")
	await _steps(2)
	var want := {}
	for c: Control in _game.menu.find_children("*", "Control", true, false):
		if c.focus_mode == Control.FOCUS_ALL and c.has_meta("id"):
			want[c.get_meta("id")] = true
	for i in 60:
		var now := get_viewport().gui_get_focus_owner()
		want.erase(now.get_meta("id", ""))
		var next := now.find_next_valid_focus()
		if next:
			next.grab_focus()
	assert_dict(want).is_empty()


func _focused() -> String:
	return get_viewport().gui_get_focus_owner().get_meta("id", "")


func test_the_down_key_walks_from_the_first_row_of_every_screen_to_back() -> void:
	for screen: String in ["places", "challenges", "garage", "settings", "controls"]:
		_game.menu.open("main")
		_game.menu._section = "controls" if screen == "controls" else "graphics"
		_game.menu.open("settings" if screen == "controls" else screen)
		await _steps(3)
		var walked := [_focused()]
		for i in 60:
			if _focused() == "back":
				break
			_key("Down", true)
			_key("Down", false)
			await get_tree().process_frame
			await get_tree().process_frame
			walked.append(_focused())
		assert_str(_focused()).override_failure_message("%s: %s" % [screen, walked]).is_equal("back")
		var rows: int = { places = 2, challenges = _game.drive.challenges.size() + 1, garage = 6, settings = 9, controls = 20 }[screen]
		assert_int(walked.size()).override_failure_message("%s: %s" % [screen, walked]).is_greater_equal(rows)
	_game.menu._section = "graphics"


func test_the_filter_lists_one_kind_of_event_and_every_event_has_facts() -> void:
	var menu := _game.menu
	menu.open("challenges")
	for kind: String in _text.menu.filters:
		var rows: Array = menu._scroll.find_children("*", "Button", true, false).map(func(b: Button) -> String: return b.get_meta("id"))
		assert_array(rows).is_equal(_game.drive.challenges.filter(func(c: Challenge) -> bool: return kind in ["", c.kind]).map(func(c: Challenge) -> String: return c.name))
		assert_array(rows).is_not_empty()
		assert_bool(menu._details.visible).is_true()
		menu._turn.call(1)
	assert_str(menu._kind).is_empty()
	menu.open("main")


func test_the_pause_menu_restarts_the_event_under_way_and_shows_it() -> void:
	await _drive()
	var menu := _game.menu
	var ids := func() -> Array: return menu._column.find_children("*", "Button", false, false).map(func(b: Button) -> String: return b.get_meta("id"))
	_game.drive.chosen = null
	_game._open("pause")
	assert_array(ids.call()).is_equal(["first", "challenges", "places", "garage", "settings", "quit"])
	assert_bool(menu._details.visible).is_true()
	_game.resume()
	var c: Challenge = _game.drive.challenges[0]
	_game.drive.start_challenge(c)
	c.begin(_game.drive.scoring)
	c.progress = 100.0
	_game._open("pause")
	assert_array(ids.call()).is_equal(["first", "restart", "challenges", "places", "garage", "settings", "quit"])
	await _steps(2)
	await _tap("Down")
	assert_str(_focused()).is_equal("restart")
	await _tap("Enter")
	await _steps(2)
	assert_str(_focused()).is_equal("no")
	await _tap("Escape")
	assert_str(menu.screen).is_equal("pause")
	assert_str(_focused()).is_equal("restart")
	assert_float(c.progress).is_equal(100.0)
	await _tap("Enter")
	await _steps(2)
	await _tap("Down")
	await _tap("Enter")
	assert_str(menu.screen).is_empty()
	assert_bool(get_tree().paused).is_false()
	assert_float(c.progress).is_equal(0.0)
	var at := Vector2(_game.car.global_position.x, _game.car.global_position.z)
	assert_float(at.distance_to(Vector2(c.route.run_up.x, c.route.run_up.z))).is_less(1.0)
	_game.drive.chosen = null


## A run of an event that just ended.
func _finish(c: Challenge, how: Challenge.End, score: float, parts := {}) -> void:
	_game.drive.start_challenge(c)
	c.running = false
	c.result = Challenge.Outcome.new()
	c.result.how = how
	c.result.score = score
	c.result.tier = c.tier_for(score)
	c.result.parts = parts
	await _steps(2)


func test_the_event_asked_for_stays_the_one_at_hand_on_its_run_up() -> void:
	await _drive()
	var found: Array = _game._data.found.duplicate()
	for c in _game.drive.challenges:
		_game.drive.start_challenge(c)
		await _steps(2)
		assert_str(_game.drive.zone().name).is_equal(c.name)
	# Elsewhere the nearest one counts again.
	_game.drive.start_at(_game.world.course.data.spawn)
	assert_str(_game.drive.zone().name).is_equal("Valley Lap")
	_game.drive.chosen = null
	_game._data.found = found
	_game._data.fresh.clear()
	_game._earned = Rewards.earned(_game._progress())
	_game.hud._news.clear()


func test_a_finished_event_opens_its_card_and_leads_on() -> void:
	await _drive()
	var found: Array = _game._data.found.duplicate()
	var menu := _game.menu
	var wait: Dictionary = _game._cfg.result_card
	var c: Challenge = _game.drive.challenges[0]
	var parts := { angle = 500.4, speed = 300.4, edge = 100.4, links = 250.4, knocks = 51.6, lost = 700.0 }
	await _finish(c, Challenge.End.FINISHED, 1100.0, parts)
	assert_str(menu.screen).is_empty() # the car first rolls on for a moment
	await _steps(ceili(wait.after_s * 60.0) + 2)
	assert_str(menu.screen).is_equal("result")
	assert_bool(get_tree().paused).is_true()
	assert_str(_focused()).is_equal("first")
	# The handbrake is the same key as choosing.
	await _tap("Space")
	assert_str(menu.screen).is_equal("result")
	await get_tree().create_timer(wait.deaf_s).timeout
	var words := menu._details.find_children("*", "Label", true, false).map(func(l: Label) -> String: return l.text)
	assert_array(words).contains(["Angle", "502", "300", "100", "250", "−52", "1,100"]) # rounded so that they add up
	assert_array(words).contains([_text.menu.dropped % "700"])
	# Esc drives on and does not bring the card back.
	await _tap("Escape")
	assert_str(menu.screen).is_empty()
	assert_bool(get_tree().paused).is_false()
	await _steps(ceili(wait.after_s * 60.0) + 5)
	assert_str(menu.screen).is_empty()
	# Next event, and again.
	_game._open("result")
	await _steps(2)
	await _tap("Down")
	assert_str(_focused()).is_equal("next")
	await _tap("Enter")
	assert_object(_game.drive.chosen).is_same(_game.drive.challenges[1])
	await _finish(_game.drive.challenges[-1], Challenge.End.FINISHED, 80.0)
	_game._open("result")
	await _steps(2)
	await _tap("Down")
	await _tap("Enter")
	assert_object(_game.drive.chosen).is_same(c)
	await _finish(c, Challenge.End.FINISHED, 1100.0, parts)
	_game._open("result")
	await _steps(2)
	await _tap("Enter")
	assert_str(menu.screen).is_empty()
	assert_object(_game.drive.chosen).is_same(c)
	assert_object(c.result).is_null()
	_game.drive.chosen = null
	# The next event lies elsewhere: forget the places passed there.
	await _drive()
	_game._data.found = found
	_game._data.fresh.clear()
	_game._earned = Rewards.earned(_game._progress())
	_game.hud._news.clear()


func test_the_card_stays_away_after_a_broken_run_and_waits_for_the_pause_menu() -> void:
	await _drive()
	var menu := _game.menu
	var c: Challenge = _game.drive.challenges[0]
	var steps := ceili(_game._cfg.result_card.after_s * 60.0) + 5
	await _finish(c, Challenge.End.LEFT, 50.0)
	await _steps(steps)
	assert_str(menu.screen).is_empty()
	await _finish(c, Challenge.End.FINISHED, 50.0, { angle = 50.0, speed = 0.0, edge = 0.0, links = 0.0, knocks = 0.0, lost = 0.0 })
	_game._open("pause")
	await _steps(steps)
	assert_str(menu.screen).is_equal("pause")
	_game.resume()
	await _steps(steps)
	assert_str(menu.screen).is_equal("result")
	_game.resume()
	_game.drive.chosen = null


func test_nothing_is_lost_before_the_question_is_answered() -> void:
	var menu := _game.menu
	var save: Dictionary = menu._save
	var kept := [save.setup, save.setups, save.settings.duplicate(), menu._part, menu._section]
	var press := func(id: String) -> void:
		for b: Button in menu.find_children("*", "Button", true, false):
			if b.get_meta("id", "") == id and not b.is_queued_for_deletion():
				b.grab_focus()
				b.pressed.emit()
				return
		fail("No button %s on %s" % [id, menu.screen])
	var asks := func(id: String) -> void:
		press.call(id)
		assert_bool(menu._asked.is_empty()).override_failure_message("%s did not ask" % id).is_false()
		assert_str(_focused()).is_equal("no")
		assert_bool(menu._turn.is_valid()).is_false()
	menu._part = "setups"
	menu.open("garage")
	var knob: String = Setup.data().knobs[0].id
	var mine: Dictionary = Setup.read().duplicate()
	mine[knob] = Setup.data().knobs[0].max
	var preset: String = "preset." + Setup.data().presets[0].name
	save.setups = [{ name = "W".repeat(Saves.NAME_MAX), setup = Setup.read() }]
	save.setup = mine.duplicate()
	menu._redraw()

	# Unsaved tuning
	asks.call(preset)
	press.call("no")
	assert_dict(save.setup).is_equal(mine)
	assert_str(_focused()).is_equal(preset)
	menu._part = "tuning"
	menu._redraw()
	asks.call("defaults")
	press.call("no")
	assert_dict(save.setup).is_equal(mine)
	menu._part = "setups"
	menu._redraw()

	# A name already in use
	var box: LineEdit = menu.find_children("*", "LineEdit", true, false)[0]
	box.text = save.setups[0].name
	asks.call("save")
	await get_tree().process_frame
	assert_float(menu._frame.get_combined_minimum_size().x).is_less_equal(1920.0)
	assert_dict(save.setups[0].setup).is_equal(Setup.read())
	press.call("yes")
	assert_dict(save.setups[0].setup).is_equal(mine)

	# Saved now, so another may be tried without a question
	press.call(preset)
	assert_bool(menu._asked.is_empty()).is_true()
	asks.call("remove." + save.setups[0].name)
	press.call("no")
	assert_int(save.setups.size()).is_equal(1)
	asks.call("remove." + save.setups[0].name)
	press.call("yes")
	assert_array(save.setups).is_empty()

	menu._section = "sound"
	menu.open("settings")
	save.settings.volume = 0.13
	asks.call("defaults")
	menu.back()
	assert_float(save.settings.volume).is_equal(0.13)
	asks.call("defaults")
	press.call("yes")
	assert_float(save.settings.volume).is_not_equal(0.13)

	menu.open("main")
	asks.call("exit")
	menu.back()
	assert_str(menu.screen).is_equal("main")
	assert_str(_focused()).is_equal("exit")
	save.setup = kept[0]
	save.setups = kept[1]
	save.settings.merge(kept[2], true)
	menu._part = kept[3]
	menu._section = kept[4]
	_game._apply_setup()
	_game._apply_settings()


func test_every_way_out_of_a_run_asks_first() -> void:
	await _drive()
	var menu := _game.menu
	var c: Challenge = _game.drive.challenges[0]
	for way: Array in [["pause", "quit"], ["pause", "garage"], ["places", "garage"], ["challenges", _game.drive.challenges[1].name]]:
		_game.drive.start_challenge(c)
		c.begin(_game.drive.scoring)
		_game._open("pause")
		menu.open(way[0])
		for b: Button in menu._column.find_children("*", "Button", true, false):
			if b.get_meta("id") == way[1]:
				b.pressed.emit()
				break
		assert_bool(menu._asked.is_empty()).override_failure_message(str(way)).is_false()
		assert_bool(c.running).is_true()
		menu._column.find_children("*", "Button", false, false)[1].pressed.emit()
		assert_bool(c.running).override_failure_message(str(way)).is_false()
		await _drive()
	_game.drive.chosen = null


func test_tuning_shows_every_setting_one_group_at_a_time_without_scrolling() -> void:
	var menu := _game.menu
	menu._part = "tuning"
	menu.open("garage")
	var seen: Array = []
	for g: int in Setup.data().groups.size():
		for b: Button in menu._column.find_children("*", "Button", true, false):
			if b.get_meta("id") == "group.%d" % g:
				b.grab_focus()
				b.pressed.emit()
				break
		assert_str(_focused()).is_equal("group.%d" % g)
		await _steps(2)
		assert_float(menu._column.get_child(1).get_combined_minimum_size().x).is_less_equal(Menu.WIDTH)
		assert_float(menu._column.get_child(2).get_combined_minimum_size().x).is_less_equal(Menu.WIDTH)
		assert_bool(menu._scroll.get_v_scroll_bar().visible).is_false()
		seen.append_array(menu._scroll.find_children("*", "HSlider", true, false).map(func(s: HSlider) -> String: return s.get_meta("id")))
	assert_array(seen).contains_exactly_in_any_order(Setup.data().knobs.map(func(k: Dictionary) -> String: return k.id))
	menu._part = "setups"
	menu._group = 0
	menu.open("main")


func test_a_changed_tuning_row_is_marked_and_set_back_alone() -> void:
	var menu := _game.menu
	var before: Dictionary = menu._save.setup
	for k: Dictionary in Setup.data().knobs:
		var steps: float = (k.default - k.min) / k.step
		assert_float(steps).override_failure_message("%s cannot be slid to its standard value" % k.id).is_equal_approx(roundf(steps), 0.001)
	menu._save.setup = Setup.read()
	menu._part = "tuning"
	menu.open("garage")
	await _steps(2)
	var find := func(id: String) -> Control:
		return menu._column.find_children("*", "Control", true, false).filter(func(c: Control) -> bool: return c.get_meta("id", "") == id)[0]
	var grip: HSlider = find.call("front_grip")
	var rear: HSlider = find.call("rear_grip")
	grip.grab_focus()
	assert_bool(menu._undo_foot.visible).is_false()
	await _tap("Right")
	rear.grab_focus()
	await _tap("Right")
	assert_str((find.call("group.0") as Button).text).ends_with("●")
	assert_str((find.call("group.1") as Button).text).not_contains("●")
	assert_bool(menu._undo_foot.visible).is_true()
	await get_tree().process_frame
	assert_float(menu._undo_foot.get_global_rect().end.x).is_less(menu._side() + Menu.WIDTH)
	await _tap("R")
	assert_float(menu._save.setup.rear_grip).is_equal(1.0)
	assert_float(menu._save.setup.front_grip).is_equal_approx(1.01, 0.0001)
	assert_bool(menu._undo_foot.visible).is_false()
	var undo: Button = find.call("undo.front_grip")
	assert_bool(undo.disabled).is_false()
	undo.pressed.emit()
	assert_bool(undo.disabled).is_true()
	assert_dict(menu._save.setup).is_equal(Setup.read())
	assert_bool(menu._kept()).is_true()
	assert_str((find.call("group.0") as Button).text).not_contains("●")
	# Every value can be undone to exactly the standard one.
	for g: int in Setup.data().groups.size():
		menu._group = g
		menu._redraw(true)
		for s: HSlider in menu._scroll.find_children("*", "HSlider", true, false):
			s.value = s.max_value
			(find.call("undo." + s.get_meta("id")) as Button).pressed.emit()
	assert_dict(menu._save.setup).is_equal(Setup.read())
	menu._save.setup = before
	menu._group = 0
	menu._part = "setups"
	_game._apply_setup()
	menu.open("main")


func test_a_drag_turns_the_car_on_show_and_the_next_visit_swings_again() -> void:
	var menu := _game.menu
	var camera := _game.camera
	_game.resume()
	menu.open("garage")
	_game._show_car()
	await _steps(3)
	var from := camera._around
	var drag := func(at: Vector2) -> void:
		for down: Variant in [true, null, false]:
			var e: InputEventMouse = InputEventMouseMotion.new() if down == null else InputEventMouseButton.new()
			if down == null:
				(e as InputEventMouseMotion).relative = Vector2(200, 0)
				e.button_mask = MOUSE_BUTTON_MASK_LEFT
			else:
				(e as InputEventMouseButton).button_index = MOUSE_BUTTON_LEFT
				(e as InputEventMouseButton).pressed = down
			e.position = at + (Vector2.ZERO if down == true else Vector2(200, 0))
			menu.get_viewport().push_input(e, true)
	drag.call(Vector2(1300, 700))
	assert_float(angle_difference(from, camera._around)).is_equal_approx(-deg_to_rad(200 * camera._cfg.showcase.drag_deg_per_px), 0.05)
	var to := camera._around
	await _steps(20)
	assert_float(camera._around).is_equal(to)
	camera.turn(1.0, 0.5)
	assert_float(angle_difference(to, camera._around)).is_equal_approx(-deg_to_rad(0.5 * camera._cfg.showcase.stick_deg_per_s), 0.001)
	_game.resume()
	camera.turn(1.0, 0.5)
	assert_bool(camera._turned).is_false()
	menu.open("main")


## The whole car stands beside the menu from every side it can be turned to.
func test_the_car_on_show_is_never_covered_or_cut_off() -> void:
	var menu := _game.menu
	var camera := _game.camera
	menu.open("garage")
	await _steps(10)
	var room := camera.get_viewport().get_visible_rect().size
	var low := INF
	var high := -INF
	for part in 48:
		camera.turn(0.0, 0.0)
		camera._around = part / 48.0 * TAU
		camera._process(0.0)
		for x: float in [-0.95, 0.95]:
			for z: float in [-2.3, 2.3]:
				var at := camera.unproject_position(_game.car.global_transform * Vector3(x, 0.0, z)).x
				low = minf(low, at)
				high = maxf(high, at)
	assert_float(low).is_greater(menu._side() + Menu.WIDTH + 24.0 + 1080.0 * Look.LEAN * 0.3)
	assert_float(high).is_less(room.x)
	camera.showcase = true
	menu.open("main")


func test_the_next_unlock_is_the_one_with_the_least_missing() -> void:
	assert_str(Rewards.nearest({ medals = 0, golds = 0, found = 0 }).item.id).is_equal("bronze")
	var place := Rewards.nearest({ medals = 1, golds = 1, found = 2 })
	assert_array([place.need, place.missing]).is_equal(["found", 1])
	assert_dict(Rewards.nearest({ medals = 99, golds = 99, found = 99 })).is_empty()


func test_back_leads_to_the_row_the_player_came_from() -> void:
	_game.menu.open("main")
	assert_str(_focused()).is_equal("first")
	_game.menu.open("main", "settings")
	_game.menu.open("settings")
	await _steps(2)
	await _tap("Escape")
	assert_str(_focused()).is_equal("settings")


func test_q_and_e_or_the_shoulder_buttons_change_the_tab_and_the_bottom_line_names_them() -> void:
	var menu := _game.menu
	var caps := func() -> Array:
		return menu._foot.find_children("*", "Label", true, false).map(func(l: Label) -> String: return l.text)
	menu.open("settings")
	menu._section = "graphics"
	menu._redraw(true)
	await _tap("E")
	assert_str(menu._section).is_equal("sound")
	assert_str(_focused()).is_equal("volume")
	await _tap("Q")
	await _tap("Q")
	assert_str(menu._section).is_equal("credits")
	assert_str(_focused()).is_equal("tab.credits")
	assert_array(caps.call()).contains(["Q", "E", "Esc"])
	var shoulder := InputEventJoypadButton.new()
	shoulder.button_index = JOY_BUTTON_RIGHT_SHOULDER
	shoulder.pressed = true
	Input.parse_input_event(shoulder)
	Input.flush_buffered_events()
	await _steps(2)
	assert_str(menu._section).is_equal("graphics")
	assert_array(caps.call()).contains(["A", "LB", "RB", "B"]).not_contains(["Esc"])
	# Typing a name must not change the tab.
	menu.open("garage")
	var box: LineEdit = menu.find_children("*", "LineEdit", true, false)[0]
	box.grab_focus()
	box.edit()
	var e := InputEventKey.new()
	e.physical_keycode = KEY_E
	e.keycode = KEY_E
	e.unicode = "e".unicode_at(0)
	e.pressed = true
	Input.parse_input_event(e)
	Input.flush_buffered_events()
	await _steps(2)
	assert_str(menu._part).is_equal("setups")
	assert_str(box.text).is_equal("e")
	assert_array(caps.call()).contains(["Esc"])
	menu.open("main")


## The frame is made of containers, so nothing can overlap as long as everything fits.
func test_every_menu_fits_the_smallest_screen_with_any_row_in_focus() -> void:
	var menu := _game.menu
	for screen: String in ["main", "pause", "places", "challenges", "garage", "settings"]:
		for tab in { settings = 7, garage = 3, challenges = 6 }.get(screen, 1) as int:
			menu.open(screen)
			if tab:
				menu._turn.call(1)
			for c: Control in menu.find_children("*", "Control", true, false).filter(func(n: Control) -> bool: return n.focus_mode == Control.FOCUS_ALL):
				c.grab_focus()
				await get_tree().process_frame
				await get_tree().process_frame
				var need := menu._frame.get_combined_minimum_size()
				assert_bool(need.x <= 1920.0 and need.y <= 1080.0).override_failure_message("%s %d, %s: %s" % [screen, tab, c.get_meta("id", ""), need]).is_true()
				if menu._details.visible:
					assert_float(menu._details.get_global_rect().position.x - menu._column.get_global_rect().end.x).is_greater(40.0)
	menu._section = "graphics"
	menu._part = "setups"
	menu._kind = ""
	menu.open("main")


func test_a_changed_setting_works_at_once_and_is_saved() -> void:
	await _drive()
	await _tap("M")
	assert_bool(_game.car.transmission.automatic).is_false()
	_game._keep()
	assert_bool(Saves.new(FILE).data.settings.automatic).is_false()
	await _tap("M")
	assert_bool(_game.car.transmission.automatic).is_true()


func test_a_new_key_is_taken_from_the_action_that_had_it() -> void:
	var input: PlayerInput = _game._input
	input.catch_for("camera", func() -> void: pass)
	_key("L", true)
	_key("L", false)
	assert_array(input.keys("camera")).is_equal(["L"])
	assert_array(input.keys("lights")).is_empty()
	await _drive()
	await _tap("L")
	assert_str(_game._data.settings.camera).is_equal("close")
	input.own.keys.clear()
	input.rebind()
	_game._data.settings.camera = "chase"


func test_a_challenge_starts_with_its_key_and_the_garage_menu_opens_in_the_garage() -> void:
	await _drive()
	await _tap("F")
	assert_object(_game.drive.chosen).is_not_null()
	_game.drive.start_at(_game._bay)
	await _steps(30)
	await _tap("F")
	assert_str(_game.menu.screen).is_equal("garage")


func test_sliding_makes_smoke_and_marks_and_a_reset_clears_the_smoke() -> void:
	_game.drive.start_at({ x = -130.0, z = 95.0, heading_deg = 0.0 })
	_game._go()
	var before: int = _game._effects.marks
	_key("W", true)
	_key("A", true)
	await _steps(200)
	_key("W", false)
	_key("A", false)
	var alive := func() -> int: return _game._effects.puffs.filter(func(p: TireEffects.Puff) -> bool: return p.opacity() > 0.0).size()
	assert_int(alive.call()).is_greater(10)
	assert_int(_game._effects.marks).is_greater(before + 10)
	_game._effects.reset()
	assert_int(alive.call()).is_equal(0)


func test_a_fast_slide_leaves_a_trail_without_gaps() -> void:
	_game.drive.start_at({ x = -130.0, z = 175.0, heading_deg = 0.0 })
	_game._go()
	_game._effects.reset()
	_game._effects._random.seed = 1
	await _steps(30)
	_game.car.linear_velocity = _game.car.forward * 22.0
	_key("Space", true)
	await _steps(40)
	var alive := _game._effects.puffs.filter(func(p: TireEffects.Puff) -> bool: return p.age < p.life)
	_key("Space", false)
	assert_int(alive.size()).is_greater(20)
	for p: TireEffects.Puff in alive:
		if p.age < 0.15:
			continue # still tiny and almost clear, at the tire
		var nearest := INF
		for o: TireEffects.Puff in alive:
			if o != p:
				nearest = minf(nearest, o.at.distance_to(p.at))
		assert_float(nearest).is_less(p.size)


func test_smoke_stays_out_of_the_cabin_but_not_away_from_the_wheels() -> void:
	var shell := TireEffects.shell(_game._effects._cfg.smoke_free)
	assert_int(shell.size()).is_equal(12) # what the shader reads
	var inside := func(at: Vector3) -> bool:
		return range(0, 12, 6).any(func(s: int) -> bool: return shell.slice(s, s + 6).all(func(p: Plane) -> bool: return not p.is_point_over(at)))
	for at: Vector3 in [Vector3(0.35, 1.0, 0.2), Vector3(-0.35, 1.0, 0.8), Vector3(0.0, 0.6, -1.5)]: # driver, back seat, engine
		assert_bool(inside.call(at)).is_true()
	for at: Vector3 in [Vector3(0.8, 0.1, 1.3), Vector3(0.0, 1.1, -1.2), Vector3(0.0, 1.1, 1.6), Vector3(1.0, 0.6, 0.0), Vector3(0.0, 1.3, 0.2)]: # tire, over hood and trunk, beside, above
		assert_bool(inside.call(at)).is_false()


func test_the_places_page_lists_found_places_and_counts_the_rest() -> void:
	var menu := _game.menu
	var save: Dictionary = menu._save
	var before: Array = save.found
	var all: Array = _game._landmarks.map(func(l: Dictionary) -> String: return l.id)
	for found: Array in [[], ["garage", "pagoda", "yard"], all.slice(0, -1), all]:
		save.found = found
		menu.open("places")
		var rows := menu._scroll.find_children("*", "Button", true, false)
		assert_array(rows.map(func(b: Button) -> String: return b.get_meta("id"))).is_equal(all.filter(func(id: String) -> bool: return id == "garage" or id in found))
		for l: Dictionary in _game._landmarks:
			for b: Button in rows:
				if b.get_meta("id") == l.id:
					assert_bool(b.disabled).is_equal(not l.has("start"))
		var hidden := all.size() - rows.size()
		var last: Label = menu._scroll.find_children("*", "Label", true, false)[-1]
		assert_str(last.text).starts_with("All" if hidden == 0 else str(hidden))
		assert_str(last.text).not_contains("%")
	save.found = before
	menu.open("main")


func test_places_are_discovered_and_colors_unlock() -> void:
	await _drive()
	assert_array(_game._data.found).contains(["garage"])
	_game._data.look.paint = "blue"
	_game._apply_looks()
	var paint: StandardMaterial3D = _game._model._painted.paint
	assert_str(paint.albedo_color.to_html(false)).is_equal("123a9c")
	_game._data.look.paint = "original"
	_game._apply_looks()


func test_unlocks_are_announced_one_by_one_and_marked_new_until_the_colors_were_seen() -> void:
	await _drive()
	var c := _game.drive.challenges[0]
	var second := _game.drive.challenges[1]
	var hud := _game.hud
	hud._news.clear()
	hud._found_until = 0.0
	c.best = c.tiers.gold # opens bronze and gold wheels
	_game._tell_unlocks()
	_game._tell_unlocks() # nothing twice
	assert_array(_game._data.fresh).is_equal(["rims.bronze", "rims.gold"])
	var shown := []
	for i in 500:
		await _steps(1)
		if hud._found.text and not hud._found.text in shown:
			shown.append(hud._found.text)
	assert_array(shown).is_equal(["Unlocked: Bronze (Wheels)", "Unlocked: Gold (Wheels)"])
	assert_bool((hud._found.get_parent() as Control).visible).is_false()
	_game._keep()
	assert_array(Saves.new(FILE).data.fresh).is_equal(["rims.bronze", "rims.gold"])
	var marked := func() -> Array:
		return _game.menu.find_children("*", "Button", true, false).filter(func(b: Button) -> bool: return b.text.ends_with(_text.menu.new) and not b.is_queued_for_deletion()).map(func(b: Button) -> String: return b.get_meta("id"))
	_game.menu.open("garage")
	assert_array(marked.call()).is_equal(["tab.colors"])
	_game.menu._part = "colors"
	_game.menu._redraw()
	assert_array(marked.call()).is_equal(["tab.colors", "rims.bronze", "rims.gold"])
	_game.menu.back()
	assert_array(_game._data.fresh).is_empty()
	_game.menu.open("garage")
	assert_array(marked.call()).is_empty()
	_game.menu._part = "setups"
	second.best = second.tiers.bronze
	_game._tell_unlocks()
	assert_array(_game._data.fresh).is_equal(["paint.orange"])
	_game._data.fresh.clear()
	hud._news.clear()
	c.best = 0.0
	second.best = 0.0
	_game._data.scores.zones.clear()
	_game._tell_unlocks()


func test_the_key_list_shows_only_at_the_start_of_the_first_drives() -> void:
	var hud := _game.hud
	var rule: Dictionary = _game._cfg.key_list
	_game._data.drives = 0
	for drive in int(rule.drives) + 1:
		_game.menu.open("main")
		await _drive()
		var first: bool = drive < rule.drives
		assert_bool(hud._help.visible).override_failure_message("drive %d" % (drive + 1)).is_equal(first)
		if drive == 0: # a pause neither starts it again nor counts as a drive
			hud._clock += rule.seconds / 2.0
			_game._open("pause")
			_game.resume()
			await _steps(2)
			assert_bool(hud._help.visible).is_true()
			assert_int(_game._data.drives).is_equal(1)
			hud._clock += rule.seconds / 2.0
			await _steps(2)
			assert_bool(hud._help.visible).is_false()
			_game._open("pause")
			_game.resume()
			await _steps(2)
			assert_bool(hud._help.visible).is_false()
	assert_int(_game._data.drives).is_equal(int(rule.drives))
	# Its key shows it at any time, for as long as wanted.
	await _tap("H")
	hud._clock += 1000.0
	await _steps(2)
	assert_bool(hud._help.visible).is_true()
	await _tap("H")
	assert_bool(hud._help.visible).is_false()


func test_the_display_level_decides_what_shows() -> void:
	var hud := _game.hud
	var own: Dictionary = _game._data.settings
	var shows := func(what: Control) -> bool: return what.is_visible_in_tree()
	for level: String in ["full", "small", "off"]:
		own.hud = level
		_game._apply_settings()
		_game._data.drives = 0
		_game.drive.lessons = 0
		_game.menu.open("main")
		await _drive()
		_game.drive.start_challenge(_game.drive.challenges[0])
		hud._news.clear()
		hud._found_until = 0.0
		hud.announce("News", 100.0)
		await _steps(3)
		var full := level == "full"
		var some := level != "off"
		var note := "at " + level
		assert_bool(shows.call(hud._dash)).override_failure_message("gauge " + note).is_equal(some)
		assert_bool(shows.call(hud._card)).override_failure_message("card " + note).is_equal(some)
		assert_bool(shows.call(hud._map)).override_failure_message("map " + note).is_equal(full)
		assert_bool(shows.call(hud._lesson)).override_failure_message("tip " + note).is_equal(full)
		assert_bool(shows.call(hud._found)).override_failure_message("news " + note).is_equal(full)
		assert_bool(shows.call(hud._help)).override_failure_message("keys " + note).is_equal(full)
		hud.prompt = "Urgent"
		hud._tell(0.0)
		assert_bool(shows.call(hud._found)).override_failure_message("urgent " + note).is_equal(some)
		# Whatever the player asks for shows at every level.
		hud.show_keys(0.0)
		hud.toggle_keys()
		hud.show_volume(0.5)
		await _steps(2)
		assert_bool(shows.call(hud._help) and shows.call(hud._volume)).override_failure_message("asked for " + note).is_true()
		hud.show_keys(0.0)
		hud._news.clear()
		hud._found_until = 0.0
	own.hud = "full"
	own.mini_map = false
	_game._apply_settings()
	assert_bool(hud._map.visible).is_false()
	own.mini_map = true
	_game._apply_settings()
	_game.drive.chosen = null


func test_the_small_map_turns_with_the_car_and_points_to_the_event() -> void:
	await _drive()
	var map := _game.hud._map
	var middle := map.size / 2.0
	for c in _game.drive.challenges:
		if c.route.line.is_empty():
			continue
		_game.drive.start_challenge(c)
		await _steps(2)
		assert_object(map.event).is_same(c)
		# The gate lies straight ahead, as far away as the run-up is long.
		var gate := map.place(Vector2(c.route.start.x, c.route.start.z)) - middle
		assert_float(gate.length()).is_equal_approx(c.route.run_up_m() * MiniMap.PX_PER_M, 1.5)
		assert_float(absf(gate.angle_to(Vector2.UP))).override_failure_message("%s at %s" % [c.name, gate]).is_less(0.35)
	_game.drive.start_at({ x = 0.0, z = -45.0, heading_deg = -90.0 }) # facing east
	await _steps(2)
	assert_vector(map.place(Vector2(100.0, -45.0)) - middle).is_equal_approx(Vector2(0.0, -100.0 * MiniMap.PX_PER_M), Vector2(2, 2))
	assert_vector(map.place(Vector2(0.0, 55.0)) - middle).is_equal_approx(Vector2(100.0 * MiniMap.PX_PER_M, 0.0), Vector2(2, 2))
	_game.drive.chosen = null


func test_the_player_is_told_while_progress_cannot_be_saved() -> void:
	var hud := _game.hud
	var menu := _game.menu
	var own: Dictionary = _game._data.settings
	own.hud = "off"
	_game._apply_settings()
	await _drive()
	_game._keep()
	assert_str(menu.trouble).is_empty()
	DirAccess.make_dir_absolute(FILE + ".new")
	_game._data.lessons = 0
	_game.drive.lessons = 4
	_game._keep()
	await _steps(2)
	assert_str(hud._found.text).is_equal(_text.save_trouble.write)
	assert_bool(hud._found.is_visible_in_tree()).is_true()
	hud._clock += Game.WARN_S
	await _steps(2)
	assert_bool(hud._found.is_visible_in_tree()).is_false()
	# The menu keeps saying it, and does not claim all is saved.
	menu.open("main")
	assert_bool(menu._trouble.is_visible_in_tree()).is_true()
	menu.ask_exit()
	assert_str(menu._asked.words[0]).is_equal(_text.menu.ask.exit_unsaved[0])
	menu.back()
	DirAccess.remove_absolute(FILE + ".new")
	_game._keep()
	assert_bool(menu._trouble.is_visible_in_tree()).is_false()
	assert_int(Saves.new(FILE).data.lessons).is_equal(4)
	# It fails only at the very end: the game stays and asks again.
	DirAccess.make_dir_absolute(FILE + ".new")
	_game.drive.lessons = 3
	menu.ask_exit()
	assert_str(menu._asked.words[0]).is_equal(_text.menu.ask.exit[0])
	menu._unask()
	_game._exit()
	assert_str(menu._asked.words[0]).is_equal(_text.menu.ask.exit_unsaved[0])
	menu.back()
	DirAccess.remove_absolute(FILE + ".new")
	_game._keep()
	hud._news.clear()
	own.hud = "full"
	_game._apply_settings()


func test_the_driving_display_never_overlaps_or_leaves_the_screen() -> void:
	await _drive()
	var hud := _game.hud
	hud.set_process(false)
	hud._help.visible = true
	hud._card.visible = true
	Hud._say(hud._found, _text.save_trouble.write) # the longest message
	for screen: Vector2 in [Vector2(1920, 1080), Vector2(2560, 1080), Vector2(1920, 1200)]: # a smaller 16:9 window has the first one's shape
		for zoom: float in [0.75, 1.0, 1.5]:
			for tip: String in _text.lessons:
				Hud._say(hud._lesson, _game._input.fill(tip))
				var room := screen / zoom
				for i in 3: # words that wrap need a moment to find their height
					hud._place(room)
					await get_tree().process_frame
				var boxes: Array[Control] = [hud._card, hud._map, hud._meter, hud._dash, hud._help, hud._found.get_parent(), hud._lesson.get_parent()]
				for i in boxes.size():
					var box := Rect2(boxes[i].position, boxes[i].size)
					assert_bool(Rect2(Vector2.ZERO, room).encloses(box)).override_failure_message("%s off %s: %s" % [i, room, box]).is_true()
					for k in i:
						assert_bool(box.intersects(Rect2(boxes[k].position, boxes[k].size))).override_failure_message("%d over %d at %s, %s" % [i, k, room, tip]).is_false()
	hud.set_process(true)
	hud.apply()


func test_menus_and_messages_slide_in_unless_motion_is_off() -> void:
	var menu := _game.menu
	var hud := _game.hud
	var own: Dictionary = _game._data.settings
	var at_rest := func(c: Control) -> bool: return c.offset_transform_position == Vector2.ZERO and c.modulate.a == 1.0
	menu.open("main")
	menu.open("garage")
	var rows := menu._column.get_children()
	assert_bool(at_rest.call(rows[0]) or at_rest.call(rows[-1]) or at_rest.call(menu._details)).is_false()
	assert_str(_focused()).is_not_empty() # it can be used before it stands still
	await get_tree().create_timer(Look.MOTION_S * 2.0).timeout
	for c: Control in rows + [menu._details, menu._back_panel]:
		assert_bool(at_rest.call(c)).is_true()
	# Title and tabs stay put on the next tab, and a change on the page moves nothing.
	menu._turn.call(1)
	rows = menu._column.get_children()
	assert_bool(at_rest.call(rows[0]) and at_rest.call(rows[1])).is_true()
	assert_bool(at_rest.call(rows[-1])).is_false()
	menu._redraw()
	assert_bool(at_rest.call(menu._column.get_children()[-1])).is_true()
	await _drive()
	hud.show_volume(0.5)
	assert_bool(at_rest.call(hud._volume.get_parent())).is_false()
	hud._say(hud._volume, "")
	own.motion = false
	_game._apply_settings()
	hud.show_volume(0.5)
	assert_bool(at_rest.call(hud._volume.get_parent())).is_true()
	menu.open("main") # over the drive, which shows the dark panel anew
	for c: Control in menu._column.get_children() + [menu._back_panel, menu._details]:
		assert_bool(at_rest.call(c)).is_true()
	own.motion = true
	_game._apply_settings()
	menu._part = "setups"


func test_every_screen_uses_the_five_sizes_of_letters() -> void:
	const SIZES := [Look.SMALL, Look.TEXT, Look.HEAD, Look.BIG, Look.TITLE]
	var check := func(where: Node, what: String) -> void:
		for c: Control in where.find_children("*", "Control", true, false):
			if c is Label or c is Button or c is LineEdit:
				assert_array(SIZES).override_failure_message("%d in %s: %s" % [c.get_theme_font_size("font_size"), what, c.get("text")]).contains([c.get_theme_font_size("font_size")])
	var menu := _game.menu
	for screen: String in ["main", "pause", "places", "challenges", "settings"]:
		menu.open(screen)
		check.call(menu, screen)
	for part: String in ["setups", "tuning", "colors"]:
		menu._part = part
		menu.open("garage")
		check.call(menu, part)
	menu.open("main")
	check.call(_game.hud, "the driving display")
	check.call(_game.get_node("Loading") if _game.has_node("Loading") else _game.hud, "loading")
	# What is drawn by hand does not shrink either, so it has to fit.
	for c in _game.drive.challenges:
		assert_float(Look.width(c.name, Look.TEXT, 700) + Look.width("%s 88:88.88" % _text.zone.best, Look.SMALL)).is_less(EventCard.TO - EventCard.FROM)
	assert_float(Look.width("%s 8,888,888" % _text.banked, Look.SMALL)).is_less(DriftMeter.FOOT.x * 2.0)


func test_words_can_be_read_in_front_of_a_white_sky() -> void:
	var light := func(c: Color) -> float: return c.srgb_to_linear().get_luminance() + 0.05
	for behind: Color in [Color.WHITE.blend(Look.INK), Color.WHITE.blend(Look.PAGE)]:
		for words: Color in [Look.CREAM, Look.QUIET, Look.AMBER, Look.RED_WORDS]:
			assert_float(light.call(words) / light.call(behind)).is_greater_equal(4.5)
	var page := Color.WHITE.blend(Look.PAGE)
	assert_float(light.call(page.blend(Look.theme().get_color("font_disabled_color", "Button"))) / light.call(page)).is_greater_equal(4.5)
	for plate: Color in [Look.AMBER, Look.RED]:
		assert_float(light.call(plate) / light.call(Look.DARK)).is_greater_equal(4.5)


func test_a_long_hint_wraps_and_the_card_grows() -> void:
	var card := EventCard.new()
	card.hint = _text.zone.retry.replace("{zone}", "F")
	assert_vector(card.size).is_equal(EventCard.SIZE)
	card.hint = _text.zone.hint.replace("{zone}", "Right stick click")
	assert_int(card._hints.size()).is_equal(2)
	assert_str(" ".join(card._hints)).is_equal(card.hint)
	assert_float(card.size.y).is_equal(EventCard.SIZE.y + EventCard.LINE)
	card.free()


func test_the_medal_track_follows_scores_up_and_times_down() -> void:
	for c in _game.drive.challenges:
		for k in 4:
			var mark: float = c.tiers[Challenge.TIERS[k]]
			assert_float(EventCard.along(c, mark)).override_failure_message(c.name).is_equal_approx((k + 1) / 4.0, 0.001)
		assert_float(EventCard.along(c, 0.0)).is_equal(1.0 if c.low_wins else 0.0)
		assert_float(EventCard.along(c, 1e6)).is_equal(0.0 if c.low_wins else 1.0)


func test_a_time_trial_shows_the_medal_still_within_reach() -> void:
	await _drive()
	var trials := _game.drive.challenges.filter(func(c: Challenge) -> bool: return c.low_wins)
	var c: Challenge = trials[0]
	assert_float(EventCard.left(c, 0.0)).is_equal(1.0)
	for k in 4:
		assert_float(EventCard.left(c, c.tiers[Challenge.TIERS[k]])).is_equal_approx(k / 4.0, 0.001)
	assert_float(EventCard.left(c, c.tiers.bronze + 1.0)).is_equal(0.0)
	_game.drive.chosen = c
	c.begin(_game.drive.scoring)
	for want: Array in [[1.0, "elite"], [c.tiers.elite + 1.0, "gold"], [c.tiers.bronze + 1.0, ""]]:
		c.time = want[0]
		_game.hud._update_card()
		assert_str(_game.hud._card.tier).is_equal(want[1])
	c._end(Challenge.End.LEFT, _game.drive.scoring)
	c.moved(true)
	_game.drive.chosen = null


func test_a_broken_run_shows_no_medal() -> void:
	await _drive()
	var c := _game.drive.challenges[0]
	_game.drive.chosen = c
	c.begin(_game.drive.scoring)
	_game.drive.scoring.banked += c.tiers.gold
	_game.hud._update_card()
	assert_float(_game.hud._card.filled).is_equal_approx(0.75, 0.001)
	c._end(Challenge.End.LEFT, _game.drive.scoring)
	_game.hud._update_card()
	assert_float(_game.hud._card.filled).is_equal(0.0)
	c.moved(true)
	_game.drive.chosen = null
	_game.drive.scoring.reset()


func test_the_combo_says_why_the_multiplier_changed() -> void:
	await _drive()
	var hud := _game.hud
	var s := _game.drive.scoring
	s.pending = 100.0
	s.links = 1
	hud._follow_combo(s)
	s.links = 2
	s.corner = true
	s.multiplier = 1.5
	hud._follow_combo(s)
	assert_str(hud._meter._word).is_equal("Corner  +0.5")
	s.links = 3
	s.corner = false
	s.multiplier = 1.6
	hud._follow_combo(s)
	assert_str(hud._meter._word).is_equal("Link  +0.1")
	s.knocks += 1
	s.multiplier = 1.1
	hud._follow_combo(s)
	assert_str(hud._meter._word).is_equal("Light knock  −0.5")
	s.settle()
	hud._follow_combo(s)
	assert_str(hud._meter._end).starts_with("+")


func test_tips_name_the_buttons_of_whatever_was_used_last() -> void:
	await _drive()
	var input := _game._input
	var hud := _game.hud
	var send := func(e: InputEvent) -> void:
		Input.parse_input_event(e)
		Input.flush_buffered_events()
	var push := InputEventJoypadButton.new()
	push.button_index = JOY_BUTTON_DPAD_LEFT # does nothing in the game
	push.pressed = true
	send.call(push)
	assert_bool(input.on_pad).is_true()
	assert_str(input.fill(_text.lessons[0])).is_equal("Hold RT to pull away. Steer with the left stick.")
	assert_str(input.fill(_text.zone.retry)).is_equal("Press X to try again")
	assert_str(input.fill(_text.stuck)).is_equal("Press Y to reset the car")
	for words: String in _text.lessons + [_text.stuck, _text.open_garage, _text.zone.hint, _text.zone.hint_hold, _text.zone.retry]:
		assert_str(input.fill(words)).not_contains("{").not_contains("–")
	var caps := func() -> Array: return hud._help.find_children("*", "Label", true, false).map(func(l: Label) -> String: return l.text)
	assert_array(caps.call()).contains(["RT", "Left stick"]).not_contains(["W"])
	# A button taken away leaves the key to name.
	_game._data.pad.reset = -1.0
	assert_str(input.short("reset")).is_equal("R")
	_game._data.pad.clear()
	# A knocked mouse or a resting stick changes nothing; a key does.
	var mouse := InputEventMouseMotion.new()
	mouse.relative = Vector2(5, 0)
	send.call(mouse)
	assert_bool(input.on_pad).is_true()
	await _tap("J")
	assert_bool(input.on_pad).is_false()
	var drift := InputEventJoypadMotion.new()
	drift.axis = JOY_AXIS_LEFT_X
	drift.axis_value = 0.1
	send.call(drift)
	assert_bool(input.on_pad).is_false()
	assert_str(input.fill(_text.lessons[0])).is_equal("Hold W to pull away. Steer with A and D.")
	assert_array(caps.call()).contains(["W"]).not_contains(["RT"])


func test_a_key_can_be_changed_from_the_pause_menu() -> void:
	await _drive()
	_game._open("pause")
	_game.menu._section = "controls"
	_game.menu.open("settings")
	await _steps(2)
	for b: Button in _game.menu._scroll.find_children("*", "Button", true, false):
		if b.get_meta("id", "") == "camera.false":
			b.pressed.emit()
			break
	await _tap("J")
	assert_array(_game._input.keys("camera")).is_equal(["J"])
	_game._data.keys.clear()
	_game._input.cancel_catch()
	_game._input.rebind()
	_game.menu._section = "graphics"
	_game.menu.open("main")


func test_every_action_and_tip_has_words() -> void:
	for action: String in _game._input.actions():
		assert_str(_text.actions.get(action, "")).is_not_empty()
	for words: String in _text.lessons + [_text.stuck, _text.open_garage, _text.zone.hint, _text.zone.retry]:
		assert_str(_game._input.fill(words)).not_contains("{")


func test_engine_layers_fade_into_each_other_and_loops_repeat() -> void:
	var rpms: Array = _game._audio._cfg.engine.layer_rpm
	for rpm: float in [400.0, 850.0, 1175.0, 7400.0, 9000.0]:
		var levels := GameAudio.layer_gains(rpm, rpms)
		var sum := 0.0
		for level in levels:
			sum += level
		assert_float(sum).is_equal_approx(1.0, 0.001)
	assert_float(GameAudio.layer_gains(1175.0, rpms)[0]).is_equal_approx(0.5, 0.001)
	for file in ResourceLoader.list_directory("res://assets/audio"):
		if file.ends_with("_loop.wav") or file.begins_with("engine_"):
			assert_int((load("res://assets/audio/" + file) as AudioStreamWAV).loop_mode).override_failure_message(file).is_equal(AudioStreamWAV.LOOP_FORWARD)
