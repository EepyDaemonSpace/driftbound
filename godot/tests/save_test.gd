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
	d.scores = { combo = 500.0, zones = { "Pagoda Sweep": 900.0 }, times = { "Valley Lap": 60.0 }, rules = 2, before = { combo = 700.0, zones = { "Forest Sweep": { score = 900.0, medal = "silver" } } } }
	d.keys = { camera = ["X"] }
	d.pad = { camera = 3.0 }
	d.found = ["garage", "barn"]
	d.fresh = ["paint.green"]
	d.setup.rear_grip = 0.9
	d.setups = [{ name = "Mine", setup = _fresh.setup.merged({ front_camber = -5.0 }, true) }]
	d.look = { paint = "red", rims = "black" }
	d.spawn = "yard"
	d.lessons = 3
	d.drives = 2


func test_a_save_gives_back_everything_it_was_given() -> void:
	var save := Saves.new(FILE)
	assert_dict(save.data).is_equal(_fresh)
	_change(save.data)
	save.write()
	save.data.scores.combo = 600.0
	save.write() # over an older file
	assert_dict(Saves.new(FILE).data).is_equal(save.data)


func test_only_bad_values_are_replaced() -> void:
	var got := Saves.read('{"version":1,"settings":{"volume":9,"muted":"yes","assist":false,"quality":"toString"},"scores":{"combo":-4,"zones":{"a":"x","b":12},"before":{"combo":"x","zones":{"a":5,"b":{"score":1,"medal":"wood"},"c":{"score":3,"medal":""}}}},"keys":{"camera":"X","zone":["B"]},"pad":{"reset":999,"zone":4},"found":["yard","yard",5],"setup":{"rear_grip":40,"front_grip":1.1},"setups":["x",{"name":""},{"name":"ok"}],"look":7,"spawn":1,"lessons":-1,"drives":"many"}')
	assert_int(got.state).is_equal(Saves.State.OK)
	var want := _fresh.duplicate(true)
	want.settings.assist = false
	want.scores.zones = { b = 12.0 }
	want.scores.rules = 1
	want.scores.before.zones = { c = { score = 3.0, medal = "" } }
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


func test_a_failed_write_is_reported_and_tried_again() -> void:
	var save := Saves.new(FILE)
	save.data.lessons = 1
	save.write()
	assert_str(save.problem).is_empty()
	DirAccess.make_dir_absolute(FILE + ".new") # a folder in the way
	save.data.lessons = 2
	save.write()
	save.write()
	DirAccess.remove_absolute(FILE + ".new")
	assert_str(save.problem).is_equal("write")
	assert_int(Saves.new(FILE).data.lessons).is_equal(1)
	save.write() # nothing changed since, and still it is written
	assert_str(save.problem).is_empty()
	assert_int(Saves.new(FILE).data.lessons).is_equal(2)


func test_a_save_from_a_newer_version_is_left_alone() -> void:
	var text := '{"version":99,"more":1}'
	_put(text)
	var save := Saves.new(FILE)
	_change(save.data)
	save.write()
	assert_str(save.problem).is_equal("newer")
	assert_str(FileAccess.get_file_as_string(FILE)).is_equal(text)


func test_points_from_older_scoring_are_put_aside_once_and_keep_their_medals() -> void:
	var course := Course.new(Course.read(), load(MapBuilder.GROUND))
	var all: Array[Challenge] = []
	for i in course.routes.size():
		all.append(Challenge.new(course.data.challenges[i], course.routes[i], {}))
	var drift: Challenge = all.filter(func(c: Challenge) -> bool: return c.kind == "drift")[0]
	var other: Challenge = all.filter(func(c: Challenge) -> bool: return c.kind == "chain")[0]
	var gold: float = drift.tiers.gold
	_put(JSON.stringify({ version = 1, scores = { combo = 5000, zones = { drift.name: gold, other.name: 4 }, times = { "Valley Lap": 90 } } }))
	var save := Saves.new(FILE)
	save.retire(all)
	var want := { combo = 0.0, zones = { other.name: 4.0 }, times = { "Valley Lap": 90.0 }, rules = DriftScoring.RULES,
			before = { combo = 5000.0, zones = { drift.name: { score = gold, medal = "gold" } } } }
	assert_dict(save.data.scores).is_equal(want)
	save.data.scores.zones[drift.name] = 10.0 # a best under the new rules
	want.zones[drift.name] = 10.0
	save.write()
	var again := Saves.new(FILE)
	again.retire(all)
	assert_dict(again.data.scores).is_equal(want)


func test_an_old_medal_counts_until_a_better_one_is_won() -> void:
	var c := Challenge.new({ name = "test", kind = "drift", tiers = { bronze = 1, silver = 2, gold = 3, elite = 4 } }, Route.new(), {})
	assert_str(c.medal).is_equal("")
	c.old_medal = "silver"
	for want: Array in [[0.0, "silver"], [1.0, "silver"], [3.0, "gold"]]:
		c.best = want[0]
		assert_str(c.medal).is_equal(want[1])
