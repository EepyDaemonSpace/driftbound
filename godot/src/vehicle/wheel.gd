class_name Wheel
extends RefCounted
## One wheel's state. Forward and left are the wheel's own axes on the ground.

var front: bool
## Hardpoint in the chassis, +X right and +Z rearward.
var mount: Vector3
## Lever arms from the center of mass: forward and left.
var arm_x: float
var arm_y: float
var grounded := false
## Friction, slip scale and rolling resistance of the ground under it.
var surface: Dictionary
var surface_name := "asphalt"
var compression := 0.0
var load_n := 0.0
## rad/s, positive rolling forward.
var spin := 0.0
var spin_angle := 0.0
var steer := 0.0
var slip := 0.0
var slip_ratio := 0.0
var slip_angle := 0.0
## Mean tire forces over the last step, N, in the wheel's axes.
var force_long := 0.0
var force_lat := 0.0
var contact := Vector3.ZERO
var normal := Vector3.UP
var forward := Vector3.FORWARD
var left := Vector3.LEFT


func reset() -> void:
	spin = 0.0
	spin_angle = 0.0
	slip = 0.0
	slip_ratio = 0.0
	slip_angle = 0.0
	force_long = 0.0
	force_lat = 0.0
