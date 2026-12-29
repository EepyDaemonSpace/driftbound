class_name Terrain
extends Resource
## The height of the ground on a square grid, which driving and drawing share. TerrainBuilder makes it from the course.

@export var cell := 3.0
@export var columns := 0
@export var rows := 0
@export var x0 := 0.0
@export var z0 := 0.0
## (columns + 1) x (rows + 1) heights, m, row by row from the lowest z.
@export var heights := PackedFloat32Array()


## Height at a point, on the same triangles that are drawn and driven on.
func at(x: float, z: float) -> float:
	var u := clampf((x - x0) / cell, 0.0, columns - 1e-6)
	var v := clampf((z - z0) / cell, 0.0, rows - 1e-6)
	var c := int(u)
	var r := int(v)
	var s := u - c
	var t := v - r
	var wide := columns + 1
	var i := r * wide + c
	var b := heights[i + 1]
	var d := heights[i + wide]
	if s + t <= 1.0:
		var a := heights[i]
		return a + (b - a) * s + (d - a) * t
	var e := heights[i + wide + 1]
	return e + (d - e) * (1.0 - s) + (b - e) * (1.0 - t)


## The way the ground faces, smoothed over a cell.
func normal(x: float, z: float) -> Vector3:
	return Vector3(at(x - cell, z) - at(x + cell, z), 2.0 * cell, at(x, z - cell) - at(x, z + cell)).normalized()
