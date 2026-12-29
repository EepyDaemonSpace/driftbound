class_name TireEffects
extends Node3D
## Tire smoke, dust, spray and skid marks (GDD 10.3). Both have a fixed number of pieces and reuse the oldest.

const DATA := "res://data/effects.json"
## Puffs at full quality, and how many of them a car sliding on the spot keeps in the air.
const PUFFS := 200
const STANDING := 130
const MARK_HEIGHT := 0.012
## Smoke this near the camera fades out: it would hide the road, and covers the most pixels.
const CLEAR_M := 2.5
## Numbers for each instance of a MultiMesh: matrix rows, color, custom data.
const FLOATS := 20
const TO_SUN := Vector3(0.4967, 0.5, 0.7094)


## One puff of smoke, dust or spray.
class Puff:
	var at := Vector3.ZERO
	var velocity := Vector3.ZERO
	var size := 0.0
	var growth := 0.0
	var age := 1.0
	var life := 0.0
	var alpha := 0.0
	var color := Color.WHITE
	## Sunlight that gets to it through the other puffs, 0 to 1.
	var sunlit := 1.0
	var away := 0.0

	## Opacity now: a quick fade in, then a slow fade out. 0 once it is gone.
	func opacity() -> float:
		if age >= life:
			return 0.0
		var t := age / life
		return alpha * minf(1.0, t / 0.12) * pow(1.0 - t, 1.4)


## The end of the mark a wheel is drawing: both corners and how dark.
class MarkEnd:
	var left: Vector3
	var right: Vector3
	var dark: float


var puffs: Array[Puff] = []
## Marks drawn since the start.
var marks := 0

var _cfg: Dictionary = JSON.parse_string(FileAccess.get_file_as_string(DATA))
var _car: Car
var _random := RandomNumberGenerator.new()
var _due := PackedFloat32Array([0.0, 0.0, 0.0, 0.0])
var _share := 1.0
var _ends: Array[MarkEnd] = [null, null, null, null]
var _next := 0
var _turn := 0
## Fewer puffs are thicker, so every graphics level shows about as much smoke.
var _density := 1.0
var _shell: Array[Plane] = []
## The smoke in the open and the smoke seen through the car's windows.
var _looks: Array[ShaderMaterial] = []
var _smoke := MultiMeshInstance3D.new()
var _rubber := MultiMeshInstance3D.new()


func _init(car: Car) -> void:
	process_physics_priority = 2 # after the car
	_car = car
	_shell = shell(_cfg.smoke_free)
	var quad := QuadMesh.new()
	quad.material = load("res://src/effects/smoke.tres")
	quad.material.next_pass = quad.material.duplicate()
	quad.material.next_pass.shader = load("res://src/effects/smoke_behind_glass.gdshader")
	_looks.assign([quad.material, quad.material.next_pass])
	for look in _looks:
		look.render_priority = 1 # over the marks and the windows
	_smoke.multimesh = _many(quad, PUFFS)
	var piece := QuadMesh.new()
	piece.material = ShaderMaterial.new()
	(piece.material as ShaderMaterial).shader = load("res://src/effects/skid_marks.gdshader")
	_rubber.multimesh = _many(piece, _cfg.marks.segments)
	for look: MultiMeshInstance3D in [_rubber, _smoke]:
		look.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		look.gi_mode = GeometryInstance3D.GI_MODE_DISABLED
		look.physics_interpolation_mode = Node.PHYSICS_INTERPOLATION_MODE_OFF
		add_child(look)
	set_quality(1.0)


## `share` of the full number of puffs, 0 to 1.
func set_quality(share: float) -> void:
	_share = share
	puffs.clear()
	for i in roundi(PUFFS * share):
		puffs.append(Puff.new())
	_next = 0
	_density = pow(1.0 / share, 0.8)
	for look in _looks:
		look.set_shader_parameter("steps", 3 if share < 0.6 else 4)


## After the car was put somewhere else: no mark is drawn across the jump.
func reset() -> void:
	_ends.fill(null)
	for p in puffs:
		p.age = p.life


