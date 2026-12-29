class_name Replay
extends Node
## Holds one recorded drive's inputs on a car and notes its state ten times a second, as the browser recorder did.

signal finished

const NOTE_EVERY := 6

var car := Car.new()
var rows: Array[Array] = []

var _inputs: Array[Dictionary] = []
var _assist: bool
var _settle: int
var _step := 0


func _init(drive: Dictionary, settle_s: float) -> void:
	process_physics_priority = -1 # before the car
	_settle = roundi(settle_s * 60.0)
	_assist = drive.assist
	for phase: Dictionary in drive.phases:
		for i in roundi(phase.seconds * 60.0):
			_inputs.append(phase.input)
	add_child(car)


func _ready() -> void:
	car.reset(Vector3.ZERO, 0.0)


func _physics_process(_dt: float) -> void:
	var at := _step - _settle
	_step += 1
	if at < 0:
		return
	car.steering.assist = _assist
	if at % NOTE_EVERY == 0:
		car.read_body()
		var p := car.global_position
		rows.append([at / 60.0, p.x, p.y, p.z, car.speed, car.drift_angle, car.yaw_rate, car.steering.angle, car.drivetrain.rpm,
				car.transmission.gear, car.wheels[0].load_n, car.wheels[1].load_n, car.wheels[2].load_n, car.wheels[3].load_n, car.wheels[2].slip, car.wheels[3].slip])
	if at >= _inputs.size():
		set_physics_process(false)
		car.set_physics_process(false)
		finished.emit()
		return
	car.input.clear()
	for key: String in _inputs[at]:
		car.input.set(key, _inputs[at][key])
