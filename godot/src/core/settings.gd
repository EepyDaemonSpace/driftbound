class_name Settings
extends RefCounted
## Everything the player can set; the menu, the checks and the defaults come from data/settings.json.

const DATA := "res://data/settings.json"

static var _sections: Dictionary


## The settings by menu section, each { id, name, default } with a range, a choice of `options`, or an on/off switch.
static func sections() -> Dictionary:
	if _sections.is_empty():
		_sections = JSON.parse_string(FileAccess.get_file_as_string(DATA))
	return _sections


## Reads saved settings; a bad or missing value becomes its default.
static func read(raw: Dictionary = {}) -> Dictionary:
	var out := {}
	for list: Array in sections().values():
		for s: Dictionary in list:
			var v: Variant = raw.get(s.id)
			var good := false
			if s.has("options"):
				good = v is String and s.options.any(func(o: Array) -> bool: return o[0] == v)
			elif s.default is bool:
				good = v is bool
			else:
				good = (v is float or v is int) and v >= s.min and v <= s.max
			out[s.id] = v if good else s.default
	return out
