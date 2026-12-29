shader_type spatial;
render_mode unshaded, skip_vertex_transform, depth_draw_never, cull_disabled, shadows_disabled, fog_disabled;
// Every puff is a ball of smoke, not a picture. For each pixel this walks the view ray through the ball, down to the
// ground or whatever stands in it, and adds up how much smoke it meets and how much sun reaches that smoke. Older
// puffs are eaten into wisps. Folds are lit by how much thinner the smoke is a little nearer the sun.
// The instance's matrix holds the puff: middle; radius, seed, age 0 to 1; sunlight left after the other puffs.

uniform sampler3D lumps : repeat_enable, filter_linear;
uniform sampler2D depth_map : hint_depth_texture, filter_nearest;
uniform vec3 to_sun = vec3(0.4967, 0.5, 0.7094);
uniform vec3 sunlight : source_color = vec3(1.0, 0.9, 0.76);
uniform float sun_level = 2.0;
uniform vec3 skylight = vec3(0.30, 0.34, 0.40);
uniform int steps = 8;

varying vec3 world;
varying flat vec3 middle;
varying flat vec4 puff;
varying flat vec4 tint;

void vertex() {
	middle = MODEL_MATRIX[3].xyz;
	puff = vec4(MODEL_MATRIX[0].xyz, MODEL_MATRIX[1].x);
	tint = COLOR;
	world = middle + (INV_VIEW_MATRIX[0].xyz * VERTEX.x + INV_VIEW_MATRIX[1].xyz * VERTEX.y) * puff.x * 2.4;
	VERTEX = (VIEW_MATRIX * vec4(world, 1.0)).xyz;
}

void fragment() {
	float radius = puff.x;
	float sigma = tint.a * 5.0;
	vec3 ray = normalize(world - CAMERA_POSITION_WORLD);
	vec3 from = (CAMERA_POSITION_WORLD - middle) / radius;
	float b = dot(from, ray);
	float inside = b * b - dot(from, from) + 1.0;
	if (inside <= 0.0) {
		discard;
	}
	vec4 behind = INV_PROJECTION_MATRIX * vec4(SCREEN_UV * 2.0 - 1.0, texture(depth_map, SCREEN_UV).r, 1.0);
	float start = max(-b - sqrt(inside), 0.3 / radius);
	float end = min(-b + sqrt(inside), length(behind.xyz / behind.w) / radius);
	if (end <= start) {
		discard;
	}
	float stride = (end - start) / float(steps);
	float phase = 0.85 + 0.6 * pow(max(dot(ray, to_sun), 0.0), 4.0);
	float clear = 1.0;
	float jitter = fract(52.9829189 * fract(dot(FRAGCOORD.xy, vec2(0.06711056, 0.00583715))));
	vec3 light = vec3(0.0);
	for (int i = 0; i < steps; i++) {
		vec3 q = from + ray * (start + (float(i) + jitter) * stride);
		float edge = max(1.0 - dot(q, q), 0.0);
		vec3 at = q * 0.19 * (1.0 + 0.25 * puff.z) + vec3(1.0, 7.3, 3.7) * puff.y + vec3(0.0, -0.1, 0.06) * puff.z;
		float lump = textureLod(lumps, at, 0.0).r;
		float sunward = textureLod(lumps, at + to_sun * 0.035, 0.0).r;
		float smoke = clamp(edge * 2.0 - (1.0 - lump) * (1.5 + 1.5 * puff.z) + 0.15, 0.0, 1.0);
		float up = dot(q, to_sun);
		float depth = -up + sqrt(max(up * up + edge, 0.0));
		float sun = exp(-depth * sigma * 0.7) * puff.w * phase * clamp(1.0 + (lump - sunward) * 2.2, 0.4, 1.6);
		float through = exp(-smoke * sigma * stride);
		light += clear * (1.0 - through) * (sunlight * sun_level * sun + skylight * (0.75 + 0.35 * q.y));
		clear *= through;
	}
	if (!(clear < 0.996)) { // also when a ray along the ball's rim gave no number at all
		discard;
	}
	ALBEDO = min(tint.rgb * light / (1.0 - clear), vec3(4.0));
	ALPHA = 1.0 - clear;
}
