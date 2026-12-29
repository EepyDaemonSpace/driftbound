extends GdUnitTestSuite
## The whole car on Jolt against the browser car's ten recorded drives. The limits are explained in docs/godot-migration.md.

const STRAIGHT := ["rest", "launch", "brake", "reverse"]
const MAX_ANGLE_DEG := 5.0
## Past this the car has spun.
const SPUN_DEG := 100.0

var _rows := {}
var _want := {}


func before() -> void:
	var file := Reference.read("drives")
	var world := Node3D.new()
	world.add_child(_ground())
	var replays := {}
	for drive_name: String in file.drives:
		_want[drive_name] = file.drives[drive_name].trace.rows
		replays[drive_name] = Replay.new(file.drives[drive_name], file.settle_s)
		world.add_child(replays[drive_name]) # the cars pass through each other
	add_child(world)
	for i in 1000: # the longest drive is 630 steps
		await get_tree().physics_frame
	for drive_name: String in replays:
		_rows[drive_name] = replays[drive_name].rows
	world.free()


func test_every_drive_is_replayed_in_full() -> void:
	assert_int(_want.size()).is_equal(10)
	for drive_name: String in _want:
		assert_int(_rows[drive_name].size()).override_failure_message(drive_name).is_equal(_want[drive_name].size())


func test_straight_drives_keep_the_same_speed() -> void:
	for drive_name: String in STRAIGHT:
		for i: int in _want[drive_name].size():
			var want: float = _want[drive_name][i][4]
			var got: float = _rows[drive_name][i][4]
			assert_float(got).override_failure_message("%s at %.1f s: %.2f m/s, want %.2f" % [drive_name, i / 10.0, got, want]).is_equal_approx(want, maxf(0.1, want * 0.02))


func test_slides_reach_the_same_angle_with_the_same_outcome() -> void:
	for drive_name: String in _want:
		if drive_name in STRAIGHT:
			continue
		var want := _largest_angle(_want[drive_name])
		var got := _largest_angle(_rows[drive_name])
		assert_bool(got > SPUN_DEG).override_failure_message("%s: spun differently" % drive_name).is_equal(want > SPUN_DEG)
		assert_float(got).override_failure_message("%s: %.1f degrees, want %.1f" % [drive_name, got, want]).is_equal_approx(want, MAX_ANGLE_DEG)


func _largest_angle(rows: Array) -> float:
	var most := 0.0
	for row: Array in rows:
		most = maxf(most, absf(rad_to_deg(row[5])))
	return most


func _ground() -> StaticBody3D:
	var body := StaticBody3D.new()
	var shape := CollisionShape3D.new()
	var box := BoxShape3D.new()
	box.size = Vector3(2000.0, 2.0, 2000.0)
	shape.shape = box
	shape.position.y = -1.0
	body.add_child(shape)
	body.collision_layer = Car.LAYER_GROUND
	return body
