class_name MapBuilder
extends RefCounted
## Turns the course data into the finished map: everything seen and everything solid, as one scene. Slow, so
## tools/build_map.gd runs it once and saves the result; the game only loads that.

const SCENE := "res://assets/world/sandbox.scn"
const GROUND := "res://assets/world/sandbox_ground.res"
const MATERIALS := "res://assets/materials/%s.tres"
const BUILDING := "res://assets/buildings/building_%s.glb"
const PLANTS := "res://assets/plants/plants.glb"
const CARDS := "res://data/plant_cards.json"
const TEXTS := "res://data/ui_strings.json"

const LAYER_STATIC := 1
const LAYER_CAR := 2
const LAYER_PROP := 4
## Also on what hides the car from the camera.
const LAYER_WALL := 8

## Plants are drawn together in squares this wide, m; grass in smaller ones because it is only drawn close by.
const PLANT_SQUARE := 45.0
const GRASS_SQUARE := 24.0
## A bush is an extra: a quality level may leave some out, so they are kept apart in this many shares.
const BUSH_SHARES := 2
const SEEDS := [3, 8]
const SIGN_BLUE := Color("1b4a8f")
const SIGN_WHITE := Color("f6f6f2")
const BOARD_DARK := Color("1f2830")
const BOARD_RED := Color("d9542f")
const BOARD_TEXT := Color("f4f0e4")

var _course: Course
var _side: Roadside
var _planter: Planter
var _root := Node3D.new()
var _solids: StaticBody3D
var _shapes: Dictionary[String, Mesh] = {}


## Builds the whole map and saves it.
static func build() -> void:
	var data := Course.read()
	var course := Course.new(data)
	course.terrain = TerrainBuilder.build(course)
	course.terrain.set_meta("source", source())
	var b := MapBuilder.new()
	b._course = course
	b._side = Roadside.new(course)
	b._planter = Planter.new(course, b._side)
	b._planter.plant_groves()
	var trunks := PackedVector2Array()
	for p in b._planter.plants:
		if p.solid > 0.0 and p.kind != "rock":
			trunks.append(Vector2(p.x, p.z))
	course.terrain.set_meta("trunks", trunks) # so the game can hear how deep in the forest the car is
	ResourceSaver.save(course.terrain, GROUND, ResourceSaver.FLAG_COMPRESS)
	b._make()
	var scene := PackedScene.new()
	scene.pack(b._root)
	ResourceSaver.save(scene, SCENE, ResourceSaver.FLAG_COMPRESS)
	b._root.free()


## A fingerprint of the data the map is made from, to notice when the saved map is out of date.
static func source() -> String:
	return (FileAccess.get_file_as_string(Course.DATA) + FileAccess.get_file_as_string(Roadside.DATA)).replace("\r", "").md5_text()


func _make() -> void:
	_root.name = "Sandbox"
	var models: Node = (load(PLANTS) as PackedScene).instantiate()
	for m: MeshInstance3D in models.find_children("*", "MeshInstance3D", true, false):
		_shapes[m.name] = m.mesh.duplicate()
		_shapes[m.name].surface_set_material(0, _material("grass_tufts" if m.name.begins_with("grass") else "foliage"))
	models.free()
	_draw_ground()
	_draw_buildings()
	_draw_gates_and_signs()
	_draw_plants()
	_draw_grass()
	_draw_posts_and_rails()
	_draw_fence()
	_make_solid()


func _material(name: String) -> Material:
	return load(MATERIALS % name)


func _group(name: String) -> Node3D:
	var n := Node3D.new()
	n.name = name
	return _keep(n, _root)


func _keep(n: Node, parent: Node) -> Node:
	parent.add_child(n)
	n.owner = _root
	return n


func _draw(mesh: Mesh, material: String, parent: Node, name: String, at := Transform3D.IDENTITY) -> MeshInstance3D:
	var m := MeshInstance3D.new()
	m.name = name
	m.mesh = mesh
	m.material_override = _material(material)
	m.transform = at
	m.gi_mode = GeometryInstance3D.GI_MODE_STATIC
	return _keep(m, parent)


