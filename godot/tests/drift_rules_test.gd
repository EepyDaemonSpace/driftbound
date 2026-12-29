extends GdUnitTestSuite
## Detector, combo scoring and challenges without a car (GDD 7).

const DT := 1.0 / 60.0
const TIERS := { bronze = 100, silver = 200, gold = 400, elite = 800 }
const DRIFT := DriftDetector.State.DRIFT
const GRIP := DriftDetector.State.GRIP
const SPIN := DriftDetector.State.SPIN
const IMPACT := DriftDetector.State.IMPACT

var _data: Dictionary = JSON.parse_string(FileAccess.get_file_as_string(Drive.DATA))


func _sample(angle_deg: float, speed := 15.0, slip := 3.0, hit := 0.0) -> DriftSample:
	return DriftSample.of(speed, deg_to_rad(angle_deg), slip, hit)


func _feed(d: DriftDetector, s: DriftSample, seconds := 0.5) -> DriftDetector.State:
	for i in roundi(seconds / DT):
		d.update(DT, s)
	return d.state


func _score(s: DriftScoring, state: DriftDetector.State, angle: float, seconds: float, dt := DT) -> void:
	for i in roundi(seconds / dt):
		s.update(dt, state, _sample(angle), 1.0)


func test_a_drift_needs_angle_speed_and_rear_slip_together() -> void:
	assert_int(_feed(DriftDetector.new(_data.detection), _sample(30))).is_equal(DRIFT)
	assert_int(_feed(DriftDetector.new(_data.detection), _sample(5))).is_equal(GRIP)
	assert_int(_feed(DriftDetector.new(_data.detection), _sample(30, 3.0))).is_equal(GRIP)
	assert_int(_feed(DriftDetector.new(_data.detection), _sample(30, 15.0, 0.4))).is_equal(GRIP)


func test_detector_does_not_flicker_between_the_exit_and_enter_angles() -> void:
	var d := DriftDetector.new(_data.detection)
	_feed(d, _sample(30))
	for i in 120:
		assert_int(d.update(DT, _sample(9 if i % 2 else 13))).is_equal(DRIFT)
	assert_int(_feed(d, _sample(3))).is_equal(GRIP)


func test_a_spin_lasts_until_the_car_is_straight() -> void:
	var d := DriftDetector.new(_data.detection)
	_feed(d, _sample(30))
	assert_int(_feed(d, _sample(150))).is_equal(SPIN)
	assert_int(_feed(d, _sample(60))).is_equal(SPIN)
	assert_int(_feed(d, _sample(2))).is_equal(GRIP)


func test_a_hard_hit_locks_out_then_recovers() -> void:
	var d := DriftDetector.new(_data.detection)
	assert_int(d.update(DT, _sample(30, 15.0, 3.0, _data.detection.impact_force_n + 1.0))).is_equal(IMPACT)
	assert_int(_feed(d, _sample(0), 0.3)).is_equal(IMPACT)
	assert_int(_feed(d, _sample(0), 0.4)).is_equal(GRIP)


func test_the_rate_prefers_a_controlled_angle_and_speed() -> void:
	var s := DriftScoring.new(_data.scoring)
	var rate := func(deg: float, speed := 15.0, turn := 0.0) -> float: return s.rate(speed, deg_to_rad(deg), deg_to_rad(turn), 1.0)
	assert_float(rate.call(40.0)).is_greater(rate.call(15.0)).is_greater(rate.call(90.0))
	assert_float(rate.call(40.0, 22.0)).is_greater(rate.call(40.0, 8.0))
	assert_float(rate.call(40.0)).is_greater(rate.call(40.0, 15.0, 150.0))
	assert_float(s.rate(15.0, deg_to_rad(40.0), 0.0, 0.0)).is_equal(0.0)


