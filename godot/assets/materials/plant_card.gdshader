shader_type spatial;
render_mode cull_disabled, specular_disabled, shadows_disabled;
// Distant plants: one flat picture each, turned to face the camera. The instance's custom data is its place in the picture.

uniform sampler2D picture : source_color, filter_linear_mipmap;
uniform vec3 tint : source_color = vec3(0.84, 0.87, 0.91);

varying vec2 place;

void vertex() {
	vec3 root = MODEL_MATRIX[3].xyz;
	vec2 look = normalize(CAMERA_POSITION_WORLD.xz - root.xz);
	vec3 right = vec3(look.y, 0.0, -look.x);
	vec3 at = root + right * VERTEX.x * length(MODEL_MATRIX[0].xyz) + vec3(0.0, VERTEX.y * length(MODEL_MATRIX[1].xyz), 0.0);
	place = INSTANCE_CUSTOM.xy + UV * INSTANCE_CUSTOM.zw;
	VERTEX = (inverse(MODEL_MATRIX) * vec4(at, 1.0)).xyz;
	NORMAL = normalize(mat3(inverse(MODEL_MATRIX)) * vec3(look.x * 0.3, 0.9, look.y * 0.3));
}

void fragment() {
	vec4 plant = texture(picture, place);
	ALPHA = plant.a;
	ALPHA_SCISSOR_THRESHOLD = 0.4;
	ALBEDO = plant.rgb * tint;
	ROUGHNESS = 1.0;
}
