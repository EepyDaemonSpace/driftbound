class_name Car
extends RigidBody3D
## The raycast-wheel car (GDD 6, ADR-0001). Jolt owns the chassis; this class turns wheel contacts and driver input
## into impulses once per physics step. Tires and drivetrain are too stiff for 60 Hz, so they run in substeps
## against a predicted planar motion of the chassis, and the body gets the average force.
## Its origin is the center of mass. Heading 0 faces -Z; angles are radians, positive left.

const TIRE_SUBSTEPS := 8
## Brake assist lets go past this share of the slip at peak grip.
const ABS_SLIP := 1.5
const LAYER_GROUND := 1
const LAYER_CAR := 2
const LAYER_PROP := 4
const DATA := "res://data/vehicle_coupe.json"
const SURFACES := "res://data/surface_types.json"

## What the driver holds now. Whoever drives the car writes it before each physics step.
var input := DriverInput.new()
## The car's data, as in vehicle_coupe.json.
var def: Dictionary
var steering: Steering
var transmission: Transmission
var drivetrain: Drivetrain
## Brake assist: eases the brake of a wheel that is about to lock.
var abs_assist := false
## FL, FR, RL, RR.
var wheels: Array[Wheel] = []
var forward := Vector3.FORWARD
var up := Vector3.UP
## Ground speed, m/s.
var speed := 0.0
var forward_speed := 0.0
var yaw_rate := 0.0
## Angle from travel direction to the nose, radians, positive when the nose points left (GDD 7.2).
var drift_angle := 0.0
## Suspension length with no load, from the static ride height.
var free_length_front := 0.0
var free_length_rear := 0.0
## What ground is where; without one it is all asphalt.
var course: Course
## Strongest force of anything against the body in the last step, N.
var impact := 0.0

var _tire: TireModel
var _surfaces: Dictionary
var _gravity: float = ProjectSettings.get_setting("physics/3d/default_gravity")
var _right := Vector3.RIGHT
var _ray := PhysicsRayQueryParameters3D.new()


func _init() -> void:
	def = JSON.parse_string(FileAccess.get_file_as_string(DATA))
	_surfaces = JSON.parse_string(FileAccess.get_file_as_string(SURFACES))
	mass = def.mass_kg
	center_of_mass_mode = CENTER_OF_MASS_MODE_CUSTOM
	center_of_mass = Vector3.ZERO
	inertia = Vector3(def.inertia_kgm2.pitch, def.inertia_kgm2.yaw, def.inertia_kgm2.roll)
	# Godot slows every body a little by default; our air drag and tires already do that.
	linear_damp_mode = DAMP_MODE_REPLACE
	linear_damp = 0.0
	angular_damp_mode = DAMP_MODE_REPLACE
	angular_damp = 0.0
	can_sleep = false
	continuous_cd = true
	collision_layer = LAYER_CAR
	collision_mask = LAYER_GROUND | LAYER_PROP
	contact_monitor = true
	max_contacts_reported = 16
	physics_material_override = PhysicsMaterial.new()
	physics_material_override.friction = 0.3
	physics_material_override.bounce = 0.1
	var half: Dictionary = def.chassis_half_extents_m
	var box := BoxShape3D.new()
	box.size = Vector3(half.x, half.y, half.z) * 2.0
	var hull := CollisionShape3D.new()
	hull.shape = box
	hull.position.y = half.y - 0.22
	add_child(hull)

	for is_front: bool in [true, false]:
		for side: float in [1.0, -1.0]:
			var w := Wheel.new()
			w.front = is_front
			w.arm_y = side
			w.surface = _surfaces.asphalt
			wheels.append(w)
	tune(def)
	_ray.collision_mask = LAYER_GROUND


## Puts other data on the car, as in vehicle_coupe.json: a tuning setup. Keeps the gearbox and assist choices.
func tune(new_def: Dictionary) -> void:
	var automatic := transmission.automatic if transmission else true
	var assist := steering.assist if steering else false
	def = new_def
	steering = Steering.new(def.steering)
	steering.assist = assist
	transmission = Transmission.new(def)
	transmission.automatic = automatic
	drivetrain = Drivetrain.new(def)
	_tire = TireModel.new(def.tires, mass * _gravity / 4.0)
	var s: Dictionary = def.suspension
	var front_share: float = def.front_weight_fraction
	var ride_length: float = s.hardpoint_height_m + def.com_height_m - def.wheel_radius_m
	free_length_front = ride_length + mass * _gravity * front_share / 2.0 / s.front.spring_rate_npm
	free_length_rear = ride_length + mass * _gravity * (1.0 - front_share) / 2.0 / s.rear.spring_rate_npm
	for w in wheels:
		w.arm_x = ((1.0 - front_share) if w.front else -front_share) * def.wheelbase_m
		w.arm_y = signf(w.arm_y) * (def.track_width_front_m if w.front else def.track_width_rear_m) / 2.0
		w.mount = Vector3(-w.arm_y, s.hardpoint_height_m, -w.arm_x)