func _draw_ground() -> void:
	var parent := _group("Ground")
	for piece in GroundMesh.new(_course).meshes():
		var m := _draw(piece.mesh, piece.material, parent, piece.name)
		if piece.material != _course.data.base_surface:
			m.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF


func _draw_buildings() -> void:
	var parent := _group("Buildings")
	var texts: Dictionary = JSON.parse_string(FileAccess.get_file_as_string(TEXTS))
	for b: Dictionary in _course.data.get("buildings", []):
		var turn := Basis(Vector3.UP, PI if b.get("turned", false) else 0.0)
		var model: Node = (load(BUILDING % b.kind) as PackedScene).instantiate()
		var mesh: Mesh = (model.find_children("*", "MeshInstance3D", true, false)[0] as MeshInstance3D).mesh
		model.free()
		var m := _draw(mesh, "building", parent, b.kind, Transform3D(turn, Vector3(b.x, _course.footing(b).y, b.z)))
		if b.kind == "garage":
			_board(m, texts.garage_sign, Vector3(0.0, 5.85, -8.64), 12.2, 1.52)
			var lamp := OmniLight3D.new()
			lamp.name = "GarageLight"
			lamp.light_color = Color(1.0, 0.93, 0.8)
			lamp.light_energy = 3.0
			lamp.omni_range = 15.0
			lamp.position = Vector3(0.0, 4.4, -2.0)
			lamp.shadow_enabled = true
			_keep(lamp, m)
		elif b.kind == "gas_station":
			_board(m, texts.station_sign, Vector3(0.0, 4.55, -4.62), 10.0, 0.8)
	for i in _side.walls.size():
		_draw(SolidMesh.retaining_wall(_side.walls[i]), "building", parent, "RetainingWall%d" % i)


## A lit name board that faces -z, `middle` relative to its parent.
func _board(parent: Node, words: String, middle: Vector3, width: float, height: float) -> void:
	var back := Basis(Vector3.UP, PI)
	_plate(parent, BOARD_DARK, Transform3D(back, middle), width, height)
	_plate(parent, BOARD_RED, Transform3D(back, middle + Vector3(0.0, -height * 0.44, -0.004)), width, height * 0.12)
	_words(parent, words, Transform3D(back, middle + Vector3(0.0, height * 0.05, -0.012)), height * 0.66, width * 0.95, BOARD_TEXT)


func _plate(parent: Node, color: Color, at: Transform3D, width: float, height: float) -> void:
	var quad := QuadMesh.new()
	quad.size = Vector2(width, height)
	quad.material = _paint(color)
	var m := MeshInstance3D.new()
	m.name = "Board"
	m.mesh = quad
	m.transform = at
	m.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_keep(m, parent)


var _paints: Dictionary[Color, StandardMaterial3D] = {}

## Sign paint, a little lit so that it reads in the shade.
func _paint(color: Color) -> StandardMaterial3D:
	if not _paints.has(color):
		var m := StandardMaterial3D.new()
		m.albedo_color = color
		m.roughness = 0.6
		m.emission_enabled = true
		m.emission = color
		m.emission_energy_multiplier = 0.35
		_paints[color] = m
	return _paints[color]


## Words that face +z, `height` tall from line to line, m, and squeezed to fit a width.
func _words(parent: Node, words: String, at: Transform3D, height: float, width: float, color: Color, align := HORIZONTAL_ALIGNMENT_CENTER) -> void:
	var l := Label3D.new()
	l.name = "Words"
	l.text = words
	l.font_size = 96
	l.outline_size = 10 # bolder letters
	l.outline_modulate = color
	l.modulate = color
	var wide := ThemeDB.fallback_font.get_string_size(words, HORIZONTAL_ALIGNMENT_LEFT, -1, 96).x
	l.pixel_size = minf(height / 130.0, width / wide)
	l.horizontal_alignment = align
	l.transform = at
	l.shaded = false
	l.alpha_cut = Label3D.ALPHA_CUT_DISABLED
	l.texture_filter = BaseMaterial3D.TEXTURE_FILTER_LINEAR_WITH_MIPMAPS_ANISOTROPIC
	l.visibility_range_end = 220.0
	_keep(l, parent)