func _physics_process(dt: float) -> void:
	for i in 4:
		var w := _car.wheels[i]
		var strength := Slide.strength(_car, w)
		_emit(w, i, strength, dt)
		_mark(w, i, strength)


func _process(dt: float) -> void:
	var drag := exp(-1.6 * dt)
	for p in puffs:
		if p.age < p.life:
			p.age += dt
			p.at += p.velocity * dt
			p.velocity *= drag
			p.size += p.growth * dt
	_shade()
	_draw()


func _emit(w: Wheel, i: int, strength: float, dt: float) -> void:
	if not w.grounded:
		return
	var s: Dictionary = _cfg.surfaces[w.surface_name]
	var amount: float = maxf(strength, s.rolling * minf(1.0, _car.speed / 20.0))
	# Enough for the time, or for the way the wheel went, so a fast slide leaves a trail and not single balls.
	var fast := minf(1.0, _car.speed / 20.0)
	var size: float = s.size_m * (1.0 + fast * 0.3)
	var way := _car.linear_velocity * dt
	var add := maxf(amount * s.per_s * dt * STANDING * _share / 400.0, minf(1.0, amount * 3.0) * way.length() / (size * _cfg.trail_gap / _share))
	_due[i] += add
	while _due[i] >= 1.0:
		_due[i] -= 1.0
		var p := puffs[_next]
		_next = (_next + 1) % puffs.size()
		var thrown: float = -w.spin * _car.def.wheel_radius_m * 0.06
		p.at = w.contact - way * minf(1.0, _due[i] / add) + w.left * _random.randf_range(-0.5, 0.5) * _cfg.marks.width_m + Vector3.UP * size * 0.35
		p.velocity = _car.linear_velocity * 0.3 + w.forward * thrown + Vector3(_random.randf_range(-0.45, 0.45), 0.0, _random.randf_range(-0.45, 0.45))
		p.velocity.y = s.rise_mps * _random.randf_range(0.6, 1.4)
		p.size = size * _random.randf_range(0.8, 1.2)
		p.growth = s.growth_mps * _random.randf_range(0.8, 1.2)
		p.age = 0.0
		p.life = s.life_s * _random.randf_range(0.7, 1.3)
		p.alpha = s.alpha * (0.4 + 0.6 * amount) * (1.0 - 0.55 * fast) # a trail's puffs overlap
		p.color = Color8(int(s.color[0]), int(s.color[1]), int(s.color[2])).srgb_to_linear()
		p.sunlit = 0.8


func _mark(w: Wheel, i: int, strength: float) -> void:
	var t: Dictionary = _cfg.marks
	var last := _ends[i]
	if not w.grounded or strength < t.min_strength:
		_ends[i] = null
		return
	if last and w.contact.distance_to((last.left + last.right) / 2.0) < t.spacing_m:
		return
	var s: Dictionary = _cfg.surfaces[w.surface_name]
	var end := MarkEnd.new()
	var half: Vector3 = w.left * t.width_m / 2.0
	end.left = w.contact + half + Vector3.UP * MARK_HEIGHT
	end.right = w.contact - half + Vector3.UP * MARK_HEIGHT
	end.dark = s.mark_alpha * strength
	if last:
		var m := _rubber.multimesh
		var slot := marks % m.instance_count
		m.set_instance_transform(slot, Transform3D(last.left, last.right, end.left, end.right))
		m.set_instance_color(slot, Color8(int(s.mark[0]), int(s.mark[1]), int(s.mark[2])).srgb_to_linear())
		m.set_instance_custom_data(slot, Color(last.dark, end.dark, 0.0, 0.0))
		marks += 1
		m.visible_instance_count = mini(marks, m.instance_count)
	_ends[i] = end