func _integrate_forces(state: PhysicsDirectBodyState3D) -> void:
	var pushes: Dictionary[RID, float] = {}
	for i in state.get_contact_count():
		var other := state.get_contact_collider(i)
		pushes[other] = pushes.get(other, 0.0) + state.get_contact_impulse(i).length() / state.step
	impact = 0.0
	for push: float in pushes.values():
		impact = maxf(impact, push)


func _physics_process(dt: float) -> void:
	read_body()
	_apply_forces(dt)
	input.shift_up = false # so one press shifts one gear
	input.shift_down = false


## Puts the car down at rest on ground at `at` that faces `slope`, itself facing `heading`.
func reset(at: Vector3, heading: float, slope := Vector3.UP) -> void:
	global_transform = Transform3D(Basis(Quaternion(Vector3.UP, slope)) * Basis(Vector3.UP, heading), at + slope * float(def.com_height_m))
	linear_velocity = Vector3.ZERO
	angular_velocity = Vector3.ZERO
	steering.reset()
	transmission.reset()
	drivetrain.reset()
	for w in wheels:
		w.reset()
	read_body()
	reset_physics_interpolation()


## Refreshes the published motion state from the physics body.
func read_body() -> void:
	var b := global_transform.basis
	forward = -b.z
	_right = b.x
	up = b.y
	var v := linear_velocity
	forward_speed = v.dot(forward)
	speed = Vector2(v.x, v.z).length()
	yaw_rate = angular_velocity.dot(up)
	var cross := forward.x * v.z - forward.z * v.x # positive when the nose is left of travel
	drift_angle = atan2(cross, forward.x * v.x + forward.z * v.z) if speed > 1.0 else 0.0


func _apply_forces(dt: float) -> void:
	var side_speed := -linear_velocity.dot(_right) # to the left
	var front_side := side_speed + yaw_rate * wheels[0].arm_x
	var moving := forward_speed > 1.0
	steering.update(dt, clampf(input.steer, -1.0, 1.0), speed, atan2(front_side, forward_speed) if moving else 0.0)
	transmission.update(dt, input, forward_speed, drivetrain.rpm, drift_angle if moving else 0.0)
	if transmission.match_ratio != 0.0:
		drivetrain.match_revs(dt, transmission.match_ratio, wheels[2].spin, wheels[3].spin)
	_update_contacts(dt)

	# An open clutch under the handbrake lets the rear wheels lock without stalling the engine.
	var clutch := 0.0 if input.handbrake > 0.1 else 1.0 - clampf(input.clutch, 0.0, 1.0)
	var throttle := 0.0 if transmission.shifting else clampf(transmission.throttle, 0.0, 1.0)
	var ratio := transmission.ratio
	var brakes: Dictionary = def.brakes
	var brake: float = clampf(transmission.brake, 0.0, 1.0) * brakes.max_torque_nm / 2.0
	var front_brake: float = brake * brakes.front_bias
	var foot_rear: float = brake * (1.0 - brakes.front_bias)
	var rear_brake: float = foot_rear + clampf(input.handbrake, 0.0, 1.0) * brakes.handbrake_torque_nm / 2.0

	var tires: Dictionary = def.tires
	var peak_ratio: float = tires.peak_slip_ratio
	var min_slip_speed: float = tires.min_slip_speed_mps
	var h := dt / TIRE_SUBSTEPS
	var radius: float = def.wheel_radius_m
	var wheel_inertia: float = def.wheel_inertia_kgm2
	var yaw_inertia := inertia.y
	var vx := forward_speed
	var vy := side_speed
	var yaw := yaw_rate
	# What stays the same through the substeps, per wheel.
	var grip: Array[float] = []
	var side_scale: Array[float] = []
	var drive_scale: Array[float] = []
	for w in wheels:
		w.force_long = 0.0
		w.force_lat = 0.0
		var axle := "front" if w.front else "rear"
		grip.append(_tire.friction(w.load_n, tires[axle + "_grip_scale"], w.surface.friction))
		side_scale.append(tires[axle + "_side_scale"])
		drive_scale.append(tires[axle + "_drive_scale"])

	for _s in TIRE_SUBSTEPS:
		var sum_x := 0.0
		var sum_y := 0.0
		var sum_yaw := 0.0
		for i in 4:
			var w := wheels[i]
			var px := vx - yaw * w.arm_y
			var py := vy + yaw * w.arm_x
			var c := cos(w.steer)
			var n := sin(w.steer)
			var wx := px * c + py * n
			var wy := py * c - px * n
			_tire.evaluate(wx, wy, w.spin * radius, w.load_n, grip[i], w.surface.slip_scale)
			var lateral := _tire.lateral * side_scale[i]
			var stiffness := _tire.long_stiffness * drive_scale[i]

			# Solve the wheel's end-of-substep speed implicitly: at low speed the tire is far too stiff otherwise.
			var felt := wheel_inertia + (0.0 if w.front else drivetrain.reflected_inertia(ratio))
			var resist := felt / h + stiffness * radius * radius
			var free := (felt / h * w.spin + stiffness * radius * wx) / resist
			var foot := front_brake if w.front else foot_rear
			var hold: float = (front_brake if w.front else rear_brake) + w.surface.rolling_resistance * w.load_n * radius
			if abs_assist and w.slip_ratio < -ABS_SLIP * peak_ratio:
				hold -= 0.8 * foot
			var next := free - clampf(free, -hold / resist, hold / resist)
			var fx := clampf(stiffness * (next * radius - wx), -_tire.limit, _tire.limit)
			w.spin += ((next - free) * resist - fx * radius) * h / wheel_inertia

			var bx := fx * c - lateral * n
			var by := lateral * c + fx * n
			sum_x += bx
			sum_y += by
			sum_yaw += by * w.arm_x - bx * w.arm_y
			w.force_long += fx / TIRE_SUBSTEPS
			w.force_lat += lateral / TIRE_SUBSTEPS
			w.slip = _tire.slip
			var ref := maxf(absf(wx), min_slip_speed)
			w.slip_ratio = (w.spin * radius - wx) / ref
			w.slip_angle = atan2(wy, ref)
		drivetrain.left = wheels[2].spin
		drivetrain.right = wheels[3].spin
		drivetrain.step(h, throttle, ratio, clutch)
		wheels[2].spin = drivetrain.left
		wheels[3].spin = drivetrain.right
		vx += sum_x * h / mass
		vy += sum_y * h / mass
		yaw += sum_yaw * h / yaw_inertia

	for w in wheels:
		w.spin_angle = fmod(w.spin_angle + w.spin * dt, TAU)
		if w.grounded:
			# The impulse acts at an offset from the body's origin, not at a world position.
			apply_impulse((w.normal * w.load_n + w.forward * w.force_long + w.left * w.force_lat) * dt, w.contact - global_position)
	var drag: float = def.aero.drag * linear_velocity.length() * dt
	var press: float = def.aero.downforce * speed * speed * dt
	apply_central_impulse(-linear_velocity * drag - up * press)


