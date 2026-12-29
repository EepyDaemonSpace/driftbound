class_name GameAudio
extends Node
## Everything heard: engine, turbo, tires, wind and knocks (GDD 9.2), the forest and the settlement (9.3), and menu
## sounds. Loops play all the time; only their levels and speeds move. The sounds were made in code for this game but
## for the tire squeal (assets/provenance.yaml).

const DATA := "res://data/audio.json"
const SOUND := "res://assets/audio/%s.wav"
## All engine loops hold 24 cycles in this many turns a minute, so one speed fits them all.
const LOOP_RPM := 849.9963
const WHISTLE_HZ := 2400.0
const RUSH_HZ := 2500.0
const SILENT := -80.0


## One endless sound that glides toward the level and speed asked of it.
class Loop:
	var player: AudioStreamPlayer
	var level := 0.0

	func _init(parent: Node, stream: AudioStream, bus: String, from := 0.0) -> void:
		player = AudioStreamPlayer.new()
		player.stream = stream
		player.bus = bus
		player.volume_db = SILENT
		parent.add_child(player)
		player.play(from)

	## `lag`: seconds to get most of the way.
	func glide(dt: float, to: float, speed := 1.0, lag := 0.05) -> void:
		var share := 1.0 - exp(-dt / lag)
		level += (to - level) * share
		player.volume_db = linear_to_db(maxf(level, 0.0001))
		player.pitch_scale = maxf(0.05, lerpf(player.pitch_scale, speed, share))


var _cfg: Dictionary = JSON.parse_string(FileAccess.get_file_as_string(DATA))
var _car: Car
var _own: Dictionary
var _random := RandomNumberGenerator.new()
var _tone := AudioEffectLowPassFilter.new()
var _air := AudioEffectLowPassFilter.new()
var _layers := AudioStreamSynchronized.new()
var _engine: Loop
var _whistle: Loop
var _rush: Loop
var _howls: Array[Loop] = []
var _scrubs: Array[Loop] = []
var _loose: Loop
var _wet: Loop
var _wind: Loop
var _leaves: Loop
var _hum: Loop
var _once: Dictionary[String, AudioStreamPlayer] = {}
var _wander := 0.0
var _tire_wander := PackedFloat32Array([0.0, 0.0])
var _spool := 0.0
var _last_throttle := 0.0
var _last_gear := 1
var _overrun := 0.0
var _quiet_for := 0.0
var _impact := 0.0
var _forest := 0.0
var _settlement := 0.0


## Follows the volumes in `settings`, which the menu changes.
func _init(car: Car, settings: Dictionary) -> void:
	process_mode = Node.PROCESS_MODE_ALWAYS
	_car = car
	_own = settings


func _ready() -> void:
	_bus("Vehicle", "Master")
	_bus("Engine", "Vehicle", [_tone, _echo()])
	_bus("Environment", "Master")
	_bus("Wind", "Environment", [_air])
	_bus("UI", "Master")
	if AudioServer.get_bus_effect_count(0) == 0:
		AudioServer.add_bus_effect(0, AudioEffectHardLimiter.new())
	var rpms: Array = _cfg.engine.layer_rpm
	_layers.stream_count = rpms.size() * 2
	for i in rpms.size():
		_layers.set_sync_stream(i * 2, load(SOUND % ("engine_%d_load" % rpms[i])))
		_layers.set_sync_stream(i * 2 + 1, load(SOUND % ("engine_%d_coast" % rpms[i])))
	_engine = Loop.new(self, _layers, "Engine")
	_whistle = _loop("turbo_whistle_loop", "Vehicle")
	_rush = _loop("turbo_rush_loop", "Vehicle")
	for from: float in [0.0, 0.7]: # the two axles play different parts of the same loops
		_howls.append(_loop("tire_squeal_loop", "Vehicle", from))
		_scrubs.append(_loop("tire_scrub_loop", "Vehicle", from))
	_loose = _loop("ground_loose_loop", "Vehicle")
	_wet = _loop("ground_wet_loop", "Vehicle")
	_wind = _loop("noise_loop", "Wind")
	_leaves = _loop("leaves_loop", "Environment")
	_hum = _loop("settlement_hum_loop", "Environment")
	for name: String in ["turbo_flutter", "exhaust_pop", "gear_shift", "impact"]:
		_once[name] = _shot(name, "Vehicle")
	for name: String in ["ui_move", "ui_press", "ui_good", "ui_end"]:
		_once[name] = _shot(name, "UI")
	for name: String in ["bird_1", "bird_2", "bird_3", "bird_4", "bird_5", "bird_6", "hammer_tap"]:
		_once[name] = _shot(name, "Environment")