func _draw_gates_and_signs() -> void:
	var parent := _group("Signs")
	var texts: Dictionary = JSON.parse_string(FileAccess.get_file_as_string(TEXTS))
	var frames: Dictionary[float, Mesh] = {}
	for i in _course.routes.size():
		var r := _course.routes[i]
		if r.length == 0.0:
			continue
		if not frames.has(r.half_width):
			frames[r.half_width] = SolidMesh.gate(r.half_width)
		for last: bool in [false, true]:
			var g := r.finish if last else r.start
			var at := Transform3D(Basis(Vector3.UP, g.y + PI), Vector3(g.x, _course.height(g.x, g.z), g.z)) # the board faces the cars that come
			var m := _draw(frames[r.half_width], "building", parent, "Gate%d%s" % [i, "Finish" if last else "Start"], at)
			_board(m, "%s  ·  %s" % [(_course.data.challenges[i].name as String).to_upper(), texts.zone.finish if last else texts.zone.start], Vector3(0.0, 6.0, -0.13), 12.0, 1.5)
	var frame := SolidMesh.sign_frame()
	var half := SolidMesh.BOARD_HALF
	var tall := SolidMesh.BOARD_HIGH - SolidMesh.BOARD_LOW
	for s in _side.signs:
		var m := _draw(frame, "building", parent, "RouteSign", Transform3D(Basis(Vector3.UP, s.heading), Vector3(s.x, s.y, s.z)))
		var middle := (SolidMesh.BOARD_HIGH + SolidMesh.BOARD_LOW) / 2.0
		_plate(m, SIGN_WHITE, Transform3D(Basis.IDENTITY, Vector3(0.0, middle, 0.02)), half * 2.0 - 0.1, tall - 0.1)
		_plate(m, SIGN_BLUE, Transform3D(Basis.IDENTITY, Vector3(0.0, middle, 0.025)), half * 2.0 - 0.17, tall - 0.17)
		var row: float = (tall - 0.2) / s.rows.size()
		for k in s.rows.size():
			var arrow: String = s.rows[k][1]
			var y: float = SolidMesh.BOARD_HIGH - 0.1 - row * (k + 0.5)
			var to_right := arrow == "right"
			var turn := 0.0 if arrow == "ahead" else -PI / 2.0 if to_right else PI / 2.0
			_draw_arrow(m, Transform3D(Basis(Vector3.BACK, turn), Vector3((half - 0.36) * (1.0 if to_right else -1.0), y, 0.035)))
			_words(m, s.rows[k][0], Transform3D(Basis.IDENTITY, Vector3((half - 0.68) * (1.0 if to_right else -1.0), y, 0.035)), 0.42, half * 2.0 - 0.95, SIGN_WHITE,
					HORIZONTAL_ALIGNMENT_RIGHT if to_right else HORIZONTAL_ALIGNMENT_LEFT)


var _arrow: ArrayMesh

