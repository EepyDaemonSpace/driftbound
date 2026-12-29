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
	for screen: String in ["places", "challenges", "garage", "settings", "controls", "credits"]:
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


func test_places_are_discovered_and_colors_unlock() -> void:
	await _drive()
	assert_array(_game._data.found).contains(["garage"])
	_game._data.look.paint = "blue"
	_game._apply_looks()
	var paint: StandardMaterial3D = _game._model._painted.paint
	assert_str(paint.albedo_color.to_html(false)).is_equal("123a9c")
	_game._data.look.paint = "original"
	_game._apply_looks()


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