## Raycasts each wheel, then sets its load, axes and surface.
func _update_contacts(dt: float) -> void:
	var s: Dictionary = def.suspension
	var space := get_world_3d().direct_space_state
	for w in wheels:
		var axle: Dictionary = s.front if w.front else s.rear
		var reach: float = (free_length_front if w.front else free_length_rear) + def.wheel_radius_m
		_ray.from = global_transform * w.mount
		_ray.to = _ray.from - up * reach
		var hit := space.intersect_ray(_ray)
		w.steer = steering.angle if w.front else 0.0
		w.grounded = not hit.is_empty() and (hit.normal as Vector3).dot(up) > 0.3
		if not w.grounded:
			w.load_n = 0.0
			w.compression = 0.0
			continue
		var previous := w.compression
		w.contact = hit.position
		w.normal = hit.normal
		w.surface_name = course.surface_at(w.contact.x, w.contact.z) if course else "asphalt"
		w.surface = _surfaces[w.surface_name]
		w.compression = reach - _ray.from.distance_to(w.contact)
		var rate := (w.compression - previous) / dt if previous > 0.0 else 0.0
		# Spring, damper and bump stop (GDD 6.4). Never pulls the car down.
		var stop: float = maxf(0.0, w.compression - s.travel_m) * s.bump_stop_rate_npm
		w.load_n = clampf(axle.spring_rate_npm * w.compression + axle.damping_nspm * rate + stop, 0.0, s.max_load_n)
		var c := cos(w.steer)
		var n := sin(w.steer)
		w.forward = (forward * c - _right * n).slide(w.normal).normalized()
		w.left = (-_right * c - forward * n).slide(w.normal).normalized()
	for i: int in [0, 2]: # anti-roll bars move load across an axle
		var l := wheels[i]
		var r := wheels[i + 1]
		if not l.grounded or not r.grounded:
			continue
		var bar: float = (s.front if i == 0 else s.rear).anti_roll_npm
		var moved := clampf(bar * (l.compression - r.compression), -l.load_n, r.load_n)
		l.load_n += moved
		r.load_n -= moved