func test_a_combo_banks_only_after_the_grace_period() -> void:
	var s := DriftScoring.new(_data.scoring)
	_score(s, DRIFT, 40, 2.0)
	var pending := s.pending
	assert_float(pending).is_greater(50.0)
	_score(s, GRIP, 0, 1.0)
	assert_float(s.banked).is_equal(0.0)
	_score(s, GRIP, 0, 0.5)
	assert_float(s.banked).is_equal_approx(pending, 1e-6)
	assert_float(s.pending).is_equal(0.0)


## Changes sides `times` over, with the road turning `corner_deg`, left and right in turn, before each change.
func _links(s: DriftScoring, times: int, corner_deg: float) -> void:
	for i in times + 1:
		for k in 30:
			var sample := _sample(-40 if i % 2 else 40)
			sample.bend = deg_to_rad(corner_deg) if i % 2 else 0.0
			s.update(DT, DRIFT, sample, 1.0)


func test_corners_make_the_multiplier_and_wiggling_adds_little() -> void:
	for want: Array in [[6, 45.0, 4.0], [6, 0.0, 1.6], [6, 15.0, 1.6], [80, 0.0, 1.6], [80, 45.0, _data.scoring.max_multiplier]]:
		var s := DriftScoring.new(_data.scoring)
		_links(s, want[0], want[1])
		assert_float(s.multiplier).override_failure_message("%s: %.2f" % [want, s.multiplier]).is_equal_approx(want[2], 1e-4)
		assert_int(s.links).is_equal(want[0] + 1)


func test_a_new_slide_in_the_same_direction_also_links_and_a_new_combo_starts_afresh() -> void:
	var s := DriftScoring.new(_data.scoring)
	_score(s, DRIFT, 40, 1.0)
	_score(s, GRIP, 0, 0.4)
	_score(s, DRIFT, 40, 1.0)
	assert_float(s.multiplier).is_equal_approx(1.1, 1e-4)
	_score(s, GRIP, 0, 2.0)
	_links(s, 6, 0.0)
	assert_float(s.multiplier).is_equal_approx(1.6, 1e-4)


func test_a_light_knock_costs_one_step_once_a_second_and_keeps_the_combo() -> void:
	var s := DriftScoring.new(_data.scoring)
	_links(s, 4, 45.0)
	var pending := s.pending
	var knock: float = _data.scoring.knock_force_n + 1.0
	s.update(DT, DRIFT, _sample(40, 15.0, 3.0, _data.scoring.knock_force_n - 1.0), 1.0)
	assert_float(s.multiplier).is_equal(3.0)
	for i in 30: # half a second along a rail is one knock
		s.update(DT, DRIFT, _sample(40, 15.0, 3.0, knock), 1.0)
	assert_float(s.multiplier).is_equal(2.5)
	assert_float(s.pending).is_greater(pending)
	for i in 600:
		s.update(DT, DRIFT, _sample(40, 15.0, 3.0, knock), 1.0)
	assert_float(s.multiplier).is_equal(1.0)
	assert_float(_data.scoring.knock_force_n).is_less(_data.detection.impact_force_n)


func test_knocks_outside_a_combo_cost_nothing() -> void:
	var s := DriftScoring.new(_data.scoring)
	s.update(DT, GRIP, _sample(0, 15.0, 0.0, _data.scoring.knock_force_n + 1.0), 1.0)
	assert_int(s.knocks).is_equal(0)


func test_the_road_edge_pays_more_only_while_drifting() -> void:
	var middle := DriftScoring.new(_data.scoring)
	var edge := DriftScoring.new(_data.scoring)
	var close := _sample(40)
	close.edge = true
	_score(middle, DRIFT, 40, 1.0)
	for i in 60:
		edge.update(DT, DRIFT, close, 1.0)
	assert_float(edge.pending / middle.pending).is_equal_approx(_data.scoring.edge_bonus, 1e-4)
	edge.update(DT, GRIP, close, 1.0)
	assert_bool(edge.on_edge).is_false()


