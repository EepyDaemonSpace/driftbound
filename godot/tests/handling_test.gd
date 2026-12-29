extends GdUnitTestSuite
## How the car drives on a flat pad: starting, holding and catching slides, by wheel and by keyboard, the gearbox and
## tuning (GDD 6, 29.1). All cars drive at once, in before(); the tests read what they did.

const SPEEDS: Array[float] = [10, 12, 14, 16, 18, 20, 23, 28]
const REACTION := 15 # steps, 0.25 s

var _got := {}
var _world: Node3D
var _jobs: Dictionary[String, Callable] = {}


func before() -> void:
	_world = Node3D.new()
	_world.add_child(TestDrive.pad())
	add_child(_world)
	_plan_initiation()
	_plan_control()
	_plan_keyboard()
	_plan_gearbox()
	_plan_setup()
	var results: Array = await TestDrive.together(get_tree(), _jobs.values())
	for i in results.size():
		_got[_jobs.keys()[i]] = results[i]
	_jobs.clear()
	_world.free()


func _start(speed: float, surface := "asphalt") -> TestDrive:
	var t := TestDrive.new(_world, TestDrive.flat(surface))
	await t.launch(speed)
	return t


func _least(got: float, limit: float, about: String) -> void:
	assert_float(got).override_failure_message("%s: %.2f, want over %.2f" % [about, got, limit]).is_greater(limit)


func _most(got: float, limit: float, about: String) -> void:
	assert_float(got).override_failure_message("%s: %.2f, want under %.2f" % [about, got, limit]).is_less(limit)


# --- Starting a slide

## Largest drift angle, degrees, over 1.8 s of `then` after a second of `first`.
func _peak(speed: float, first: Dictionary, then: Callable, edit := Callable()) -> float:
	var t := TestDrive.new(_world)
	if edit.is_valid():
		edit.call(t.car.def)
		t.car.tune(t.car.def)
	await t.launch(speed)
	await t.go(1.0, func(_t: float) -> Dictionary: return first)
	var most := [0.0]
	await t.go(1.8, then, func(_t: float) -> void: most[0] = maxf(most[0], absf(t.drift_deg())))
	return most[0]


func _plan_initiation() -> void:
	var corner := { steer = 0.55, throttle = 0.3 }
	var steady := { steer = 0.6, throttle = 0.35 }
	var always := func(input: Dictionary) -> Callable: return func(_t: float) -> Dictionary: return input
	var kick := func(seconds: float) -> Callable:
		return func(t: float) -> Dictionary: return { steer = 0.55, throttle = 1.0 if t < 0.6 else 0.5, clutch = 1.0 if t < seconds else 0.0 }
	_jobs["grip"] = _peak.bind(15.0, corner, always.call(corner))
	for throttle: float in [0.6, 0.7, 0.8, 0.9, 1.0]:
		_jobs["throttle %.1f" % throttle] = _peak.bind(15.0, corner, always.call({ steer = 0.55, throttle = throttle }))
	_jobs["handbrake"] = _peak.bind(15.0, corner, func(t: float) -> Dictionary: return { steer = 0.55, handbrake = 1.0 if t < 0.5 else 0.0 })
	_jobs["kick"] = _peak.bind(18.0, corner, kick.call(0.25))
	_jobs["no kick"] = _peak.bind(18.0, corner, kick.call(0.0))
	_jobs["trail brake"] = _peak.bind(28.0, steady, always.call({ steer = 0.6, brake = 0.4 }))
	_jobs["no brake"] = _peak.bind(28.0, steady, always.call({ steer = 0.6 }))
	_jobs["open differential"] = _peak.bind(15.0, corner, always.call({ steer = 0.55, throttle = 0.8 }), func(d: Dictionary) -> void: d.differential.type = "open")
	_jobs["more rear grip"] = _peak.bind(15.0, corner, always.call({ steer = 0.55, throttle = 0.8 }), func(d: Dictionary) -> void: d.tires.rear_grip_scale = 1.15)


func test_a_steady_corner_keeps_grip() -> void:
	_most(_got["grip"], 8.0, "angle")


func test_power_the_handbrake_and_the_clutch_each_start_a_slide() -> void:
	_least(_got["throttle 1.0"], 25.0, "power")
	_least(_got["handbrake"], 25.0, "handbrake")
	_least(_got["kick"], _got["no kick"] + 15.0, "clutch kick")


