shader_type spatial;
render_mode cull_disabled, specular_disabled;
// Tufts beside the roads. Each has its own distance at which it shrinks into the ground, so the grass thins out evenly.

global uniform float grass_distance;

void vertex() {
	vec3 root = MODEL_MATRIX[3].xyz;
	float own = fract(sin(dot(root.xz, vec2(12.9898, 78.233))) * 43758.5453);
	float away = distance(root, CAMERA_POSITION_WORLD) / grass_distance;
	VERTEX *= 1.0 - smoothstep(0.75, 1.0, away + own * 0.7 * away);
	float push = sin(TIME * 1.7 + root.x * 0.4 + root.z * 0.5) + 0.5 * sin(TIME * 3.9 + root.x * 1.3);
	VERTEX.xz += vec2(0.05, 0.03) * push * max(0.0, VERTEX.y) * 2.0;
	NORMAL = normalize(mix(NORMAL, vec3(0.0, 1.0, 0.0), 0.8));
}

void fragment() {
	if (!FRONT_FACING) {
		NORMAL = -NORMAL;
	}
	ALBEDO = COLOR.rgb * vec3(0.38, 0.46, 0.30);
	ROUGHNESS = 1.0;
	BACKLIGHT = ALBEDO * 0.4;
}
