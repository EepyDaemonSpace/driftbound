class_name DriftScoring
extends RefCounted
## Score and combo (GDD 7.4, 7.5): rate = base * speed * angle * smoothness * surface * zone, added up over time.
## A combo stays open for a grace period, then banks. A spin or a hard hit loses it.

enum Result { NONE, BANKED, LOST }

## Points already safe.
var banked := 0.0
## Points in the open combo, before the multiplier.
var pending := 0.0
var multiplier := 1.0
## Seconds left to link the next drift, 0 to grace_s.
var grace := 0.0
var best := 0.0
## How the last combo ended.
var last_result := Result.NONE
## What the last banked combo was worth.
var last_total := 0.0
## Drifts linked in the open combo, the first included.
var links := 0
## Seconds the drift under way has lasted.
var held := 0.0
var drifting := false

var _c: Dictionary
var _side := 0.0
var _last_angle := 0.0
var _linked := false


## `config`: the `scoring` part of gameplay_drift.json.
func _init(config: Dictionary) -> void:
	_c = config


func reset() -> void:
	banked = 0.0
	best = 0.0
	last_result = Result.NONE
	_close()


## Points a second for a state of motion. `angle_rate` is in radians a second.
func rate(speed: float, angle: float, angle_rate: float, factor: float) -> float:
	var deg := absf(rad_to_deg(angle))
	var for_speed := lerpf(_c.speed_floor, 1.0, _ramp(speed, _c.speed_low_mps, _c.speed_high_mps))
	var for_angle := lerpf(_c.angle_floor, 1.0, minf(_ramp(deg, _c.angle_low_deg, _c.angle_ideal_low_deg), 1.0 - _ramp(deg, _c.angle_ideal_high_deg, _c.angle_high_deg)))
	var smoothness := lerpf(1.0, _c.smooth_floor, _ramp(absf(rad_to_deg(angle_rate)), 0.0, _c.smooth_rate_degps))
	return _c.base_rate * for_speed * for_angle * smoothness * factor


func update(dt: float, state: DriftDetector.State, s: DriftSample, factor: float) -> void:
	var angle_rate := (s.angle - _last_angle) / dt
	_last_angle = s.angle
	drifting = state == DriftDetector.State.DRIFT
	held = held + dt if drifting else 0.0
	if state == DriftDetector.State.SPIN or state == DriftDetector.State.IMPACT:
		if pending > 0.0:
			last_result = Result.LOST
		_close()
		return
	if drifting:
		var side := signf(s.angle)
		# A link is a change of side or a fresh drift inside the grace period.
		if pending > 0.0 and (_linked or side != _side):
			links += 1
			multiplier = minf(_c.max_multiplier, multiplier + _c.link_bonus)
		links = maxi(links, 1)
		_side = side
		_linked = false
		grace = _c.grace_s
		pending += rate(s.speed, s.angle, angle_rate, factor) * dt
		return
	if pending == 0.0:
		return
	_linked = true
	grace -= dt
	if grace <= 0.0:
		settle()


## Banks the open combo now, as at the end of a drift zone.
func settle() -> void:
	if pending == 0.0:
		return
	last_total = pending * multiplier
	banked += last_total
	best = maxf(best, last_total)
	last_result = Result.BANKED
	_close()


func _close() -> void:
	pending = 0.0
	multiplier = 1.0
	grace = 0.0
	_side = 0.0
	links = 0
	_linked = false


static func _ramp(x: float, from: float, to: float) -> float:
	return clampf((x - from) / (to - from), 0.0, 1.0)