## An arrow that points up.
func _draw_arrow(parent: Node, at: Transform3D) -> void:
	if not _arrow:
		var shape := PackedVector2Array([Vector2(-0.04, -0.19), Vector2(-0.04, 0.02), Vector2(-0.15, -0.09), Vector2(-0.15, 0.02), Vector2(0.0, 0.18), Vector2(0.15, 0.02), Vector2(0.15, -0.09), Vector2(0.04, 0.02), Vector2(0.04, -0.19)])
		var tool := SurfaceTool.new()
		tool.begin(Mesh.PRIMITIVE_TRIANGLES)
		tool.set_normal(Vector3.BACK)
		for p in shape:
			tool.add_vertex(Vector3(p.x, p.y, 0.0))
		for i in Geometry2D.triangulate_polygon(shape):
			tool.add_index(i)
		_arrow = tool.commit()
		var paint: StandardMaterial3D = _paint(SIGN_WHITE).duplicate()
		paint.cull_mode = BaseMaterial3D.CULL_DISABLED
		_arrow.surface_set_material(0, paint)
	var m := MeshInstance3D.new()
	m.name = "Arrow"
	m.mesh = _arrow
	m.transform = at
	m.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_keep(m, parent)


## Draws many of one shape, in squares of land so that those out of view cost nothing. `group` lets the quality
## settings find them.
func _scatter(parent: Node, name: String, mesh: Mesh, places: Array[Transform3D], square: float, group: String, shadows: bool, custom: Array[Color] = []) -> void:
	var squares: Dictionary[Vector2i, PackedInt32Array] = {}
	for i in places.size():
		var key := Vector2i(floori(places[i].origin.x / square), floori(places[i].origin.z / square))
		if not squares.has(key):
			squares[key] = PackedInt32Array()
		squares[key].append(i)
	for key in squares:
		var list := squares[key]
		var middle := Vector3((key.x + 0.5) * square, places[list[0]].origin.y, (key.y + 0.5) * square)
		var many := MultiMesh.new()
		many.transform_format = MultiMesh.TRANSFORM_3D
		many.use_custom_data = not custom.is_empty()
		many.mesh = mesh
		many.instance_count = list.size()
		for k in list.size():
			many.set_instance_transform(k, places[list[k]].translated(-middle))
			if many.use_custom_data:
				many.set_instance_custom_data(k, custom[list[k]])
		var m := MultiMeshInstance3D.new()
		m.name = "%s_%d_%d" % [name, key.x, key.y]
		m.multimesh = many
		m.position = middle
		m.add_to_group(group, true)
		if not shadows:
			m.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		_keep(m, parent)


func _draw_plants() -> void:
	var parent := _group("Plants")
	var cards: Array = JSON.parse_string(FileAccess.get_file_as_string(CARDS))
	var card_places: Array[Transform3D] = []
	var card_spots: Array[Color] = []
	var tool := SurfaceTool.new()
	tool.begin(Mesh.PRIMITIVE_TRIANGLES)
	for c: Vector2 in [Vector2(0, 0), Vector2(1, 1), Vector2(1, 0), Vector2(0, 0), Vector2(0, 1), Vector2(1, 1)]:
		tool.set_uv(c)
		tool.set_normal(Vector3.UP)
		tool.add_vertex(Vector3(c.x * 2.0 - 1.0, c.y, 0.0))
	var card := tool.commit()
	card.surface_set_material(0, _material("plant_card"))
	var kinds := ["cedar", "broadleaf", "bush", "rock"] # the order of the cards
	for k in kinds.size():
		var kind: String = kinds[k]
		var mine := _planter.plants.filter(func(p: Dictionary) -> bool: return p.kind == kind)
		for s in SEEDS.size():
			var shape := "%s_%d_" % [kind, SEEDS[s]]
			var spot: Dictionary = cards[k * 2 + s]
			var shares: Array[Array] = [[], []]
			for i in range(s, mine.size(), 2):
				var p: Dictionary = mine[i]
				var at := Vector3(p.x, p.y, p.z)
				shares[(i / 2) % BUSH_SHARES if kind == "bush" else 0].append(Transform3D(Basis(Vector3.UP, p.yaw).scaled(Vector3.ONE * p.size), at))
				card_places.append(Transform3D(Basis.from_scale(Vector3(spot.half * p.size, spot.height * p.size, spot.half * p.size)), at + Vector3.UP * spot.base * p.size))
				card_spots.append(Color(spot.u, spot.v, spot.du, spot.dv))
			for share in BUSH_SHARES:
				var places: Array[Transform3D] = []
				places.assign(shares[share])
				var extra := "_extra" if share > 0 else ""
				_scatter(parent, shape + "near" + extra, _shapes[shape + "near"], places, PLANT_SQUARE, "plants_near" + extra, true)
				_scatter(parent, shape + "far" + extra, _shapes[shape + "far"], places, PLANT_SQUARE, "plants_far" + extra, true)
	_scatter(parent, "cards", card, card_places, PLANT_SQUARE, "plants_cards", false, card_spots)


