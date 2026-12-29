class_name Setup
extends RefCounted
## Tuning setups (GDD 6.12): values of the sliders in tuning.json by id, and what they do to the car's data.

const DATA := "res://data/tuning.json"

static var _data: Dictionary


## Everything in tuning.json: groups, knobs, presets, paints and rims.
static func data() -> Dictionary:
	if _data.is_empty():
		_data = JSON.parse_string(FileAccess.get_file_as_string(DATA))
	return _data


## Reads a setup; what is missing, or outside its safe range, becomes the default.
static func read(raw: Dictionary = {}) -> Dictionary:
	var out := {}
	for k: Dictionary in data().knobs:
		var v: Variant = raw.get(k.id)
		out[k.id] = v if (v is float or v is int) and v >= k.min and v <= k.max else k.default
	return out


## The car's data with a setup on it. The default setup gives back the same numbers.
static func tuned(setup: Dictionary) -> Dictionary:
	var d: Dictionary = JSON.parse_string(FileAccess.get_file_as_string(Car.DATA))
	for k: Dictionary in data().knobs:
		var by: float = setup[k.id] - k.default
		if by == 0.0:
			continue
		for path: String in k.get("add", {}):
			_change(d, path, by * k.add[path], 0.0)
		for path: String in k.get("scale", {}):
			_change(d, path, 0.0, by * k.scale[path])
	return d


static func _change(d: Dictionary, path: String, add: float, share: float) -> void:
	var keys := path.split(".")
	var at: Variant = d
	for key in keys.slice(0, -1):
		at = at[key]
	var last: Variant = int(keys[-1]) if at is Array else keys[-1]
	at[last] = (at[last] + add) * (1.0 + share)
