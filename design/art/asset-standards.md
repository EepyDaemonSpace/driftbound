# 3D asset standards

How a Blender asset gets into the game. It fills in what GDD sections 26 to 28 leave open; the GDD wins where they differ.

## Space

- Meters, transforms applied. In Blender: Z up, front facing +Y. The glTF export turns that into the game's Y up, facing -Z.
- A vehicle's origin is on the ground, midway between the axles. Each wheel's origin is its hub.
- Wheelbase, track and wheel radius come from `godot/data/vehicle_<name>.json`. The script reads them; never retype them.

## Names

- Parts: `VEH_<vehicleId>_Body`, `VEH_<vehicleId>_Wheel_FL`, `_FR`, `_RL`, `_RR`. Other assets: `ENV_`, `ROAD_`, `COL_`.
- Files: `vehicle_<vehicleId>.blend` and `.glb`.
- `godot/src/vehicle/car_model.gd` finds car materials by name: at least `paint`, `rim`, `glass`, `lens`, `lamp`,
  `brake_light` and `plate`.

## Budgets

| Vehicle | Triangles, wheels included | File |
|---|---|---|
| The player's S15 | 321,087 | 18 MB |
| Any other car | 40,000 close, 15,000 medium, 3,000 far | 3 MB |

The player's car is the only one on screen and always close; it costs under 1 ms of graphics time on the RTX 3050 Ti.
Others need the lighter versions before several share the screen. The model is never the collision shape.

The whole game at High, 1920 x 1080, on that card: 60 fps, under 3.5 GB of video memory.

## Surfaces

- Every material is physically based. Normal maps are tangent space, green up, stored as linear data.
- Car maps come from `tools/blender/surface_maps.py`. Ground and building textures are in `godot/assets/textures/`.
- Shadows, view distances, bushes, grass and smoke per quality level are in `godot/data/graphics.json`.

## The map

- `godot/tools/build_map.gd` builds `godot/assets/world/` from `world_sandbox.json` and `scenery.json`. Edits made by hand to
  that scene are lost at the next build, so change the data. A test fails when the saved map is out of date.
- Each plant has a close and a far shape, and a flat picture for the distance. Trunks and rocks are solid; bushes are not.
- `blocks` in `world_sandbox.json` is what stops the car at a building, so change it together with `buildings`.
- Medal scores there come from 108 automatic runs. Set them again from real players' runs.

## Effects and sound

- Smoke is volumetric: each puff is a ball the shader steps through (`godot/src/effects/smoke.gdshader`). It is the most
  expensive effect: about 6 ms in a full donut on High. Color, thickness and life per surface are in `godot/data/effects.json`.
- Levels of every sound are in `godot/data/audio.json`.

## Steps

1. The build script in `tools/blender/` writes the source to `assets/source/blender/` and the GLB to `godot/assets/`.
2. Look at it in the game, in the garage and on the road, and run the tests.
3. The user approves it.
4. Record every file in `assets/provenance.yaml`.

If someone edits a `.blend` by hand, stop running its build script: the script would replace those edits.

## Brief: Silvia S15 drift car

| | |
|---|---|
| Use | The player's car, chosen by the user on 2026-12-28 |
| Source | "Nissan S15 Drift [FREE]" by autoNgraphic, CC BY 4.0. Any release must show the credit in `assets/provenance.yaml` |
| Ours | Normal and roughness maps, plate, paint and wheel colors, headlights |
| Left out | Engine, badges, sponsor logos, printed plate, the cushion with a person's photo, and the parts named after commercial games |
| Size | Scaled to the game's 2.55 m wheelbase; wheels moved to the game's track and radius |
| Permission | None from Nissan. The user chose the real design for a hobby project that earns no money. This is an exception to GDD 5.1 and 26.2; revisit it before any commercial use |
