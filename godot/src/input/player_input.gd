class_name PlayerInput
extends Node
## Turns the keyboard and gamepad into what the driver asks for, once per physics step (GDD 8). Keys ramp in,
## because they have no travel; a gamepad passes straight through. The player may give every action other keys.

## A key or button that does something at once went down: any action but the pedals and the wheel.
signal pressed(action: String)
## The player changed from the keyboard to a gamepad, or back; see on_pad.
signal device_changed

const DATA := "res://data/input_bindings.json"
const DRIVING := ["throttle", "brake", "steer_left", "steer_right", "handbrake", "clutch"]
## Triggers are stored as this plus their axis, beside the plain numbers of buttons.
const AXIS := 100
const PAD_NAMES := { 0: "A", 1: "B", 2: "X", 3: "Y", 4: "View", 6: "Menu", 7: "Left stick click", 8: "Right stick click", 9: "LB", 10: "RB", 11: "D-pad up", 12: "D-pad down", 13: "D-pad left", 14: "D-pad right", 104: "LT", 105: "RT" }
const KEY_NAMES := { "Up": "↑", "Down": "↓", "Left": "←", "Right": "→", "Minus": "-", "Equal": "=", "Kp Subtract": "Num -", "Kp Add": "Num +" }

var car: Car
## The player's save: its `settings`, `keys` and `pad`. Call rebind() after changing the last two.
var own: Dictionary
## While a menu is open, keys belong to it.
var in_menu := false:
	set(on):
		in_menu = on
		car.input.clear() # so nothing held in a menu reaches the car, or the other way round

## Whether a gamepad was used last, so its buttons are the ones to name.
var on_pad := false

var _cfg: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://data/driving_settings.json")).input
var _usual: Dictionary = JSON.parse_string(FileAccess.get_file_as_string(DATA))
var _catching := Callable()


func _init(its_car: Car, save: Dictionary) -> void:
	process_physics_priority = -1 # before the car
	process_mode = Node.PROCESS_MODE_ALWAYS # keys are also changed from the pause menu
	car = its_car
	own = save
	rebind()


## Stick value after the dead zone, rescaled so it still starts at 0 and reaches 1.
static func shape_stick(raw: float, dead_zone: float, curve: float) -> float:
	var size := absf(raw)
	if size <= dead_zone:
		return 0.0
	return signf(raw) * pow(minf(1.0, (size - dead_zone) / (1.0 - dead_zone)), curve)


## Every action, in the order of the menu.
func actions() -> Array:
	return _usual.keys.keys()


## The keys of an action, by their names on an English keyboard.
func keys(action: String) -> Array:
	return own.keys.get(action, _usual.keys[action])


## The gamepad button of an action, or -1.
func button(action: String) -> int:
	return int(own.pad.get(action, _usual.pad.get(action, -1)))


## An action's keys, or its button, in words.
func say(action: String, pad := false) -> String:
	if pad:
		var b := button(action)
		return "–" if b < 0 else PAD_NAMES.get(b, "Button %d" % b)
	return " / ".join(keys(action).map(key_name)) if keys(action) else "–"


## An action's first key, or its button when a gamepad is in use, for tips. What has only one of them gets that one.
func short(action: String) -> String:
	if keys(action).is_empty() or (on_pad and button(action) >= 0):
		return say(action, true)
	return key_name(keys(action)[0])


## Puts the names of keys or buttons in the {places} of a text.
func fill(words: String) -> String:
	words = words.replace("{steer}", "the left stick" if on_pad else "{steer_left} and {steer_right}")
	for action: String in actions():
		words = words.replace("{%s}" % action, short(action))
	return words


## Reads the player's keys again.
func rebind() -> void:
	for action: String in actions():
		if InputMap.has_action(action):
			InputMap.action_erase_events(action)
		else:
			InputMap.add_action(action, 0.02)
		for key_name: String in keys(action):
			var key := InputEventKey.new()
			key.physical_keycode = OS.find_keycode_from_string(key_name)
			InputMap.action_add_event(action, key)
		var b := button(action)
		if b >= AXIS:
			var pull := InputEventJoypadMotion.new()
			pull.device = -1 # any gamepad
			pull.axis = (b - AXIS) as JoyAxis
			pull.axis_value = 1.0
			InputMap.action_add_event(action, pull)
		elif b >= 0:
			var push := InputEventJoypadButton.new()
			push.device = -1
			push.button_index = b as JoyButton
			InputMap.action_add_event(action, push)


