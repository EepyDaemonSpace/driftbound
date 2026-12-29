# 3D asset standards

How a Blender asset gets into the game. It fills in what GDD §26–28 leaves open; the GDD wins where they differ.

## Space

- Meters, transforms applied; the only one left is the even scale that `tools/blender/quantize_glb.py` puts on each part when it stores the vertices in 16 bits. In Blender: Z up, front facing +Y. The glTF export turns that into the game's Y up, facing -Z.
- A vehicle's origin is on the ground, midway between the axles. Each wheel's origin is its hub.
- Wheelbase, track and wheel radius come from `src/data/vehicle_<name>.json`. The script reads them; never retype them.

## Names

- Parts: `VEH_<vehicleId>_Body`, `VEH_<vehicleId>_Wheel_FL`, `_FR`, `_RL`, `_RR`. Lighter versions add `_LOD1`, `_LOD2`.
- Other assets: `ENV_`, `ROAD_`, `COL_` as in GDD §26.4.
- Files: `vehicle_<vehicleId>.blend` and `.glb`.
- Materials: `paint`, `trim`, `interior`, `glass` (see-through), `lens` (clear lamp cover), `metal`, `disc`, `plate`, `lamp`, `brake_light`, `indicator`, `tire`, `rim`. The game finds `brake_light` by name and lights it.

## Budgets

Starting estimates, to correct once measured in the game.

| Vehicle | Close | Medium (LOD1) | Far (LOD2) |
|---|---|---|---|
| Triangles, wheels included | 40,000 | 15,000 | 3,000 |
| S15 drift car, the player's | 150,000 | not made yet | not made yet |

At most 8 materials, textures up to 2048 px, and a GLB under 3 MB. The S15 drift car may use 12 materials and 7 MB: it is the only car on screen and always close. Other cars need the lighter versions before several share the screen.
The model is never the collision shape: physics uses `chassis_half_extents_m` and wheel rays.

## Surfaces

- Every material is physically based (metalness and roughness) and reflects the sky from `src/rendering/reflections.ts`.
- Normal maps are tangent space, green up, stored as linear data. Roughness sits in green and metalness in blue.
- Car maps come from `tools/blender/surface_maps.py`; track maps are made at startup by `src/rendering/surfaceMaps.ts` from `roughness`, `bump` and `bump_blur` in `src/data/surface_types.json`.
- Shadow map size, distance and cascades per quality level are in `src/data/app_settings.json`.

## Scenery

- Trees, bushes, rocks, marker posts and guardrails are made in code: shapes in `src/rendering/plantShapes.ts`, one shared picture and material in `src/rendering/SceneryView.ts`. Each shape has a lighter version for the distance, and beyond `card_m` a whole square of plants is one draw call of flat pictures that turn to the camera (`src/rendering/impostors.ts`). Pictures cast no shadows, so keep `card_m` in `src/data/app_settings.json` beyond `shadow_distance`.
- Land, roads and plants are drawn in squares. Squares out of view, or behind a hill (`src/rendering/Horizon.ts`), are not drawn.
- `groves` in `src/data/world_sandbox.json` says where plants grow; `src/data/scenery.json` sets their sizes and how far they keep from roads. Trees stay out of the inside of tight corners, so the driver sees the apex.
- Trunks and rocks are solid; bushes and posts are not. Bush count and detail distance per quality level are in `src/data/app_settings.json`.

## Drift zone

- `drift_zone` in `src/data/world_sandbox.json` sets the road, start, finish and medal scores; the gates, the painted lines and the solid posts all follow from it. Run rules are under `zone` in `src/data/gameplay_drift.json`.
- The medal scores come from 108 automatic test runs (best finished run: 4,480 points). Set them again from real players' runs.

## Sky and grass

- The sky is painted while the game loads by `src/rendering/skyColors.ts`; the dome, the haze and the reflections all use it, so change the colors there. The sun sits where the light comes from.
- Roadside grass is plain triangles, no see-through pictures. Amount and reach are in `src/data/scenery.json`; how far it is drawn per quality level is `grass_m` in `src/data/app_settings.json`.

## Buildings

- Made in code: shapes in `src/rendering/buildingShapes.ts`, one material from one trim sheet in `src/rendering/trimSheet.ts`: a strip for each finish, repeating sideways only. `buildings` in `src/data/world_sandbox.json` places them; `blocks` there is what stops the car, so change both together.
- `seen_from` lists places on the road that trees must not hide a landmark from.

## Effects and sound

- Smoke is volumetric: each puff is a ball the shader steps through (`src/effects/smokeMaterial.ts`). Puffs and steps per quality level are in `src/data/app_settings.json`; color, thickness, life and marks per surface are in `src/data/effects.json`.
- Sounds are made in code while the game loads (`src/audio/synth.ts`), except the tire squeal, a recording by Tom Haigh cut by `tools/audio/make_tire_loop.py`. The pause screen credits its author and the car's. The engine is modeled on a 2JZ straight-six; only its sound, not the car's power or handling. Levels are in `src/data/audio.json`.

## Steps

1. The build script in `tools/blender/` writes the source to `assets/source/blender/` and the GLB to `assets/staging/`.
2. `npx vitest run tests/unit/assets` checks names, axes, pivots, size and budgets.
3. Look at it in the game on both `&renderer=webgpu` and `&renderer=webgl2`.
4. The user approves it. Only then does the GLB move to `assets/runtime/`.
5. Record every file in `assets/provenance.yaml`.

If someone edits a `.blend` by hand, stop running its build script: the script would replace those edits.

## Brief: Silvia S15 drift car

| | |
|---|---|
| Use | The player's car, chosen by the user on 2026-12-28 in place of a car modeled from scratch |
| Source | "Nissan S15 Drift [FREE]" by autoNgraphic, CC BY 4.0. Any release must show the credit in `assets/provenance.yaml` |
| Ours | Hood, floor, steering wheel, plain plate, paint color. Shading, lamp and brake disc images are the author's |
| Left out | Engine, badges, sponsor logos, printed plate, and the parts named after commercial games |
| Size | Scaled to the game's 2.55 m wheelbase; wheels moved to the game's track and radius, body raised 5 cm for suspension travel |
| Badges | None: no Nissan, Silvia or trim-level names or logos |
| Permission | None from Nissan. The user chose the real design on 2026-12-28 for a hobby project that earns no money. This is an exception to GDD §5.1 and §26.2; revisit it before any commercial use |
