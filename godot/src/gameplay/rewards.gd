class_name Rewards
extends RefCounted
## What the player has done, counted from records and landmarks, so nothing about unlocks is saved twice (GDD 12.3).
## Rewards are only looks; every road is open from the start.


## `medals`: the medal held in each challenge, "" for none.
static func progress(medals: Array[String], found: int) -> Dictionary:
	var held := medals.filter(func(m: String) -> bool: return m != "")
	return { medals = held.size(), golds = held.count("gold") + held.count("elite"), found = found }


## True when nothing is missing for an item of tuning.json.
static func unlocked(item: Dictionary, done: Dictionary) -> bool:
	var needs: Dictionary = item.get("needs", {})
	return needs.keys().all(func(k: String) -> bool: return done[k] >= needs[k])


## A challenge's result in its own unit. `words`: ui_strings.json.
static func result_text(kind: String, n: float, words: Dictionary) -> String:
	match kind:
		"chain": return "%d %s" % [n, words.links]
		"hold": return "%.1f s" % n
		"precision": return "%d %s" % [n, words.points]
		"time": return "%d:%04.1f" % [int(n / 60.0), fmod(n, 60.0)]
	return grouped(n)


## A whole number with commas between the thousands.
static func grouped(n: float) -> String:
	var text := str(roundi(n))
	var i := text.length() - 3
	while i > 0:
		text = text.insert(i, ",")
		i -= 3
	return text
