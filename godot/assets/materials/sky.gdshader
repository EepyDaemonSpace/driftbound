shader_type sky;
// A hazy evening sky with clouds on a flat sheet overhead, lit by the sun.

uniform sampler2D noise : filter_linear_mipmap, repeat_enable;
uniform vec3 zenith : source_color = vec3(0.2, 0.36, 0.62);
uniform vec3 horizon : source_color = vec3(0.86, 0.79, 0.72);
uniform vec3 away_horizon : source_color = vec3(0.62, 0.7, 0.8);
uniform vec3 cloud_shade : source_color = vec3(0.5, 0.52, 0.6);
uniform vec3 ground : source_color = vec3(0.4, 0.39, 0.36);
uniform float coverage = 0.5;
uniform float energy = 1.0;

void sky() {
	vec3 d = EYEDIR;
	float up = clamp(d.y, 0.0, 1.0);
	float toward = max(dot(d, LIGHT0_DIRECTION), 0.0);
	float side = max(dot(normalize(d.xz + 1e-5), normalize(LIGHT0_DIRECTION.xz)) * 0.5 + 0.5, 0.0); // rounding can take it below 0, and pow() then gives no number
	vec3 low = mix(away_horizon, horizon, pow(side, 1.5));
	vec3 color = mix(low, zenith, 1.0 - pow(1.0 - up, 3.2));
	color += LIGHT0_COLOR * (0.10 * pow(toward, 5.0) + 0.35 * pow(toward, 80.0));
	if (up > 0.01) {
		vec2 at = d.xz / (up + 0.13) * 0.09 + TIME * 0.0004;
		float f = texture(noise, at).r * 0.7 + texture(noise, at * 3.1 + 0.3).r * 0.3;
		float lee = texture(noise, at + LIGHT0_DIRECTION.xz * 0.012).r * 0.7 + texture(noise, at * 3.1 + 0.3).r * 0.3;
		float cover = smoothstep(coverage, coverage + 0.2, f) * smoothstep(0.02, 0.22, up);
		float lit = clamp(0.55 + (f - lee) * 5.0 + pow(toward, 6.0) * 0.5, 0.0, 1.0);
		color = mix(color, mix(cloud_shade, LIGHT0_COLOR * 1.15, lit), cover * 0.85);
	}
	if (AT_CUBEMAP_PASS) { // what things reflect: below the horizon that is the land, not more sky
		color = mix(color, ground, smoothstep(0.02, -0.12, d.y));
	} else {
		color += LIGHT0_COLOR * 30.0 * smoothstep(0.99985, 0.99992, dot(d, LIGHT0_DIRECTION));
	}
	COLOR = color * energy;
}
