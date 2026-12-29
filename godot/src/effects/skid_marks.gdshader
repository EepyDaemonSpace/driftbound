shader_type spatial;
render_mode unshaded, blend_mul, skip_vertex_transform, depth_draw_never, cull_disabled, shadows_disabled, fog_disabled;
// Rubber on the road. It only ever darkens what is under it, so it is right in sun, shadow and haze alike.
// The instance's matrix holds the four corners of a piece; its custom data how dark each end is.

varying float dark;

void vertex() {
	int corner = int(UV.x + 0.5) + 2 * int(UV.y + 0.5);
	vec3 at = MODEL_MATRIX[corner].xyz;
	dark = UV.y < 0.5 ? INSTANCE_CUSTOM.x : INSTANCE_CUSTOM.y;
	at += (CAMERA_POSITION_WORLD - at) * 0.002; // over the painted lines
	VERTEX = (VIEW_MATRIX * vec4(at, 1.0)).xyz;
}

void fragment() {
	float edge = smoothstep(0.0, 0.18, UV.x) * smoothstep(1.0, 0.82, UV.x);
	float ribs = 0.88 + 0.12 * cos(UV.x * 6.2832 * 4.0); // the tread's grooves leave less
	ALBEDO = mix(vec3(1.0), COLOR.rgb, dark * edge * ribs);
}
