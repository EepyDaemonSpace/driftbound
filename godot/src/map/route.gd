class_name Route
extends RefCounted
## Where a challenge runs (GDD 7.6): its stretch of road, both gates and where a new try begins. Gates are
## Vector3(x, heading, z). A challenge in a round area has an empty line, and `half_width` is its radius.

var line := PackedVector3Array()
## Meters covered at each point of the line.
var at := PackedFloat32Array([0.0])
var length := 0.0
var half_width := 0.0
var start := Vector3.ZERO
var finish := Vector3.ZERO
var run_up := Vector3.ZERO
## Middles of the clipping points, x and z.
var clips := PackedVector2Array()
