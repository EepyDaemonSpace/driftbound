extends GdUnitTestSuite
## Tires, drivetrain and steering must match the browser car's within 0.1%.

const STEP := 1.0 / 60.0

var _def: Dictionary = JSON.parse_string(FileAccess.get_file_as_string(Car.DATA))


func test_tires_match_the_reference() -> void:
	var tire := TireModel.new(_def.tires, _def.mass_kg * 9.81 / 4.0)
	_compare("tires", 4, func(row: Array) -> Array:
		var mu := tire.friction(row[0], _def.tires.rear_grip_scale, 1.0)
		tire.evaluate(row[1], row[2], row[3], row[0], mu, 1.0)
		return [mu, tire.slip, tire.limit, tire.long_stiffness, tire.lateral])


func test_drivetrain_matches_the_reference() -> void:
	_compare("drivetrain", 3, func(row: Array) -> Array:
		var d := Drivetrain.new(_def)
		var turn := -1.0 if row[1] < 0.0 else 1.0
		d.engine_speed = 420.0
		d.left = 30.0 * turn
		d.right = 38.0 * turn
		for i in 8:
			d.step(STEP / Car.TIRE_SUBSTEPS, row[0], row[1], row[2])
		return [d.engine_speed, d.left, d.right, d.clutch_torque])


func test_steering_matches_the_reference() -> void:
	_compare("steering", 4, func(row: Array) -> Array:
		var s := Steering.new(_def.steering)
		s.assist = row[0] == 1.0
		for i in 30:
			s.update(STEP, row[1], row[2], row[3])
		return [s.angle])


## Runs `part` on every row's first `inputs` numbers, and compares what it gives with the rest of the row.
func _compare(file: String, inputs: int, part: Callable) -> void:
	var table := Reference.read(file)
	var wrong: Array[String] = []
	assert_int(table.rows.size()).is_greater(0)
	for row: Array in table.rows:
		var got: Array = part.call(row.slice(0, inputs))
		for i in got.size():
			if not Reference.close(got[i], row[inputs + i]):
				wrong.append("%s %s: got %f, want %f" % [table.columns[inputs + i], row.slice(0, inputs), got[i], row[inputs + i]])
	assert_array(wrong).is_empty()


func test_manual_gearbox_shifts_one_gear_and_refuses_reverse_at_speed() -> void:
	var gearbox := Transmission.new(_def)
	var input := DriverInput.new()
	gearbox.automatic = false
	input.shift_up = true
	gearbox.update(STEP, input, 10.0, 4000.0, 0.0)
	assert_int(gearbox.gear).is_equal(2)
	input.shift_up = false
	input.shift_down = true
	for i in 5:
		gearbox.update(STEP, input, 10.0, 4000.0, 0.0)
	assert_int(gearbox.gear).is_equal(0)


func test_stick_starts_at_zero_past_the_dead_zone_and_reaches_full() -> void:
	assert_float(PlayerInput.shape_stick(0.12, 0.12, 1.4)).is_equal(0.0)
	assert_float(PlayerInput.shape_stick(0.121, 0.12, 1.4)).is_between(0.0, 0.01)
	assert_float(PlayerInput.shape_stick(-1.0, 0.12, 1.4)).is_equal(-1.0)