## Waits for the next key or button and gives it to `action`; another action that had it loses it. Escape cancels.
## `done` is called at the end either way.
func catch_for(action: String, done: Callable) -> void:
	_catching = func(key: String, b: int) -> void:
		if key != "":
			for a: String in actions():
				if a != action and key in keys(a):
					own.keys[a] = keys(a).filter(func(k: String) -> bool: return k != key)
			own.keys[action] = [key]
		if b >= 0:
			for a: String in actions():
				if a != action and button(a) == b:
					own.pad[a] = -1
			own.pad[action] = b
		rebind()
		done.call()


## Stops waiting for a key.
func cancel_catch() -> void:
	_catching = Callable()


## Moving the mouse counts only in a menu, so a knock against it while driving changes nothing.
func _notice(event: InputEvent) -> void:
	var pad := on_pad
	if event is InputEventJoypadButton or (event is InputEventJoypadMotion and absf(event.axis_value) > 0.5):
		pad = true
	elif event is InputEventKey or event is InputEventMouseButton or (in_menu and event is InputEventMouseMotion):
		pad = false
	if pad != on_pad:
		on_pad = pad
		device_changed.emit()


func _input(event: InputEvent) -> void:
	_notice(event)
	if _catching.is_null():
		return
	var key := ""
	var b := -1
	if event is InputEventKey and event.pressed and not event.echo:
		if event.physical_keycode != KEY_ESCAPE:
			key = OS.get_keycode_string(event.physical_keycode)
	elif event is InputEventJoypadButton and event.pressed:
		b = event.button_index
	elif event is InputEventJoypadMotion and event.axis >= JOY_AXIS_TRIGGER_LEFT and event.axis_value > 0.6:
		b = AXIS + event.axis
	else:
		return
	get_viewport().set_input_as_handled()
	var give := _catching
	_catching = Callable()
	give.call(key, b)


func _unhandled_input(event: InputEvent) -> void:
	if in_menu or event.is_echo():
		return
	if event is InputEventKey and event.pressed and event.physical_keycode == KEY_ESCAPE: # so nobody can lock themselves out of the menu
		get_viewport().set_input_as_handled()
		pressed.emit("pause")
		return
	if event is InputEventWithModifiers and (event.alt_pressed or event.ctrl_pressed or event.meta_pressed):
		return
	for action: String in actions():
		if not action in DRIVING and event.is_action_pressed(action):
			get_viewport().set_input_as_handled()
			if action == "shift_up":
				car.input.shift_up = true # kept until a physics step has seen it
			elif action == "shift_down":
				car.input.shift_down = true
			else:
				pressed.emit(action)


func _physics_process(dt: float) -> void:
	if in_menu:
		return
	var s: Dictionary = own.settings
	var stick := 0.0
	for pad in Input.get_connected_joypads():
		var turned := shape_stick(Input.get_joy_axis(pad, JOY_AXIS_LEFT_X), s.dead_zone, _cfg.gamepad_steer_curve / s.steer_sensitivity)
		if absf(turned) > absf(stick):
			stick = turned
	var d := car.input
	var flip := -1.0 if s.invert_steer else 1.0
	var throttle := _pedal(d.throttle, "throttle", _cfg.key_throttle_rate * dt)
	d.throttle = minf(throttle, d.throttle + _cfg.smooth_throttle_rate * dt) if s.smooth_throttle else throttle
	d.brake = _pedal(d.brake, "brake", _cfg.key_brake_rate * dt)
	d.steer = flip * stick if stick != 0.0 else move_toward(d.steer, flip * (_held("steer_right") - _held("steer_left")), _cfg.key_steer_rate * s.steer_sensitivity * dt)
	d.handbrake = maxf(_held("handbrake"), _pull("handbrake"))
	d.clutch = maxf(_held("clutch"), _pull("clutch"))


func _pedal(now: float, action: String, step: float) -> float:
	var pull := _pull(action)
	return pull if pull > 0.02 else move_toward(now, _held(action), step)


## 1 while one of an action's keys is down.
func _held(action: String) -> float:
	for key_name: String in keys(action):
		if Input.is_physical_key_pressed(OS.find_keycode_from_string(key_name)):
			return 1.0
	return 0.0


## How far an action's gamepad button is in.
func _pull(action: String) -> float:
	var b := button(action)
	var most := 0.0
	if b >= 0:
		for pad in Input.get_connected_joypads():
			most = maxf(most, Input.get_joy_axis(pad, (b - AXIS) as JoyAxis) if b >= AXIS else float(Input.is_joy_button_pressed(pad, b as JoyButton)))
	return most


## A key by its name on the keyboard in use.
static func key_name(key: String) -> String:
	if KEY_NAMES.has(key):
		return KEY_NAMES[key]
	var here := DisplayServer.keyboard_get_label_from_physical(OS.find_keycode_from_string(key)) if DisplayServer.get_name() != "headless" else KEY_NONE
	return OS.get_keycode_string(here) if here != KEY_NONE else key
