class_name Drivetrain
extends RefCounted
## Engine, clutch and limited-slip differential for the rear axle (GDD 6.6, 6.7). The clutch and the differential
## are friction couplings: each finds the torque that would match its two sides' speeds this substep, then limits
## it to what its plates can hold. That stays stable at any gear.

const RPM_TO_RADS := PI / 30.0

var engine_speed: float
var clutch_torque := 0.0
var clutch_locked := false
## Left and right rear wheel speeds, rad/s; the car writes and reads these each substep.
var left := 0.0
var right := 0.0
var rpm: float:
	get: return engine_speed / RPM_TO_RADS

var _wheel_inertia: float
var _idle: float
var _redline_rpm: float
var _inertia: float
var _friction: float
var _friction_rate: float
var _shut_rate: float
var _shut_below: float
var _curve_rpm := PackedFloat64Array()
var _curve_nm := PackedFloat64Array()
var _clutch_max: float
var _bite_start: float
var _bite_full: float
var _diff_type: String
var _accel_lock: float
var _decel_lock: float
var _preload: float


func _init(d: Dictionary) -> void:
	_wheel_inertia = d.wheel_inertia_kgm2
	var e: Dictionary = d.engine
	_idle = e.idle_rpm * RPM_TO_RADS
	_redline_rpm = e.redline_rpm
	_inertia = e.inertia_kgm2
	_friction = e.friction_nm
	_friction_rate = e.friction_nm_per_rads
	_shut_rate = e.closed_throttle_nm_per_rads
	_shut_below = e.closed_throttle
	for point: Dictionary in e.torque_curve:
		_curve_rpm.append(point.rpm)
		_curve_nm.append(point.torque_nm)
	_clutch_max = d.clutch.max_torque_nm
	_bite_start = d.clutch.bite_start_rpm
	_bite_full = d.clutch.bite_full_rpm
	_diff_type = d.differential.type
	_accel_lock = d.differential.accel_lock
	_decel_lock = d.differential.decel_lock
	_preload = d.differential.preload_nm
	engine_speed = _idle


func reset() -> void:
	engine_speed = _idle
	left = 0.0
	right = 0.0
	clutch_torque = 0.0
	clutch_locked = false


## Engine torque at full throttle, linear between the curve's points.
func torque_at(at_rpm: float) -> float:
	if at_rpm <= _curve_rpm[0]:
		return _curve_nm[0]
	for i in range(1, _curve_rpm.size()):
		if at_rpm <= _curve_rpm[i]:
			return remap(at_rpm, _curve_rpm[i - 1], _curve_rpm[i], _curve_nm[i - 1], _curve_nm[i])
	return _curve_nm[-1]


## Engine inertia felt at each rear wheel while the clutch holds.
func reflected_inertia(ratio: float) -> float:
	return _inertia * ratio * ratio / 2.0 if clutch_locked else 0.0


## Brings the engine to the speed the next gear needs, so an automatic shift does not jolt the rear axle.
func match_revs(dt: float, ratio: float, left_spin: float, right_spin: float) -> void:
	var target := clampf(ratio * (left_spin + right_spin) / 2.0, _idle, _redline_rpm * RPM_TO_RADS)
	engine_speed += (target - engine_speed) * minf(1.0, 25.0 * dt)


## One substep. `ratio` is gear times final drive (negative in reverse, 0 in neutral); `clutch` 1 is closed.
func step(dt: float, throttle: float, ratio: float, clutch: float) -> void:
	var power := throttle * torque_at(rpm) if rpm < _redline_rpm else 0.0
	var drag := _friction + _friction_rate * engine_speed
	var shut := _shut_rate * engine_speed * maxf(0.0, 1.0 - throttle / _shut_below)
	engine_speed += (power - drag * (1.0 - throttle) - shut) * dt / _inertia
	if engine_speed < _idle:
		engine_speed += (_idle - engine_speed) * minf(1.0, 12.0 * dt)

	clutch_torque = 0.0
	clutch_locked = false
	if ratio != 0.0:
		var bite := clampf((rpm - _bite_start) / (_bite_full - _bite_start), 0.0, 1.0)
		var capacity := _clutch_max * clutch * bite
		var slip := engine_speed - ratio * (left + right) / 2.0
		var matching := slip / (dt * (1.0 / _inertia + ratio * ratio / (2.0 * _wheel_inertia)))
		clutch_torque = clampf(matching, -capacity, capacity)
		clutch_locked = capacity > 0.0 and absf(matching) <= capacity
		engine_speed -= clutch_torque * dt / _inertia
		var each := clutch_torque * ratio / 2.0 * dt / _wheel_inertia
		left += each
		right += each

	if _diff_type != "open":
		var lock := _accel_lock if clutch_torque >= 0.0 else _decel_lock
		var capacity := INF if _diff_type == "locked" else _preload + lock * absf(clutch_torque * ratio)
		var matching := (left - right) * _wheel_inertia / (2.0 * dt)
		var moved := clampf(matching, -capacity, capacity) * dt / _wheel_inertia
		left -= moved
		right += moved
	engine_speed = maxf(0.0, engine_speed)
