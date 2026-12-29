class_name Saves
extends RefCounted
## Keeps scores and settings between visits, in one JSON file (GDD 12.4). When it cannot be written, the game plays on
## and every write() tries again.

const FILE := "user://save.json"
const VERSION := 2
const NAME_MAX := 24
const SETUPS_MAX := 20
enum State { OK, DAMAGED, NEWER }

## What is kept: settings, keys and pad (the player's own bindings by action), scores (combo, zones and times by
## challenge; rules, the scoring they were made under; before, the ones retire() put aside), found (landmark ids), setup and setups ({ name, setup }), look (paint, rims), fresh (unlocked items not
## yet seen in the garage, see Rewards.earned), spawn (landmark id) and
## lessons (finished) and drives (begun, counted only while the key list still shows by itself).
var data: Dictionary

## Why nothing is being kept, by its name in `save_trouble` in ui_strings.json: write or newer; empty while all is well.
var problem := ""

var _file: String
var _last := ""


## Opens the save; never fails.
func _init(file := FILE) -> void:
	_file = file
	var text := FileAccess.get_file_as_string(file)
	if text == "" and FileAccess.file_exists(file + ".old"): # the last write was cut short
		text = FileAccess.get_file_as_string(file + ".old")
	var got := read(text)
	data = got.data
	if got.state == State.NEWER:
		problem = "newer"
		push_warning("Nothing is being saved: the save is from a newer version of the game")
	elif got.state == State.DAMAGED:
		var copy := FileAccess.open(file + ".damaged", FileAccess.WRITE)
		if copy:
			copy.store_string(text)


## Reads a save's text as { data, state }. A bad value falls back to its default and leaves the rest alone.
static func read(text: String) -> Dictionary:
	var state := State.OK
	var r := {}
	if text != "":
		var json := JSON.new()
		var parsed: Variant = json.data if json.parse(text) == OK else null
		if not parsed is Dictionary or not (parsed.get("version") is float):
			state = State.DAMAGED
		elif parsed.version > VERSION:
			state = State.NEWER
		else:
			r = parsed
	var scores := _dict(r.get("scores"))
	var before := _dict(scores.get("before"))
	var rules := DriftScoring.RULES if r.is_empty() else 1 # version 1 did not say
	var look := _dict(r.get("look"))
	var setups := []
	for s: Variant in _list(r.get("setups")):
		if _is_text(_dict(s).get("name")) and setups.size() < SETUPS_MAX:
			setups.append({ name = (s.name as String).left(NAME_MAX), setup = Setup.read(_dict(s.get("setup"))) })
	return { state = state, data = {
		settings = Settings.read(_dict(r.get("settings"))),
		keys = _pick(r.get("keys"), func(v: Variant) -> bool: return v is Array and v.size() < 5 and v.all(_is_text)),
		pad = _pick(r.get("pad"), func(v: Variant) -> bool: return v is float and v >= -1.0 and v < 120.0 and v == floorf(v)),
		scores = { combo = scores.combo if _is_score(scores.get("combo")) else 0.0, zones = _pick(scores.get("zones"), _is_score), times = _pick(scores.get("times"), _is_score),
			rules = int(scores.rules) if _is_score(scores.get("rules")) else rules,
			before = { combo = before.combo if _is_score(before.get("combo")) else 0.0, zones = _pick(before.get("zones"), _is_old_record) } },
		found = _names(r.get("found")),
		fresh = _names(r.get("fresh")),
		setup = Setup.read(_dict(r.get("setup"))),
		setups = setups,
		look = { paint = look.paint if _is_text(look.get("paint")) else "original", rims = look.rims if _is_text(look.get("rims")) else "original" },
		spawn = r.spawn if _is_text(r.get("spawn")) else "garage",
		lessons = int(r.lessons) if _is_score(r.get("lessons")) else 0,
		drives = int(r.drives) if _is_score(r.get("drives")) else 0,
	} }


## Writes `data` if it changed since the last call. The old file stays until the new one is whole.
func write() -> void:
	if problem == "newer":
		return
	var out := data.duplicate()
	out.version = VERSION
	var text := JSON.stringify(out, "\t")
	if text == _last:
		return
	var f := FileAccess.open(_file + ".new", FileAccess.WRITE)
	if f == null or not f.store_string(text):
		_fail(FileAccess.get_open_error())
		return
	f.close()
	if FileAccess.file_exists(_file):
		DirAccess.rename_absolute(_file, _file + ".old")
	var failed := DirAccess.rename_absolute(_file + ".new", _file)
	if failed:
		_fail(failed)
		return
	_last = text
	problem = ""


## Puts points made under older scoring rules aside, with the medals they earned, so new bests start at 0. Links, seconds,
## clipping points and times were not changed by the rules and stay.
func retire(challenges: Array[Challenge]) -> void:
	var scores: Dictionary = data.scores
	if scores.rules >= DriftScoring.RULES:
		return
	scores.rules = DriftScoring.RULES
	scores.before.combo = scores.combo
	scores.combo = 0.0
	for c in challenges:
		if c.kind == "drift" and scores.zones.has(c.name):
			scores.before.zones[c.name] = { score = scores.zones[c.name], medal = c.tier_for(scores.zones[c.name]) }
			scores.zones.erase(c.name)


func _fail(error: Error) -> void:
	if problem == "": # once, not at every try
		push_warning("Scores and settings are not being saved: error %d" % error)
	problem = "write"


static func _dict(v: Variant) -> Dictionary:
	return v if v is Dictionary else {}


static func _list(v: Variant) -> Array:
	return v if v is Array else []


static func _is_score(v: Variant) -> bool:
	return v is float and is_finite(v) and v >= 0.0


static func _is_old_record(v: Variant) -> bool:
	return v is Dictionary and _is_score(v.get("score")) and v.get("medal") is String and (v.medal == "" or v.medal in Challenge.TIERS)


static func _is_text(v: Variant) -> bool:
	return v is String and v.length() > 0 and v.length() < 64


## The texts of a list, each once.
static func _names(v: Variant) -> Array:
	var out := []
	for f: Variant in _list(v):
		if _is_text(f) and not f in out:
			out.append(f)
	return out


static func _pick(v: Variant, good: Callable) -> Dictionary:
	var out := {}
	for k: String in _dict(v):
		if good.call(v[k]):
			out[k] = v[k]
	return out
