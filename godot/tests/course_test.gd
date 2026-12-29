extends GdUnitTestSuite
## The map as data: heights, surfaces, roadside things and challenge routes, and that the saved map is up to date.

var _course := Course.new(Course.read(), load(MapBuilder.GROUND))
var _side := Roadside.new(_course)
var _plants: Array[Dictionary]


func before() -> void:
	var planter := Planter.new(_course, _side)
	planter.plant_groves()
	_plants = planter.plants


func _solid_things() -> Array[Vector2]:
	var out: Array[Vector2] = []
	for p in _plants:
		if p.solid > 0.0:
			out.append(Vector2(p.x, p.z))
	for t in _side.posts:
		out.append(Vector2(t.origin.x, t.origin.z))
	return out


func _nearest(things: Array[Vector2], to: Vector2) -> float:
	var least := INF
	for t in things:
		least = minf(least, t.distance_to(to))
	return least


func test_the_saved_map_was_built_from_the_present_data() -> void:
	assert_str(load(MapBuilder.GROUND).get_meta("source")).override_failure_message("run tools/build_map.gd").is_equal(MapBuilder.source())


func test_heights_and_surfaces_match_the_reference() -> void:
	var file := Reference.read("ground")
	assert_int(file.samples.rows.size()).is_equal(720)
	for r: Array in file.samples.rows:
		var where := "at %s, %s" % [r[0], r[1]]
		assert_float(_course.height(r[0], r[1])).override_failure_message(where).is_equal_approx(r[2], 0.01)
		assert_vector(_course.normal(r[0], r[1])).override_failure_message(where).is_equal_approx(Vector3(r[3], r[4], r[5]), Vector3.ONE * 0.002)
		assert_str(_course.surface_at(r[0], r[1])).override_failure_message(where).is_equal(file.surfaces[r[6]])


func test_barriers_and_buildings_are_off_the_roads() -> void:
	for b: Dictionary in _course.data.barriers:
		var way: Vector2 = Vector2(sin(deg_to_rad(b.heading_deg)), cos(deg_to_rad(b.heading_deg))) * b.length
		for i in 21:
			var p: Vector2 = Vector2(b.x, b.z) + way * (i / 20.0 - 0.5)
			assert_str(_course.surface_at(p.x, p.y)).override_failure_message("barrier at %s" % p).is_equal("grass")
	for b: Dictionary in _course.data.blocks:
		for i in 11:
			for k in 11:
				assert_bool(_course.on_any_road(b.x + (i / 10.0 - 0.5) * b.width, b.z + (k / 10.0 - 0.5) * b.depth)).override_failure_message(b.name).is_false()


func test_open_roads_end_on_a_pad_or_another_road() -> void:
	for i in _course.roads.size():
		var r := _course.roads[i]
		if not r.closed:
			for p: Vector3 in [r.line[0], r.line[-1]]:
				assert_bool(_course.on_any_pad(p.x, p.z) or _course.on_any_road(p.x, p.z, i)).override_failure_message("%s at %s" % [r.name, p]).is_true()


func test_roads_are_level_across_and_gentle_along() -> void:
	for r in _course.roads:
		var most_tilt := 0.0
		var most_climb := 0.0
		for i in range(1, r.line.size() - 1):
			var a := r.line[i - 1]
			var b := r.line[i + 1]
			var p := r.line[i]
			var way := Vector2(b.x - a.x, b.z - a.z)
			var side := way.normalized().orthogonal() * r.half_width * 0.95
			most_tilt = maxf(most_tilt, absf(_course.height(p.x + side.x, p.z + side.y) - _course.height(p.x - side.x, p.z - side.y)) / side.length() / 2.0)
			most_climb = maxf(most_climb, absf(_course.height(b.x, b.z) - _course.height(a.x, a.z)) / way.length())
		assert_float(most_tilt).override_failure_message(r.name + " tilts").is_less(0.08)
		assert_float(most_climb).override_failure_message(r.name + " climbs").is_less(0.2)


func test_signs_name_real_places_each_its_own_way_and_together_all_of_them() -> void:
	var names := {}
	for l: Dictionary in _course.data.landmarks:
		names[l.name] = false
	assert_int(_side.signs.size()).is_equal(_course.data.signs.size())
	for s in _side.signs:
		assert_int(s.rows.size()).is_greater(1)
		var ways := {}
		for r: Array in s.rows:
			ways[r[1]] = true
			assert_bool(names.has(r[0])).is_true()
			names[r[0]] = true
		assert_int(ways.size()).is_equal(s.rows.size())
	assert_array(names.values()).not_contains([false])


func test_signs_and_gates_stand_beside_the_road_with_nothing_in_the_way() -> void:
	var things := _solid_things()
	for s in _side.signs:
		assert_float(_course.road_gap(s.x, s.z)).is_between(1.5, 3.0)
		assert_bool(_course.on_any_pad(s.x, s.z)).is_false()
		assert_float(_nearest(things, Vector2(s.x, s.z))).is_greater(1.5)
	for p in _course.gate_posts():
		assert_float(_course.road_gap(p.x, p.z)).is_greater(0.5)
		assert_float(_nearest(things, Vector2(p.x, p.z))).is_greater(1.0)


