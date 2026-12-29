shader_type spatial;
render_mode skip_vertex_transform, depth_draw_never, cull_disabled, shadows_disabled;
// The instance's matrix holds the four corners of a piece of rubber; its custom data how dark each end is.

varying float dark;

void vertex() {
	int corner = int(UV.x + 0.5) + 2 * int(UV.y + 0.5);
	vec3 at = MODEL_MATRIX[corner].xyz;
	dark = UV.y < 0.5 ? INSTANCE_CUSTOM.x : INSTANCE_CUSTOM.y;
	at += (CAMERA_POSITION_WORLD - at) * 0.002; // over the painted lines
	VERTEX = (VIEW_MATRIX * vec4(at, 1.0)).xyz;
	NORMAL = VIEW_MATRIX[1].xyz;
}

void fragment() {
	ALBEDO = COLOR.rgb;
	ROUGHNESS = 0.75;
	SPECULAR = 0.3;
	ALPHA = dark * smoothstep(0.0, 0.12, UV.x) * smoothstep(1.0, 0.88, UV.x);
}