func test_a_spin_or_hit_loses_the_open_combo_and_keeps_the_banked_points() -> void:
	for state: DriftDetector.State in [SPIN, IMPACT]:
		var s := DriftScoring.new(_data.scoring)
		_score(s, DRIFT, 40, 1.0)
		_score(s, GRIP, 0, 2.0)
		var banked := s.banked
		_score(s, DRIFT, 40, 1.0)
		_score(s, state, 40, DT)
		assert_array([s.pending, s.banked, s.last_result]).is_equal([0.0, banked, DriftScoring.Result.LOST])


func test_a_finer_step_gives_the_same_score() -> void:
	var coarse := DriftScoring.new(_data.scoring)
	var fine := DriftScoring.new(_data.scoring)
	_score(coarse, DRIFT, 40, 4.0)
	_score(fine, DRIFT, 40, 4.0, DT / 4.0)
	assert_float(coarse.pending / fine.pending).is_equal_approx(1.0, 0.02)


## A challenge on 100 m straight along -z from the origin, with a car drawn along it by hand.
class Run:
	var zone: Challenge
	var s: DriftScoring
	func _init(data: Dictionary, kind := "drift", tiers: Dictionary = TIERS) -> void:
		var r := Route.new()
		r.line = PackedVector3Array([Vector3.ZERO, Vector3(0, 0, -50), Vector3(0, 0, -100)])
		r.at = PackedFloat32Array([0, 50, 100])
		r.length = 100.0
		r.half_width = 5.0
		r.finish = Vector3(0, 0, -100)
		r.run_up = Vector3(0, 0, 30)
		r.clips = PackedVector2Array([Vector2(3, -20), Vector2(-3, -50), Vector2(3, -80)])
		if kind == "hold":
			r.line = PackedVector3Array()
			r.length = 0.0
			r.half_width = 40.0
		zone = Challenge.new({ name = "test", kind = kind, tiers = tiers }, r, data.zone)
		s = DriftScoring.new(data.scoring)
	func at(x: float, z: float, state := DriftDetector.State.DRIFT, angle := 0.7) -> void:
		var factor := zone.update(DT, x, z, s)
		s.update(DT, state, DriftSample.of(15.0, angle, 3.0), factor)
	func go(x: float, from: float, to: float) -> void:
		var n := roundi(absf(to - from) / 0.25)
		for i in n + 1:
			at(x, lerpf(from, to, float(i) / n))
	func stay(x: float, z: float, seconds: float) -> void:
		for i in roundi(seconds / DT):
			at(x, z)


func test_a_drift_run_scores_what_is_earned_between_the_lines_and_keeps_the_best() -> void:
	var r := Run.new(_data)
	r.go(0, 30, 0.3)
	var before := r.s.pending
	assert_float(before).is_greater(50.0)
	assert_bool(r.zone.running).is_false()
	r.go(0, 0.2, -101)
	var got := r.zone.result
	assert_int(got.how).is_equal(Challenge.End.FINISHED)
	assert_bool(got.record).is_true()
	assert_float(got.score).is_greater(TIERS.silver)
	assert_str(got.tier).is_equal(r.zone.tier_for(got.score))
	assert_float(r.s.banked).is_equal_approx(before + got.score, 5.0)
	assert_float(r.zone.best).is_equal(got.score)


func _sum(parts: Dictionary) -> float:
	return parts.angle + parts.speed + parts.edge + parts.links - parts.knocks


func test_the_parts_of_a_score_add_up_to_it() -> void:
	var s := DriftScoring.new(_data.scoring)
	var edge := _sample(40.0)
	edge.edge = true
	var hit := _sample(40.0, 15.0, 3.0, _data.scoring.knock_force_n + 1.0)
	_score(s, DRIFT, 40.0, 1.0)
	assert_float(_sum(s.parts)).is_equal(0.0) # nothing counts before it is banked
	for i in 60:
		s.update(DT, DRIFT, edge, 1.0)
	_score(s, DRIFT, -40.0, 1.0) # a link
	s.update(DT, DRIFT, hit, 1.0)
	_score(s, DRIFT, 40.0, 1.0)
	s.settle()
	for part: String in ["angle", "speed", "edge", "links", "knocks"]:
		assert_float(s.parts[part]).override_failure_message(part).is_greater(0.0)
	assert_float(_sum(s.parts)).is_equal_approx(s.banked, 0.01)
	assert_float(s.parts.lost).is_equal(0.0)


