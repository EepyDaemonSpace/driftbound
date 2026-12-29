class_name DriftSample
extends RefCounted
## Motion facts the drift rules read; no input and no UI (GDD 7.1).

## m/s
var speed := 0.0
## Radians, see Car.drift_angle.
var angle := 0.0
## Highest combined slip of the two rear tires; 1 is peak grip.
var rear_slip := 0.0
## Force on the car's body, N.
var impact := 0.0
## How far the road has turned since some moment, radians; only the difference between two samples means anything.
var bend := 0.0
## A rear wheel runs close inside the road's edge.
var edge := false


static func of(new_speed: float, new_angle: float, new_slip: float, new_impact := 0.0) -> DriftSample:
	var s := DriftSample.new()
	s.speed = new_speed
	s.angle = new_angle
	s.rear_slip = new_slip
	s.impact = new_impact
	return s
