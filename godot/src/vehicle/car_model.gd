class_name CarModel
extends Node3D
## Moves the car's model with its physics: wheels, lamps, colors, the plate's number, and the paint's clear coat,
## which the file's importer leaves out. Its parent is the Car; its first child is the imported model.

const WHEELS := ["FL", "FR", "RL", "RR"]
const BRAKE_GLOW := Color(1.0, 0.1, 0.06)
const REAR_GLOW := Color(0.45, 0.03, 0.02)
const PLATE_GREEN := Color("1c5a3a")
## Meters of line for each newton of tire force.
const FORCE_SCALE := 1.0 / 3500.0

## Switches the headlights.
var lights := false:
	set(on):
		lights = on
		_beam.visible = on
		_bulbs.visible = on
		_lamp.emission_energy_multiplier = 2.0 if on else 0.0
## Draws lines at each contact patch: load up, tire force along the ground.
var show_forces := false
## Tilt of the wheels on top of the car's usual stance, radians; the top leans in when negative.
var camber_front := 0.0
var camber_rear := 0.0

var _wheels: Array[Node3D] = []
var _brake_light: StandardMaterial3D
var _lamp: StandardMaterial3D
var _painted: Dictionary[String, StandardMaterial3D] = {}
var _usual: Dictionary[String, Color] = {}
var _cfg: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://data/driving_settings.json"))
var _beam := SpotLight3D.new()
var _bulbs := Node3D.new()
var _forces := ImmediateMesh.new()

@onready var _car: Car = get_parent()


func _ready() -> void:
	var def := _car.def
	# The model's origin is on the ground midway between the axles; the physics body's is the center of mass.
	position = Vector3(0.0, -def.com_height_m, (def.front_weight_fraction - 0.5) * def.wheelbase_m)
	for corner: String in WHEELS:
		_wheels.append(find_child("VEH_%s_Wheel_%s" % [def.id, corner], true, false))
	var paint := _material("paint")
	paint.clearcoat_enabled = true
	paint.clearcoat = 1.0
	paint.clearcoat_roughness = 0.04
	_brake_light = _material("brake_light")
	_brake_light.emission_enabled = true
	_brake_light.emission = BRAKE_GLOW
	_brake_light.emission_energy_multiplier = 0.0
	var glass := _material("glass") # marks its pixels, so smoke beyond it can be darkened (smoke_behind_glass.gdshader)
	glass.stencil_mode = BaseMaterial3D.STENCIL_MODE_CUSTOM
	glass.stencil_flags = BaseMaterial3D.STENCIL_FLAG_WRITE
	glass.stencil_compare = BaseMaterial3D.STENCIL_COMPARE_ALWAYS
	glass.stencil_reference = 1
	_lamp = _material("lamp")
	_lamp.emission_enabled = true
	_lamp.emission = REAR_GLOW
	for part: String in ["paint", "rim"]:
		_painted[part] = _material(part)
		_usual[part] = _painted[part].albedo_color
	_add_headlights()
	_add_plate_number()
	_add_force_lines()
	lights = false


## Colors the `paint` or the `rim`s; an empty color gives back the model's own.
func color(part: String, hex: String) -> void:
	_painted[part].albedo_color = Color(hex) if hex else _usual[part]


func _process(_dt: float) -> void:
	_forces.clear_surfaces()
	if not show_forces:
		return
	_forces.surface_begin(Mesh.PRIMITIVE_LINES)
	for w in _car.wheels:
		var from := w.contact + Vector3.UP * 0.05
		var along := (w.forward * w.force_long + w.left * w.force_lat) * FORCE_SCALE if w.grounded else Vector3.ZERO
		for line: Array in [[Color.CYAN, Vector3.UP * w.load_n * FORCE_SCALE], [Color.RED if w.slip > 1.0 else Color.GREEN, along]]:
			_forces.surface_set_color(line[0])
			_forces.surface_add_vertex(from)
			_forces.surface_add_vertex(from + line[1])
	_forces.surface_end()


func _physics_process(_dt: float) -> void:
	for i in 4:
		var w := _car.wheels[i]
		var hang := w.mount.y - (_car.free_length_front if w.front else _car.free_length_rear) + w.compression
		var lean := signf(w.arm_y) * (camber_front + deg_to_rad(_cfg.stance.front_camber_deg) if w.front else camber_rear + deg_to_rad(_cfg.stance.rear_camber_deg))
		var turned := Basis(Vector3.UP, w.steer) * Basis(Vector3.BACK, lean) * Basis(Vector3.RIGHT, -w.spin_angle)
		_wheels[i].transform = Transform3D(turned, Vector3(w.mount.x, hang, w.mount.z) - position)
	_brake_light.emission_energy_multiplier = 3.0 if _car.transmission.brake > 0.05 else 0.0


## The model's own material of that name, shared by every part that wears it.
func _material(material_name: String) -> StandardMaterial3D:
	for part: MeshInstance3D in find_children("*", "MeshInstance3D", true, false):
		for i in part.mesh.get_surface_count():
			var m := part.mesh.surface_get_material(i)
			if m.resource_name == material_name:
				return m
	push_error("The car model has no material called %s" % material_name)
	return StandardMaterial3D.new()


func _add_headlights() -> void:
	var h: Dictionary = _cfg.headlights
	_beam.light_color = Color(1.0, 0.94, 0.8)
	_beam.light_energy = h.energy
	_beam.spot_range = h.range_m
	_beam.spot_angle = h.angle_deg
	_beam.shadow_enabled = true
	_beam.position = Vector3(0.0, h.up_m, -h.ahead_m) - position
	_beam.rotation.x = -deg_to_rad(h.tilt_deg)
	add_child(_beam)
	var lit := StandardMaterial3D.new()
	lit.emission_enabled = true
	lit.emission = Color(1.0, 0.95, 0.85)
	lit.emission_energy_multiplier = 4.0
	var ball := SphereMesh.new()
	ball.radius = h.bulb_m / 2.0
	ball.height = h.bulb_m
	ball.radial_segments = 16
	ball.rings = 8
	ball.material = lit
	for at: Array in h.bulbs:
		for side: float in [-1.0, 1.0]:
			var bulb := MeshInstance3D.new()
			bulb.mesh = ball
			bulb.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
			bulb.position = Vector3(side * at[0], at[1], at[2])
			_bulbs.add_child(bulb)
	add_child(_bulbs)


## The number on the model's blank rear plate.
func _add_plate_number() -> void:
	var p: Dictionary = _cfg.plate
	var words: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://data/ui_strings.json")).plate
	var tall: float = p.high_m - p.low_m
	for row: Array in [[words.top, 0.8, 0.2], [words.number, 0.36, 0.62]]: # words, middle and letter height as shares of the plate
		var text := Label3D.new()
		text.text = row[0]
		text.font_size = 96
		text.pixel_size = tall * row[2] / 70.0
		text.outline_size = 0
		text.modulate = PLATE_GREEN
		text.shaded = true
		text.alpha_cut = Label3D.ALPHA_CUT_DISCARD # so smoke in front hides it
		text.position = Vector3(0.0, p.low_m + tall * row[1], p.back_m)
		add_child(text)


func _add_force_lines() -> void:
	var lines := MeshInstance3D.new()
	var seen := StandardMaterial3D.new()
	seen.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	seen.vertex_color_use_as_albedo = true
	seen.no_depth_test = true
	lines.mesh = _forces
	lines.material_override = seen
	lines.top_level = true
	lines.physics_interpolation_mode = Node.PHYSICS_INTERPOLATION_MODE_OFF
	add_child(lines)
	lines.global_transform = Transform3D.IDENTITY
