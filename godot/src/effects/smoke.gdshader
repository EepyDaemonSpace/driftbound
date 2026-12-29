shader_type spatial;
render_mode unshaded, skip_vertex_transform, depth_draw_never, depth_test_disabled, cull_disabled, shadows_disabled, fog_disabled;
// Smoke everywhere but on the car's windows, which mark their pixels with 1.
stencil_mode read, compare_not_equal, 1;
#include "res://src/effects/smoke.gdshaderinc"