## Works out how much smoke stands between each puff and the sun. An eighth of the puffs per frame keeps it cheap.
func _shade() -> void:
	var alive := puffs.filter(func(p: Puff) -> bool: return p.age < p.life)
	for i in range(_turn, alive.size(), 8):
		var p: Puff = alive[i]
		var smoke := 0.0
		for o: Puff in alive:
			var to := o.at - p.at
			var along := to.dot(TO_SUN)
			if along > 0.0:
				smoke += maxf(0.0, 1.0 - (to.length_squared() - along * along) / (o.size * o.size / 4.0)) * o.opacity()
		p.sunlit += (exp(-0.55 * smoke) - p.sunlit) * 0.6
	_turn = (_turn + 1) % 8


## Sends this frame's puffs to the graphics card, the farthest first.
func _draw() -> void:
	var camera := get_viewport().get_camera_3d()
	if camera == null:
		return
	var eye := camera.global_position
	var model := _car.get_global_transform_interpolated() * Transform3D(Basis.IDENTITY, Vector3(0.0, -_car.def.com_height_m, (_car.def.front_weight_fraction - 0.5) * _car.def.wheelbase_m))
	var walls := PackedVector4Array()
	for side in _shell:
		var wall := model * side
		walls.append(Vector4(wall.normal.x, wall.normal.y, wall.normal.z, wall.d))
	for look in _looks:
		look.set_shader_parameter("car", walls)
	var seen: Array[Puff] = []
	for p in puffs:
		if p.age < p.life:
			p.away = p.at.distance_to(eye)
			if p.away > p.size / 2.0 + 0.4:
				seen.append(p)
	seen.sort_custom(func(a: Puff, b: Puff) -> bool: return a.away > b.away)
	var out := PackedFloat32Array()
	out.resize(PUFFS * FLOATS)
	for i in seen.size():
		var p := seen[i]
		var o := i * FLOATS
		# Matrix rows: the columns are (radius, seed, age), (sunlight, 0, 0), (0, 0, 0) and the middle.
		out[o] = p.size / 2.0
		out[o + 1] = p.sunlit
		out[o + 3] = p.at.x
		out[o + 4] = p.life # as good a seed as any
		out[o + 7] = p.at.y
		out[o + 8] = p.age / p.life
		out[o + 11] = p.at.z
		out[o + 12] = p.color.r
		out[o + 13] = p.color.g
		out[o + 14] = p.color.b
		out[o + 15] = minf(1.0, p.opacity() * _density * clampf((p.away - p.size / 2.0 - 0.4) / CLEAR_M, 0.0, 1.0))
	_smoke.multimesh.buffer = out
	_smoke.multimesh.visible_instance_count = seen.size()


## The planes around the parts of the car that smoke stays out of, six for each, facing out, from the ground midway
## between the axles. A part's `low` and `high` edge are each [height, half width, front, back], m; the front is negative.
static func shell(parts: Array) -> Array[Plane]:
	var out: Array[Plane] = []
	for part: Dictionary in parts:
		var a: Array = part.low
		var b: Array = part.high
		var up: float = b[0] - a[0]
		out.append(Plane(Vector3.UP, b[0]))
		out.append(Plane(Vector3.DOWN, -a[0]))
		for side: float in [-1.0, 1.0]:
			out.append(Plane(Vector3(side * up, a[1] - b[1], 0.0).normalized(), Vector3(side * a[1], a[0], 0.0)))
		out.append(Plane(Vector3(0.0, b[2] - a[2], -up).normalized(), Vector3(0.0, a[0], a[2])))
		out.append(Plane(Vector3(0.0, a[3] - b[3], up).normalized(), Vector3(0.0, a[0], a[3])))
	return out


static func _many(mesh: Mesh, count: int) -> MultiMesh:
	var m := MultiMesh.new()
	m.transform_format = MultiMesh.TRANSFORM_3D
	m.use_colors = true
	m.use_custom_data = true
	m.mesh = mesh
	m.instance_count = count
	m.visible_instance_count = 0
	m.custom_aabb = AABB(Vector3.ONE * -2000.0, Vector3.ONE * 4000.0) # they can be anywhere
	return m
