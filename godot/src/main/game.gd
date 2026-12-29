class_name Game
extends Node3D
## The whole game: loads the world, puts the car, rules, camera, sound and screens in it, and passes on what the
## player asks for.

const SAVE_EVERY_S := 2.0
const WARN_S := 10.0
## Inside the garage, near enough to open its menu, m.
const BAY_M := 9.0
const VOLUME_STEP := 0.1

@export var save_file := Saves.FILE

var world: World
var car: Car
var drive: Drive
var camera: ChaseCamera
var menu: Menu
var hud: Hud

var _saves: Saves
## The player's save; see Saves.data.
var _data: Dictionary
var _model: CarModel
var _input: PlayerInput
var _effects: TireEffects
var _audio: GameAudio
var _text: Dictionary = JSON.parse_string(FileAccess.get_file_as_string(MapBuilder.TEXTS))
var _cfg: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://data/driving_settings.json"))
var _bay: Dictionary = _cfg.camera.showcase
var _trunks := PackedVector2Array()
var _ambience: Dictionary = JSON.parse_string(FileAccess.get_file_as_string(GameAudio.DATA)).ambience
var _landmarks: Array
var _lessons_on := true
## Seconds until the card of the last result opens.
var _result_in := 0.0
var _heard: Challenge.Outcome
## What was unlocked when last looked, see Rewards.earned.
var _earned: Dictionary[String, Dictionary]
var _look_again := 0.0
var _save_again := 0.0


func _ready() -> void:
	process_mode = Node.PROCESS_MODE_ALWAYS
	get_tree().auto_accept_quit = false
	$Loading/Words.text = _text.loading
	$Loading/Words.add_theme_font_override("font", Look.font())
	_saves = Saves.new(save_file)
	_data = _saves.data
	_apply_window()
	await get_tree().process_frame # so the loading picture is on screen
	await get_tree().process_frame
	_build()
	_restore()
	menu.open("main")
	await get_tree().process_frame
	await get_tree().process_frame
	$Loading.queue_free()


func _build() -> void:
	world = load("res://src/world/world.tscn").instantiate()
	world.process_mode = Node.PROCESS_MODE_PAUSABLE
	add_child(world)
	_landmarks = world.course.data.landmarks
	_trunks = world.trunks()
	car = load("res://src/vehicle/car.tscn").instantiate()
	world.add_child(car)
	_model = car.find_child("Model", true, false)
	drive = Drive.new(car, world.course)
	world.add_child(drive)
	drive.placed.connect(_on_placed)
	_effects = TireEffects.new(car)
	world.add_child(_effects)
	camera = ChaseCamera.new(car, world.course, _data.settings)
	world.add_child(camera)
	camera.make_current()
	_input = PlayerInput.new(car, _data)
	world.add_child(_input)
	_input.pressed.connect(_on_pressed)
	_audio = GameAudio.new(car, _data.settings)
	add_child(_audio)
	var screens := CanvasLayer.new()
	add_child(screens)
	hud = Hud.new(drive, _input, _data.settings)
	hud.process_mode = Node.PROCESS_MODE_PAUSABLE
	screens.add_child(hud)
	menu = Menu.new(_data, _input, drive, _landmarks)
	screens.add_child(menu)
	menu.drive_asked.connect(start_from)
	menu.resume_asked.connect(resume)
	menu.challenge_asked.connect(func(c: Challenge) -> void:
		drive.start_challenge(c)
		_go())
	menu.show_asked.connect(_show_car)
	menu.turn_asked.connect(camera.turn)
	menu.exit_asked.connect(_exit)
	menu.settings_changed.connect(_apply_settings)
	menu.setup_changed.connect(_apply_setup)
	menu.looks_changed.connect(_apply_looks)
	menu.sounded.connect(_audio.tone)


## Puts back what the last visit left.
func _restore() -> void:
	_saves.retire(drive.challenges)
	drive.scoring.best = _data.scores.combo
	for c in drive.challenges:
		c.best = _records(c).get(c.name, 0.0)
		var old: Dictionary = _data.scores.before.zones.get(c.name, {})
		c.old_best = old.get("score", 0.0)
		c.old_medal = old.get("medal", "")
	_earned = Rewards.earned(_progress())
	drive.lessons = _data.lessons
	_lessons_on = _data.settings.tutorial
	drive.start_at(world.course.data.spawn)
	_apply_settings()
	_apply_setup()
	_apply_looks()