func test_braking_turns_the_car_a_little_further_into_a_corner() -> void:
	_least(_got["trail brake"], _got["no brake"] + 2.0, "trail braking")


func test_rear_grip_goes_progressively_as_throttle_rises() -> void:
	var angles := [0.6, 0.7, 0.8, 0.9, 1.0].map(func(t: float) -> float: return _got["throttle %.1f" % t])
	for i in range(1, angles.size()):
		_least(angles[i], angles[i - 1], "angles %s" % [angles])


func test_the_differential_and_rear_grip_change_the_car() -> void:
	var base: float = _got["throttle 0.8"]
	_least(absf(base - _got["open differential"]), 5.0, "differential")
	_most(_got["more rear grip"], base - 5.0, "rear grip")


# --- Holding and catching it

## Slides the car to 25 degrees with the handbrake.
func _slide(speed: float) -> TestDrive:
	var t: TestDrive = await _start(speed)
	for i in 120:
		if absf(t.drift_deg()) >= 25.0:
			break
		await t.go(1.0 / 60.0, func(_t: float) -> Dictionary: return { steer = 1.0, handbrake = 1.0 })
	return t


func _countersteer(speed: float) -> Dictionary:
	var t: TestDrive = await _slide(speed)
	var out := { spun = false }
	await t.go(4.0, func(_t: float) -> Dictionary: return { throttle = 0.15, steer = t.steer_for(-t.car.drift_angle - 0.25 * t.car.yaw_rate) },
			func(_t: float) -> void: out.spun = out.spun or t.is_spinning())
	out.angle = absf(t.drift_deg())
	out.speed = t.car.forward_speed
	return out


func _let_go(speed: float) -> float:
	var t: TestDrive = await _slide(speed)
	var most := [0.0]
	await t.go(4.0, func(_t: float) -> Dictionary: return { throttle = 0.15 }, func(_t: float) -> void: most[0] = maxf(most[0], absf(t.drift_deg())))
	return most[0]


func _hold(angle: float, throttle: float, speed: float) -> Dictionary:
	var t: TestDrive = await _start(speed)
	await t.go(0.45, func(_t: float) -> Dictionary: return { steer = -signf(angle), handbrake = 1.0 })
	var out := { held = 0 }
	await t.go(8.0, t.holding(angle, throttle), func(at: float) -> void:
		if at >= 3.0 and t.is_drifting() and absf(t.drift_deg() - angle) < 10.0:
			out.held += 1)
	out.pending = t.drive.scoring.pending
	return out


func _link() -> Dictionary:
	var t: TestDrive = await _start(18.0)
	await t.go(0.45, func(_t: float) -> Dictionary: return { steer = 1.0, handbrake = 1.0 })
	await t.go(3.0, t.holding(-30.0, 0.6))
	var out := { spun = false }
	await t.go(4.0, t.holding(30.0, 0.6), func(_t: float) -> void: out.spun = out.spun or t.is_spinning())
	out.angle = t.drift_deg()
	out.multiplier = t.drive.scoring.multiplier
	return out


func _plan_control() -> void:
	for speed: float in [12, 16, 22]:
		_jobs["countersteer %d" % speed] = _countersteer.bind(speed)
	for speed: float in [20, 22]:
		_jobs["let go %d" % speed] = _let_go.bind(speed)
	for d: Array in [[-30.0, 0.6, 15.0], [30.0, 0.6, 20.0], [-45.0, 0.8, 18.0]]:
		_jobs["hold %d" % d[0]] = _hold.bindv(d)
	_jobs["link"] = _link


func test_countersteer_catches_a_slide() -> void:
	for speed: int in [12, 16, 22]:
		var got: Dictionary = _got["countersteer %d" % speed]
		assert_bool(got.spun).override_failure_message("spun at %d m/s" % speed).is_false()
		_most(got.angle, 5.0, "angle after %d m/s" % speed)
		_least(got.speed, 1.5, "speed after %d m/s" % speed)


func test_without_countersteer_the_same_slide_goes_right_round() -> void:
	for speed: int in [20, 22]:
		_least(_got["let go %d" % speed], 120.0, "angle at %d m/s" % speed)


