class_name Drive
extends Node
## The rules around the car: is it drifting, what is that worth, which challenge is on, and where the car is put back.
## Runs after the car in each physics step.

const DATA := "res://data/gameplay_drift.json"

## The car was put somewhere else.
signal placed

var car: Car
var course: Course
var detector: DriftDetector
var scoring: DriftScoring
var challenges: Array[Challenge] = []
## The challenge last begun or asked for, or null.
var chosen: Challenge
## The first drive's lessons finished so far.
var lessons := 0

var _sample := DriftSample.new()


func _init(its_car: Car, its_course: Course) -> void:
	var data: Dictionary = JSON.parse_string(FileAccess.get_file_as_string(DATA))
	process_physics_priority = 1
	car = its_car
	course = its_course
	car.course = course
	detector = DriftDetector.new(data.detection)
	scoring = DriftScoring.new(data.scoring)
	for i in course.routes.size():
		challenges.append(Challenge.new(course.data.challenges[i], course.routes[i], data.zone))


func _physics_process(dt: float) -> void:
	var rl := car.wheels[2]
	var rr := car.wheels[3]
	_sample.speed = car.speed
	_sample.angle = car.drift_angle
	_sample.rear_slip = maxf(rl.slip if rl.grounded else 0.0, rr.slip if rr.grounded else 0.0)
	_sample.impact = car.impact
	var factor: float = (rl.surface.score_factor + rr.surface.score_factor) / 2.0
	var at := car.global_position
	for c: Challenge in ([chosen] as Array[Challenge] if chosen and chosen.running else challenges):
		var zone := c.update(dt, at.x, at.z, scoring)
		if c.running or zone == 0.0:
			chosen = c
			factor *= zone
			break
	scoring.update(dt, detector.update(dt, _sample), _sample, factor)
	lessons = next_lesson(lessons)


## The car's heading, radians.
func heading() -> float:
	return atan2(-car.forward.x, -car.forward.z)


## Car to one of the course's own places, at rest: { x, z, heading_deg }.
func start_at(place: Dictionary) -> void:
	_place(place.x, place.z, deg_to_rad(place.heading_deg), true)


## The challenge to show: the one being run, else the one with a fresh result, else the one that starts nearest.
func zone() -> Challenge:
	if chosen and (chosen.running or chosen.result):
		return chosen
	var best: Challenge
	var least := INF
	for c in challenges:
		var away := Vector2(car.global_position.x - c.route.start.x, car.global_position.z - c.route.start.z).length()
		if away < least:
			least = away
			best = c
	return best


## Car to the run-up of a challenge for a new try; without one, of the last or nearest.
func start_challenge(c: Challenge = zone()) -> void:
	if c == null:
		return
	var g := c.route.run_up
	_place(g.x, g.z, g.y, true)
	chosen = c
	if c.kind == "hold":
		c.begin(scoring)


## Car back on the nearest road, or in the nearest open place.
func recover() -> void:
	var to := course.nearest_respawn(car.global_position.x, car.global_position.z, heading())
	_place(to.x, to.z, to.y, false)


## The number of lessons finished after this step, given the number before it. Their words are `lessons` in
## ui_strings.json; each is over once the player has done it.
func next_lesson(done: int) -> int:
	var over := false
	match done:
		0: over = car.speed > 11.0
		1: over = detector.state == DriftDetector.State.DRIFT
		2: over = scoring.held > 1.5
		3: over = scoring.last_result == DriftScoring.Result.BANKED and scoring.banked > 0.0
		4: over = challenges.any(func(c: Challenge) -> bool: return c.running)
	return done + 1 if over else done


## An open combo is dropped, banked points stay.
func _place(x: float, z: float, facing: float, drop_run: bool) -> void:
	for c in challenges:
		c.moved(drop_run)
	var banked := scoring.banked
	var best := scoring.best
	car.reset(Vector3(x, course.height(x, z), z), facing, course.normal(x, z))
	detector.reset()
	scoring.reset()
	scoring.banked = banked
	scoring.best = best
	placed.emit()