func test_angle_and_speed_share_the_points_by_how_good_they_were() -> void:
	var slow := DriftScoring.new(_data.scoring)
	var shallow := DriftScoring.new(_data.scoring)
	for i in 60:
		slow.update(DT, DRIFT, _sample(40.0, 7.0), 1.0)
		shallow.update(DT, DRIFT, _sample(14.0, 24.0), 1.0)
	slow.settle()
	shallow.settle()
	assert_float(slow.parts.angle).is_greater(slow.parts.speed * 2.0)
	assert_float(shallow.parts.speed).is_greater(shallow.parts.angle * 2.0)


func test_dropped_combos_are_counted_as_lost() -> void:
	var s := DriftScoring.new(_data.scoring)
	_score(s, DRIFT, 40.0, 1.0)
	var worth := s.pending * s.multiplier
	_score(s, SPIN, 120.0, DT)
	assert_float(s.parts.lost).is_equal_approx(worth, 0.01)
	_score(s, DRIFT, 40.0, 1.0)
	worth += s.pending * s.multiplier
	s.reset() # the player put the car back
	assert_float(s.parts.lost).is_equal_approx(worth, 0.01)
	assert_float(_sum(s.parts)).is_equal(0.0)


func test_a_drift_result_knows_its_own_parts_only() -> void:
	var r := Run.new(_data)
	r.go(0, 30, -101) # points from before the line are not in it
	var got := r.zone.result
	assert_float(_sum(got.parts)).is_equal_approx(got.score, 0.01)
	var whole := Rewards.whole_parts(got)
	assert_int(int(_sum(whole))).is_equal(roundi(got.score))
	var timed := Run.new(_data, "time", { bronze = 9, silver = 8, gold = 7, elite = 6 })
	timed.go(0, 5, -101)
	assert_dict(timed.zone.result.parts).is_empty()


func test_a_run_starts_only_forward_and_between_the_gate_posts() -> void:
	for path: Array in [[0, -20, 20, false], [8, 20, -20, false], [3, 20, -20, true]]:
		var r := Run.new(_data)
		r.go(path[0], path[1], path[2])
		assert_bool(r.zone.running).is_equal(path[3])


func test_covered_ground_earns_nothing_and_a_run_that_gets_nowhere_ends() -> void:
	var r := Run.new(_data)
	r.go(0, 5, -40)
	var earned := r.s.pending
	r.go(0, -40, -10)
	r.go(0, -10, -39.5)
	assert_float(r.s.pending).is_equal_approx(earned, 1e-6)
	r.go(0, -39, -39.6) # creeping against something is not moving on
	for i in 9:
		r.stay(0, -40 - i * 0.05, _data.zone.stall_s / 8.0)
	assert_int(r.zone.result.how).is_equal(Challenge.End.STALLED)
	assert_str(r.zone.result.tier).is_empty()
	assert_float(r.zone.best).is_equal(0.0)


func test_leaving_the_road_ends_the_run_without_a_medal_and_keeps_the_points() -> void:
	var r := Run.new(_data)
	r.go(0, 5, -60)
	var banked := r.s.banked
	r.go(_data.zone.corridor_m + 1.0, -60, -61)
	assert_int(r.zone.result.how).is_equal(Challenge.End.LEFT)
	assert_str(r.zone.result.tier).is_empty()
	assert_float(r.s.banked).is_greater(banked)


func test_a_car_put_down_past_the_line_does_not_start_a_run() -> void:
	var r := Run.new(_data)
	r.go(0, 20, 10)
	r.zone.moved(false)
	r.go(0, -5, -10)
	assert_bool(r.zone.running).is_false()


