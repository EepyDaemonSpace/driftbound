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


## Every open item of tuning.json that had to be earned, by "paint.<id>" or "rims.<id>".
static func earned(done: Dictionary) -> Dictionary[String, Dictionary]:
	var out: Dictionary[String, Dictionary] = {}
	for part: Array in [["paint", Setup.data().paints], ["rims", Setup.data().rims]]:
		for i: Dictionary in part[1]:
			if i.has("needs") and unlocked(i, done):
				out["%s.%s" % [part[0], i.id]] = i
	return out


## The locked item with the least still missing, as { part, item, need, missing }; empty once all is open.
static func nearest(done: Dictionary) -> Dictionary:
	var out := {}
	for part: Array in [["paint", Setup.data().paints], ["rims", Setup.data().rims]]:
		for i: Dictionary in part[1]:
			for k: String in i.get("needs", {}):
				var missing: int = i.needs[k] - done[k]
				if missing > 0 and (out.is_empty() or missing < out.missing):
					out = { part = part[0], item = i, need = k, missing = missing }
	return out


## A challenge's result in its own unit. `words`: ui_strings.json.
static func result_text(kind: String, n: float, words: Dictionary) -> String:
	match kind:
		"chain": return "%d %s" % [n, words.links]
		"hold": return "%.1f s" % n
		"precision": return "%d %s" % [n, words.points]
		"time": return "%d:%04.1f" % [int(n / 60.0), fmod(n, 60.0)]
	return grouped(n)


## A challenge's best and the one from before the scoring changed, each with its medal, "" for none.
static func best_text(c: Challenge, words: Dictionary) -> String:
	var t: Dictionary = words.zone
	var out: Array[String] = []
	for b: Array in [[t.best, c.best, c.tier_for(c.best)], [t.old, c.old_best, c.old_medal]]:
		if b[1] > 0.0:
			out.append("%s %s (%s)" % [b[0], result_text(c.kind, b[1], words), t[b[2]] if b[2] else t.none])
	return "  ·  ".join(out)


## The parts of a drift score in whole points that add up to the whole score shown.
static func whole_parts(of: Challenge.Outcome) -> Dictionary[String, int]:
	var out: Dictionary[String, int] = {}
	for part: String in of.parts:
		out[part] = roundi(of.parts[part])
	var most := "angle" if out.angle >= out.speed else "speed"
	out[most] += roundi(of.score) - (out.angle + out.speed + out.edge + out.links - out.knocks)
	return out


## A whole number with commas between the thousands.
static func grouped(n: float) -> String:
	var text := str(roundi(n))
	var i := text.length() - 3
	while i > 0:
		text = text.insert(i, ",")
		i -= 3
	return text