## Saves whatever changed.
func _keep() -> void:
	_data.scores.combo = drive.scoring.best
	for c in drive.challenges:
		if c.best > 0.0:
			_records(c)[c.name] = c.best
	_data.lessons = drive.lessons
	_saves.write()
	_tell_saving()


## Says it when saving fails, and when it works again.
func _tell_saving() -> void:
	var trouble: String = _text.save_trouble.get(_saves.problem, "")
	if trouble == menu.trouble:
		return
	menu.trouble = trouble
	if trouble:
		hud.warn(trouble, WARN_S)
	else:
		hud.warn("", 0.0)
		hud.announce(_text.save_works, 5.0)


## Leaves from the menu, but asks once more if the last write failed after the player was told all is saved.
func _exit() -> void:
	var knew := menu.trouble != ""
	_keep()
	if menu.trouble and not knew:
		menu.ask_exit()
	else:
		_quit()


func _records(c: Challenge) -> Dictionary:
	return _data.scores.times if c.low_wins else _data.scores.zones


func _notification(what: int) -> void:
	if what == NOTIFICATION_WM_CLOSE_REQUEST:
		_quit()
	elif what == NOTIFICATION_APPLICATION_FOCUS_OUT and menu and menu.screen == "":
		_open("pause")


func _quit() -> void:
	if drive:
		_keep()
	get_tree().quit()


## Opens a menu over the game, which stops.
func _open(screen: String) -> void:
	_input.in_menu = true
	hud.visible = false
	get_tree().paused = true
	menu.open(screen)


## Drives off from a landmark, or from the garage if it was not found yet.
func start_from(id: String) -> void:
	for l: Dictionary in _landmarks:
		if l.id == id and l.has("start") and (id == "garage" or id in _data.found):
			drive.start_at(l.start)
			_data.spawn = id
			_go()
			return
	drive.start_at(world.course.data.spawn)
	_go()


## Goes on with the drive; from the garage, by driving out of it.
func resume() -> void:
	if camera.showcase:
		drive.start_at(world.course.data.spawn)
	_go()


func _go() -> void:
	menu.close()
	if camera.showcase: # a new drive, not a pause
		_show_keys_at_first()
		if menu.trouble:
			hud.warn(menu.trouble, WARN_S)
	camera.showcase = false
	camera.snap()
	_input.in_menu = false
	hud.visible = true
	get_tree().paused = false


## A new player sees the list of keys at the start of the first drives. Later its own key shows it.
func _show_keys_at_first() -> void:
	var first: bool = _data.drives < _cfg.key_list.drives
	hud.show_keys(_cfg.key_list.seconds if first else 0.0)
	if first:
		_data.drives += 1


## Puts the car on show in the garage. The world runs on behind the menu, so it settles on its springs.
func _show_car() -> void:
	_input.in_menu = true
	hud.visible = false
	if not camera.showcase:
		drive.start_at(_bay)
		camera.showcase = true
	get_tree().paused = false


func _on_placed() -> void:
	world.reset_cones()
	_effects.reset()
	camera.snap()


func _apply_window() -> void:
	var own: Dictionary = _data.settings
	if DisplayServer.get_name() == "headless":
		return
	var full := DisplayServer.WINDOW_MODE_FULLSCREEN
	if own.fullscreen != (DisplayServer.window_get_mode() == full):
		DisplayServer.window_set_mode(full if own.fullscreen else DisplayServer.WINDOW_MODE_WINDOWED)
	DisplayServer.window_set_vsync_mode(DisplayServer.VSYNC_ENABLED if own.vsync else DisplayServer.VSYNC_DISABLED)


func _apply_settings() -> void:
	var own: Dictionary = _data.settings
	if own.tutorial and not _lessons_on:
		drive.lessons = 0
	_lessons_on = own.tutorial
	car.transmission.automatic = own.automatic
	car.steering.assist = own.assist
	car.abs_assist = own.abs
	_apply_window()
	var drawn := [own.quality, own.resolution, own.shadows, own.effects, own.anti_alias]
	if get_meta("drawn", []) != drawn: # only when it changed: it stops the picture for a moment
		set_meta("drawn", drawn)
		_effects.set_quality(world.apply_graphics(own).smoke)
	hud.apply()


func _apply_setup() -> void:
	car.tune(Setup.tuned(_data.setup))
	var usual := Setup.read()
	_model.camber_front = deg_to_rad(_data.setup.front_camber - usual.front_camber)
	_model.camber_rear = deg_to_rad(_data.setup.rear_camber - usual.rear_camber)


