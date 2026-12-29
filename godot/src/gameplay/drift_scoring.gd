class_name DriftScoring
extends RefCounted
## Score and combo (GDD 7.4, 7.5; version 2, 5.1 to 5.3): rate = base * speed * angle * smoothness * surface * zone *
## edge, added up over time. A combo stays open for a grace period, then banks. A spin or a hard hit loses it, a light
## knock lowers its multiplier.

## Goes up when points stop being comparable; older bests are then put aside (Saves.retire).
const RULES := 2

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
## Whether a corner earned the last link.
var corner := false
## Seconds the drift under way has lasted.
var held := 0.0
var drifting := false
## True while the road's edge pays its bonus.
var on_edge := false
## Light knocks during combos, since the start.
var knocks := 0
## Where the banked points came from since the start, for a run to take the difference: `angle`, `speed`, `edge` and
## `links` less `knocks` is what was banked. `lost` is what dropped combos would have paid.
var parts := { angle = 0.0, speed = 0.0, edge = 0.0, links = 0.0, knocks = 0.0, lost = 0.0 }

var _c: Dictionary
var _side := 0.0
var _last_angle := 0.0
var _linked := false
## The road's turning at the last link that a corner earned, or where the combo began.
var _bend := 0.0
## What links without a corner have added to this combo.
var _small := 0.0
## Seconds until the next light knock counts.
var _knock_wait := 0.0
## What angle and speed have earned of the open combo.
var _by_angle := 0.0
var _by_speed := 0.0
## The multiplier as it would be without knocks.
var _unhurt := 1.0


## `config`: the `scoring` part of gameplay_drift.json.
func _init(config: Dictionary) -> void:
	_c = config


func reset() -> void:
	banked = 0.0
	best = 0.0
	last_result = Result.NONE
	_drop()


## Points a second for a state of motion. `angle_rate` is in radians a second.
func rate(speed: float, angle: float, angle_rate: float, factor: float) -> float:
	var smoothness := lerpf(1.0, _c.smooth_floor, _ramp(absf(rad_to_deg(angle_rate)), 0.0, _c.smooth_rate_degps))
	return _c.base_rate * _for_speed(speed) * _for_angle(angle) * smoothness * factor


func _for_speed(speed: float) -> float:
	return lerpf(_c.speed_floor, 1.0, _ramp(speed, _c.speed_low_mps, _c.speed_high_mps))


func _for_angle(angle: float) -> float:
	var deg := absf(rad_to_deg(angle))
	return lerpf(_c.angle_floor, 1.0, minf(_ramp(deg, _c.angle_low_deg, _c.angle_ideal_low_deg), 1.0 - _ramp(deg, _c.angle_ideal_high_deg, _c.angle_high_deg)))


func update(dt: float, state: DriftDetector.State, s: DriftSample, factor: float) -> void:
	var angle_rate := (s.angle - _last_angle) / dt
	_last_angle = s.angle
	drifting = state == DriftDetector.State.DRIFT
	held = held + dt if drifting else 0.0
	on_edge = drifting and s.edge
	_knock_wait = maxf(0.0, _knock_wait - dt)
	if state == DriftDetector.State.SPIN or state == DriftDetector.State.IMPACT:
		if pending > 0.0:
			last_result = Result.LOST
		_drop()
		return
	if pending > 0.0 and s.impact > _c.knock_force_n and _knock_wait == 0.0:
		_knock_wait = _c.knock_pause_s
		knocks += 1
		multiplier = maxf(1.0, multiplier - _c.knock_cost)
	if drifting:
		var side := signf(s.angle)
		# A link is a change of side or a fresh drift inside the grace period.
		if pending > 0.0 and (_linked or side != _side):
			links += 1
			var more := _link(s.bend)
			multiplier = minf(_c.max_multiplier, multiplier + more)
			_unhurt = minf(_c.max_multiplier, _unhurt + more)
		if pending == 0.0:
			_bend = s.bend
		links = maxi(links, 1)
		_side = side
		_linked = false
		grace = _c.grace_s
		var earned := rate(s.speed, s.angle, angle_rate, factor) * dt
		# Angle and speed multiply each other; each gets its share by how good it was.
		var by_angle := _for_angle(s.angle)
		by_angle /= by_angle + _for_speed(s.speed)
		_by_angle += earned * by_angle
		_by_speed += earned * (1.0 - by_angle)
		pending += earned * (_c.edge_bonus if on_edge else 1.0)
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
	parts.angle += _by_angle
	parts.speed += _by_speed
	parts.edge += pending - _by_angle - _by_speed
	parts.links += pending * (_unhurt - 1.0)
	parts.knocks += pending * (_unhurt - multiplier)
	_close()


## Ends the open combo without its points.
func _drop() -> void:
	parts.lost += pending * multiplier
	_close()


## What a link adds: more after a corner, and little, up to a limit, for wiggling on a straight or in the open.
func _link(bend: float) -> float:
	corner = absf(rad_to_deg(bend - _bend)) >= _c.corner_turn_deg
	if corner:
		_bend = bend
		return _c.corner_link
	var more := minf(_c.other_link, _c.other_links_max - _small)
	_small += more
	return more


func _close() -> void:
	pending = 0.0
	multiplier = 1.0
	grace = 0.0
	_side = 0.0
	links = 0
	_linked = false
	_small = 0.0
	_by_angle = 0.0
	_by_speed = 0.0
	_unhurt = 1.0


static func _ramp(x: float, from: float, to: float) -> float:
	return clampf((x - from) / (to - from), 0.0, 1.0)