func test_a_drift_can_be_held_and_earns_points() -> void:
	for angle: int in [-30, 30, -45]:
		_least(_got["hold %d" % angle].held / 300.0, 0.95, "share of the time at %d degrees" % angle)
		_least(_got["hold %d" % angle].pending, 200.0, "points at %d degrees" % angle)


func test_a_drift_links_to_the_other_side_without_spinning() -> void:
	assert_bool(_got["link"].spun).is_false()
	_least(_got["link"].angle, 15.0, "angle")
	_least(_got["link"].multiplier, 1.0, "multiplier")


# --- On a keyboard: slides must be catchable with on/off keys at ordinary reaction times

func _keyboard(speed: float, assist: bool) -> TestDrive:
	var t := TestDrive.new(_world)
	t.car.steering.assist = assist
	await t.launch(speed)
	t.use_keyboard()
	return t


## Drives 8 s at a 28 degree left drift, seeing the car `reaction` steps late.
func _skilled(speed: float, assist: bool, reaction: int, anticipation: float, handbrake_steps: int, lift_angle: float) -> Dictionary:
	var t: TestDrive = await _keyboard(speed, assist)
	var seen: Array[float] = []
	var out := { drifting = 0.0, spun = false }
	for i in 480:
		seen.append(t.drift_deg())
		var angle := seen[maxi(0, i - reaction)]
		var rate := (angle - seen[maxi(0, i - reaction - 3)]) * 20.0
		var want := 28.0 - angle - anticipation * rate
		var keys: Array[String] = []
		if i < handbrake_steps:
			keys = ["left", "hand"]
		else:
			if want > 8.0:
				keys.append("left")
			if want < -8.0:
				keys.append("right")
			if angle < lift_angle:
				keys.append("gas")
		await t.hold(keys)
		if i > 60 and t.is_drifting():
			out.drifting += 1.0 / 419.0
		out.spun = out.spun or t.is_spinning()
	return out


## Largest angle, degrees, over 5 s of gas and full left, then `after`(angle) -> keys from when the player sees a slide.
func _ordinary(speed: float, after: Callable) -> float:
	var t: TestDrive = await _keyboard(speed, Settings.read().assist)
	var seen: Array[float] = []
	var slid := false
	var most := 0.0
	for i in 300:
		seen.append(t.drift_deg())
		var angle := seen[maxi(0, i - REACTION)]
		slid = slid or angle > 15.0
		await t.hold(after.call(angle) if slid else ["left", "gas"])
		most = maxf(most, absf(t.drift_deg()))
	return most


## Drives `script`(time) -> keys, then `after` from when the player sees a drift.
func _weight(speed: float, script: Callable, after := Callable()) -> Dictionary:
	var t: TestDrive = await _keyboard(speed, Settings.read().assist)
	var seen: Array[Array] = []
	var out := { drifted = false, most = 0.0 }
	var caught := false
	for i in 330:
		var was: Array = seen[maxi(0, i - REACTION)] if i > 0 else [0.0, false]
		seen.append([t.drift_deg(), t.is_drifting()])
		out.drifted = out.drifted or t.is_drifting()
		out.most = maxf(out.most, absf(t.drift_deg()))
		caught = caught or was[1]
		await t.hold(after.call(was[0]) if caught and after.is_valid() else script.call(i / 60.0))
	return out


static func _nothing(_angle: float) -> Array:
	return []


static func _opposite(angle: float) -> Array:
	return ["right"] if angle > 5.0 else []


static func _more(_angle: float) -> Array:
	return ["left", "gas"]


## A left corner held on part throttle.
static func _corner(t: float) -> Array:
	return ["left", "gas"] if fmod(t, 0.4) < 0.25 else ["left"]


## The same, with the gas released for good after a second.
static func _lift_off(t: float) -> Array:
	return _corner(t) if t < 1.0 else ["left"] as Array[String]


## A flick to the right on the gas, then the corner.
static func _feint(t: float) -> Array:
	return ["right", "gas"] if t < 0.7 else _corner(t)


