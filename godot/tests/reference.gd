class_name Reference
extends RefCounted
## Reads the browser car's recorded behavior (docs/godot-migration.md). The browser game is gone, so these files are never written again.


static func read(file: String) -> Dictionary:
	return JSON.parse_string(FileAccess.get_file_as_string("res://tests/reference/%s.json" % file))


static func close(got: float, want: float) -> bool:
	return absf(got - want) <= maxf(0.001, absf(want) * 0.001)