func test_in_a_time_trial_the_lower_time_wins_and_only_a_finished_run_counts() -> void:
	var r := Run.new(_data, "time", { bronze = 9, silver = 7, gold = 5, elite = 3 })
	r.go(0, 5, -101) # a quarter meter a step: 6.7 s
	assert_str(r.zone.result.tier).is_equal("silver")
	assert_float(r.zone.best).is_equal_approx(6.7, 0.5)
	r.zone.best = 4.0
	r.zone.moved(true)
	r.go(0, 5, -101)
	assert_bool(r.zone.result.record).is_false()
	assert_float(r.zone.best).is_equal(4.0)
	r.zone.moved(true)
	r.go(0, 5, -50)
	r.go(30, -50, -51)
	assert_int(r.zone.result.how).is_equal(Challenge.End.LEFT)


func test_clipping_points_count_once_and_only_while_drifting() -> void:
	var marks := { bronze = 1, silver = 2, gold = 3, elite = 4 }
	var r := Run.new(_data, "precision", marks)
	r.go(2, 5, -60)
	assert_float(r.zone.score(r.s)).is_equal(1.0) # the second is on the other side
	r.go(2, -60, -101)
	assert_float(r.zone.result.score).is_equal(2.0)
	assert_str(r.zone.result.tier).is_equal("silver")
	var straight := Run.new(_data, "precision", marks)
	for i in 424:
		straight.at(3, 5 - i * 0.25, GRIP, 0.0)
	assert_int(straight.zone.result.how).is_equal(Challenge.End.FINISHED)
	assert_float(straight.zone.result.score).is_equal(0.0)
	assert_bool(straight.zone.result.record).is_false()


func test_a_chain_run_counts_drifts_linked_in_one_combo() -> void:
	var r := Run.new(_data, "chain", { bronze = 2, silver = 3, gold = 4, elite = 5 })
	for i in 120:
		r.at(0, 2 - i * 0.25, DRIFT, -0.7 if (i / 40) % 2 == 0 else 0.7)
	assert_int(r.s.links).is_equal(3)
	assert_float(r.zone.score(r.s)).is_equal(3.0)


func test_a_hold_run_starts_when_asked_keeps_the_longest_drift_and_ends_on_time() -> void:
	var r := Run.new(_data, "hold", { bronze = 1, silver = 3, gold = 9, elite = 20 })
	r.zone.update(DT, 0, 0, r.s)
	assert_bool(r.zone.running).is_false()
	r.zone.begin(r.s)
	for i in roundi((_data.zone.hold_window_s + 1.0) / DT):
		var t := i * DT
		r.at(0, 0, DRIFT if t < 4.0 or (t > 5.0 and t < 7.0) else GRIP)
	assert_int(r.zone.result.how).is_equal(Challenge.End.FINISHED)
	assert_str(r.zone.result.tier).is_equal("silver")
	assert_float(r.zone.result.score).is_equal_approx(4.0, 0.05)


func test_rewards_have_a_few_open_from_the_start_and_all_within_reach() -> void:
	var course := Course.read()
	var medals: Array[String] = []
	for c: Dictionary in course.challenges:
		medals.append("elite")
	var none := Rewards.progress([] as Array[String], 0)
	var all := Rewards.progress(medals, course.landmarks.size())
	for list: Array in [Setup.data().paints, Setup.data().rims]:
		assert_int(list.filter(func(i: Dictionary) -> bool: return Rewards.unlocked(i, none)).size()).is_greater(2)
		assert_bool(list.all(func(i: Dictionary) -> bool: return Rewards.unlocked(i, all))).is_true()
	assert_dict(Rewards.progress(["bronze", "", "elite", "gold"] as Array[String], 3)).is_equal({ medals = 3, golds = 2, found = 3 })


func test_results_are_worded_in_their_own_unit() -> void:
	var words := { links = "links", points = "points" }
	assert_str(Rewards.result_text("time", 65.04, words)).is_equal("1:05.0")
	assert_str(Rewards.result_text("drift", 1234567.0, words)).is_equal("1,234,567")
	assert_str(Rewards.result_text("chain", 3.0, words)).is_equal("3 links")