func _plan_keyboard() -> void:
	for style: Array in [["0.15 s", 9, 0.4, false], ["0.2 s", 12, 0.3, false], ["0.25 s", 15, 0.3, false], ["with assist", 12, 0.3, true]]:
		for speed: float in [14, 18, 23]:
			for steps: int in [10, 18]:
				for lift: float in [45, 65]:
					_jobs["skilled %s %d %d %d" % [style[0], speed, steps, lift]] = _skilled.bind(speed, style[3], style[1], style[2], steps, lift)
	for speed in SPEEDS:
		_jobs["nothing %d" % speed] = _ordinary.bind(speed, _nothing)
		_jobs["opposite %d" % speed] = _ordinary.bind(speed, _opposite)
		_jobs["more %d" % speed] = _ordinary.bind(speed, _more)
	for speed: float in [20, 22, 24, 26, 30]:
		_jobs["corner %d" % speed] = _weight.bind(speed, _corner)
	for speed: float in [20, 22, 24]:
		_jobs["lift %d" % speed] = _weight.bind(speed, _lift_off)
	for speed: float in [22, 26, 30]:
		_jobs["feint %d" % speed] = _weight.bind(speed, _feint)
	for speed: float in [16, 18, 20, 22, 24, 26, 28, 30]:
		for script: Callable in [_lift_off, _feint]:
			for after: Callable in [_nothing, _opposite]:
				_jobs["catch %d %s %s" % [speed, script.get_method(), after.get_method()]] = _weight.bind(speed, script, after)


func test_a_keyboard_player_drifts_for_long_without_spinning() -> void:
	for style: String in ["0.15 s", "0.2 s", "0.25 s", "with assist"]:
		var share := 0.0
		for name: String in _got:
			if name.begins_with("skilled " + style):
				assert_bool(_got[name].spun).override_failure_message(name + " spun").is_false()
				share += _got[name].drifting / 12.0
		_least(share, 0.55, "share of the time drifting, " + style)


func test_an_ordinary_player_does_not_spin_after_letting_go_or_steering_against_it() -> void:
	for speed: int in SPEEDS:
		_most(_got["nothing %d" % speed], 85.0, "letting go at %d m/s" % speed)
		_most(_got["opposite %d" % speed], 85.0, "opposite key at %d m/s" % speed)


func test_gas_alone_starts_a_slide() -> void:
	for speed: int in SPEEDS:
		_least(_got["more %d" % speed], 25.0, "angle at %d m/s" % speed)


func test_lifting_off_in_a_corner_starts_a_slide_and_keeping_the_gas_does_not() -> void:
	for speed: int in [20, 22, 24]:
		assert_bool(_got["lift %d" % speed].drifted).override_failure_message("no drift at %d m/s" % speed).is_true()
		assert_bool(_got["corner %d" % speed].drifted).override_failure_message("drift without lifting at %d m/s" % speed).is_false()


func test_a_flick_the_other_way_starts_a_slide() -> void:
	for speed: int in [22, 26, 30]:
		assert_bool(_got["feint %d" % speed].drifted).override_failure_message("no drift at %d m/s" % speed).is_true()
		assert_bool(_got["corner %d" % speed].drifted).override_failure_message("drift without a flick at %d m/s" % speed).is_false()


func test_slides_from_weight_transfer_straighten_up_again() -> void:
	for name: String in _got:
		if name.begins_with("catch"):
			_most(_got[name].most, 85.0, name)


# --- The automatic gearbox: quiet when driven gently, low gears when pushed, no needless shifts

## Drives by `keys`(time) for `seconds`; returns every gear change as [time, from, to].
func _shifts(t: TestDrive, seconds: float, keys: Callable) -> Array[Array]:
	var out: Array[Array] = []
	for i in roundi(seconds * 60.0):
		var from := t.car.transmission.gear
		await t.hold(keys.call(i / 60.0))
		if t.car.transmission.gear != from:
			out.append([i / 60.0, from, t.car.transmission.gear])
	return out


## Holds a speed as people do on a key: 0.3 s taps, whenever the car is too slow.
func _tapping(t: TestDrive, kmh: float) -> Callable:
	var until := [0.0]
	return func(at: float) -> Array:
		if at >= until[0] and t.car.forward_speed * 3.6 < kmh:
			until[0] = at + 0.3
		return ["gas"] if at < until[0] else []


static func _flat_out(_t: float) -> Array:
	return ["gas"]


func _cruise(kmh: float) -> Dictionary:
	var t: TestDrive = await _keyboard(kmh / 3.6, false)
	await _shifts(t, 10.0, _tapping(t, kmh))
	var out := { gear = t.car.transmission.gear, rpm = t.car.drivetrain.rpm }
	out.shifts = (await _shifts(t, 15.0, _tapping(t, kmh))).size()
	return out


