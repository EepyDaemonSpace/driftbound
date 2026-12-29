class_name Drive
extends Node
## The rules around the car: is it drifting, what is that worth, which challenge is on, and where the car is put back.
## Runs after the car in each physics step.

const DATA := "res://data/gameplay_drift.json"
## The car may roll back this far on a run-up.
const RUN_UP_ROOM_M := 3.0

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
var _edge_m: float
## Whether the chosen challenge was asked for, from the menu or by its key, and not just driven into.
var _asked := false
## The road the car is on, -1 for none, and which way that road ran there.
var _road := -1
var _road_heading := 0.0


func _init(its_car: Car, its_course: Course) -> void:
	var data: Dictionary = JSON.parse_string(FileAccess.get_file_as_string(DATA))
	process_physics_priority = 1
	car = its_car
	course = its_course
	car.course = course
	detector = DriftDetector.new(data.detection)
	scoring = DriftScoring.new(data.scoring)
	_edge_m = data.scoring.edge_m
	for i in course.routes.size():
		challenges.append(Challenge.new(course.data.challenges[i], course.routes[i], data.zone))


func _physics_process(dt: float) -> void:
	var rl := car.wheels[2]
	var rr := car.wheels[3]
	_sample.speed = car.speed
	_sample.angle = car.drift_angle
	_sample.rear_slip = maxf(rl.slip if rl.grounded else 0.0, rr.slip if rr.grounded else 0.0)
	_sample.impact = car.impact
	_sample.edge = _near_edge(rl, rr)
	_follow_road()
	var factor: float = (rl.surface.score_factor + rr.surface.score_factor) / 2.0
	var at := car.global_position
	scoring.update(dt, detector.update(dt, _sample), _sample, factor * _follow_challenges(dt, at.x, at.z))
	lessons = next_lesson(lessons)


## Moves the run under way on, or lets one begin at its gate. Returns its share in the score rate, 0 or 1.
## A run asked for keeps going. One that was only driven into gives way to the next gate, or a lap would hide them all.
func _follow_challenges(dt: float, x: float, z: float) -> float:
	var now := chosen if chosen and chosen.running else null
	var share := now.update(dt, x, z, scoring) if now else 1.0
	if now and not now.running:
		_asked = false
		for c in challenges:
			c.moved(false) # the other gates were not watched
	elif now == null or not _asked:
		for c in challenges:
			if c == now:
				continue
			var its_share := c.update(dt, x, z, scoring)
			if c.running:
				if now:
					now.moved(true)
				_asked = _asked and c == chosen
				chosen = c
				return its_share
	return share


## Adds up how the road under the car turns. Driving back takes it off again, so turning on the spot adds nothing.
func _follow_road() -> void:
	var piece := course.piece_at(car.global_position.x, car.global_position.z)
	if piece.x >= 0:
		var way := course.roads[piece.x].heading(piece.y)
		if piece.x == _road:
			_sample.bend += angle_difference(_road_heading, way)
		_road_heading = way
	_road = piece.x


## True while both rear wheels are on a road and one runs close to its edge.
func _near_edge(rl: Wheel, rr: Wheel) -> bool:
	if not rl.grounded or not rr.grounded or course.on_any_pad(rl.contact.x, rl.contact.z) or course.on_any_pad(rr.contact.x, rr.contact.z):
		return false
	var gap := maxf(course.road_gap(rl.contact.x, rl.contact.z), course.road_gap(rr.contact.x, rr.contact.z))
	return gap <= 0.0 and gap >= -_edge_m


## Which rear wheel is nearer to the road's edge: -1 left, 1 right.
func edge_side() -> float:
	var l := car.wheels[2].contact
	var r := car.wheels[3].contact
	return -1.0 if course.road_gap(l.x, l.z) > course.road_gap(r.x, r.z) else 1.0


## The car's heading, radians.
func heading() -> float:
	return atan2(-car.forward.x, -car.forward.z)


## Car to one of the course's own places, at rest: { x, z, heading_deg }.
func start_at(place: Dictionary) -> void:
	_place(place.x, place.z, deg_to_rad(place.heading_deg), true)


## The challenge to show: the one being run, else the one with a fresh result, else the one asked for while the car is
## still on its run-up, where another may start nearer, else the one that starts nearest.
func zone() -> Challenge:
	if chosen and (chosen.running or chosen.result or _to_start(chosen) <= chosen.route.run_up_m() + RUN_UP_ROOM_M):
		return chosen
	var best: Challenge
	var least := INF
	for c in challenges:
		var away := _to_start(c)
		if away < least:
			least = away
			best = c
	return best


func _to_start(c: Challenge) -> float:
	return Vector2(car.global_position.x - c.route.start.x, car.global_position.z - c.route.start.z).length()


## Car to the run-up of a challenge for a new try; without one, of the last or nearest.
func start_challenge(c: Challenge = zone()) -> void:
	if c == null:
		return
	var g := c.route.run_up
	_place(g.x, g.z, g.y, true)
	chosen = c
	_asked = true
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