func _draw_grass() -> void:
	var parent := _group("Grass")
	var all := _planter.roadside_grass()
	for s in SEEDS.size():
		var places: Array[Transform3D] = []
		for i in range(s, all.size(), 2):
			places.append(all[i].translated(Vector3.UP * GroundMesh.BASE))
		_scatter(parent, "tufts_%d" % SEEDS[s], _shapes["grass_%d" % SEEDS[s]], places, GRASS_SQUARE, "grass", false)


func _draw_posts_and_rails() -> void:
	var parent := _group("Roadside")
	_scatter(parent, "posts", _shapes.post, _side.posts, PLANT_SQUARE * 2.0, "roadside", true)
	var rails: Array[Transform3D] = []
	for r in _side.rails:
		rails.append(_rail_place(r) * Transform3D(Basis.from_scale(Vector3(1.0, 1.0, r.length)), Vector3.ZERO))
	_scatter(parent, "rails", _shapes.rail, rails, PLANT_SQUARE * 2.0, "roadside", true)


static func _rail_place(r: Dictionary) -> Transform3D:
	return Transform3D(Basis(Vector3.UP, r.yaw) * Basis(Vector3.RIGHT, r.pitch), Vector3(r.x, r.y, r.z))


## The edge of the map.
func _fence() -> Array[AABB]:
	var b: Dictionary = _course.data.bounds
	var out: Array[AABB] = []
	for x: float in [b.min_x, b.max_x]:
		out.append(AABB(Vector3(x - 0.5, 0.0, b.min_z), Vector3(1.0, 1.2, b.max_z - b.min_z)))
	for z: float in [b.min_z, b.max_z]:
		out.append(AABB(Vector3(b.min_x, 0.0, z - 0.5), Vector3(b.max_x - b.min_x, 1.2, 1.0)))
	return out


func _draw_fence() -> void:
	var parent := _group("Fence")
	for side in _fence():
		var box := BoxMesh.new()
		box.size = side.size
		_draw(box, "steel", parent, "Side", Transform3D(Basis.IDENTITY, side.get_center()))


func _body(name: String, layers: int) -> StaticBody3D:
	var body := StaticBody3D.new()
	body.name = name
	body.collision_layer = layers
	body.collision_mask = 0
	body.physics_material_override = PhysicsMaterial.new()
	body.physics_material_override.friction = 0.3
	return _keep(body, _root)


func _solid(body: Node, shape: Shape3D, at := Transform3D.IDENTITY) -> void:
	var s := CollisionShape3D.new()
	s.name = "Shape"
	s.shape = shape
	s.transform = at
	_keep(s, body)


func _box(body: Node, size: Vector3, at: Transform3D) -> void:
	var box := BoxShape3D.new()
	box.size = size
	_solid(body, box, at)


