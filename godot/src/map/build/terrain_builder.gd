class_name TerrainBuilder
extends RefCounted
## Shapes the ground from the course data. Roads and pads set the height where they run; the rest settles smoothly
## between them and the hills, like a sheet laid over it all. Never below 0. Takes several seconds, so tools/build_map.gd
## runs it once and saves the result.

## Rounds of settling. The ground hangs from fixed roads, so its shape stops changing well before this.
const ROUNDS := 160
const OVERSHOOT := 1.7
## How strongly open ground follows its hills instead of the roads beside it; smaller makes longer banks.
const HILL_PULL := 0.02
## An open road's height eases into an earlier road over this distance, m.
const JOIN_EASE := 30.0
const FREE := 0
const PAD := 1
const ROAD := 2


## Makes the ground, and fits the ends of the course's roads to the roads they meet.
static func build(course: Course) -> Terrain:
	var t := Terrain.new()
	var d: Dictionary = course.data.terrain
	var bounds: Dictionary = course.data.bounds
	var cell: float = d.cell_m
	t.cell = cell
	t.x0 = bounds.min_x
	t.z0 = bounds.min_z
	t.columns = ceili((bounds.max_x - bounds.min_x) / cell)
	t.rows = ceili((bounds.max_z - bounds.min_z) / cell)
	var wide := t.columns + 1
	var count := wide * (t.rows + 1)
	var h := PackedFloat32Array()
	h.resize(count)
	var held := PackedByteArray()
	held.resize(count)
	var flat := cell * 1.45 # a whole cell past the edge, corner to corner, so no paved triangle bends down the bank
	for p: Dictionary in course.data.pads:
		for i in _points(t, p.x - p.width / 2.0 - flat, p.x + p.width / 2.0 + flat, p.z - p.depth / 2.0 - flat, p.z + p.depth / 2.0 + flat):
			held[i] = PAD
			h[i] = p.get("height", 0.0)
	for i in count:
		if i % wide == 0 or i % wide == wide - 1 or i < wide or i >= count - wide:
			held[i] = PAD
	for r in course.roads.size():
		_join_ends(course.roads, r, cell)
		_lay_road(t, course.roads[r], flat, h, held)
	var hill := PackedFloat32Array()
	hill.resize(count)
	for m: Dictionary in d.hills:
		for i in _points(t, m.x - m.radius, m.x + m.radius, m.z - m.radius, m.z + m.radius):
			var away: float = (t.x0 + (i % wide) * cell - m.x) ** 2 + (t.z0 + (i / wide) * cell - m.z) ** 2
			hill[i] += m.height * maxf(0.0, 1.0 - away / m.radius ** 2) ** 2
	_settle(h, held, hill, wide)
	t.heights = h
	return t


static func _lay_road(t: Terrain, road: Road, flat: float, h: PackedFloat32Array, held: PackedByteArray) -> void:
	var reach := road.half_width + flat
	var wide := t.columns + 1
	var near: Dictionary[int, float] = {}
	for s in road.pieces():
		var a := road.line[s]
		var b := road.line[road.step(s, 1)]
		var dx := b.x - a.x
		var dz := b.z - a.z
		for i in _points(t, minf(a.x, b.x) - reach, maxf(a.x, b.x) + reach, minf(a.z, b.z) - reach, maxf(a.z, b.z) + reach):
			var mine := near.has(i)
			if held[i] != FREE and not mine:
				continue # pads and earlier roads keep their ground
			var x := t.x0 + (i % wide) * t.cell
			var z := t.z0 + (i / wide) * t.cell
			var along := clampf(((x - a.x) * dx + (z - a.z) * dz) / maxf(dx * dx + dz * dz, 1e-9), 0.0, 1.0)
			var away := Vector2(x - a.x - dx * along, z - a.z - dz * along).length()
			if away > reach or (mine and away >= near[i]):
				continue
			near[i] = away
			held[i] = ROAD
			h[i] = maxf(0.0, a.y + (b.y - a.y) * along)


static func _settle(h: PackedFloat32Array, held: PackedByteArray, hill: PackedFloat32Array, wide: int) -> void:
	var open := PackedInt32Array()
	for i in h.size():
		if held[i] == FREE:
			h[i] = hill[i]
			open.append(i)
	var pull := 4.0 * HILL_PULL
	for _round in ROUNDS:
		for i in open:
			var rest := (h[i - 1] + h[i + 1] + h[i - wide] + h[i + wide] + pull * hill[i]) / (4.0 + pull)
			h[i] = maxf(0.0, h[i] + OVERSHOOT * (rest - h[i]))


## The numbers of the grid points inside a rectangle.
static func _points(t: Terrain, xa: float, xb: float, za: float, zb: float) -> PackedInt32Array:
	var out := PackedInt32Array()
	for r in range(maxi(0, ceili((za - t.z0) / t.cell)), mini(t.rows, floori((zb - t.z0) / t.cell)) + 1):
		for c in range(maxi(0, ceili((xa - t.x0) / t.cell)), mini(t.columns, floori((xb - t.x0) / t.cell)) + 1):
			out.append(r * (t.columns + 1) + c)
	return out


## An open road takes the height of an earlier road where they meet, and leaves it gently.
static func _join_ends(roads: Array[Road], number: int, cell: float) -> void:
	var road := roads[number]
	if road.closed:
		return
	var n := road.line.size()
	for backward: bool in [false, true]:
		var tip := road.line[n - 1 if backward else 0]
		for other in roads.slice(0, number):
			if other.nearest(tip.x, tip.z).x > other.half_width:
				continue
			var gap := 0.0
			var left := 0.0
			for k in n:
				var i := n - 1 - k if backward else k
				var p := road.line[i]
				if left == 0.0:
					var on: Vector2 = other.nearest(p.x, p.z)
					if on.x <= other.half_width + cell * 1.45:
						gap = on.y - p.y
						road.line[i].y = on.y
						continue
				var last := road.line[i + 1 if backward else i - 1]
				left += Vector2(p.x - last.x, p.z - last.z).length()
				road.line[i].y += gap * smoothstep(0.0, 1.0, 1.0 - left / JOIN_EASE)
			break