## A menu or message sound: move, press, good or end.
func tone(kind: String) -> void:
	_play("ui_" + kind, 1.0)


## A knock of `force` newtons since the last frame.
func hit(force: float) -> void:
	_impact = maxf(_impact, force)


## What is around the car, each 0 to 1.
func surround(forest: float, settlement: float) -> void:
	_forest = forest
	_settlement = settlement


## How loud each engine layer is at a speed: the two nearest share it. All fire at the same moments, so they add up.
static func layer_gains(rpm: float, rpms: Array) -> PackedFloat32Array:
	var out := PackedFloat32Array()
	out.resize(rpms.size())
	var i := 0
	while i < rpms.size() - 2 and rpm > rpms[i + 1]:
		i += 1
	out[i + 1] = clampf((rpm - rpms[i]) / (rpms[i + 1] - rpms[i]), 0.0, 1.0)
	out[i] = 1.0 - out[i + 1]
	return out


func _process(dt: float) -> void:
	var still := get_tree().paused
	var volume: Dictionary = _cfg.volume
	_level("Master", dt, 0.0 if _own.muted else _own.volume)
	_level("Vehicle", dt, 0.0 if still else volume.vehicle * _own.vehicle_volume)
	_level("Environment", dt, 0.0 if still else volume.environment * _own.environment_volume)
	_level("UI", dt, _own.ui_volume)
	if still:
		return
	_play_engine(dt)
	_play_tires(dt)
	_play_surroundings(dt)
	_quiet_for += dt
	var t: Dictionary = _cfg.impact
	if _impact >= t.min_force_n and _quiet_for > 0.12:
		_quiet_for = 0.0
		var hard := clampf(_impact / t.full_force_n, 0.15, 1.0)
		_play("impact", t.gain * hard, 0.8 + 0.4 * hard)
	_impact = 0.0


func _play_engine(dt: float) -> void:
	var e: Dictionary = _cfg.engine
	var t: Dictionary = _cfg.turbo
	var rpm := _car.drivetrain.rpm
	var throttle := 0.0 if _car.transmission.shifting else clampf(_car.transmission.throttle, 0.0, 1.0)
	var levels := layer_gains(rpm, e.layer_rpm)
	for i in levels.size():
		_layers.set_sync_stream_volume(i * 2, linear_to_db(maxf(0.0001, levels[i] * throttle)))
		_layers.set_sync_stream_volume(i * 2 + 1, linear_to_db(maxf(0.0001, levels[i] * (1.0 - throttle))))
	_wander += _random.randf_range(-0.5, 0.5) * e.wander - _wander * 0.08 # no engine holds its speed exactly
	_engine.glide(dt, e.idle_gain + e.load_gain * throttle + e.rpm_gain * clampf(rpm / 7000.0, 0.0, 1.0), maxf(rpm, 300.0) * (1.0 + _wander) / LOOP_RPM, 0.015)
	_tone.cutoff_hz = lerpf(_tone.cutoff_hz, lerpf(e.closed_cutoff_hz, e.open_cutoff_hz, throttle) + rpm * e.cutoff_per_rpm, 1.0 - exp(-dt / 0.03))

	var boost := throttle * clampf((rpm - t.start_rpm) / (t.full_rpm - t.start_rpm), 0.0, 1.0)
	var lifted := _last_throttle > 0.5 and throttle < 0.25
	if lifted:
		if _spool > 0.4: # boost with nowhere to go chops back through the compressor
			_play("turbo_flutter", t.flutter_gain * _spool)
		if rpm > _cfg.overrun.min_rpm:
			_overrun = 0.7
		_spool *= 0.35
	_spool += (boost - _spool) * minf(1.0, dt / t.spool_s)
	var whine := lerpf(t.low_hz, t.high_hz, _spool)
	_whistle.glide(dt, t.whistle_gain * _spool ** 2, whine / WHISTLE_HZ)
	_rush.glide(dt, t.rush_gain * _spool ** 1.5, whine * 0.7 / RUSH_HZ)
	# Unburnt fuel popping in the exhaust for a moment after lifting off.
	_overrun = 0.0 if throttle > 0.3 else maxf(0.0, _overrun - dt)
	if _overrun > 0.0 and _random.randf() < _cfg.overrun.pops_per_s * dt:
		_play("exhaust_pop", _cfg.overrun.gain * _random.randf_range(0.4, 1.0), _random.randf_range(0.85, 1.15))
	if _car.transmission.gear != _last_gear:
		_play("gear_shift", _cfg.shift_gain)
	_last_throttle = 0.0 if lifted else _last_throttle + (throttle - _last_throttle) * minf(1.0, dt * 12.0)
	_last_gear = _car.transmission.gear