func _make_solid() -> void:
	var land := _body("LandSolid", LAYER_STATIC)
	var t := _course.terrain
	var wide := t.columns + 1
	var faces := PackedVector3Array()
	for r in t.rows:
		for c in t.columns: # the same triangles as Terrain.at
			var i := r * wide + c
			var x := t.x0 + c * t.cell
			var z := t.z0 + r * t.cell
			var a := Vector3(x, t.heights[i], z)
			var b := Vector3(x + t.cell, t.heights[i + 1], z)
			var d := Vector3(x, t.heights[i + wide], z + t.cell)
			var e := Vector3(x + t.cell, t.heights[i + wide + 1], z + t.cell)
			faces.append_array([a, b, d, b, e, d])
	var ground := ConcavePolygonShape3D.new()
	ground.set_faces(faces)
	_solid(land, ground)
	var things := _body("RoadsideSolid", LAYER_STATIC)
	for r in _side.rails:
		_box(things, Vector3(0.4, 0.9, r.length), _rail_place(r).translated(Vector3.UP * 0.45))
	for p in _course.gate_posts():
		_box(things, Vector3(0.4, 6.0, 0.4), Transform3D(Basis(Vector3.UP, p.y), Vector3(p.x, _course.height(p.x, p.z) + 2.0, p.z)))
	for side in _fence(): # far above the drawn fence, so no hill is a way over it
		_box(things, Vector3(side.size.x, 20.0, side.size.z), Transform3D(Basis.IDENTITY, side.get_center() + Vector3.UP * 9.4))
	var trunks := PackedVector3Array()
	for p in _planter.plants:
		if p.solid > 0.0:
			_add_post(trunks, Vector3(p.x, p.y, p.z), p.yaw, p.solid, p.size * 0.45 if p.kind == "rock" else 5.0)
	for s in _side.signs:
		for k: float in [-1.0, 1.0]:
			_add_post(trunks, Vector3(s.x + cos(s.heading) * k * SolidMesh.SIGN_POST, s.y, s.z - sin(s.heading) * k * SolidMesh.SIGN_POST), 0.0, 0.09, 3.0)
	var posts := ConcavePolygonShape3D.new()
	posts.backface_collision = true
	posts.set_faces(trunks)
	_solid(things, posts)
	var walls := _body("WallSolid", LAYER_STATIC | LAYER_WALL)
	for b: Dictionary in _course.data.get("blocks", []):
		var foot := _course.footing(b)
		var y0: float = foot.y + b.bottom if b.has("bottom") else foot.x - 0.5
		var y1: float = foot.y + b.get("bottom", 0.0) + b.height
		_box(walls, Vector3(b.width, y1 - y0, b.depth), Transform3D(Basis.IDENTITY, Vector3(b.x, (y0 + y1) / 2.0, b.z)))
	var stone := PackedVector3Array()
	for w: Array in _side.walls:
		var rings: Array[PackedVector3Array] = []
		for p: Dictionary in w:
			rings.append(PackedVector3Array([Vector3(p.x, p.foot, p.z), Vector3(p.x, p.top, p.z), Vector3(p.back_x, p.top - SolidMesh.WALL_SINK, p.back_z), Vector3(p.back_x, p.foot, p.back_z)]))
		for i in range(1, rings.size()):
			for k in 4:
				var n := (k + 1) % 4
				stone.append_array([rings[i][k], rings[i][n], rings[i - 1][k], rings[i - 1][k], rings[i][n], rings[i - 1][n]])
		for ring: PackedVector3Array in [rings[0], rings[-1]]:
			stone.append_array([ring[0], ring[1], ring[2], ring[0], ring[2], ring[3]])
	var retaining := ConcavePolygonShape3D.new()
	retaining.backface_collision = true
	retaining.set_faces(stone)
	_solid(walls, retaining)


## A six-sided post for a trunk, a rock or a sign's leg.
static func _add_post(faces: PackedVector3Array, foot: Vector3, yaw: float, radius: float, tall: float) -> void:
	for i in 6:
		var a := foot + Vector3(cos(yaw + i * PI / 3.0), 0.0, sin(yaw + i * PI / 3.0)) * radius
		var b := foot + Vector3(cos(yaw + (i + 1) * PI / 3.0), 0.0, sin(yaw + (i + 1) * PI / 3.0)) * radius
		var low := Vector3.DOWN * 0.5
		var high := Vector3.UP * tall
		faces.append_array([a + low, a + high, b + low, b + low, a + high, b + high, foot + high, b + high, a + high])