func _full_gas() -> Dictionary:
	var t: TestDrive = await _keyboard(0.0, false)
	var shifts: Array[Array] = await _shifts(t, 14.0, _flat_out)
	return { gears = shifts.map(func(s: Array) -> int: return s[2]), kmh = t.car.forward_speed * 3.6 }


func _kickdown(kmh: float) -> Dictionary:
	var t: TestDrive = await _keyboard(kmh / 3.6, false)
	await _shifts(t, 12.0, _tapping(t, kmh))
	await _shifts(t, 1.0, _flat_out)
	var out := { gear = t.car.transmission.gear, rpm = t.car.drivetrain.rpm }
	out.down = (await _shifts(t, 1.0, _flat_out)).filter(func(s: Array) -> bool: return s[2] < s[1]).size()
	return out


func _lift() -> Dictionary:
	var t: TestDrive = await _keyboard(20.0, false)
	var before := t.car.transmission.gear
	var shifts: Array[Array] = await _shifts(t, 3.0, func(at: float) -> Array: return ["gas"] if at < 0.2 else [])
	return { before = before, after = t.car.transmission.gear, up = shifts.filter(func(s: Array) -> bool: return s[2] > s[1]).size() }


func _cruise_to_drift(kmh: float) -> float:
	var t: TestDrive = await _keyboard(kmh / 3.6, true)
	await _shifts(t, 12.0, _tapping(t, kmh))
	var most := 0.0
	for i in 180:
		await t.hold(["left", "gas"])
		most = maxf(most, t.drift_deg())
	return most


func _brake_for_corner() -> int:
	var t: TestDrive = await _keyboard(28.0, false)
	await _shifts(t, 8.0, _tapping(t, 100.0))
	for i in 300:
		if t.car.forward_speed <= 12.0:
			break
		await t.hold(["brake"])
	await _shifts(t, 0.3, func(_at: float) -> Array: return [])
	return t.car.transmission.gear


func _plan_gearbox() -> void:
	for kmh: float in [40, 60, 80, 100]:
		_jobs["cruise %d" % kmh] = _cruise.bind(kmh)
	for kmh: float in [60, 80]:
		_jobs["kickdown %d" % kmh] = _kickdown.bind(kmh)
	for kmh: float in [50, 65, 80]:
		_jobs["cruise to drift %d" % kmh] = _cruise_to_drift.bind(kmh)
	_jobs["full gas"] = _full_gas
	_jobs["lift off gas"] = _lift
	_jobs["brake for corner"] = _brake_for_corner


func test_the_automatic_cruises_quietly_without_hunting() -> void:
	for want: Array in [[40, 2], [60, 3], [80, 3], [100, 4]]:
		var got: Dictionary = _got["cruise %d" % want[0]]
		_least(got.gear, want[1] - 0.5, "gear at %d km/h" % want[0])
		_most(got.rpm, 4100.0, "rpm at %d km/h" % want[0])
		_most(got.shifts, 2.5, "shifts at %d km/h" % want[0])


func test_full_gas_shifts_up_once_for_each_gear() -> void:
	assert_array(_got["full gas"].gears).is_equal([2, 3, 4, 5])
	_least(_got["full gas"].kmh, 170.0, "speed")


func test_flooring_it_brings_a_pulling_gear_within_a_second() -> void:
	for want: Array in [[60, 2], [80, 3]]:
		var got: Dictionary = _got["kickdown %d" % want[0]]
		_most(got.gear, want[1] + 0.5, "gear from %d km/h" % want[0])
		_least(got.rpm, 3800.0, "rpm from %d km/h" % want[0])
		assert_int(got.down).is_equal(0)


func test_letting_go_of_the_gas_does_not_shift_up() -> void:
	assert_int(_got["lift off gas"].up).is_equal(0)
	assert_int(_got["lift off gas"].after).is_equal(_got["lift off gas"].before)


func test_a_gentle_cruise_can_turn_straight_into_a_drift() -> void:
	for kmh: int in [50, 65, 80]:
		_least(_got["cruise to drift %d" % kmh], 25.0, "angle from %d km/h" % kmh)


