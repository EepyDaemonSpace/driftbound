class_name World
extends Node3D
## The sandbox as the game uses it: the finished map, the light and air, the loose cones, and how much of it all
## the chosen graphics level draws.

const LEVELS := "res://data/graphics.json"
const CONE_HEIGHT := 0.6
const CONE_RADIUS := 0.16

## Answers what ground is where.
var course: Course
var cones: Array[RigidBody3D] = []

@onready var _air: Environment = $Air.environment
@onready var _sun: DirectionalLight3D = $Sun


func _init() -> void:
	course = Course.new(Course.read(), load(MapBuilder.GROUND))


func _ready() -> void:
	for at: Array in course.data.cones:
		cones.append(_cone())
		add_child(cones[-1])
	reset_cones()


## Stands every cone back up in its place.
func reset_cones() -> void:
	for i in cones.size():
		var at: Array = course.data.cones[i]
		cones[i].global_transform = Transform3D(Basis.IDENTITY, Vector3(at[0], course.height(at[0], at[1]) + CONE_HEIGHT / 2.0, at[1]))
		cones[i].linear_velocity = Vector3.ZERO
		cones[i].angular_velocity = Vector3.ZERO
		cones[i].reset_physics_interpolation()


## Where the trees stand, x and z.
func trunks() -> PackedVector2Array:
	return course.terrain.get_meta("trunks")


## Draws as the player's settings ask: quality, resolution, shadows, effects and anti_alias. Gives the level's data.
func apply_graphics(own: Dictionary) -> Dictionary:
	var g: Dictionary = (JSON.parse_string(FileAccess.get_file_as_string(LEVELS)) as Dictionary)[own.quality]
	var view := get_viewport()
	view.scaling_3d_scale = g.render_scale * own.resolution
	view.scaling_3d_mode = Viewport.SCALING_3D_MODE_FSR if view.scaling_3d_scale < 0.99 else Viewport.SCALING_3D_MODE_BILINEAR
	view.msaa_3d = int(g.msaa if own.anti_alias else 0.0) as Viewport.MSAA
	view.screen_space_aa = Viewport.SCREEN_SPACE_AA_FXAA if g.fxaa and own.anti_alias else Viewport.SCREEN_SPACE_AA_DISABLED
	_sun.shadow_enabled = own.shadows
	RenderingServer.directional_shadow_atlas_set_size(g.shadow_map, true)
	_sun.directional_shadow_max_distance = g.shadow_m
	_sun.directional_shadow_mode = DirectionalLight3D.SHADOW_PARALLEL_4_SPLITS if g.shadow_splits == 4 else DirectionalLight3D.SHADOW_PARALLEL_2_SPLITS
	_air.sdfgi_enabled = g.bounce_light
	_air.ssao_enabled = g.corner_shade
	_air.volumetric_fog_enabled = g.haze_beams and own.effects
	_air.fog_enabled = not _air.volumetric_fog_enabled
	_air.ssr_enabled = g.reflections and own.effects
	_air.glow_enabled = g.bloom and own.effects
	RenderingServer.global_shader_parameter_set("grass_distance", g.grass_m)
	# Distances are measured to the middle of a square, so add the way to its corner.
	var corner := MapBuilder.PLANT_SQUARE * 0.7
	_range("plants_near", 0.0, g.near_m + corner)
	_range("plants_far", g.near_m + corner, g.cards_m + corner)
	_range("plants_near_extra", 0.0, g.near_m + corner)
	_range("plants_far_extra", g.near_m + corner, g.cards_m + corner)
	_range("plants_cards", g.cards_m + corner, 0.0)
	_range("roadside", 0.0, 420.0)
	_range("grass", 0.0, g.grass_m + MapBuilder.GRASS_SQUARE * 0.7)
	for group: String in ["plants_near_extra", "plants_far_extra"]:
		get_tree().set_group(group, "visible", g.bushes)
	return g


func _range(group: String, from: float, to: float) -> void:
	for n: GeometryInstance3D in get_tree().get_nodes_in_group(group):
		n.visibility_range_begin = from
		n.visibility_range_end = to


func _cone() -> RigidBody3D:
	var body := RigidBody3D.new()
	body.name = "Cone"
	body.mass = 2.0
	body.angular_damp = 1.0
	body.collision_layer = MapBuilder.LAYER_PROP
	body.collision_mask = MapBuilder.LAYER_STATIC | MapBuilder.LAYER_CAR | MapBuilder.LAYER_PROP
	body.physics_material_override = PhysicsMaterial.new()
	body.physics_material_override.friction = 0.8
	var shape := CollisionShape3D.new()
	shape.shape = CylinderShape3D.new()
	shape.shape.height = CONE_HEIGHT
	shape.shape.radius = CONE_RADIUS
	body.add_child(shape)
	for part: Array in [[0.18, 0.18, 0.04, -0.28, Color("e2571a")], [0.13, 0.03, 0.56, 0.02, Color("ef6a1f")], [0.099, 0.063, 0.2, 0.06, Color("f2efe6")]]:
		var look := MeshInstance3D.new()
		var mesh := CylinderMesh.new()
		mesh.bottom_radius = part[0]
		mesh.top_radius = part[1]
		mesh.height = part[2]
		mesh.radial_segments = 20
		mesh.rings = 1
		var paint := StandardMaterial3D.new()
		paint.albedo_color = part[4]
		paint.roughness = 0.5
		mesh.material = paint
		look.mesh = mesh
		look.position.y = part[3]
		body.add_child(look)
	return body
