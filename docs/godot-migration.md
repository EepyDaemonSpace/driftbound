# How Driftbound moved to Godot

Status: done, 2026-12-29. The browser version is removed; its last commit is `74fbed8`.

**Why:** the goal is a downloadable PC game that looks closer to a big-budget one. **What we gave up:** playing from a
link, and browser saves, which do not carry over.

## Choices

| Choice | Pick | Why |
|---|---|---|
| Version | Godot 4.8, standard build | `docs/engine-reference/godot/` stops at 4.7, so check 4.8's own docs for anything new |
| Language | GDScript | The car needs 32 tire calculations per step, which is little work |
| Tests | gdUnit4 6.2.3 | Its list stops at Godot 4.7.1, but it runs our tests on 4.8 and reports failures correctly |
| Renderer | Forward+ | The only one with the full lighting features |
| Physics | Jolt, 60 steps a second, interpolation on | We keep our own tires, springs and drivetrain, as in ADR-0001 |
| Place | `godot/` | Keeps Blender sources and documents out of what Godot imports |

## Checking the handling

`godot/tests/reference/` holds what the browser car did. Those files are the record: nothing can write them again. If the
handling is changed on purpose, change the affected test's limit and give the reason here.

| File | Holds | The game must |
|---|---|---|
| `tires.json`, `drivetrain.json`, `steering.json` | Single parts, fixed inputs | Match within 0.1%, or 0.001 near zero |
| `ground.json` | Height, slope and surface at 720 places on the map | Match within 1 cm, same surface |
| `drives.json` | Ten drives with fixed inputs, ten samples a second | Straight drives: speed within 2%. Slides: the same outcome, largest angle within 5 degrees |

Straight drives stay within 0.003 m/s, and the largest slide angles within 1 degree. Three behavior limits were loosened
after measuring both cars, because slides magnify the small differences between physics engines:

| Check | Browser car | Godot car | Limit |
|---|---|---|---|
| Speed left after countersteering from 12 m/s | 2.03 m/s | 1.97 m/s | 2.0 to 1.5 |
| Share of time drifting with the assist | 0.605 | 0.57 | 0.6 to 0.55 |
| Engine speed at a steady 100 km/h | 3165 rpm, 5th gear | 4020 rpm, 4th gear | 4000 to 4100 |

To replay a drive: put the car at 0, 0 facing -Z on flat asphalt, let it settle for `settle_s` with no input, then hold
each phase's input for its time. Unlisted inputs are 0. Angles are radians, positive to the left, except `steer`, where
+1 is full right.

## Known traps

- **Building the map** needs a window. With `--headless`, Godot loses the places of plants, grass and rails when it saves.
- **Damping.** Godot slows every body slightly by default. The car sets both dampings to 0.
- **Mass.** The center of mass and inertia are set by hand, from `vehicle_coupe.json`.
- **The car's paint.** Godot's importer ignores the file's clear coat, so it is set on the material in Godot.
- **Sky shader.** `pow()` of a number just below 0 gives no number, and glow spreads it into a white blot. Clamp first.

## Before selling it

The car is Nissan's design, used without permission, and `LICENSE` is the template's. Both are fine for a hobby project,
but an original car would have to replace the Silvia first.
