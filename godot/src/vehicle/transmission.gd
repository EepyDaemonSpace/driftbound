class_name Transmission
extends RefCounted
## Gearbox with manual and automatic shifting (GDD 6.6). Gear -1 is reverse, 0 neutral.

## Demand from which the automatic counts the pedal as floored.
const FLOORED := 0.8
const RPM_TO_RADS := Drivetrain.RPM_TO_RADS

var gear := 1
var automatic := true
## Pedals after the automatic's reverse logic.
var throttle := 0.0
var brake := 0.0
var shifting: bool:
	get: return _shift_timer > 0.0
## Overall ratio, engine turns per wheel turn; 0 while shifting or in neutral.
var ratio: float:
	get: return 0.0 if shifting else _ratio_of(gear)
## Ratio the automatic is changing to, for matching revs during the shift; 0 when there is nothing to match.
var match_ratio: float:
	get: return _ratio_of(gear) if automatic and shifting and gear > 0 else 0.0

var _t: Dictionary
var _gears: Array
var _final_drive: float
var _reverse_ratio: float
var _wheel_radius: float
var _redline_rpm: float
var _shift_timer := 0.0
## How hard the driver has been pushing lately, 0 to 1. Smoothed, as keys give only all or nothing.
var _demand := 1.0


func _init(d: Dictionary) -> void:
	_t = d.transmission
	_gears = _t.gear_ratios
	_final_drive = _t.final_drive
	_reverse_ratio = _t.reverse_ratio
	_wheel_radius = d.wheel_radius_m
	_redline_rpm = d.engine.redline_rpm


func reset() -> void:
	gear = 1
	throttle = 0.0
	brake = 0.0
	_shift_timer = 0.0
	_demand = 1.0


func update(dt: float, input: DriverInput, forward_speed: float, engine_rpm: float, drift_angle: float) -> void:
	_shift_timer = maxf(0.0, _shift_timer - dt)
	throttle = input.throttle
	brake = input.brake
	if not automatic:
		if input.shift_up and gear < _gears.size():
			_shift(gear + 1)
		# Reverse only near a standstill, so a missed downshift cannot lock the axle.
		elif input.shift_down and (gear > 0 or (gear == 0 and forward_speed < 2.0)):
			_shift(gear - 1)
		return
	if gear == 0:
		gear = 1
	if gear > 0 and input.brake > 0.05 and input.throttle < 0.05 and forward_speed < 0.8:
		_shift(-1)
	elif gear < 0 and input.throttle > 0.05 and forward_speed > -0.8:
		_shift(1)
	if gear < 0:
		throttle = input.brake
		brake = input.throttle
		return
	# Braking hard calls for low gears too, ready for the corner.
	var push := maxf(input.throttle, input.brake)
	var settle: float = _t.auto_demand_rise_s if push > _demand else _t.auto_demand_fall_s
	_demand += (push - _demand) * minf(1.0, dt / settle)
	if shifting:
		return
	# Mid-drift the wheels spin faster than the road; hold the gear unless the road speed itself needs another.
	# First is too short to drift in, so a slide on its limiter takes second.
	var sliding: bool = absf(drift_angle) > deg_to_rad(_t.auto_hold_drift_angle_deg)
	var cornering: bool = absf(input.steer) > _t.auto_corner_steer
	# Light taps at a cruise barely move the shift points, full gas moves them all the way.
	var eager := _demand * _demand
	var highest: float = _t.auto_upshift_rpm if sliding or cornering else lerpf(_t.auto_gentle_upshift_rpm, _t.auto_upshift_rpm, eager)
	var road := _road_rpm(gear, forward_speed)
	# Off the gas it keeps the gear for the corner.
	var ready := (gear == 1 or road > _redline_rpm) if sliding else (input.throttle > 0.05 and road > 0.8 * highest)
	var lowest: float = _t.auto_downshift_sliding_rpm if sliding else lerpf(_t.auto_gentle_downshift_rpm, _t.auto_downshift_rpm, eager)
	var kickdown: bool = (not sliding and gear > 2 and input.throttle > FLOORED and (cornering or _demand > FLOORED)
			and _road_rpm(gear - 1, forward_speed) < _t.auto_kickdown_rpm)
	if gear < _gears.size() and engine_rpm > highest and ready:
		_shift(gear + 1)
	elif gear > 1 and (road < lowest or kickdown):
		_shift(gear - 1)


func _road_rpm(of_gear: int, forward_speed: float) -> float:
	return maxf(0.0, forward_speed) / _wheel_radius * _ratio_of(of_gear) / RPM_TO_RADS


func _ratio_of(of_gear: int) -> float:
	if of_gear == 0:
		return 0.0
	return (-_reverse_ratio if of_gear < 0 else float(_gears[of_gear - 1])) * _final_drive


func _shift(to: int) -> void:
	gear = to
	_shift_timer = _t.shift_time_s
