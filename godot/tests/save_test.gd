extends GdUnitTestSuite
## What is kept between visits, and what happens to a bad file (GDD 12.4).

const FILE := "user://test_save.json"

var _fresh: Dictionary = Saves.read("").data


func before_test() -> void:
	after_test()


func after_test() -> void:
	for end: String in ["", ".old", ".new", ".damaged"]:
		if FileAccess.file_exists(FILE + end):
			DirAccess.remove_absolute(FILE + end)


func _put(text: String) -> void:
	FileAccess.open(FILE, FileAccess.WRITE).store_string(text)


func _change(d: Dictionary) -> void:
	d.settings.merge({ volume = 0.3, muted = true, automatic = false, quality = "low", camera = "hood", fov = 70.0 }, true)
	d.scores = { combo = 500.0, zones = { "Pagoda Sweep": 900.0 }, times = { "Valley Lap": 60.0 } }
	d.keys = { camera = ["X"] }
	d.pad = { camera = 3.0 }
	d.found = ["garage", "barn"]
	d.setup.rear_grip = 0.9
	d.setups = [{ name = "Mine", setup = _fresh.setup.merged({ front_camber = -5.0 }, true) }]
	d.look = { paint = "red", rims = "black" }
	d.spawn = "yard"
	d.lessons = 3


func test_a_save_gives_back_everything_it_was_given() -> void:
	var save := Saves.new(FILE)
	assert_dict(save.data).is_equal(_fresh)
	_change(save.data)
	save.write()
	save.data.scores.combo = 600.0
	save.write() # over an older file
	assert_dict(Saves.new(FILE).data).is_equal(save.data)


func test_only_bad_values_are_replaced() -> void:
	var got := Saves.read('{"version":1,"settings":{"volume":9,"muted":"yes","assist":false,"quality":"toString"},"scores":{"combo":-4,"zones":{"a":"x","b":12}},"keys":{"camera":"X","zone":["B"]},"pad":{"reset":999,"zone":4},"found":["yard","yard",5],"setup":{"rear_grip":40,"front_grip":1.1},"setups":["x",{"name":""},{"name":"ok"}],"look":7,"spawn":1,"lessons":-1}')
	assert_int(got.state).is_equal(Saves.State.OK)
	var want := _fresh.duplicate(true)
	want.settings.assist = false
	want.scores.zones = { b = 12.0 }
	want.keys = { zone = ["B"] }
	want.pad = { zone = 4.0 }
	want.found = ["yard"]
	want.setup.front_grip = 1.1
	want.setups = [{ name = "ok", setup = _fresh.setup }]
	assert_dict(got.data).is_equal(want)


func test_a_damaged_save_is_copied_aside_and_replaced() -> void:
	for text: String in ["not a save", "[]", "{}", "null"]:
		_put(text)
		var save := Saves.new(FILE)
		assert_dict(save.data).is_equal(_fresh)
		save.write()
		assert_str(FileAccess.get_file_as_string(FILE + ".damaged")).is_equal(text)
		assert_int(Saves.read(FileAccess.get_file_as_string(FILE)).state).is_equal(Saves.State.OK)


func test_a_write_cut_short_falls_back_to_the_file_before() -> void:
	var save := Saves.new(FILE)
	save.data.lessons = 2
	save.write()
	DirAccess.rename_absolute(FILE, FILE + ".old")
	assert_int(Saves.new(FILE).data.lessons).is_equal(2)


func test_a_save_from_a_newer_version_is_left_alone() -> void:
	var text := '{"version":99,"more":1}'
	_put(text)
	var save := Saves.new(FILE)
	_change(save.data)
	save.write()
	assert_str(FileAccess.get_file_as_string(FILE)).is_equal(text)
