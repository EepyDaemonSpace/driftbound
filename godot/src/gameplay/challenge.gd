class_name Challenge
extends RefCounted
## One challenge along a stretch of road, or for `hold` in a round area (GDD 7.6, 7.7). A run starts by crossing the
## start line forward and ends past the finish, too far from the road, or after no new ground for a while. A drift
## score counts only on new ground, so circling on the spot earns nothing. A hold run starts with begin() and lasts a
## fixed time.

const TIERS: Array[String] = ["bronze", "silver", "gold", "elite"]
enum End { FINISHED, LEFT, STALLED }

## How a run ended, what it scored and the medal it earned, "" for none.
class Outcome:
	var how: End
	var score: float
	var tier: String
	var record: bool
	## For a drift score: where its points came from, as DriftScoring.parts; else empty.
	var parts := {}

var name: String
## What is measured: `drift` points, `chain` linked drifts in one combo, `hold` the longest drift in seconds,
## `precision` clipping points hit, or `time` seconds taken.
var kind: String
var route: Route
## The marks for each medal.
var tiers: Dictionary
var running := false
## Meters covered in this run.
var progress := 0.0
## Seconds since the run began.
var time := 0.0
## The last finished or broken run, until the next one starts; else null.
var result: Outcome
## Best finished run, those of earlier visits included; 0 for none.
var best := 0.0
## Best run and medal from before the scoring changed; 0 and "" for none.
var old_best := 0.0
var old_medal := ""
## Which clipping points this run has hit.
var clipped: Array[bool] = []
## True when a lower result is the better one.
var low_wins: bool:
	get: return kind == "time"
## How far the run has come, 0 to 1.
var share: float:
	get: return time / window_s if kind == "hold" else progress / route.length
## Seconds a hold run lasts.
var window_s: float:
	get: return _c.hold_window_s
## The medal held, or "". One won under older scoring still counts.
var medal: String:
	get:
		var now := tier_for(best) if best > 0.0 else ""
		return now if TIERS.find(now) > TIERS.find(old_medal) else old_medal

var _c: Dictionary
var _banked_before := 0.0
var _parts_before := {}
var _most := 0.0
var _idle := 0.0
## Progress when `_idle` last began: a car pushing at a post creeps, so only a whole meter counts as moving on.
var _mark := 0.0
## Meters past the start line one step ago, or NAN just after the car was moved.
var _past := NAN


## `d`: a challenge of the course data; `config`: the `zone` part of gameplay_drift.json.
func _init(d: Dictionary, its_route: Route, config: Dictionary) -> void:
	name = d.name
	kind = d.kind
	tiers = d.tiers
	route = its_route
	_c = config
	clipped.resize(route.clips.size())


## True when a result reaches a medal's mark.
func reaches(value: float, mark: float) -> bool:
	return value <= mark if low_wins else value >= mark


## The best medal a result earns, "" for none.
func tier_for(value: float) -> String:
	var out := ""
	for t in TIERS:
		if reaches(value, tiers[t]):
			out = t
	return out


## This run's result so far; for a drift score the open combo is included.
func score(s: DriftScoring) -> float:
	match kind:
		"drift": return s.banked - _banked_before + s.pending * s.multiplier
		"precision": return clipped.count(true)
		"time": return time
	return _most


## The car was put somewhere else. `restart` also drops the run.
func moved(restart: bool) -> void:
	_past = NAN
	if restart:
		running = false
		result = null
		progress = 0.0


## Starts a run now.
func begin(scoring: DriftScoring) -> void:
	scoring.settle() # points from before the line stay out of the run
	running = true
	result = null
	progress = 0.0
	time = 0.0
	_idle = 0.0
	_mark = 0.0
	_most = 0.0
	clipped.fill(false)
	_banked_before = scoring.banked
	_parts_before = scoring.parts.duplicate()


## Follows the car for one step. Returns the challenge's share in the score rate, 0 or 1.
func update(dt: float, x: float, z: float, scoring: DriftScoring) -> float:
	if not running:
		if kind == "hold" or not _starts(x, z):
			return 1.0
		begin(scoring)
	time += dt
	if kind == "chain":
		_most = maxf(_most, scoring.links)
	if kind == "hold":
		_most = maxf(_most, scoring.held)
		if Vector2(x - route.start.x, z - route.start.z).length() > route.half_width:
			return _end(End.LEFT, scoring)
		return _end(End.FINISHED, scoring) if time >= window_s else 1.0
	if scoring.drifting:
		for i in route.clips.size():
			if route.clips[i].distance_to(Vector2(x, z)) < _c.clip_radius_m:
				clipped[i] = true
	var near := _nearest(x, z)
	if near.x > _c.corridor_m:
		return _end(End.LEFT, scoring)
	# The line only counts from the last tenth of the way, or a round trip would end where it starts.
	if near.y >= route.length - 0.001 and progress > route.length * 0.9:
		progress = route.length
		return _end(End.FINISHED, scoring)
	var fresh := near.y > progress
	progress = maxf(progress, near.y)
	if progress >= _mark + 1.0:
		_mark = progress
		_idle = 0.0
	_idle += dt
	if _idle > _c.stall_s:
		return _end(End.STALLED, scoring)
	return 1.0 if fresh or kind != "drift" else 0.0


func _starts(x: float, z: float) -> bool:
	var to := Vector2(x - route.start.x, z - route.start.z)
	var ahead := Vector2(-sin(route.start.y), -cos(route.start.y))
	var past := to.dot(ahead)
	var before := _past
	_past = past
	return not is_nan(before) and before < 0.0 and past >= 0.0 and absf(to.cross(ahead)) <= route.half_width + 1.0


func _end(how: End, scoring: DriftScoring) -> float:
	if kind == "drift":
		scoring.settle()
	result = Outcome.new()
	result.how = how
	result.score = score(scoring)
	if kind == "drift":
		for part: String in scoring.parts:
			result.parts[part] = scoring.parts[part] - _parts_before[part]
	var finished := how == End.FINISHED
	result.tier = tier_for(result.score) if finished else ""
	result.record = finished and result.score > 0.0 and (best == 0.0 or (result.score < best if low_wins else result.score > best))
	if result.record:
		best = result.score
	running = false
	_past = NAN
	return 1.0


## The nearest point of the route within reach of what is already covered: how far off it the car is (x), and how far
## along (y).
func _nearest(x: float, z: float) -> Vector2:
	var here := Vector2(x, z)
	var least := INF
	var along := 0.0
	for i in route.line.size() - 1:
		if route.at[i] > progress + 60.0:
			break # a round trip starts and ends in the same place, and hairpins lie side by side
		var a := Vector2(route.line[i].x, route.line[i].z)
		var way := Vector2(route.line[i + 1].x, route.line[i + 1].z) - a
		var t := clampf((here - a).dot(way) / maxf(way.length_squared(), 1e-9), 0.0, 1.0)
		var d := here.distance_to(a + way * t)
		if d < least:
			least = d
			along = lerpf(route.at[i], route.at[i + 1], t)
	return Vector2(least, along)
