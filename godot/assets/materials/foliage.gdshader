shader_type spatial;
render_mode cull_disabled, specular_disabled, depth_prepass_alpha;
// Leaves, needles and stone from one shared picture, bark from its own, moved a little by the wind.

uniform sampler2D picture : source_color, filter_linear_mipmap_anisotropic;
uniform sampler2D relief : hint_normal, filter_linear_mipmap;
uniform sampler2D bark : source_color, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D bark_relief : hint_normal, filter_linear_mipmap, repeat_enable;
uniform float sway = 1.0;
/// Meters of trunk that one bark picture covers.
uniform float bark_m = 1.2;

varying float leafy;
varying float woody;
varying vec2 bark_uv;

void vertex() {
	leafy = 1.0 - step(0.5, UV.y); // the upper half of the picture has holes
	woody = step(0.5, UV.y) * (1.0 - step(0.5, UV.x));
	if (leafy + woody < 0.5 && COLOR.g > COLOR.r * 1.15) {
		VERTEX.xz = vec2(0.0); // the plain green pole inside a fir: the sprays hide the sky without it
	}
	vec3 root = MODEL_MATRIX[3].xyz;
	float tall = length(MODEL_MATRIX[1].xyz);
	bark_uv = vec2((UV.x - 0.012) / (0.476 * 0.98), -VERTEX.y * tall / bark_m + fract(root.x * 0.37));
	float push = sin(TIME * 1.1 + root.x * 0.13 + root.z * 0.17) + 0.4 * sin(TIME * 2.7 + root.z * 0.31);
	float flutter = sin(TIME * 5.0 + dot(VERTEX, vec3(37.0, 23.0, 31.0))) * 0.0025 * leafy;
	VERTEX.xz += (vec2(0.006, 0.004) * push * VERTEX.y * VERTEX.y * min(tall, 6.0) / max(tall, 1.0) + flutter) * sway * step(0.05, VERTEX.y);
}

void fragment() {
	bool is_bark = woody > 0.5;
	vec2 at = is_bark ? bark_uv : UV;
	vec2 across = dFdx(at);
	vec2 down = dFdy(at);
	vec3 right = dFdx(VERTEX);
	vec3 up = dFdy(VERTEX);
	vec4 leaf = is_bark ? textureGrad(bark, at, across, down) : texture(picture, UV);
	// Cards crumble away as they turn edge-on, where they would show as streaks.
	float facing = abs(dot(normalize(cross(right, up)), normalize(VERTEX)));
	float chip = fract(sin(dot(floor(UV * 256.0), vec2(12.9898, 78.233))) * 43758.5453);
	float hole = leafy * step(smoothstep(0.24, 0.34, facing), chip) * (IN_SHADOW_PASS ? 0.0 : 1.0);
	ALPHA = leaf.a * (1.0 - hole);
	ALPHA_SCISSOR_THRESHOLD = 0.4;
	ALBEDO = leaf.rgb * COLOR.rgb;
	if (!FRONT_FACING && leafy > 0.5) {
		NORMAL = -NORMAL; // the shapes' own normals point out of the crown on both faces
	}
	// The relief's own directions, worked out from the picture's place on screen: the shapes carry no tangents.
	vec2 bump = (is_bark ? textureGrad(bark_relief, at, across, down) : texture(relief, UV)).rg * 2.0 - 1.0;
	float turn = across.x * down.y - across.y * down.x;
	vec3 side = (right * down.y - up * across.y) * sign(turn);
	vec3 along = (up * across.x - right * down.x) * sign(turn);
	float size = max(max(length(side), length(along)), 1e-9);
	NORMAL = normalize(NORMAL + (side * bump.x + along * bump.y) / size * (is_bark ? 1.2 : 0.7));
	ROUGHNESS = 1.0;
	BACKLIGHT = ALBEDO * 0.55 * leafy;
}
