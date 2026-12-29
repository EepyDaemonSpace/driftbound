shader_type spatial;
// Worn ground with stones or blades in it, laid by position so it never stretches (GDD 10).

uniform sampler2D wear : source_color, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D grain : source_color, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D grain_normal : hint_default_white, filter_linear_mipmap_anisotropic, repeat_enable;
// Makes up for how dark the grain picture is on average, so it adds detail without darkening the ground.
uniform float grain_gain = 2.7;
uniform float roughness = 0.9;
uniform float bump = 1.0;
uniform bool tinted = false;
uniform bool wet = false;
uniform sampler2D puddles : hint_default_black, filter_linear_mipmap, repeat_enable;

const float WEAR_M = 24.0;
const float GRAIN_M = 1.6;

varying vec3 world;

void vertex() {
	world = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
}

void fragment() {
	vec2 at = world.xz;
	// A second, larger and turned copy of the wear breaks up the repeat.
	vec3 near_wear = texture(wear, at / WEAR_M).rgb;
	vec3 wide_wear = texture(wear, mat2(vec2(0.8, 0.6), vec2(-0.6, 0.8)) * at / (WEAR_M * 3.7)).rgb;
	ALBEDO = mix(near_wear, wide_wear, 0.4) * min(texture(grain, at / GRAIN_M).rgb * grain_gain, vec3(2.0));
	if (tinted) {
		ALBEDO *= COLOR.rgb;
	}
	float fade = 1.0 - smoothstep(12.0, 60.0, length(VERTEX));
	vec2 lean = (texture(grain_normal, at / GRAIN_M).xy * 2.0 - 1.0) * bump * fade;
	float smooth_part = 0.0;
	if (wet) {
		smooth_part = texture(puddles, at / 8.0).r;
		lean *= 1.0 - smooth_part;
		ALBEDO *= mix(1.0, 0.55, smooth_part);
	}
	vec3 up = normalize(mat3(INV_VIEW_MATRIX) * NORMAL);
	NORMAL = normalize(mat3(VIEW_MATRIX) * normalize(up + vec3(lean.x, 0.0, lean.y)));
	ROUGHNESS = mix(roughness, 0.05, smooth_part);
	SPECULAR = 0.4;
}
