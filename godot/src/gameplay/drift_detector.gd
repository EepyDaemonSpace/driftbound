class_name DriftDetector
extends RefCounted
## Drift state from the car's motion (GDD 7.1):
##   GRIP  -> DRIFT   past the enter angle, speed and rear slip for enter_hold_s
##   DRIFT -> GRIP    under the exit angle or exit speed for exit_hold_s
##   any   -> SPIN    past the spin angle while moving; back to GRIP under the exit angle or exit speed
##   any   -> IMPACT  on a hard hit; back to GRIP after impact_lockout_s

enum State { GRIP, DRIFT, SPIN, IMPACT }

var state := State.GRIP

var _c: Dictionary
var _timer := 0.0


## `config`: the `detection` part of gameplay_drift.json.
func _init(config: Dictionary) -> void:
	_c = config


func reset() -> void:
	_enter(State.GRIP)


func update(dt: float, s: DriftSample) -> State:
	var angle := absf(rad_to_deg(s.angle))
	if s.impact > _c.impact_force_n:
		return _enter(State.IMPACT)
	if state == State.IMPACT:
		return _hold(dt, true, _c.impact_lockout_s, State.GRIP)
	if angle > _c.spin_angle_deg and s.speed > _c.exit_speed_mps:
		return _enter(State.SPIN)
	var ended: bool = angle < _c.exit_angle_deg or s.speed < _c.exit_speed_mps
	if state == State.SPIN:
		return _enter(State.GRIP) if ended else State.SPIN
	if state == State.DRIFT:
		return _hold(dt, ended, _c.exit_hold_s, State.GRIP)
	var starts: bool = angle > _c.enter_angle_deg and s.speed > _c.min_speed_mps and s.rear_slip > _c.enter_rear_slip
	return _hold(dt, starts, _c.enter_hold_s, State.DRIFT)


func _enter(next: State) -> State:
	state = next
	_timer = 0.0
	return state


func _hold(dt: float, condition: bool, seconds: float, next: State) -> State:
	_timer = _timer + dt if condition else 0.0
	return _enter(next) if _timer >= seconds - 1e-9 else state
