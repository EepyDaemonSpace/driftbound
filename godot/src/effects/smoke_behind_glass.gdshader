shader_type spatial;
render_mode unshaded, skip_vertex_transform, depth_draw_never, depth_test_disabled, cull_disabled, shadows_disabled, fog_disabled;
// Smoke on the pixels of the car's windows: what is beyond them is darkened by the glass.
stencil_mode read, compare_equal, 1;
#define BEHIND_GLASS
#include "res://src/effects/smoke.gdshaderinc"
