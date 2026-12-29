class_name DriverInput
extends RefCounted
## What the driver asks for, before the car interprets it. All 0 to 1, except steer: +1 is full right.

var throttle := 0.0
var brake := 0.0
var steer := 0.0
var handbrake := 0.0
var clutch := 0.0
var shift_up := false
var shift_down := false


func clear() -> void:
	throttle = 0.0
	brake = 0.0
	steer = 0.0
	handbrake = 0.0
	clutch = 0.0
	shift_up = false
	shift_down = false
