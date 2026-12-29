extends GdUnitTestSuite
## Driving the real map: every road and challenge from end to end without a knock, hills, walls and the garage.
## All cars drive at once, in before(); the tests read what they did.

const HARD_HIT := 25000.0

var _got := {}
var _course: Course
var _world: World


func before() -> void:
	_world = load("res://src/world/world.tscn").instantiate()
	add_child(_world)
	_course = _world.course
	var jobs: Dictionary[String, Callable] = {}
	for r in _course.roads:
		jobs["road " + r.name] = _lap.bind(r)
	for i in _course.routes.size():
		if _course.routes[i].length > 0.0:
			jobs["challenge " + _course.data.challenges[i].name] = _challenge.bind(i)
	for k in 8:
		jobs["across %d" % k] = _across.bind(k * PI / 4.0)
	jobs["slope"] = _slope
	jobs["garage"] = _garage
	jobs["wall"] = _wall
	jobs["lessons"] = _lessons
	var results: Array = await TestDrive.together(get_tree(), jobs.values())
	for i in results.size():
		_got[jobs.keys()[i]] = results[i]


func after() -> void:
	_world.free()


func _car(x: float, z: float, heading: float) -> TestDrive:
	var t := TestDrive.new(_world, _course)
	t.drive.start_at({ x = x, z = z, heading_deg = rad_to_deg(heading) })
	return t


func _lap(road: Road) -> Dictionary:
	var a := road.line[0]
	var line := road.line.duplicate()
	if road.closed:
		line.append(a)
	var t := _car(a.x, a.z, atan2(a.x - line[1].x, a.z - line[1].z))
	var out := { next = 0, off = 0.0, hit = 0.0, time = 0.0 }
	var driver := t.along(line, out)
	while out.next < line.size() and t.time < 220.0:
		await t.go(0.5, driver, func(_t: float) -> void:
			out.hit = maxf(out.hit, t.car.impact)
			if t.car.wheels.all(func(w: Wheel) -> bool: return w.surface_name == "grass"):
				out.off += 1.0 / 60.0)
	out.time = t.time
	out.done = out.next >= line.size()
	return out


func _challenge(i: int) -> Dictionary:
	var t := TestDrive.new(_world, _course)
	var c := t.drive.challenges[i]
	t.drive.start_challenge(c)
	var out := { next = 0, on = true, hit = 0.0, surface = _course.surface_at(t.car.global_position.x, t.car.global_position.z) }
	var driver := t.along(c.route.line, out, 12.0, 16.0)
	while c.result == null and t.time < 230.0:
		await t.go(0.1, driver, func(_t: float) -> void: out.hit = maxf(out.hit, t.car.impact))
	out.result = c.result
	out.kind = c.kind
	t.drive.start_challenge()
	out.again = [t.drive.zone() == c, c.running, c.result == null, c.progress]
	return out


func _across(heading: float) -> Dictionary:
	var t := _car(-20.0, -100.0, heading)
	var b: Dictionary = _course.data.bounds
	var out := { inside = true, lowest = INF }
	await t.go(25.0, func(_t: float) -> Dictionary: return { throttle = 1.0 }, func(_t: float) -> void:
		var p := t.car.global_position
		out.inside = out.inside and p.x > b.min_x and p.x < b.max_x and p.z > b.min_z and p.z < b.max_z
		out.lowest = minf(out.lowest, p.y - _course.height(p.x, p.z)))
	return out


func _slope() -> Dictionary:
	var t := _car(170.0, -115.0, 0.0)
	t.drive.recover()
	var y := t.car.global_position.y
	await t.go(0.5, func(_t: float) -> Dictionary: return { brake = 1.0 })
	return { moved = absf(t.car.global_position.y - y), grounded = t.car.wheels.all(func(w: Wheel) -> bool: return w.grounded) }


