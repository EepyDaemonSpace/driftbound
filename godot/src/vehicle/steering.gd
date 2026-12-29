class_name Steering
extends RefCounted
## Speed-sensitive, rate-limited steering (GDD 6.8). In a slide the limit opens on the countersteer side, so the
## driver can reach the angle needed; with no input the wheels still point straight.

## Front wheel angle, radians, positive left.
var angle := 0.0
## Stability assist: adds most of the countersteer angle to the input.
var assist := false

var _max: float
var _high_deg: float
var _max_deg: float
var _half: float
var _rate: float
var _strength: float
var _min_speed: float


func _init(s: Dictionary) -> void:
	_max_deg = s.max_angle_deg
	_max = deg_to_rad(_max_deg)
	_high_deg = s.high_speed_angle_deg
	_half = s.half_speed_mps
	_rate = deg_to_rad(s.rate_degps)
	_strength = s.assist_strength
	_min_speed = s.assist_min_speed_mps


## Steering limit when the car is not sliding, radians.
func limit(speed: float) -> float:
	var share := speed / _half
	return deg_to_rad(_high_deg + (_max_deg - _high_deg) / (1.0 + share * share))


## `front_slide`: angle of the front axle's travel from the car's nose, radians, positive left.
func update(dt: float, input: float, speed: float, front_slide: float) -> void:
	var usual := limit(speed)
	var to_left := minf(_max, usual + maxf(0.0, front_slide))
	var to_right := minf(_max, usual + maxf(0.0, -front_slide))
	var target := -input * (to_left if input < 0.0 else to_right)
	if assist and speed > _min_speed:
		target += front_slide * _strength
	angle = move_toward(angle, clampf(target, -_max, _max), _rate * dt)


func reset() -> void:
	angle = 0.0
