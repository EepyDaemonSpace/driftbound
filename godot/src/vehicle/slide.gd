class_name Slide
extends RefCounted
## How hard a tire slides. Smoke, skid marks and squeal all follow this, so they start and stop together.

static var _cfg: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://data/effects.json")).slide


## Speed of a tire's contact patch across the ground, m/s: 0 when it rolls freely.
static func speed(car: Car, w: Wheel) -> float:
	if not w.grounded:
		return 0.0
	var v := car.linear_velocity
	return Vector2(w.spin * car.def.wheel_radius_m - v.dot(w.forward), v.dot(w.left) + car.yaw_rate * w.arm_x).length()


## 0 to 1.
static func strength(car: Car, w: Wheel) -> float:
	return (clampf((w.slip - _cfg.start_slip) / (_cfg.full_slip - _cfg.start_slip), 0.0, 1.0)
			* clampf(speed(car, w) / _cfg.full_speed_mps, 0.0, 1.0))