func _garage() -> Dictionary:
	var t := _car(0.0, 40.0, PI)
	var out := { hit = 0.0 }
	await t.go(12.0, func(_t: float) -> Dictionary:
		var near := t.car.global_position.z > 60.0
		return { throttle = 0.3 if not near and t.car.forward_speed < 4.0 else 0.0, brake = 1.0 if near else 0.0, clutch = 1.0 if near else 0.0 },
		func(_t: float) -> void: out.hit = maxf(out.hit, t.car.impact))
	out.z = t.car.global_position.z
	return out


func _wall() -> Dictionary:
	var longest: Array = []
	for w in Roadside.new(_course).walls:
		if w.size() > longest.size():
			longest = w
	var p: Dictionary = longest[longest.size() / 2]
	var face := Vector2(p.x, p.z)
	var into := (Vector2(p.back_x, p.back_z) - face).normalized()
	var from := face - into * 7.0
	var t := _car(from.x, from.y, atan2(-into.x, -into.y))
	var out := { hit = 0.0, furthest = -INF }
	await t.go(4.0, func(_t: float) -> Dictionary: return { throttle = 1.0 }, func(_t: float) -> void:
		out.hit = maxf(out.hit, t.car.impact)
		out.furthest = maxf(out.furthest, (Vector2(t.car.global_position.x, t.car.global_position.z) - face).dot(into)))
	return out


func _lessons() -> Array:
	var t := TestDrive.new(_world, _course)
	await t.go(0.5)
	var before := t.drive.lessons
	await t.go(4.0, func(_t: float) -> Dictionary: return { throttle = 1.0 })
	return [before, t.drive.lessons]


func test_every_road_can_be_driven_without_leaving_it_or_hitting_anything() -> void:
	for name: String in _got:
		if name.begins_with("road "):
			assert_bool(_got[name].done).override_failure_message(name + " not finished").is_true()
			assert_float(_got[name].off).override_failure_message(name + " left").is_equal(0.0)
			assert_float(_got[name].hit).override_failure_message("%s hit %.0f N" % [name, _got[name].hit]).is_less(HARD_HIT)
	assert_float(_got["road valley_loop"].time).is_between(120.0, 180.0) # GDD 4.4: two to three minutes of relaxed driving


func test_every_challenge_starts_with_one_key_and_finishes_on_grip_alone() -> void:
	for name: String in _got:
		if name.begins_with("challenge "):
			var got: Dictionary = _got[name]
			assert_str(got.surface).is_equal("asphalt")
			assert_object(got.result).override_failure_message(name + " not finished").is_not_null()
			if got.result == null:
				continue
			assert_int(got.result.how).override_failure_message(name).is_equal(Challenge.End.FINISHED)
			assert_float(got.hit).override_failure_message(name).is_less(HARD_HIT)
			if got.kind != "time":
				assert_str(got.result.tier).override_failure_message(name).is_empty()
			assert_array(got.again).is_equal([true, false, true, 0.0])


func test_flat_out_across_country_stays_on_the_ground_and_on_the_map() -> void:
	for k in 8:
		assert_bool(_got["across %d" % k].inside).is_true()
		assert_float(_got["across %d" % k].lowest).is_greater(0.0)


func test_a_car_is_put_back_level_with_the_slope() -> void:
	assert_float(_got["slope"].moved).is_less(0.15)
	assert_bool(_got["slope"].grounded).is_true()


func test_a_car_can_drive_into_the_garage() -> void:
	assert_float(_got["garage"].z).is_between(60.0, 70.0)
	assert_float(_got["garage"].hit).is_less(2000.0)


func test_a_retaining_wall_stops_a_car() -> void:
	assert_float(_got["wall"].hit).is_greater(5000.0)
	assert_float(_got["wall"].furthest).is_less(0.0)


func test_the_first_lesson_ends_once_the_car_is_moving() -> void:
	assert_array(_got["lessons"]).is_equal([0, 1])
	assert_int(JSON.parse_string(FileAccess.get_file_as_string(MapBuilder.TEXTS)).lessons.size()).is_equal(5)
