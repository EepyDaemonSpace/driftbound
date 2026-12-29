shader_type spatial;
render_mode cull_disabled, specular_disabled, depth_prepass_alpha;
// Leaves, needles, bark and stone from one shared picture, moved a little by the wind.

uniform sampler2D picture : source_color, filter_linear_mipmap_anisotropic;
uniform float sway = 1.0;

varying float leafy;

void vertex() {
	leafy = 1.0 - step(0.5, UV.y); // the upper half of the picture has holes
	vec3 root = MODEL_MATRIX[3].xyz;
	float tall = length(MODEL_MATRIX[1].xyz);
	float push = sin(TIME * 1.1 + root.x * 0.13 + root.z * 0.17) + 0.4 * sin(TIME * 2.7 + root.z * 0.31);
	float flutter = sin(TIME * 5.0 + dot(VERTEX, vec3(37.0, 23.0, 31.0))) * 0.0025 * leafy;
	VERTEX.xz += (vec2(0.006, 0.004) * push * VERTEX.y * VERTEX.y * min(tall, 6.0) / max(tall, 1.0) + flutter) * sway * step(0.05, VERTEX.y);
}

void fragment() {
	vec4 leaf = texture(picture, UV);
	// Cards crumble away as they turn edge-on, where they would show as streaks.
	float facing = abs(dot(normalize(cross(dFdx(VERTEX), dFdy(VERTEX))), normalize(VERTEX)));
	float chip = fract(sin(dot(floor(UV * 256.0), vec2(12.9898, 78.233))) * 43758.5453);
	float hole = leafy * step(smoothstep(0.08, 0.32, facing), chip) * (IN_SHADOW_PASS ? 0.0 : 1.0);
	ALPHA = leaf.a * (1.0 - hole);
	ALPHA_SCISSOR_THRESHOLD = 0.4;
	ALBEDO = leaf.rgb * COLOR.rgb;
	if (!FRONT_FACING && leafy > 0.5) {
		NORMAL = -NORMAL; // the shapes' own normals point out of the crown on both faces
	}
	ROUGHNESS = 1.0;
	BACKLIGHT = ALBEDO * 0.55 * leafy;
}
