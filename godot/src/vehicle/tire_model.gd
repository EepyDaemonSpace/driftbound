class_name TireModel
extends RefCounted
## Combined-slip tire (GDD 6.5). Both slips are divided by their peak values and joined into one number, and one
## curve gives the total force, so throttle and cornering share a single grip limit.

## Results of the last evaluate(). Force per m/s of longitudinal slip velocity, N/(m/s).
var long_stiffness := 0.0
## Lateral force, N, positive to the wheel's left.
var lateral := 0.0
## Combined slip; 1 is peak grip, above 1 is sliding.
var slip := 0.0
## The most force this tire can make now, N.
var limit := 0.0

var _friction: float
var _load_sensitivity: float
var _min_slip_speed: float
var _peak_ratio: float
var _shape: float
var _stiffness: float
var _peak_tan: float
var _reference_load: float


func _init(t: Dictionary, reference_load: float) -> void:
	_friction = t.friction
	_load_sensitivity = t.load_sensitivity
	_min_slip_speed = t.min_slip_speed_mps
	_peak_ratio = t.peak_slip_ratio
	_shape = t.curve_shape
	_stiffness = tan(PI / (2.0 * _shape)) # puts the curve's peak at slip 1
	_peak_tan = tan(deg_to_rad(t.peak_slip_angle_deg))
	_reference_load = reference_load


## Normalized force at a combined slip: 0 at rest, 1 at the peak, then a slow fall.
func curve(combined: float) -> float:
	return sin(_shape * atan(_stiffness * combined))


## Friction coefficient at a load: a heavily loaded tire grips a little less per newton.
func friction(load_n: float, grip_scale: float, surface_friction: float) -> float:
	var excess := load_n / _reference_load - 1.0
	return _friction * grip_scale * surface_friction * maxf(0.5, 1.0 - _load_sensitivity * excess)


## `vx`, `vy`: contact patch velocity in the wheel's own axes; `roll_speed`: spin times radius.
func evaluate(vx: float, vy: float, roll_speed: float, load_n: float, mu: float, slip_scale: float) -> void:
	var ref := maxf(absf(vx), _min_slip_speed) * slip_scale
	var sx := (roll_speed - vx) / (ref * _peak_ratio)
	var sy := vy / (ref * _peak_tan)
	slip = sqrt(sx * sx + sy * sy)
	limit = mu * load_n
	var gain := limit * curve(slip) / slip if slip > 1e-4 else limit * _shape * _stiffness
	long_stiffness = gain / (ref * _peak_ratio)
	lateral = -gain * sy
