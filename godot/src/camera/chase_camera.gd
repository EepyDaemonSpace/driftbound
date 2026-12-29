class_name ChaseCamera
extends Camera3D
## The driving views (GDD 8.4): two that lean toward the direction of travel, so a drift shows the car's side, and
## three fixed to the car. In the garage it swings slowly about the car instead, until the player turns it.

const VIEWS := ["chase", "close", "cockpit", "hood", "bumper"]
const SHOW_FOV := 50.0

var car: Car
var course: Course
## The player's settings: camera, fov, camera_distance, camera_height, camera_speed and shake.
var own: Dictionary
## True while the car stands on show in the garage.
var showcase := false:
	set(on):
		showcase = on
		_turned = false

var _cfg: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://data/driving_settings.json")).camera
var _yaw := 0.0
var _slope := 0.0
var _jolt := 0.0
## How much of the way back to its place the walls leave free, 0 to 1.
var _near := 1.0
var _clock := 0.0
## Where the view on show stands, radians from the front of the car, and whether the player has put it there.
var _around := 0.0
var _turned := false
var _ray := PhysicsRayQueryParameters3D.new()


func _init(its_car: Car, its_course: Course, settings: Dictionary) -> void:
	car = its_car
	course = its_course
	own = settings
	far = 3000.0
	physics_interpolation_mode = Node.PHYSICS_INTERPOLATION_MODE_OFF # it follows the smoothed car every frame
	_ray.collision_mask = MapBuilder.LAYER_WALL


## The view after the present one, for the camera key.
func next_view() -> String:
	return VIEWS[(VIEWS.find(own.camera) + 1) % VIEWS.size()]


## Jumps behind the car, after it was put somewhere else.
func snap() -> void:
	_yaw = car.global_basis.get_euler().y
	_slope = _rise(car.global_position, _cfg.distance_m)
	_near = 1.0
	_jolt = 0.0
	fov = own.fov
	keep_aspect = KEEP_HEIGHT


## Turns the car on show, which then stops swinging by itself: `stick` is -1 to 1 over `dt` seconds, `drag` is in pixels.
func turn(stick: float, dt: float, drag := 0.0) -> void:
	if showcase:
		_turned = true
		_around = wrapf(_around - deg_to_rad(stick * _cfg.showcase.stick_deg_per_s * dt + drag * _cfg.showcase.drag_deg_per_px), -PI, PI)


## Shakes the view after a knock of `force` newtons.
func knock(force: float) -> void:
	_jolt = maxf(_jolt, minf(1.0, force / _cfg.shake_full_n))


func _process(dt: float) -> void:
	var at := car.get_global_transform_interpolated()
	_clock += dt
	_jolt *= exp(-_cfg.shake_fade * dt)
	if showcase:
		_swing(at)
		return
	var view: Dictionary = _cfg.get(own.camera, {})
	if view.has("up_m"):
		var place := Transform3D(Basis(Vector3.RIGHT, -deg_to_rad(view.get("down_deg", 0.0))), Vector3(view.get("right_m", 0.0), view.up_m, -view.ahead_m))
		global_transform = at * place
	else:
		_follow(dt, at, view)
	var shake: float = _jolt * own.shake * _cfg.shake_m
	if shake > 0.001:
		translate_object_local(Vector3(sin(_clock * 61.0), sin(_clock * 47.0 + 1.0), 0.0) * shake)
	var wide: float = own.fov + minf(_cfg.fov_gain_max_deg, car.speed * _cfg.fov_speed_gain)
	fov = lerpf(fov, wide, 1.0 - exp(-3.0 * dt))


func _follow(dt: float, at: Transform3D, view: Dictionary) -> void:
	var distance: float = _cfg.distance_m * view.get("distance", 1.0) * own.camera_distance
	var height: float = _cfg.height_m * view.get("height", 1.0) * own.camera_height
	var turn := 1.0 - exp(-_cfg.yaw_response * own.camera_speed * dt)
	# Beyond a right angle the car is spinning or reversing; following its travel would swing the view around.
	var angle := absf(rad_to_deg(car.drift_angle))
	var follow: float = (_cfg.velocity_blend * clampf(remap(car.speed, 1.0, _cfg.blend_speed_mps, 0.0, 1.0), 0.0, 1.0)
			* (1.0 - clampf(remap(angle, 80.0, 120.0, 0.0, 1.0), 0.0, 1.0)))
	var heading := atan2(at.basis.z.x, at.basis.z.z)
	_yaw += angle_difference(_yaw, heading - car.drift_angle * follow) * turn
	_slope += (_rise(at.origin, distance) - _slope) * turn
	var ahead := Vector3(-sin(_yaw), 0.0, -cos(_yaw))
	var place := at.origin - ahead * distance
	place.y = maxf(place.y + height - _slope * distance, course.height(place.x, place.z) + _cfg.min_clearance_m)
	var look: Vector3 = at.origin + Vector3.UP * _cfg.look_height_m
	_ray.from = look
	_ray.to = place
	var hit := get_world_3d().direct_space_state.intersect_ray(_ray)
	var room: float = look.distance_to(hit.position) / look.distance_to(place) * _cfg.wall_gap if hit else 1.0
	_near = room if room < _near else lerpf(_near, room, 1.0 - exp(-4.0 * dt)) # in at once, out gently
	look_at_from_position(look.lerp(place, _near), look + (ahead + Vector3.UP * _slope) * _cfg.look_ahead_m)


## How steeply the ground climbs along the view.
func _rise(at: Vector3, distance: float) -> float:
	var way := Vector2(-sin(_yaw), -cos(_yaw)) * distance
	return (course.height(at.x + way.x, at.z + way.y) - course.height(at.x - way.x, at.z - way.y)) / (2.0 * distance)


## Swings slowly about the front of a car on show, which stands to the right of the menu.
func _swing(at: Transform3D) -> void:
	var s: Dictionary = _cfg.showcase
	if not _turned:
		_around = deg_to_rad(s.swing_deg) * sin(_clock / s.period_s * TAU + 0.7)
	var around := atan2(at.basis.z.x, at.basis.z.z) + PI + _around
	var back := Vector3(sin(around), 0.0, cos(around))
	var aside := Vector3(-back.z, 0.0, back.x)
	look_at_from_position(at.origin + back * s.distance_m + Vector3.UP * (s.height_m - 0.46), at.origin + aside * s.aside_m + Vector3.UP * s.look_up_m)
	# A screen narrower than 16:9 keeps the width in view, or the menu would cover the car.
	var room := get_viewport().get_visible_rect().size
	var narrow := room.x * 9.0 < room.y * 16.0
	keep_aspect = KEEP_WIDTH if narrow else KEEP_HEIGHT
	fov = rad_to_deg(2.0 * atan(tan(deg_to_rad(SHOW_FOV) / 2.0) * 16.0 / 9.0)) if narrow else SHOW_FOV