func _progress() -> Dictionary:
	var medals: Array[String] = []
	for c in drive.challenges:
		medals.append(c.medal)
	return Rewards.progress(medals, _data.found.size())


## Announces what the last medal or place unlocked, and has the garage mark it.
func _tell_unlocks() -> void:
	var now := Rewards.earned(_progress())
	for id in now:
		if not id in _earned:
			_data.fresh.append(id)
			hud.announce("%s: %s (%s)" % [_text.unlocked, now[id].name, _text.menu[id.get_slice(".", 0)]], 3.0)
	_earned = now


func _apply_looks() -> void:
	var done := _progress()
	for part: Array in [["paint", "paint", "paints"], ["rim", "rims", "rims"]]:
		var hex := ""
		for i: Dictionary in Setup.data()[part[2]]:
			if i.id == _data.look[part[1]] and i.color and Rewards.unlocked(i, done):
				hex = i.color
		_model.color(part[0], hex)


func _on_pressed(action: String) -> void:
	var own: Dictionary = _data.settings
	match action:
		"pause": _open("pause")
		"reset": drive.recover()
		"garage": drive.start_at(world.course.data.spawn)
		"zone":
			if _in_bay():
				_open("garage")
			else:
				drive.start_challenge()
		"camera":
			own.camera = camera.next_view()
			camera.snap()
		"lights": _model.lights = not _model.lights
		"telemetry":
			hud.toggle_telemetry()
			RenderingServer.viewport_set_measure_render_time(get_viewport().get_viewport_rid(), true)
		"forces": _model.show_forces = not _model.show_forces
		"transmission": _flip("automatic")
		"assist": _flip("assist")
		"help": hud.toggle_keys()
		"mute":
			_flip("muted")
			hud.show_volume(0.0 if own.muted else own.volume)
		"volume_down": _turn_volume(-VOLUME_STEP)
		"volume_up": _turn_volume(VOLUME_STEP)


func _flip(setting: String) -> void:
	_data.settings[setting] = not _data.settings[setting]
	_apply_settings()


func _turn_volume(by: float) -> void:
	var own: Dictionary = _data.settings
	own.volume = snappedf(clampf(own.volume + by, 0.0, 1.0), 0.01)
	own.muted = false
	hud.show_volume(own.volume)


func _in_bay() -> bool:
	return Vector2(car.global_position.x - _bay.x, car.global_position.z - _bay.z).length() < BAY_M and car.speed < 3.0


func _physics_process(dt: float) -> void:
	if drive == null or get_tree().paused:
		return
	if camera.showcase:
		car.input.handbrake = 1.0
		return
	camera.knock(car.impact)
	_audio.hit(car.impact)
	for l: Dictionary in _landmarks:
		if not l.id in _data.found and Vector2(l.x - car.global_position.x, l.z - car.global_position.z).length() < l.radius:
			_data.found.append(l.id)
			hud.announce("%s: %s" % [_text.found, l.name], 5.0)
			_audio.tone("good")
			_tell_unlocks()
	var result := drive.chosen.result if drive.chosen else null
	if result and result != _heard:
		_audio.tone("good" if result.tier else "end")
		_tell_unlocks()
		_result_in = _cfg.result_card.after_s
	_heard = result
	# Only a finished run opens its card: a run also begins by just driving through a gate, and then leaving the road.
	if result and result.how == Challenge.End.FINISHED and _result_in > 0.0:
		_result_in -= dt
		if _result_in <= 0.0:
			_open("result")
			menu.go_deaf(_cfg.result_card.deaf_s)


func _process(dt: float) -> void:
	if drive == null:
		return
	hud.prompt = _text.open_garage if _in_bay() else ""
	hud.show_lesson(drive.lessons if _data.settings.tutorial else 99)
	_look_again -= dt
	if _look_again < 0.0:
		_look_again = 0.4
		_listen()
	_save_again -= dt
	if _save_again < 0.0:
		_save_again = SAVE_EVERY_S
		_keep()


## Notes what is around the car.
func _listen() -> void:
	var at := Vector2(car.global_position.x, car.global_position.z)
	var trees := 0
	for t in _trunks:
		if t.distance_to(at) < _ambience.trees_near_m:
			trees += 1
	var town := 0.0
	for l: Dictionary in _landmarks:
		if l.id == "settlement":
			town = maxf(0.0, 1.0 - Vector2(l.x, l.z).distance_to(at) / _ambience.settlement_m)
	_audio.surround(minf(1.0, trees / float(_ambience.trees_full)), town)
