shader_type spatial;
render_mode cull_disabled;
// Every building wears one trim sheet; vertex colors tint it. In `surface`, red glows, green is smoothness, blue is metal.

uniform sampler2D color : source_color, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D normal : hint_normal, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D surface : hint_default_white, filter_linear_mipmap_anisotropic, repeat_enable;
uniform float glow = 1.5;

void fragment() {
	vec3 s = texture(surface, UV).rgb;
	ALBEDO = texture(color, UV).rgb * COLOR.rgb;
	NORMAL_MAP = texture(normal, UV).xyz;
	ROUGHNESS = 1.0 - s.g;
	METALLIC = s.b;
	EMISSION = ALBEDO * s.r * glow;
}