func test_retaining_walls_hold_back_steep_banks_and_leave_room() -> void:
	var meters := 0.0
	var plants: Array[Vector2] = []
	for o in _plants:
		plants.append(Vector2(o.x, o.z))
	for w in _side.walls:
		var tallest := 0.0
		for i in w.size():
			var p: Dictionary = w[i]
			tallest = maxf(tallest, p.top - _course.height(p.x, p.z))
			assert_float(_course.road_gap(p.x, p.z)).is_greater(3.0)
			assert_float(p.top - _course.height(p.back_x, p.back_z)).is_less(0.35) # no gap to look into
			assert_float(_nearest(plants, Vector2(p.x + p.back_x, p.z + p.back_z) / 2.0)).is_greater(1.9)
			if i > 0:
				meters += Vector2(p.x - w[i - 1].x, p.z - w[i - 1].z).length()
		assert_float(tallest).is_greater(0.8)
	assert_float(meters).is_between(150.0, 500.0)


func test_challenges_have_rising_marks_their_own_names_and_reachable_points() -> void:
	var names := {}
	for i in _course.routes.size():
		var c: Dictionary = _course.data.challenges[i]
		names[c.name] = true
		for k in 3:
			var easy: float = c.tiers[Challenge.TIERS[k]]
			var hard: float = c.tiers[Challenge.TIERS[k + 1]]
			assert_bool(hard < easy if c.kind == "time" else hard > easy).override_failure_message(c.name).is_true()
		if c.kind == "precision":
			assert_int(_course.routes[i].clips.size()).is_greater_equal(int(c.tiers.elite))
			for p in _course.routes[i].clips:
				assert_bool(_course.on_any_road(p.x, p.y)).is_true()
	assert_int(names.size()).is_equal(_course.routes.size()) # records are kept by name


func test_gates_face_the_way_an_event_runs_in_both_directions_of_a_road() -> void:
	for i in _course.routes.size():
		var r := _course.routes[i]
		var note: String = _course.data.challenges[i].name
		if r.length == 0.0:
			continue
		var ahead := Vector3(-sin(r.start.y), 0.0, -cos(r.start.y))
		assert_float(ahead.dot((r.line[4] - r.line[0]).normalized())).override_failure_message(note).is_greater(0.8)
		# The run-up lies before the gate and faces it.
		assert_float(Vector2(r.start.x - r.run_up.x, r.start.z - r.run_up.z).dot(Vector2(ahead.x, ahead.z))).override_failure_message(note).is_greater(20.0)
		assert_float(cos(r.run_up.y - r.start.y)).override_failure_message(note).is_greater(0.8)


func test_two_events_on_one_road_can_both_be_started_by_driving_through_their_gates() -> void:
	# A run under way hides the other gates, so the first gate a driver meets has to be the right one.
	for i in _course.routes.size():
		for k in i:
			var a := _course.routes[i]
			var b := _course.routes[k]
			if a.length == 0.0 or b.length == 0.0 or _course.data.challenges[i].road != _course.data.challenges[k].road or _course.data.challenges[i].road == "valley_loop":
				continue
			for pair: Array in [[a, b], [b, a]]:
				var along := INF
				for p: Vector3 in pair[0].line:
					along = minf(along, Vector2(p.x - pair[1].start.x, p.z - pair[1].start.z).length())
				var same_way := cos(pair[0].start.y - pair[1].start.y) > 0.0
				assert_bool(along < 2.0 and same_way).override_failure_message("%s lies on the way of %s" % [_course.data.challenges[i].name, _course.data.challenges[k].name]).is_false()


func test_touge_drift_runs_through_both_hairpins() -> void:
	for i in _course.routes.size():
		if _course.data.challenges[i].name == "Touge Drift":
			for hairpin: Vector2 in [Vector2(95, -160), Vector2(247, -116)]:
				var near := INF
				for p in _course.routes[i].line:
					near = minf(near, Vector2(p.x, p.z).distance_to(hairpin))
				assert_float(near).is_less(3.0)
			return
	fail("no Touge Drift")


func test_corners_are_counted_as_the_design_counts_them() -> void:
	var want := { valley_loop = 12, forest_sweep = 6, touge = 4, ridge_run = 6, ridge_descent = 6, service_road = 1 }
	for road in _course.roads:
		if want.has(road.name):
			var route := Route.new()
			route.line = road.line
			for i in range(1, road.line.size()):
				route.at.append(route.at[-1] + Vector2(road.line[i].x - road.line[i - 1].x, road.line[i].z - road.line[i - 1].z).length())
			assert_int(route.corners()).override_failure_message("%s: %d" % [road.name, route.corners()]).is_equal(want[road.name])


func test_a_lost_car_goes_to_the_nearest_road_facing_the_way_it_went() -> void:
	for facing: float in [PI / 2.0, -PI / 2.0]:
		var to := _course.nearest_respawn(60.0, -20.0, facing)
		assert_bool(_course.on_any_road(to.x, to.z)).is_true()
		assert_float(cos(to.y - facing)).is_greater(0.9)
	var yard := _course.nearest_respawn(-130.0, 100.0, 0.0)
	assert_array([yard.x, yard.z]).is_equal([-130.0, 95.0])
