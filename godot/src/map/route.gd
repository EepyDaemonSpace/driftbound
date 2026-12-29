class_name Route
extends RefCounted
## Where a challenge runs (GDD 7.6): its stretch of road, both gates and where a new try begins. Gates are
## Vector3(x, heading, z). A challenge in a round area has an empty line, and `half_width` is its radius.

## Bends are measured over this many meters; shorter counts the smallest wiggles, longer misses short corners.
const CORNER_STEP := 6.0
const CORNER_RADIUS := 90.0
const CORNER_TURN := deg_to_rad(20.0)

var line := PackedVector3Array()
## Meters covered at each point of the line.
var at := PackedFloat32Array([0.0])
var length := 0.0
var half_width := 0.0
var surface := ""
var start := Vector3.ZERO
var finish := Vector3.ZERO
var run_up := Vector3.ZERO
## Middles of the clipping points, x and z.
var clips := PackedVector2Array()


## How far before the start a new try begins, m.
func run_up_m() -> float:
	return Vector2(run_up.x - start.x, run_up.z - start.z).length()


## How many corners it has: each turns at least 20 degrees one way, nowhere wider than a radius of 90 m.
func corners() -> int:
	var count := 0
	var turned := 0.0
	var from := 0
	for i in line.size():
		if at[i] - at[from] < CORNER_STEP and i < line.size() - 1:
			continue
		var bend := _turn(from, i)
		var tight := absf(bend) > (at[i] - at[from]) / CORNER_RADIUS
		if not tight or bend * turned < 0.0:
			count += int(absf(turned) >= CORNER_TURN)
			turned = 0.0
		if tight:
			turned += bend
		from = i
	return count + int(absf(turned) >= CORNER_TURN)


## How far the line turns between two of its points, radians.
func _turn(a: int, b: int) -> float:
	if b - a < 1 or b + 1 >= line.size():
		return 0.0
	return angle_difference(_heading(a), _heading(b))


func _heading(i: int) -> float:
	return atan2(line[i + 1].x - line[i].x, line[i + 1].z - line[i].z)