func test_braking_for_a_slow_corner_brings_second_or_lower() -> void:
	_most(_got["brake for corner"], 2.5, "gear")


# --- Tuning

func _extreme(end: String) -> Dictionary:
	var t := TestDrive.new(_world)
	var setup := {}
	for k: Dictionary in Setup.data().knobs:
		setup[k.id] = k[end]
	t.car.tune(Setup.tuned(setup))
	await t.go(1.0)
	var out := { grounded = t.car.wheels.all(func(w: Wheel) -> bool: return w.grounded) }
	await t.launch(15.0)
	out.speed = t.car.forward_speed
	await t.go(3.0, func(_t: float) -> Dictionary: return { steer = 0.6, throttle = 0.6 })
	await t.go(7.0, func(_t: float) -> Dictionary: return { handbrake = 1.0 })
	out.stopped = t.car.speed
	out.up = t.car.up.y
	return out


func _stop(with_assist: bool) -> Dictionary:
	var t: TestDrive = await _start(20.0, "wet_asphalt")
	t.car.abs_assist = with_assist
	var from := t.car.global_position.z
	var sum := { slip = 0.0, n = 0 }
	await t.go(8.0, func(_t: float) -> Dictionary: return { brake = 1.0 if t.car.forward_speed > 0.3 else 0.0, clutch = 1.0 }, func(_t: float) -> void:
		if t.car.forward_speed > 5.0:
			sum.slip -= t.car.wheels[0].slip_ratio
			sum.n += 1)
	return { slip = sum.slip / sum.n, way = from - t.car.global_position.z }


func _plan_setup() -> void:
	_jobs["all min"] = _extreme.bind("min")
	_jobs["all max"] = _extreme.bind("max")
	_jobs["no abs"] = _stop.bind(false)
	_jobs["abs"] = _stop.bind(true)


func test_the_car_stays_drivable_with_every_slider_at_its_end() -> void:
	for end: String in ["all min", "all max"]:
		assert_bool(_got[end].grounded).is_true()
		_least(_got[end].speed, 14.9, end + " speed")
		_most(_got[end].stopped, 1.0, end + " speed after stopping")
		_least(_got[end].up, 0.95, end + " upright")


func test_brake_assist_keeps_the_front_wheels_turning_and_stops_about_as_soon() -> void:
	_least(_got["no abs"].slip, 0.6, "slip without")
	_most(_got["abs"].slip, 0.3, "slip with")
	_most(_got["abs"].way, _got["no abs"].way * 1.05, "stopping distance")


func test_the_standard_setup_leaves_the_car_as_it_is_and_every_slider_changes_it() -> void:
	var car: Dictionary = JSON.parse_string(FileAccess.get_file_as_string(Car.DATA))
	assert_dict(Setup.tuned(Setup.read())).is_equal(car)
	for k: Dictionary in Setup.data().knobs:
		assert_bool(k.min <= k.default and k.default <= k.max).override_failure_message(k.id).is_true()
		assert_bool(Setup.tuned(Setup.read().merged({ k.id: k.max }, true)) == car).override_failure_message(k.id).is_false()
	var own := Setup.read()
	assert_array([own.accel_lock, own.decel_lock, own.preload, own.final_drive, own.steer_limit, own.brake_bias]).is_equal(
			[car.differential.accel_lock, car.differential.decel_lock, car.differential.preload_nm, car.transmission.final_drive, car.steering.max_angle_deg, car.brakes.front_bias])


func test_ready_made_setups_use_real_sliders_in_range_and_gears_stay_in_order() -> void:
	for p: Dictionary in Setup.data().presets:
		var got := Setup.read(p.values)
		for id: String in p.values:
			assert_float(got.get(id, NAN)).is_equal(p.values[id])
	var range_of := {}
	for k: Dictionary in Setup.data().knobs:
		range_of[k.id] = k
	for i in range(1, 5):
		assert_float(range_of["gear_%d" % i].min).is_greater(range_of["gear_%d" % (i + 1)].max)


func test_a_setup_keeps_the_gearbox_and_assist_choices() -> void:
	var car: Car = auto_free(Car.new())
	car.transmission.automatic = false
	car.steering.assist = true
	car.tune(Setup.tuned(Setup.read({ rear_grip = 0.9 })))
	assert_array([car.transmission.automatic, car.steering.assist]).is_equal([false, true])
