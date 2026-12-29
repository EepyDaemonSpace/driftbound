class_name TestDrive
extends Node
## A car with the drift rules and a scripted driver. A test starts many at once with together(): the cars pass through
## each other, so hours of driving take one run of the clock.

## A physics step is over and the next input may be set.
signal stepped

var car := Car.new()
var drive: Drive
## Seconds driven.
var time := 0.0
## What a keyboard player holds: left, right, gas, brake, hand.
var keys: Array[String] = []

var _keyboard: Keyboard
var _idle := 0


## The game's own input code, with keys pressed by the test.
class Keyboard extends PlayerInput:
	const KEYS := { "steer_left": "left", "steer_right": "right", "throttle": "gas", "brake": "brake", "handbrake": "hand" }
	var held: Array[String]
	func _held(action: String) -> float:
		return 1.0 if KEYS.get(action, "") in held else 0.0


func _init(parent: Node, course: Course = null) -> void:
	process_physics_priority = 2 # after the car and the rules
	drive = Drive.new(car, course if course else flat())
	add_child(car)
	add_child(drive)
	parent.add_child(self)
	car.reset(Vector3(0.0, 0.0, 0.0), 0.0)
	if course:
		drive.start_at(course.data.spawn)


func _physics_process(dt: float) -> void:
	time += dt
	car.read_body()
	_idle = 0 if stepped.has_connections() else _idle + 1
	if _idle > 2: # its test is done
		queue_free()
	stepped.emit()


## An endless flat pad of one surface.
static func flat(surface := "asphalt") -> Course:
	return Course.new({ base_surface = surface, spawn = { x = 0.0, z = 0.0, heading_deg = 0.0 }, pads = [], roads = [] })


## The ground under flat().
static func pad() -> StaticBody3D:
	var body := StaticBody3D.new()
	var shape := CollisionShape3D.new()
	var box := BoxShape3D.new()
	box.size = Vector3(4000.0, 2.0, 4000.0)
	shape.shape = box
	shape.position.y = -1.0
	body.add_child(shape)
	body.collision_layer = Car.LAYER_GROUND
	return body


## Runs every job at the same time and gives their results in order.
static func together(tree: SceneTree, jobs: Array[Callable]) -> Array:
	var results := []
	results.resize(jobs.size())
	var left := [jobs.size()]
	for i in jobs.size():
		var one := func() -> void:
			results[i] = await jobs[i].call()
			left[0] -= 1
		one.call()
	while left[0] > 0:
		await tree.physics_frame
	return results


## Drives by keys from now on, through the game's own input code.
func use_keyboard() -> void:
	_keyboard = Keyboard.new(car, Saves.read("").data)
	_keyboard.held = keys
	add_child(_keyboard)


## Holds these keys for one step.
func hold(now: Array) -> void:
	keys.assign(now)
	await stepped


## Runs `seconds`, setting each step's input from `driver`(time) -> { steer, throttle, ... }; `watch`(time) sees the
## state after each step.
func go(seconds: float, driver := Callable(), watch := Callable()) -> void:
	for i in roundi(seconds * 60.0):
		car.input.clear()
		if driver.is_valid():
			var want: Dictionary = driver.call(i / 60.0)
			for key: String in want:
				car.input.set(key, want[key])
		await stepped
		if watch.is_valid():
			watch.call(i / 60.0)


## Settles on the springs, then speeds up in a straight line to a speed, m/s.
func launch(speed: float) -> void:
	await go(0.5)
	while car.forward_speed < speed and time < 60.0:
		await go(1.0 / 60.0, func(_t: float) -> Dictionary: return { throttle = 1.0 })
	if _keyboard: # the keyboard starts from open pedals
		car.input.clear()


func drift_deg() -> float:
	return rad_to_deg(car.drift_angle)


func is_drifting() -> bool:
	return drive.detector.state == DriftDetector.State.DRIFT


func is_spinning() -> bool:
	return drive.detector.state == DriftDetector.State.SPIN


## The steer input that asks for a front wheel angle (radians, positive left).
func steer_for(angle: float) -> float:
	var most := deg_to_rad(car.def.steering.max_angle_deg)
	var usual := car.steering.limit(car.speed)
	var side := car.linear_velocity.dot(car.global_basis.x) * -1.0
	var slide := atan2(side + car.yaw_rate * car.wheels[0].arm_x, car.forward_speed) if car.forward_speed > 1.0 else 0.0
	return clampf(-angle / minf(most, usual + maxf(0.0, slide if angle > 0.0 else -slide)), -1.0, 1.0)


## A plain feedback driver holding a drift angle (degrees, positive nose left), using only the player's inputs.
func holding(angle_deg: float, throttle: float) -> Callable:
	return func(_t: float) -> Dictionary:
		var error := car.drift_angle - deg_to_rad(angle_deg)
		var wheel := -car.drift_angle - 1.2 * error - 0.35 * (car.yaw_rate - signf(angle_deg) * 0.6)
		return { steer = steer_for(wheel), throttle = clampf(throttle - 0.8 * signf(angle_deg) * error, 0.0, 1.0) }


## A careful driver along a line of points; `state.next` counts the points passed, and its size means the end.
func along(line: PackedVector3Array, state: Dictionary, most := 14.0, gentle := 18.0) -> Callable:
	return func(_t: float) -> Dictionary:
		var at := car.global_position
		while state.next < line.size() and Vector2(line[state.next].x - at.x, line[state.next].z - at.z).length() < 9.0:
			state.next += 1
		if state.next >= line.size() and not state.get("on", false):
			return { brake = 1.0 if car.forward_speed > 1.0 else 0.0 }
		var to := line[mini(state.next, line.size() - 1)]
		var error := angle_difference(drive.heading(), atan2(at.x - to.x, at.z - to.z))
		var goal := maxf(6.0, most - absf(error) * gentle)
		return { steer = clampf(-error * 2.2, -1.0, 1.0), throttle = clampf(0.38 + car.forward.y * 4.0, 0.38, 1.0) if car.forward_speed < goal else 0.0, brake = 0.4 if car.forward_speed > goal + 2.0 else 0.0 }
