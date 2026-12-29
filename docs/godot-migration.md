# Moving Driftbound to Godot

Status: prepared, not started (2026-12-29). The browser game stays complete and playable until the Godot version
replaces it.

**Why:** the goal is now a downloadable PC game that looks closer to a big-budget one. Godot adds an editor for placing
things by hand and better built-in lighting. It does not supply better models or textures; those are separate work.

**What we give up:** playing from a link. Godot can export to the web, but only with its simplest renderer.

## Choices

| Choice | Pick | Why |
|---|---|---|
| Version | Godot 4.7.2, standard build | `docs/engine-reference/godot/` covers 4.7. 4.8 came out on 2026-12-10, and gdUnit4 supports it only in an unreleased version |
| Language | GDScript | The car needs 32 tire calculations per step, which is little work. No extra install, and the studio's Godot tools expect it |
| Tests | gdUnit4 6.2.3 | Its list stops at 4.7.1. 6.2.2 ran on 4.7.2 (`current-best-practices.md`), so check 6.2.3 first |
| Renderer | Forward+ | The only one with the full lighting features |
| Physics | Jolt, 60 steps a second, interpolation on | Godot's default. We keep our own tires, springs and drivetrain, as in ADR-0001 |
| Place | `godot/`, beside `src/` | Godot cannot read files outside its project folder, and both games must run while we compare them |

`project.yaml` and `CLAUDE.md` keep saying Web until stage 3, because the studio's checks read them and expect the
Godot project at the top of the repository.

## What happens to each part

| Part | Today | In Godot |
|---|---|---|
| Car, map, challenge, tuning and text values | `src/data/*.json` | Copied, then owned by Godot |
| Tires, drivetrain, gearbox, steering, suspension | `src/vehicle/` | Translated line by line and checked against `tests/reference/` |
| Drift detection, scoring, challenges, lessons | `src/gameplay/` | Translated, with their unit tests |
| Ground height, surfaces, roads, plant and sign places | `src/physics/` | Translated; used to build the map, which can then be edited by hand |
| Body movement, collisions, wheel rays | `PhysicsWorld.ts` (Rapier) | Rebuilt on Jolt |
| Car model | `assets/staging/vehicles/` | Ready: `godot/assets/vehicles/`, exported by `tools/blender/export_godot_glb.py` |
| Engine and other sounds | Made in code, `src/audio/synth.ts` | Saved once as sound files, then played with changing pitch. The tire squeal is already a file |
| Roads, buildings, trees, sky, smoke, lighting | `src/rendering/`, `src/effects/` | Rebuilt with Godot's own tools and better models. Not translated |
| Menus, garage, on-screen display | `src/ui/` | Rebuilt with Godot's controls |
| Saves | Browser storage | New files on disk. Browser saves do not carry over |

## Stages

Each stage ends with something to run. We stop at any stage that fails its check.

1. **The car on a flat pad.** Project, tests, translated car, chase camera, keyboard and gamepad.
   *Done when* the reference checks below pass and you have driven it.
2. **The sunset stretch: go or stop.** The garage and a few hundred meters of road with real textures, better trees and
   low sun.
   *Go when* you prefer it to the browser game in a side-by-side picture and a drive, and it holds 60 fps at 1080p on
   the RTX 3050 Ti using under 3.5 GB of graphics memory. *Otherwise* we stop; the models and textures still work in the
   browser game.
3. **The whole map and the rules.** All roads, places, collisions, scoring and challenges. Switch `project.yaml`,
   `CLAUDE.md` and the design document over.
4. **Menus, garage, settings, saves.**
5. **Sound, smoke, skid marks.**
6. **The rest of the map at the sunset stretch's quality, and a Windows build.** Then retire the browser version, kept
   under a git tag.

## Checking the handling

`tests/unit/vehicle/reference.test.ts` writes the browser car's behavior to `tests/reference/`, and fails if the browser
handling changes without the files being updated. The limits below are starting points; loosening one needs a reason
written here.

| File | Holds | The port must |
|---|---|---|
| `tires.json`, `drivetrain.json`, `steering.json` | Single parts, fixed inputs | Match within 0.1%, or 0.001 near zero |
| `ground.json` | Height, slope and surface at 720 places on the map | Match within 1 cm, same surface |
| `drives.json` | Ten drives with fixed inputs, ten samples a second | Straight drives: speed within 2%. Slides: the same outcome (spins or recovers), largest angle within 5° |

Slides magnify tiny differences between physics engines, so their paths will not match exactly. The behavior tests
(`keyboard`, `drift-handling`, `gearbox`) are translated too and decide whether the car still drives the same.

To replay a drive: put the car at 0, 0 facing -Z on flat asphalt, let it settle for `settle_s` with no input, then hold
each phase's input for its time. Unlisted inputs are 0. Angles are radians, positive to the left, except `steer`, where
+1 is full right. Compare drift angles as directions: 3.14 and -3.14 are the same.

## Known traps

- **Damping.** Godot slows every body slightly by default (`default_linear_damp` and `default_angular_damp`, 0.1). Set
  both to 0, or the car will never match.
- **Mass.** Set the center of mass to the body's origin and the inertia by hand, from `vehicle_coupe.json`.
- **Impulses.** Rapier takes a world position; Godot's `apply_impulse` takes an offset from the body's origin.
- **Order.** Forces are worked out from the state after the last step, before the next one: `_physics_process` does this.
- **Impact force**, which ends a drift combo, needs contact reporting switched on for the car's body.
- **The car's paint.** Godot's importer ignores the file's clear coat, so it is set on the material in Godot.
- **Mesh compression.** The importer in 4.7.2 and 4.8 does not list `KHR_mesh_quantization`, which the browser's car file
  requires. That is why Godot has its own export.

## Before selling it

The car is Nissan's design, used without permission, and `LICENSE` is the template's. Both are fine to leave for now, but
an original car would have to replace the Silvia first. Deciding before stage 6 saves redoing the car's finish.