func _play_tires(dt: float) -> void:
	var k: Dictionary = _cfg.tires
	var strength := PackedFloat32Array([0.0, 0.0])
	var slide := PackedFloat32Array([0.0, 0.0])
	var loose := 0.0
	var wet := 0.0
	var rolling := minf(1.0, _car.speed / 25.0)
	for w in _car.wheels:
		if not w.grounded:
			continue
		var hard := Slide.strength(_car, w)
		if w.surface_name == "asphalt":
			var axle := 0 if w.front else 1
			strength[axle] = maxf(strength[axle], hard)
			slide[axle] = maxf(slide[axle], Slide.speed(_car, w))
		elif w.surface_name == "wet_asphalt":
			wet = maxf(wet, maxf(hard, rolling * 0.6))
		else:
			loose = maxf(loose, maxf(hard, rolling * 0.7))
	# A tire on the edge howls; one spinning or sliding fast drowns its howl in a tearing roar.
	for i in 2:
		var fast := clampf(slide[i] / k.full_slide_mps, 0.0, 1.0)
		var howls := clampf(slide[i] / k.howl_slide_mps, 0.0, 1.0) * (1.0 - 0.45 * fast)
		_tire_wander[i] += _random.randf_range(-0.5, 0.5) * k.wander - _tire_wander[i] * 0.02 # hides that the recording repeats
		_howls[i].glide(dt, k.squeal_gain * strength[i] * howls, (1.0 + _tire_wander[i]) * lerpf(k.low_rate, k.high_rate, fast) * (k.front_pitch if i == 0 else 1.0), 0.08)
		_scrubs[i].glide(dt, k.scrub_gain * strength[i] * (0.35 + 0.65 * fast), 0.75 + 0.5 * fast, 0.08)
	_loose.glide(dt, k.loose_gain * loose)
	_wet.glide(dt, k.wet_gain * wet)


func _play_surroundings(dt: float) -> void:
	var a: Dictionary = _cfg.ambience
	var air := clampf(_car.speed / _cfg.wind.full_speed_mps, 0.0, 1.0)
	_wind.glide(dt, _cfg.wind.gain * pow(air, 1.6), 1.0, 0.1)
	_air.cutoff_hz = 250.0 + 1300.0 * air
	var trees := 0.25 + 0.75 * _forest
	_leaves.glide(dt, a.leaves_gain * trees, 1.0, 0.8)
	_hum.glide(dt, a.hum_gain * _settlement, 1.0, 0.8)
	if _random.randf() < a.birds_per_s * trees * dt:
		_play("bird_%d" % _random.randi_range(1, 6), a.bird_gain * _random.randf_range(0.4, 1.0), _random.randf_range(0.9, 1.1))
	if _settlement > 0.2 and _random.randf() < a.taps_per_s * dt:
		_play("hammer_tap", a.tap_gain * _settlement)


func _play(name: String, level: float, speed := 1.0) -> void:
	_once[name].volume_db = linear_to_db(level)
	_once[name].pitch_scale = speed
	_once[name].play()


func _loop(name: String, bus: String, from := 0.0) -> Loop:
	return Loop.new(self, load(SOUND % name), bus, from)


func _shot(name: String, bus: String) -> AudioStreamPlayer:
	var p := AudioStreamPlayer.new()
	p.stream = load(SOUND % name)
	p.bus = bus
	p.max_polyphony = 4
	add_child(p)
	return p


func _echo() -> AudioEffectReverb:
	var r := AudioEffectReverb.new()
	r.room_size = 0.35
	r.damping = 0.7
	r.wet = 0.35 * _cfg.engine.echo
	r.dry = 1.0
	r.hipass = 0.2
	return r


static func _bus(name: String, to: String, effects: Array[AudioEffect] = []) -> void:
	var i := AudioServer.get_bus_index(name)
	if i < 0:
		i = AudioServer.bus_count
		AudioServer.add_bus()
		AudioServer.set_bus_name(i, name)
	AudioServer.set_bus_send(i, to)
	while AudioServer.get_bus_effect_count(i) > 0:
		AudioServer.remove_bus_effect(i, 0)
	for effect in effects:
		AudioServer.add_bus_effect(i, effect)


static func _level(bus: String, dt: float, to: float) -> void:
	var i := AudioServer.get_bus_index(bus)
	var now := db_to_linear(AudioServer.get_bus_volume_db(i))
	AudioServer.set_bus_volume_db(i, linear_to_db(maxf(0.0001, now + (to - now) * (1.0 - exp(-dt / 0.04)))))
