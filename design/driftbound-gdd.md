# Driftbound: Open-World Drifting Sandbox
## Game Design Document (GDD)

**Document version:** 1.1 (Final Production Baseline)  
**Status:** Final consolidated design baseline; implementation details remain subject to prototype validation  
**Genre:** 3D driving, drifting, open-world sandbox  
**Platform:** Desktop web browsers first; mobile browser support is a later compatibility target  
**Primary technology direction:** PlayCanvas Engine, TypeScript, Vite, Rapier as a physics prototype candidate, Blender, glTF / GLB  
**Business model:** Not defined in this GDD; the initial design assumes a self-contained free-play experience without monetization dependencies.

---

# 1. Executive Summary

## 1.1 High concept

Driftbound is a browser-based, semi-realistic 3D open-world drifting sandbox. Players drive, explore, practice, tune cars, and discover drift opportunities in a compact but carefully designed open environment. The central attraction is expressive, controllable rear-wheel-drive drifting: initiating a slide, managing tire slip, countersteering, linking corners, and improving a car setup.

The game should deliver the freedom and atmosphere of an open-world driving game without attempting to reproduce the scale or production budget of a large commercial racing title. The initial world is a dense, connected sandbox with varied roads, a practice area, scenic routes, and drift zones. It should feel alive and rewarding even when the player is not following a challenge.

The game is designed to run in a browser without a native installation. It should load progressively, scale graphics quality to the user's hardware, and support keyboard and gamepad input. Mobile touch controls may be supported after the desktop driving experience is stable.

## 1.2 Design pillars

1. **Drifting is the main event.** Vehicle handling must be satisfying, readable, and tunable. The player should feel that control inputs, throttle, steering, braking, and setup choices produce understandable outcomes.
2. **Freedom over forced progression.** Players can explore and practice without being pushed through a rigid sequence of events.
3. **A compact world with high driving value.** Every road should offer a reason to drive it: corner rhythm, elevation, width, surface, scenery, or a challenge.
4. **Semi-realistic presentation within browser limits.** Strong art direction, lighting, materials, sound, and effects matter more than expensive effects that compromise frame rate.
5. **Performance is a feature.** Fast startup, progressive loading, stable simulation, and configurable quality are part of the core product.
6. **A modular foundation.** Cars, roads, surfaces, events, tuning, and world regions should be data-driven so the game can grow without rewriting core systems.

## 1.3 Product goals

- Deliver a playable 3D driving sandbox in a modern desktop browser.
- Make drifting a skill-based activity rather than a scripted animation.
- Provide a small open environment with connected roads and multiple driving styles.
- Include at least one fully playable vehicle with meaningful tuning.
- Provide drift scoring and repeatable challenges without making challenges mandatory.
- Support keyboard and gamepad input.
- Offer graphics presets and scalable rendering.
- Save local player progress and vehicle setup.
- Maintain a clean path toward more vehicles, world regions, events, and optional online features.

## 1.4 Non-goals for the first release

- Forza-scale world size or photorealism.
- Full motorsport simulation or professional-grade tire thermodynamics.
- Licensed real-world car brands, tracks, or music unless rights are secured.
- Large-scale multiplayer, synchronized traffic, or competitive ranked matchmaking.
- A full career campaign with cinematic narrative.
- Realistic vehicle deformation and component-level damage.
- Complex economy, auction house, or user-generated content marketplace.
- Mobile-first controls or performance parity with desktop.

---

# 2. Target Audience and Player Experience

## 2.1 Target players

- Players who enjoy drifting, touge roads, car culture, and vehicle tuning.
- Players who want a relaxed driving sandbox rather than a strictly competitive racer.
- Browser-game players who prefer instant access and no installation.
- Players who enjoy learning vehicle control and improving their driving line.
- Casual players who want to explore, take photos, and experiment with cars.

## 2.2 Desired emotional experience

The player should feel:
- Freedom when choosing where to drive.
- Satisfaction when a slide is caught and held.
- Tension when approaching a fast corner.
- Mastery when linking several corners cleanly.
- Ownership when a tuned vehicle feels different from its previous setup.
- Curiosity when discovering a new road, viewpoint, or drift zone.
- Relaxation when cruising through the environment.

## 2.3 Player personas

### The Drifter
Wants responsive handling, technical roads, drift scoring, and setup depth. Will repeat the same corner to improve.

### The Explorer
Wants a beautiful connected environment, scenic routes, landmarks, and freedom to drive without objectives.

### The Tuner
Wants to experiment with suspension, gearing, differential behavior, tire grip, and steering setup.

### The Casual Driver
Wants approachable controls, forgiving recovery, a clear camera, and quick access to fun driving.

---

# 3. Core Gameplay

## 3.1 Core loop

1. Spawn in the world or at the garage.
2. Select a car and setup.
3. Explore the environment and discover roads or drift zones.
4. Practice driving or start a challenge.
5. Earn score, records, and progression rewards.
6. Return to the garage or continue exploring.
7. Tune the vehicle and test the changes.
8. Repeat, improve, and unlock additional content.

This loop must remain optional and flexible. A player can spend an entire session cruising or practicing without starting an event.

## 3.2 Main activities

- Free driving and exploration.
- Drift-zone scoring.
- Point-to-point drift challenges.
- Time trials.
- Practice-area activities (donuts, figure-eights, transitions).
- Vehicle tuning and testing.
- Collecting world discoveries and driving records.
- Photography / replay viewing as later features.

## 3.3 Session design

The game should support short and long sessions:
- **Quick session:** load in, drive a route, complete a drift zone, leave.
- **Practice session:** repeat a corner or practice area to improve technique.
- **Exploration session:** roam, find landmarks, discover new routes.
- **Tuning session:** change setup, test on a known route, compare results.

The game should preserve the player's last selected vehicle, setup, and spawn preference where practical.

---

# 4. World Design

## 4.1 World concept

The first world is a compact fictional driving region inspired by varied Japanese and coastal/mountain road environments. It should not directly reproduce a real location without appropriate rights. The region combines a small settlement, forested hills, a mountain pass, open practice space, and connecting roads.

The environment should be designed around driving rhythm, sightlines, road readability, and landmarks. The world does not need to be geographically huge. It needs to feel coherent and offer varied driving.

## 4.2 Initial world regions

### A. Garage / Hub
- Main spawn and vehicle selection location.
- Tuning access.
- Clear route exits.
- Optional display area for the player's car.
- Safe area with no traffic collision risk.

### B. Practice Yard
- Large paved open area.
- Cones or markers for figure-eight practice.
- Space for donuts and handbrake turns.
- Flat, predictable surface for testing setups.
- Minimal environmental clutter.

### C. Main Valley Road
- Wide, flowing road.
- Gentle bends and medium-speed corners.
- Suitable for learning throttle control and basic drifting.
- Connects the hub to other regions.

### D. Touge Pass
- Narrower mountain road.
- Hairpins, linked corners, elevation changes, and limited runoff.
- Strong visual landmarks and clear corner previews.
- Designed for technical drift challenges.

### E. Forest Route
- Medium-width road with flowing corners.
- Tree-lined scenery, dappled lighting, and varied elevation.
- A route for rhythm and sustained drift chains.

### F. Scenic Ridge / Viewpoint
- A slower scenic route and destination.
- Parking / photo area.
- Long sightlines and attractive vistas.
- A reward for exploration rather than a high-speed challenge.

### G. Settlement / Service Area
- Small collection of buildings, gas station-style landmark, workshop exterior, and road junctions.
- No need for a fully simulated town in the first release.
- Provides scale, atmosphere, and navigation landmarks.

## 4.3 Road design principles

Every road should be built with a specific driving purpose.

- **Road width:** communicate intended speed and difficulty.
- **Corner visibility:** provide enough preview for the player to read the road.
- **Runoff:** use safe recovery space on beginner routes and more constrained edges on advanced routes.
- **Elevation:** use crest and compression carefully; avoid surprise collision or camera problems.
- **Surface changes:** signal changes visually and through audio/handling.
- **Roadside props:** support scale but must not obscure apexes or become excessive collision hazards.
- **Navigation:** use distinctive landmarks and route signage rather than relying only on a minimap.

## 4.4 Initial route set

1. **Valley Loop:** 2–3 minutes of relaxed driving; wide and forgiving.
2. **Forest Sweep:** medium-speed flowing corners; encourages linking.
3. **Touge Short:** a short technical route with hairpins.
4. **Ridge Run:** scenic route with elevation and mixed corners.
5. **Practice Yard Circuit:** a marked loop inside the practice area.
6. **Garage Connector:** a short safe route linking the hub to the main road.

Route lengths are design targets, not final measured values. Final lengths should be set after blockout playtesting.

## 4.5 World scale

Start with a compact area that can be traversed in approximately 3–6 minutes at normal driving speed. Expand only when the existing map has sufficient driving variety and performance headroom.

Avoid creating large empty distances merely to claim an open world. Density and route quality are more important than raw square kilometers.

## 4.6 World streaming

Divide the world into spatial chunks.

Each chunk contains:
- Terrain and road render meshes.
- Collision geometry.
- Vegetation and props.
- Lighting / environment metadata.
- Optional ambient audio emitters.
- Optional traffic or activity data.

Chunk states:
- **Active:** nearby, full visual detail and required collision.
- **Warm:** nearby but not currently active; reduced simulation and prepared assets.
- **Distant:** low-detail representation or unloaded.
- **Persistent:** essential hub / spawn assets retained when necessary.

Streaming rules:
- Load chunks asynchronously.
- Prioritize the player's forward direction and likely route.
- Keep a safety radius around the vehicle.
- Do not unload a chunk while the vehicle or camera still depends on its collision or visual data.
- Use hysteresis to avoid rapid load/unload oscillation.
- Preload the next road segment before high-speed arrival.
- Provide a loading fallback if the player reaches an unloaded boundary.

## 4.7 World interaction

Initial interactions:
- Enter garage.
- Start / restart a drift zone.
- View route information.
- Change vehicle setup.
- Reset vehicle to road or spawn point.
- Discover landmarks.

Later interactions:
- Gas station / service stop.
- Photo locations.
- Collectible objects.
- Time-of-day selection.
- Weather selection.
- Optional traffic density setting.

---

# 5. Vehicle Design

## 5.1 Initial vehicle roster

The first playable release should contain one well-developed rear-wheel-drive coupe. Additional cars should be added only after the base vehicle controller is stable.

Suggested archetypes for future cars:
- Lightweight FR coupe: responsive, lower power, beginner-friendly.
- High-power FR coupe: strong wheelspin, more difficult to control.
- Sedan: longer wheelbase and stable transitions.
- Compact hatchback: short wheelbase, lively handling.
- AWD performance car: different drift behavior and optional AWD tuning.
- Classic vehicle: lower grip and slower response.

Use fictional vehicle names and original or properly licensed designs. Do not copy protected vehicle branding or distinctive designs without permission.

## 5.2 Vehicle presentation

Each vehicle should include:
- Separate chassis and visual model.
- Four wheel meshes with independent rotation.
- Steering wheel / front wheel steering animation where visible.
- Brake lights and headlights.
- Exhaust effects where appropriate.
- Body paint and material variants.
- Wheel and tire options.
- Camera-relative details such as driver visibility only if affordable.

The physics chassis must not be the same high-poly mesh used for rendering. Use simple collision shapes and separate visual assets.

## 5.3 Vehicle data definition

Vehicle configuration should be data-driven. Each car should define:
- Mass.
- Center of mass.
- Inertia / rotational response.
- Wheelbase and track width.
- Front and rear suspension parameters.
- Engine torque curve.
- Idle and redline RPM.
- Gear ratios and final drive.
- Differential type and lock parameters.
- Brake torque and brake bias.
- Steering limit and steering response.
- Tire compound and baseline grip.
- Wheel radius.
- Aerodynamic drag and downforce approximation.

Do not hardcode car-specific values into the general vehicle controller.

---

# 6. Vehicle Physics and Handling

## 6.1 Handling objective

The handling model should be semi-realistic and accessible. It should reward smooth control and make drifting possible through understandable physical behavior. The player should be able to initiate, hold, transition, and recover from a drift.

The game should not rely on a button that directly forces the car sideways. Handbrake and clutch inputs may help initiate a slide, but the resulting motion should come from the vehicle simulation.

## 6.2 Simulation architecture

Use one authoritative physics backend. Rapier is the preferred prototype candidate, but the implementation should be evaluated against the required vehicle behavior. Do not run two physics engines as competing authorities for the same car.

Recommended separation:
- Physics backend: rigid-body integration, collision queries, chassis.
- Vehicle controller: suspension, wheel contact, tire forces, drivetrain.
- Visual vehicle: wheel meshes, body animation, steering, effects.
- Gameplay: drift state, scoring, challenges.
- Audio: engine and tire sound parameters derived from vehicle state.

A raycast-wheel vehicle is recommended for the initial implementation because it is relatively efficient and controllable in a browser. It is not a complete simulation of tire deformation or complex suspension geometry.

## 6.3 Fixed-step simulation

- Initial physics timestep: 1/60 second.
- Render at the browser's available refresh rate.
- Use an accumulator-based fixed timestep.
- Interpolate visual transforms between physics states.
- Cap catch-up steps to avoid a spiral of death after a long frame.
- Handle tab suspension and resume safely.
- Do not advance the simulation with a huge timestep after the tab becomes active again.

The final physics frequency should be tested. A higher fixed rate may improve handling but increases CPU cost.

## 6.4 Wheel and suspension model

Each wheel should calculate:
- Ground contact via raycast or equivalent query.
- Contact point and surface normal.
- Suspension compression.
- Spring force.
- Damper force.
- Normal load.
- Longitudinal tire force.
- Lateral tire force.
- Wheel angular speed.
- Slip ratio and slip angle.

Suspension force can begin with a spring-damper approximation:

`F_suspension = spring_rate * compression + damping_rate * compression_velocity`

Clamp forces to reasonable limits and prevent negative or unstable contact loads.

## 6.5 Tire model

Start with a simplified combined-slip tire model. It should be stable and tunable rather than mathematically elaborate but unreliable.

Important variables:
- Longitudinal slip ratio.
- Lateral slip angle.
- Normal load.
- Surface friction coefficient.
- Tire compound.
- Temperature may be omitted in the first version.
- Front/rear tire differences.

A basic lateral force approximation:

`Fy = clamp(-cornering_stiffness * slip_angle, -mu * normal_load, mu * normal_load)`

A combined grip limit should prevent longitudinal and lateral force from each independently reaching the full friction limit at the same time. A friction-circle or friction-ellipse approximation is suitable for the first implementation.

Tune the model to produce:
- Progressive loss of rear grip.
- Predictable front-end response.
- Smooth transitions between grip and slide.
- Recoverable oversteer.
- Meaningful differences between surfaces and tire setups.

## 6.6 Drivetrain

Initial drivetrain:
- Front engine, rear-wheel drive.
- Engine torque curve.
- RPM derived from engine and wheel / drivetrain state.
- Clutch state.
- Gearbox with manual and assisted shifting.
- Differential torque behavior.
- Handbrake acting primarily on rear wheels.
- Service brake with configurable bias.

Manual transmission should be supported, but automatic or assisted shifting should be available for casual players.

## 6.7 Differential

The differential is important for drift behavior.

Initial options:
- Open differential: easier to understand but may struggle to maintain wheelspin.
- Clutch-type limited-slip differential: configurable lock behavior.
- Welded / locked differential: consistent rear wheel speed behavior, with trade-offs.

For the first car, provide a configurable limited-slip differential. Tuning should affect acceleration lock, deceleration lock, and preload in a simplified, understandable way.

## 6.8 Steering

Steering should include:
- Speed-sensitive steering limit.
- Steering response / rate limit.
- Ackermann approximation if appropriate.
- Maximum steering angle.
- Optional steering assist for beginner mode.
- Countersteer response that remains under player control.

Do not automatically snap the front wheels into the correct countersteer angle. A subtle stability assist may be offered as an accessibility setting, but it must be optional and clearly defined.

## 6.9 Drift initiation methods

Support multiple methods:
- Power oversteer: throttle causes rear wheelspin.
- Handbrake initiation: rear traction is reduced temporarily.
- Clutch kick: drivetrain torque spike initiates rear slip.
- Lift-off oversteer: throttle release shifts vehicle balance.
- Feint / Scandinavian flick: direction change loads the chassis before turn-in.

Not every method needs a dedicated tutorial in the first build, but the underlying vehicle response should allow them to emerge from controls and physics.

## 6.10 Vehicle stability and recovery

The car should be able to:
- Recover from a moderate slide through countersteering and throttle adjustment.
- Spin if the player overcommits.
- Leave the road and regain control.
- Be reset if upside down, stuck, or far from the playable area.

Avoid invisible automatic correction that erases mistakes. Use a clear reset action and optional beginner assist.

## 6.11 Surface behavior

Each surface should define:
- Friction multiplier.
- Rolling resistance.
- Surface audio profile.
- Particle / dust type.
- Visual decal compatibility.

Initial surfaces:
- Dry asphalt: baseline high grip.
- Wet asphalt: lower grip and longer stopping distance.
- Gravel: loose, lower lateral grip, dust.
- Dirt: medium-low grip and dust.
- Grass: very low grip.
- Concrete: stable grip with distinct tire sound.

Surface changes should be communicated through visual appearance and audio, not hidden numerical changes alone.

## 6.12 Tuning parameters

Initial tuning menu:
- Front tire grip / compound.
- Rear tire grip / compound.
- Tire pressure as an abstract grip-response parameter.
- Front and rear spring stiffness.
- Front and rear damping.
- Ride height.
- Front and rear camber.
- Steering angle limit.
- Steering response.
- Differential acceleration lock.
- Differential deceleration lock.
- Differential preload.
- Brake bias.
- Final drive.
- Gear ratios.

For each tuning parameter:
- Provide a plain-language explanation.
- Show the current value.
- Show a safe recommended range.
- Provide a reset-to-default option.
- Save named setups.
- Avoid suggesting that every real-world relationship is represented perfectly by the simplified simulation.

## 6.13 Handling assists

Optional assists:
- Steering stability assist.
- Throttle smoothing.
- Automatic transmission.
- ABS-like braking assist.
- Drift angle guidance (visual only).
- Recovery prompt.

Assists should be configurable and should not secretly change the car's physics in ways that make scoring inconsistent. If an assist affects competitive scoring, disclose it and consider separate leaderboards.

---

# 7. Drift Gameplay and Scoring

## 7.1 Drift detection

A drift should be identified from vehicle state, not simply steering input.

Candidate signals:
- Vehicle speed above a minimum threshold.
- Rear tire slip above a threshold.
- Vehicle heading differs from velocity direction.
- Vehicle is moving forward rather than spinning in place.
- Player is not in a reset or collision state.

Use hysteresis so the drift state does not flicker on and off around a threshold.

## 7.2 Drift angle

Drift angle is the angle between the vehicle's forward direction and its velocity direction, measured in the horizontal plane. Define sign consistently for left and right drift.

Do not confuse steering angle with drift angle. They are related but not equivalent.

## 7.3 Scoring factors

Potential scoring inputs:
- Drift angle quality.
- Speed.
- Drift duration.
- Smoothness / angle consistency.
- Proximity to a defined zone boundary or clipping point.
- Linking consecutive corners.
- Clean transitions.
- Collision and off-road penalties.

Avoid rewarding extreme angle without regard to speed or control. The scoring system should favor deliberate, controlled drifting.

## 7.4 Score model

Initial conceptual model:

`ScoreRate = BaseRate * SpeedFactor * AngleFactor * SmoothnessFactor * ZoneFactor`

`DriftScore = integral(ScoreRate over valid drift time)`

The factors should be clamped and normalized. The formula must be tuned through playtesting; it is not a final balance formula.

Possible penalties:
- Collision: score reduction or combo termination.
- Spin: combo ends.
- Reverse driving: no drift score.
- Excessive off-road: reduced score or combo end.
- Leaving the zone: score ends cleanly.

## 7.5 Combo system

- Score accumulates during a valid drift.
- Consecutive corners can maintain a combo if the transition is clean.
- A short grace period allows transitions.
- A spin, major collision, or long loss of drift ends the combo.
- Show current combo and banked score clearly.
- Avoid punishing tiny physics fluctuations.

## 7.6 Drift zones

Each zone should define:
- Start and end volumes.
- Direction or valid road corridor.
- Optional clipping points.
- Scoring difficulty.
- Target score tiers.
- Route preview.
- Reset / restart location.

Zone tiers:
- Bronze: basic completion.
- Silver: consistent drifting.
- Gold: strong angle, speed, and linking.
- Elite: clean, high-quality run.

Targets must be calibrated through real playtesting, not guessed from an untested formula.

## 7.7 Challenge types

Initial:
- Drift score: reach a target score.
- Drift chain: link a set of corners.
- Practice objective: hold a drift for a target duration.
- Time trial: complete a route quickly.
- Precision challenge: pass through marked clipping areas.

Later:
- Tandem challenge against ghost / AI.
- Gymkhana-style course.
- Surface-specific challenge.
- No-contact clean run.
- Best-of-three drift battle.

## 7.8 Ghosts and replays

Later feature:
- Record player transforms and selected vehicle state at a controlled sample rate.
- Replay as a translucent ghost.
- Support best-run comparison.
- Keep replay data compact.
- Avoid depending on nondeterministic physics replay for exact reconstruction; transform recording is safer for visual ghosts.

---

# 8. Controls and Camera

## 8.1 Keyboard controls

Suggested default:
- W / Up: throttle.
- S / Down: brake / reverse.
- A / Left: steer left.
- D / Right: steer right.
- Space: handbrake.
- Shift: clutch (if manual mode).
- E / Q: shift up / down, or configurable.
- R: reset vehicle.
- C: change camera.
- Esc: pause / menu.
- F: interact.

All controls must be remappable where feasible.

## 8.2 Gamepad

Support standard browser Gamepad API mappings:
- Right trigger: throttle.
- Left trigger: brake.
- Left stick: steering.
- Face button: handbrake.
- Shoulder buttons: gear shift.
- Menu button: pause.

Support analog steering and throttle. Provide dead-zone and sensitivity configuration.

## 8.3 Touch controls

Not required for first release. Later mobile support may use:
- Left/right steering buttons or virtual steering wheel.
- Throttle and brake pedals.
- Handbrake button.
- Optional automatic transmission.
- Adjustable control layout.

Touch support must be evaluated separately because precise drifting is difficult on small screens.

## 8.4 Camera

Initial cameras:
- Third-person chase camera (default).
- Close chase camera.
- Hood camera.
- Bumper camera.

Chase camera requirements:
- Smooth follow without excessive lag.
- Look-ahead based on speed and steering.
- Controlled roll / yaw response.
- Collision avoidance near walls and scenery.
- Adjustable distance, height, and sensitivity.
- Avoid motion sickness from aggressive shake.

Optional camera effects:
- Small impact shake.
- Subtle drift yaw.
- Speed-based FOV adjustment.
- Tire smoke should not fully obscure the vehicle or road.

---

# 9. Audio Design

## 9.1 Audio goals

Audio should communicate vehicle state and improve immersion. It should remain responsive and avoid excessive CPU use.

## 9.2 Vehicle audio

Engine audio layers:
- Idle.
- Low RPM.
- Mid RPM.
- High RPM.
- Load / throttle variation.
- Gear shift transient.
- Exhaust / overrun layer if available.

Other sounds:
- Tire squeal based on slip and load.
- Gravel / dirt / grass surface sounds.
- Handbrake.
- Gear shift.
- Collision.
- Suspension / road impacts.
- Wind noise based on speed.

## 9.3 Environment audio

- Wind and forest ambience.
- Birds and distant environmental sounds.
- Settlement ambience.
- Optional distant traffic.
- Weather ambience in later versions.

## 9.4 Browser audio constraints

- Start audio only after user interaction where browser policies require it.
- Use compressed audio assets and sensible voice limits.
- Pool or reuse audio sources where possible.
- Avoid spawning many overlapping tire squeal emitters.
- Provide master, vehicle, and environment volume controls.

---

# 10. Visual Art Direction

## 10.1 Style

Semi-realistic, grounded, and readable. Avoid cartoon proportions, but do not pursue photorealism at the expense of performance.

Visual identity:
- Natural environment colors.
- Believable road materials.
- Strong vehicle silhouettes.
- Atmospheric distance fog.
- Clear road edges and corner readability.
- Controlled reflections and highlights.
- Distinct visual identity for each region.

## 10.2 Environment assets

Prioritize:
- Road and shoulder kits.
- Terrain materials.
- Rocks and retaining walls.
- Trees and shrubs.
- Guardrails and road signs.
- Buildings and utility props.
- Streetlights.
- Road markings.
- Barriers and cones.
- Landmark structures.

Use modular assets and repeated variations. Avoid placing unique high-poly assets everywhere.

## 10.3 Vehicle effects

- Tire smoke / dust.
- Skid marks.
- Brake lights.
- Wheel rotation.
- Steering animation.
- Exhaust effects (optional).
- Small suspension movement.
- Wheel contact visuals.

Skid marks should be generated from wheel contact points and rendered using pooled decals or a dynamic mesh. They must be bounded in memory and removed or recycled after a defined distance / age.

## 10.4 Lighting

Initial lighting strategy:
- One primary directional sun light.
- Environment lighting / sky.
- Baked or static lighting for selected environment assets where practical.
- Limited real-time shadow casters.
- Reflection probes or environment maps for vehicle materials.
- Fog for depth and distant scenery blending.

Avoid many dynamic shadow-casting lights. Use emissive materials for small lamps and windows when appropriate.

## 10.5 Time of day and weather

Not required in first prototype.

Potential later presets:
- Clear daytime.
- Golden hour.
- Overcast.
- Night.
- Light rain / wet road.

Implement preset-based conditions before attempting fully dynamic weather. Weather must affect visuals and surfaces consistently if it changes handling.

---

# 11. User Interface and UX

## 11.1 Main menu

- Continue / Drive.
- Vehicle / Garage.
- Settings.
- Controls.
- Credits.
- Exit / return to landing screen (browser appropriate).

The game should not require account creation to play the initial single-player version.

## 11.2 In-game HUD

Display only what is useful while driving:
- Speed.
- Gear.
- RPM.
- Drift angle.
- Current drift score.
- Combo multiplier.
- Route / zone progress.
- Optional minimap or route indicator.
- Reset prompt when stuck.

The HUD should be readable at common desktop resolutions and not cover the car or road.

## 11.3 Garage

- Vehicle preview.
- Vehicle selection.
- Setup selection.
- Tuning categories.
- Save / load setup.
- Reset to default.
- Basic performance / handling description.

## 11.4 Settings

Graphics:
- Quality preset.
- Resolution scale.
- Shadows.
- Effects.
- Anti-aliasing where supported.
- Texture quality.
- VSync / frame pacing where supported.

Audio:
- Master.
- Vehicle.
- Environment.
- UI.

Controls:
- Keyboard mapping.
- Gamepad mapping.
- Dead zone.
- Steering sensitivity.
- Invert options where applicable.

Gameplay:
- Transmission mode.
- Assists.
- Camera settings.
- HUD scale.

## 11.5 Accessibility and comfort

- Remappable controls.
- Adjustable camera shake.
- Adjustable FOV.
- Optional steering assistance.
- High-contrast HUD option.
- Color should not be the only indicator of score state.
- Pause and reset should be easy to reach.
- Avoid flashing effects.

---

# 12. Progression and Rewards

## 12.1 Philosophy

Progression should reward exploration and skill without blocking the core sandbox. The player should be able to drive freely from the beginning.

## 12.2 Initial progression

- Discover drift zones.
- Earn medals / records.
- Complete route challenges.
- Unlock additional setup options or cosmetic choices.
- Track personal bests.
- Unlock future cars through play milestones.

## 12.3 Rewards

Possible rewards:
- New vehicles.
- Wheel styles.
- Paint colors.
- Decals.
- Cosmetic body parts.
- Garage decorations.
- New challenge routes.

Avoid pay-to-win or progression systems that force repetitive grinding.

## 12.4 Save data

Local save should include:
- Settings.
- Selected vehicle.
- Unlocked vehicles.
- Vehicle setups.
- Drift zone records.
- Challenge medals.
- Discovered landmarks.
- Player preferences.

Use versioned save schemas and migration functions. Validate loaded data and recover safely from corrupted saves. IndexedDB is preferred for structured local persistence; small preferences may use local storage if appropriate.

---

# 13. Technical Architecture

## 13.1 Technology stack

Preferred:
- PlayCanvas Engine: rendering, scene graph, assets, animation, audio, input integration.
- TypeScript: application and gameplay code.
- Vite: local development and bundling.
- Rapier: candidate physics backend for rigid-body and query support.
- Blender: asset creation.
- glTF / GLB: runtime 3D asset format.
- KTX2 / Basis: texture compression.
- Draco or Meshopt: geometry compression.
- IndexedDB: local save data.

Technology choices should be validated with a small vehicle prototype before committing to a large content pipeline.

## 13.2 System boundaries

### Core
- Game bootstrap.
- Scene / state management.
- Game loop.
- Event bus.
- Service lifecycle.
- Error handling.

### Rendering
- Renderer configuration.
- Quality manager.
- Lighting.
- Post-processing.
- Camera effects.
- LOD / culling integration.

### Physics
- Physics world.
- Fixed-step accumulator.
- Vehicle simulation.
- Surface queries.
- Collision layers.
- Physics debug visualization.

### Vehicle
- Vehicle configuration.
- Engine.
- Transmission.
- Differential.
- Steering.
- Suspension.
- Tire model.
- Wheel visuals.
- Tuning.

### World
- World manager.
- Chunk loader.
- Terrain.
- Road network.
- Spawn points.
- Drift zones.
- Environment props.
- Optional traffic.

### Gameplay
- Drift detection.
- Drift scoring.
- Challenges.
- Progression.
- Discovery.
- Records.

### Presentation
- HUD.
- Menus.
- Garage.
- Audio.
- Effects.
- Notifications.

## 13.3 Suggested source structure

```text
src/
  app/
    bootstrap.ts
    Game.ts
    GameLoop.ts
    SceneManager.ts
    EventBus.ts

  core/
    Config.ts
    Logger.ts
    AssetRegistry.ts
    SaveManager.ts

  rendering/
    Renderer.ts
    QualityManager.ts
    LightingManager.ts
    LODManager.ts
    PostProcessing.ts

  physics/
    PhysicsWorld.ts
    PhysicsStepper.ts
    CollisionLayers.ts
    SurfaceQuery.ts
    debug/

  vehicle/
    Vehicle.ts
    VehicleConfig.ts
    VehicleController.ts
    Wheel.ts
    Suspension.ts
    TireModel.ts
    Engine.ts
    Transmission.ts
    Differential.ts
    Steering.ts
    BrakeSystem.ts
    VehicleTuning.ts
    VehicleVisuals.ts

  world/
    WorldManager.ts
    ChunkManager.ts
    ChunkManifest.ts
    TerrainManager.ts
    RoadManager.ts
    SpawnManager.ts
    SurfaceManager.ts
    DriftZoneManager.ts

  gameplay/
    DriftDetector.ts
    DriftScoring.ts
    ComboManager.ts
    ChallengeManager.ts
    ProgressionManager.ts
    DiscoveryManager.ts

  input/
    InputManager.ts
    KeyboardInput.ts
    GamepadInput.ts
    TouchInput.ts

  camera/
    ChaseCamera.ts
    CameraCollision.ts
    CameraEffects.ts

  effects/
    TireSmoke.ts
    DustEffects.ts
    SkidMarkSystem.ts
    ImpactEffects.ts

  audio/
    AudioManager.ts
    EngineAudio.ts
    TireAudio.ts
    EnvironmentAudio.ts

  ui/
    HUD.ts
    MainMenu.ts
    PauseMenu.ts
    GarageUI.ts
    TuningUI.ts
    SettingsUI.ts

  data/
    vehicles/
    world/
    challenges/
    surfaces/

  utils/
    math/
    pooling/
    validation/

tests/
  unit/
  physics/
  vehicle/
  gameplay/
  performance/
```

## 13.4 Data-driven content

Vehicle, world chunk, surface, drift zone, and challenge definitions should live in typed data files rather than being embedded in logic.

Example vehicle configuration shape:

```ts
interface VehicleDefinition {
  id: string;
  displayName: string;
  drivetrain: "RWD" | "FWD" | "AWD";
  massKg: number;
  wheelbaseM: number;
  trackWidthFrontM: number;
  trackWidthRearM: number;
  wheelRadiusM: number;
  engine: {
    idleRpm: number;
    redlineRpm: number;
    torqueCurve: Array<{ rpm: number; torqueNm: number }>;
  };
  transmission: {
    gearRatios: number[];
    finalDrive: number;
    reverseRatio: number;
  };
  differential: {
    type: "open" | "clutchLSD" | "locked";
    accelLock: number;
    decelLock: number;
    preload: number;
  };
  handling: {
    maxSteeringAngleDeg: number;
    steeringRate: number;
    frontGripScale: number;
    rearGripScale: number;
  };
  assets: {
    model: string;
    thumbnail: string;
  };
}
```

The exact schema should evolve with the implemented controller. Validate data at load time.

## 13.5 Update loop

Recommended conceptual flow:

1. Read input once per render frame.
2. Store normalized input state.
3. Accumulate elapsed time.
4. Run zero or more fixed physics steps.
5. For each physics step:
   - Apply steering input.
   - Update engine / gearbox.
   - Calculate suspension.
   - Calculate wheel contact and tire forces.
   - Apply drivetrain and brake forces.
   - Step the physics backend.
   - Publish vehicle state for gameplay.
6. Interpolate visual transforms.
7. Update camera and presentation.
8. Update HUD and non-critical visual systems.

Keep gameplay scoring tied to stable simulation state and elapsed simulation time, not the number of rendered frames.

## 13.6 Physics and rendering ownership

- Physics owns chassis transform and velocity.
- Vehicle visuals follow interpolated physics state.
- Wheel visual rotation uses wheel angular speed.
- Steering visuals use the simulated steering state.
- Effects consume contact / slip information.
- UI reads published gameplay state.
- UI must not directly modify physics internals.

## 13.7 Asset loading

- Use manifests for world chunks and vehicles.
- Load essential bootstrap assets first.
- Load the selected car before entering the world.
- Load nearby world chunks asynchronously.
- Use placeholders or low-detail assets while higher detail loads.
- Track download, decode, and GPU upload time separately.
- Release unused assets carefully.
- Avoid duplicate copies of the same texture or mesh.

---

# 14. Browser Performance and Compatibility

## 14.1 Performance goals

Initial development targets:
- Desktop target: 60 FPS on a reasonable mid-range gaming PC at medium settings.
- Low-end desktop fallback: stable 30 FPS where possible.
- Mobile browser: later target of stable 30 FPS on selected supported devices.
- No unbounded memory growth during extended play.
- No long main-thread stalls during normal chunk transitions.
- Fast initial playable load, with optional content loaded progressively.

These are targets, not guarantees. The supported hardware matrix must be established through testing.

## 14.2 Frame budgets

At 60 FPS, total frame time is approximately 16.67 ms. At 30 FPS, approximately 33.33 ms.

Measure separately:
- Main-thread CPU.
- Physics CPU.
- Render submission CPU.
- GPU time.
- Asset decode / upload.
- Memory usage.
- Garbage collection.
- Network transfer.

## 14.3 Rendering optimization

- Use LOD for vehicles, props, and vegetation.
- Use instancing for repeated objects.
- Use frustum culling.
- Use conservative shadow distances.
- Limit dynamic lights.
- Use compressed textures.
- Avoid excessive transparent particles.
- Keep material variants under control.
- Use baked lighting for static scenery when beneficial.
- Use simplified collision meshes.
- Use resolution scaling based on measured performance.

## 14.4 Physics optimization

- Fixed timestep with capped catch-up.
- Only simulate nearby dynamic objects.
- Use simplified collision shapes.
- Avoid high-frequency raycasts for distant objects.
- Reuse query structures where supported.
- Pool transient physics objects.
- Keep the initial world free of unnecessary rigid bodies.
- Profile wheel raycasts and tire calculations before optimizing blindly.

## 14.5 Memory management

- Bound particle counts.
- Bound skid-mark history.
- Release chunk resources when safe.
- Avoid retaining large decoded source images.
- Avoid unnecessary runtime allocations in hot physics loops.
- Reuse vectors and temporary objects where practical.
- Track GPU texture memory estimates.
- Test repeated enter/exit and reset flows for leaks.

## 14.6 WebGPU / WebGL strategy

- Detect supported rendering features.
- Prefer WebGPU when stable and supported.
- Maintain a WebGL 2 fallback.
- Do not assume every shader, effect, or extension behaves identically.
- Test both paths independently.
- Keep core gameplay independent of rendering backend.
- Provide a clear compatibility message when the browser cannot run the required features.

## 14.7 PWA considerations

Potential PWA support:
- Installable app shell.
- Offline cache for core assets where licensing and storage permit.
- Versioned cache manifests.
- Update notification.
- Local save persistence.

Do not cache the entire open world by default. Browser storage quotas vary and may be cleared by the browser. Provide graceful recovery when cached content is missing.

---

# 15. Multiplayer and Online Features (Future)

Multiplayer is explicitly outside the first playable release.

Potential future features:
- Shared free-roam sessions.
- Friends / invite codes.
- Ghost runs.
- Leaderboards.
- Tandem drift challenges.
- Server-validated event records.

Architecture considerations:
- Server authoritative for identity, leaderboard submission, and persistent rewards.
- Client-side prediction for responsive driving.
- Snapshot interpolation for remote vehicles.
- Reconciliation where appropriate.
- Rate limits and validation against obviously impossible records.
- Do not trust client-submitted scores without validation.

A browser multiplayer implementation should not be added until single-player handling, performance, and world streaming are stable.

---

# 16. Development Roadmap

The roadmap is milestone-based. Dates should be estimated only after the first technical spike.

## Phase 0 — Technical validation

**Goal:** prove that the selected stack can support the required vehicle experience.

Tasks:
- Create PlayCanvas + TypeScript + Vite project.
- Render a simple test scene.
- Load a GLB vehicle.
- Integrate candidate physics backend.
- Build a four-wheel raycast prototype.
- Measure wheel query and physics cost.
- Test WebGPU and WebGL 2 paths.
- Test keyboard and gamepad input.
- Verify that physics remains stable at variable render frame rates.

Exit criteria:
- Vehicle can move and steer.
- Fixed-step simulation works.
- Visual interpolation works.
- Browser compatibility path is understood.
- No critical architecture blocker remains.

## Phase 1 — Driving prototype

Tasks:
- Implement chassis, wheel contact, suspension, and tire forces.
- Add engine torque curve and gearbox.
- Add steering, brakes, and handbrake.
- Add basic chase camera.
- Add vehicle reset.
- Add debug UI for speed, RPM, gear, slip, and wheel contact.
- Create a flat test surface and a simple corner course.

Exit criteria:
- Player can accelerate, brake, steer, and reverse.
- Vehicle does not tunnel through the ground under normal conditions.
- Vehicle can oversteer and recover.
- Handling is repeatable across supported frame rates.

## Phase 2 — Drift handling

Tasks:
- Tune tire model.
- Add differential behavior.
- Add drift initiation methods.
- Add surface grip differences.
- Add drift detection.
- Add angle calculation.
- Add first scoring prototype.
- Add handbrake and throttle tuning.
- Create repeatable test corners.

Exit criteria:
- Player can initiate and sustain a drift.
- Countersteering has meaningful effect.
- Different setups produce noticeable behavior changes.
- Drift scoring responds to actual vehicle motion.
- Handling is fun before adding large amounts of content.

## Phase 3 — First environment blockout

Tasks:
- Create terrain blockout.
- Create garage hub.
- Create practice yard.
- Build one main loop and one technical road.
- Add road collision.
- Add surface tags.
- Add spawn points and reset points.
- Add simple landmarks.
- Add initial chunk boundaries.

Exit criteria:
- Player can drive continuously around the blockout.
- Roads have distinct driving characteristics.
- Vehicle remains within playable boundaries.
- World transitions do not cause major stalls.

## Phase 4 — Visual vertical slice

Tasks:
- Create one production-quality car.
- Create a polished section of road.
- Add environment materials.
- Add sky and lighting.
- Add vegetation and props.
- Add smoke and skid marks.
- Add engine and tire audio.
- Add HUD and pause menu.
- Add medium / low quality settings.

Exit criteria:
- A short route looks and sounds close to the target style.
- The car is visually readable during a drift.
- Effects do not overwhelm performance.
- The game remains playable with quality reduced.

## Phase 5 — Sandbox completion

Tasks:
- Expand the connected map to all planned initial regions.
- Add route markers and drift zones.
- Add world chunk streaming.
- Add discovery points.
- Add garage and tuning.
- Add drift challenges.
- Add local records.
- Add local save system.
- Add reset and recovery flows.

Exit criteria:
- Player can explore the complete initial world.
- Player can complete and replay challenges.
- Setup changes persist.
- World streaming is stable during normal driving.

## Phase 6 — Content and balance

Tasks:
- Tune drift score targets.
- Tune route difficulty.
- Add sound variation.
- Add more vehicle setup options.
- Improve road readability.
- Add tutorial prompts.
- Improve onboarding.
- Add accessibility options.
- Conduct structured playtests.

Exit criteria:
- New players can learn the controls.
- Skilled players can improve through practice.
- Drift zones have distinct difficulty.
- Tuning choices are understandable and useful.

## Phase 7 — Optimization and compatibility

Tasks:
- Profile representative hardware.
- Optimize hot physics loops.
- Optimize draw calls and materials.
- Optimize texture memory.
- Improve chunk loading.
- Test long sessions.
- Test tab suspend / resume.
- Test WebGPU and WebGL 2.
- Test supported desktop browsers.
- Fix memory leaks and crash conditions.

Exit criteria:
- Performance targets are met on the declared baseline hardware.
- No known critical memory leak.
- No major streaming hitch during normal routes.
- Compatibility failures are handled gracefully.

## Phase 8 — Release candidate

Tasks:
- Finalize controls and settings.
- Validate saves and migration.
- Add loading and error screens.
- Add credits and asset attribution.
- Verify licenses.
- Add analytics only if privacy policy and consent requirements are addressed.
- Test deployment and cache updates.
- Run final regression suite.

Exit criteria:
- A new player can load, drive, drift, explore, tune, save, and return.
- Critical bugs are resolved.
- All shipped assets have verified usage rights.
- Browser support is documented.

---

# 17. Testing Strategy

## 17.1 Vehicle tests

Test:
- Acceleration from rest.
- Braking distance.
- Reverse.
- Low-speed steering.
- High-speed steering.
- Constant-radius corner.
- Power oversteer.
- Handbrake initiation.
- Countersteer recovery.
- Spin recovery.
- Suspension over bumps.
- Surface transition.
- Collision response.
- Reset after rollover.

## 17.2 Physics validation

Create repeatable test scenes:
- Flat ground.
- Flat skidpad.
- Constant-radius circle.
- Slalom.
- Hairpin.
- Bumpy road.
- Mixed-surface section.

Record:
- Speed.
- Yaw rate.
- Slip angle.
- Wheel slip.
- Suspension travel.
- Tire forces.
- Drift duration.
- Score.

Use debug overlays to diagnose handling instead of tuning only by intuition.

## 17.3 Browser tests

Test:
- Chrome / Chromium.
- Firefox.
- Edge.
- WebGPU available and unavailable.
- WebGL 2 fallback.
- Different screen resolutions.
- High and low refresh rates.
- Controller connected before launch.
- Controller connected after launch.
- Tab hidden and restored.
- Network interruption during chunk loading.
- Storage unavailable or cleared.

## 17.4 Playtest questions

- Does the car feel predictable?
- Can a new player understand how to initiate a drift?
- Does countersteering help?
- Can the player recover from a mistake?
- Are corners readable at speed?
- Does each road feel different?
- Is the camera comfortable?
- Does tuning create meaningful differences?
- Is the game still fun without a challenge marker?
- Are score results understandable and fair?

---

# 18. Risks and Mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Vehicle physics feels arcade-like | Critical | Prototype handling before content expansion |
| Vehicle physics becomes unstable | Critical | Fixed timestep, debug tools, controlled force model |
| Browser GPU limits | High | Quality scaling, LOD, compressed assets |
| Large asset downloads | High | Progressive loading and chunk manifests |
| World streaming hitches | High | Preload based on direction and speed |
| Tire model consumes too much CPU | Medium | Profile and simplify hot paths |
| Inconsistent browser APIs | High | Feature detection and fallback paths |
| Poor gamepad support | Medium | Standard mapping and remapping |
| Scope grows too quickly | Critical | Milestone exit criteria and strict MVP |
| Asset licensing problems | High | Maintain asset provenance and license records |
| Save corruption | Medium | Versioned schema, validation, recovery |
| Weak drift scoring | High | Calibrate against recorded playtests |

---

# 19. MVP Feature Scope

## Must have
- Browser-based 3D game.
- One playable RWD car.
- Keyboard controls.
- Basic gamepad support.
- Fixed-step vehicle simulation.
- Four-wheel suspension / contact model.
- Engine, transmission, steering, brakes, and handbrake.
- Drifting and countersteering.
- One compact connected sandbox.
- Garage spawn.
- Practice yard.
- Main road and technical road.
- Basic surface differences.
- Chase camera.
- Drift score and one drift-zone challenge.
- Tire smoke and skid marks.
- Basic engine and tire audio.
- Low / medium / high graphics settings.
- Local save for settings and records.

## Should have
- Multiple camera views.
- Vehicle tuning.
- Several drift zones.
- Time trial.
- Route discovery.
- More detailed environment props.
- Assisted automatic transmission.
- Named vehicle setups.
- Photo-friendly viewpoint.

## Could have
- Additional cars.
- Cosmetic customization.
- Ghost replays.
- Time-of-day presets.
- Weather presets.
- Traffic.
- More world regions.
- Mobile touch controls.

## Won't have in first release
- Online multiplayer.
- Ranked competition.
- Massive seamless map.
- Realistic deformation.
- Large-scale traffic simulation.
- Online marketplace.
- Complex economy.
- Licensed music / cars without rights.

---

# 20. Definition of Done

The initial release is considered complete only when:

1. A player can open the game in a supported browser without installing a native application.
2. The game loads into a playable state with clear loading and error handling.
3. The player can control a vehicle using keyboard and gamepad.
4. The vehicle has stable, fixed-step physics.
5. The player can initiate, hold, transition, and recover from drifts.
6. Tire behavior responds to surfaces.
7. The player can explore the initial connected sandbox.
8. Drift zones can be started, completed, and replayed.
9. Drift scoring is based on vehicle motion and is stable enough for play.
10. Smoke and skid marks work without unbounded memory growth.
11. Audio responds to engine and tire state.
12. Graphics settings scale the game to different hardware.
13. Settings and records persist locally.
14. Reset, pause, and recovery work reliably.
15. The game has been tested on the declared browser and hardware matrix.
16. All shipped assets have documented licenses and attribution requirements.

---

# 21. Production Priorities

The order of importance is:

1. Vehicle handling.
2. Stable physics.
3. Camera and control feel.
4. A small but enjoyable driving environment.
5. Drift scoring.
6. Visual identity and audio.
7. World streaming and performance.
8. Tuning and progression.
9. Additional content.
10. Online features.

Do not reverse this order. A large map cannot compensate for poor handling.

---

# 22. First Implementation Backlog

The following tasks are the recommended first development sprint sequence.

## Sprint A — Project bootstrap
- [ ] Initialize TypeScript and Vite.
- [ ] Install and initialize PlayCanvas.
- [ ] Create the application bootstrap.
- [ ] Create a basic scene and camera.
- [ ] Add a ground plane and directional light.
- [ ] Add asset loading for one GLB.
- [ ] Add a basic loading screen.
- [ ] Verify WebGL 2 rendering.
- [ ] Investigate WebGPU support.

## Sprint B — Physics spike
- [ ] Integrate Rapier.
- [ ] Create physics world and fixed-step accumulator.
- [ ] Create chassis rigid body.
- [ ] Implement four wheel raycasts.
- [ ] Implement suspension forces.
- [ ] Implement basic wheel visual transforms.
- [ ] Add physics debug drawing.
- [ ] Test ground contact and stability.

## Sprint C — Drivetrain and steering
- [ ] Add engine torque curve.
- [ ] Add RPM calculation.
- [ ] Add gearbox.
- [ ] Add throttle and brake.
- [ ] Add steering.
- [ ] Add handbrake.
- [ ] Add rear-wheel torque distribution.
- [ ] Add differential prototype.
- [ ] Add telemetry overlay.

## Sprint D — Drift prototype
- [ ] Add tire slip calculations.
- [ ] Add lateral and longitudinal tire force limits.
- [ ] Add drift-state detection.
- [ ] Add drift angle display.
- [ ] Add countersteer testing.
- [ ] Add scoring prototype.
- [ ] Tune on a skidpad and hairpin test course.

## Sprint E — First playable world
- [ ] Build garage hub.
- [ ] Build practice yard.
- [ ] Build one road loop.
- [ ] Add surface materials and surface IDs.
- [ ] Add spawn and reset points.
- [ ] Add basic chase camera.
- [ ] Add simple road props.
- [ ] Add smoke and skid marks.

---

# 23. Design and Engineering Rules

These rules should be followed throughout development.

1. Do not add a new major feature before the current milestone passes its exit criteria.
2. Do not couple UI code directly to physics implementation.
3. Do not let rendering frame rate control physics timestep.
4. Do not use high-poly render meshes as vehicle collision meshes.
5. Do not create a second physics authority for the same vehicle.
6. Do not load the full world at startup.
7. Do not create unbounded particles, decals, or replay data.
8. Do not add multiplayer before single-player is stable.
9. Do not optimize based only on intuition; profile representative scenes.
10. Do not ship assets without verifying their licenses.
11. Keep vehicle parameters data-driven.
12. Keep world chunks and challenges data-driven.
13. Add debug visualization for every difficult physics system.
14. Record handling changes and compare against repeatable test routes.
15. Keep a playable build available throughout development.

---

# 24. Open Design Decisions

The following decisions should be resolved during prototyping rather than assumed prematurely:

- Final physics backend and whether it can support the required tire-force controller efficiently.
- Whether the initial car uses a simplified or more detailed tire model.
- Final world theme and fictional region identity.
- Final map dimensions and chunk size.
- Final baseline browser and hardware matrix.
- Whether manual transmission is the default.
- Whether drift scoring includes clipping points in the first release.
- Whether the player can freely change time of day.
- Whether the first release includes more than one car.
- Whether the game will eventually include online leaderboards.
- Whether mobile browser support is a release requirement or a later port.

---

# 25A. Final Production Decisions and Constraints

This section consolidates the decisions made after the initial GDD draft. These decisions take precedence where earlier sections describe a broad option rather than a production direction.

## 25A.1 Product identity

- Working title: **Driftbound**.
- Format: browser-based 3D driving game; desktop browser is the first-class target.
- Core identity: open-environment drifting sandbox, not a conventional race-campaign game.
- Visual target: semi-realistic presentation with deliberate optimization rather than unrestricted photorealism.
- The first playable product is a compact connected sandbox. It must feel open through route choice and free driving, not through a huge empty map.
- The player should be able to cruise, practice, tune, explore, and enter drift challenges without being forced into a linear career structure.

## 25A.2 Confirmed technical direction

| Area | Production direction | Validation requirement |
|---|---|---|
| Game engine | PlayCanvas Engine | Confirm required rendering, asset and physics integration in the prototype |
| Language | TypeScript | Strict typing for core gameplay and data definitions |
| Build tooling | Vite | Confirm development and production builds |
| Physics | Rapier is the first candidate | Prove raycast wheel, suspension and custom tire-force behavior before locking it in |
| 3D authoring | Blender | Establish reusable vehicle, road and environment workflows |
| Runtime 3D format | GLB / glTF | Validate materials, animation, pivots and compression in PlayCanvas |
| Texture delivery | KTX2 / Basis where supported | Measure visual quality, decode time and GPU memory |
| Geometry compression | Meshopt or Draco where appropriate | Select based on actual loading and runtime results |
| Save data | IndexedDB | Versioned schema, validation and recovery |
| Rendering | WebGPU where supported; WebGL 2 fallback | Test both paths independently |
| Physics update | Fixed-step simulation, initially 60 Hz | Profile stability and CPU cost; rendering remains independent |

Do not treat Rapier as a guaranteed final vehicle solution until the vehicle prototype passes the handling tests. A raycast vehicle controller may need a custom tire-force and drivetrain layer. Keep one authoritative physics backend for the player vehicle.

## 25A.3 Development hardware baseline

The initial development and performance test machine is:
- GPU: NVIDIA GeForce RTX 3050 Ti Laptop GPU, 4 GB VRAM.
- CPU: Intel Core i7, 11th generation.
- Memory: 16 GB RAM.
- OS: Windows 11.

This is a practical development baseline, not a promise that every browser or device with similar specifications will perform identically. The game must still include scalable settings and be profiled in actual browsers.

Blender authoring should be divided into manageable asset files and collections. Do not require the entire game world to be open in Blender at once. Use Eevee or solid viewport shading for routine iteration; reserve expensive Cycles renders for selected presentation work. Large texture sets, dense vegetation and high-poly vehicle interiors should be managed carefully on a 4 GB VRAM GPU.

## 25A.4 Scope discipline

The following are explicitly deferred until the core single-player driving loop is proven:
- Multiplayer and tandem networking.
- Massive seamless world expansion.
- Complex traffic simulation.
- Dynamic weather that changes vehicle physics.
- Full vehicle damage and deformation.
- Large career economy or marketplace.
- Mobile-first controls.
- Large numbers of cars before the first car is genuinely fun.

A feature does not enter the MVP merely because it is technically possible. It must support the core promise: enjoyable, controllable drifting in a compact open environment.

---

# 26. Blender Asset Production Pipeline

## 26.1 Blender's role

Blender is the primary authoring application for Driftbound's original 3D assets. It is expected to cover:
- Vehicle exterior and interior modeling.
- Wheels, tires, rims and accessories.
- Road segments, shoulders, barriers and road markings.
- Terrain meshes, cliffs, rocks and retaining walls.
- Buildings, garages, street furniture and landmarks.
- Trees, shrubs and other vegetation models.
- UV mapping, material setup and texture baking where appropriate.
- Rigging and animation for parts that require it.
- Collision proxy creation and LOD preparation.
- Export of runtime assets as GLB / glTF.

Blender does not replace PlayCanvas. Blender creates and prepares assets; PlayCanvas loads, renders and integrates them into gameplay.

## 26.2 Asset categories and authoring rules

### Vehicles

A vehicle asset should be authored with clear separation between:
- Main body / chassis visual mesh.
- Front-left, front-right, rear-left and rear-right wheel meshes.
- Glass and transparent components.
- Interior components that are visible from the selected camera views.
- Optional lights, mirrors, exhausts, spoiler and other detachable cosmetic components.
- Optional steering wheel and animated parts.

Wheel origins and pivots must be placed correctly so the runtime can rotate wheels and steer the front wheels without deforming the body. The visual model must not be used as the high-detail physics collision mesh. Supply simple collision proxies or let the runtime vehicle controller use its own chassis and wheel contact representation.

The first vehicle is one fictional rear-wheel-drive coupe. It should be completed to a quality level that establishes the art and technical standard before a larger roster is started. Avoid unlicensed real-world branding or copied distinctive designs.

### Roads and environment

Road assets should be modular and reusable. Build a small kit of straight, curved, junction, shoulder, curb, barrier and transition pieces where practical. Road geometry must align cleanly and support consistent collision surfaces and surface IDs.

Environment assets should use reusable material sets and sensible pivots. Repeated props should be instanced where the engine supports it. Large terrain and road sections should be divided into world chunks to support streaming.

### Materials and textures

- Prefer physically based materials with restrained material complexity.
- Reuse texture atlases or shared material sets when they reduce draw calls and memory without making the environment visibly repetitive.
- Use texture resolution appropriate to asset size and camera distance.
- Use KTX2 / Basis delivery where the target browser and PlayCanvas pipeline support it.
- Avoid unnecessary 4K textures on small props.
- Keep transparent materials limited because they can increase overdraw and sorting cost.
- Test exported materials in PlayCanvas; Blender viewport appearance is not a guarantee of identical runtime appearance.

## 26.3 LOD and optimization policy

Important assets should have a level-of-detail strategy appropriate to their screen size and distance:
- LOD0: close view and hero presentation.
- LOD1: medium distance, reduced geometry and interior detail.
- LOD2: far distance, simplified silhouette and material detail.
- Billboard or impostor representation may be used for selected distant vegetation if visually acceptable.

Not every small prop requires three manually authored LODs. Use profiling and visual tests to decide. Vehicle LODs must preserve silhouette, wheel placement and readable lights. Collision geometry must remain simple and independent from visual LOD selection.

## 26.4 Naming, hierarchy and export conventions

Use stable, descriptive names. Suggested conventions:
- `VEH_<vehicleId>_Body`
- `VEH_<vehicleId>_Wheel_FL`, `_FR`, `_RL`, `_RR`
- `ENV_<region>_<assetName>`
- `ROAD_<roadType>_<variant>`
- `COL_<assetName>` for collision proxies
- `LOD0`, `LOD1`, `LOD2` suffixes or collections for detail levels

Use meters as the authoring unit and apply transforms before export unless a documented animation or rigging requirement needs otherwise. Set a consistent forward axis and origin convention for vehicles. Export a test GLB early and verify scale, orientation, pivots, normals, materials and animation in PlayCanvas before producing large asset batches.

Keep editable `.blend` source files. Runtime exports should be generated into a separate build/export directory so source files are never overwritten by optimization steps.

## 26.5 Asset folder layout

Suggested project-level layout:

```text
assets/
  source/
    blender/
      vehicles/
      roads/
      environment/
      props/
  runtime/
    vehicles/
    roads/
    environment/
    props/
  textures/
  audio/
  manifests/
  licenses/
```

Each shipped asset should have a record of its source, author, license, attribution requirement, modification status and runtime export. Never assume that a downloaded or AI-generated asset is automatically free of restrictions.

## 26.6 Asset acceptance checklist

An asset is ready for integration only when:
1. Its visual purpose and scale are correct in the game scene.
2. Its transforms, pivots and orientation are correct.
3. Normals and material assignments are valid.
4. UVs and textures work in the target runtime.
5. It has an appropriate LOD or distance strategy when needed.
6. Collision is separate and simplified where appropriate.
7. Its GLB export loads correctly in PlayCanvas.
8. Its download size and GPU cost are reasonable for its importance.
9. Its license and provenance are recorded.
10. It has been visually checked in the actual game, not only in Blender.

---

# 27. AI-Assisted Asset Creation and Blender Automation

## 27.1 Objective

Claude Desktop / Claude Code may be used as an AI production assistant to automate repetitive Blender work and accelerate asset iteration. The intended workflow is local, scriptable and reviewable. AI automation must not become an opaque process that silently overwrites source assets or exports unverified geometry.

## 27.2 Integration model

The preferred integration pattern is:
1. Claude receives a specific asset brief and reads the project's asset standards.
2. Claude creates or updates a Blender Python script.
3. A local Blender MCP integration or controlled local bridge sends supported commands to the running Blender instance.
4. Blender executes the script through its Python API.
5. Claude inspects available scene information and renders or captures a preview.
6. Claude revises the script or asset based on observed issues.
7. The asset is exported to a staging directory.
8. The developer reviews the result in Blender and PlayCanvas before it is promoted to the runtime asset directory.

The exact MCP server or connector is an implementation dependency and must be verified at setup time. Do not hardcode assumptions about a particular community MCP package, command name or API without checking its current documentation and compatibility.

## 27.3 Tasks suitable for automation

Good candidates:
- Creating primitive blockouts and modular road pieces.
- Generating repeated props and scene layouts.
- Applying naming conventions and collection organization.
- Setting pivots and basic object hierarchy.
- Creating simple collision proxies.
- Batch-applying material assignments.
- Generating LOD variants for simple assets.
- Running export scripts and validating file presence.
- Producing preview renders and asset reports.
- Repeating mechanical edits across a batch of similar assets.

Tasks requiring stronger human review:
- High-quality vehicle body modeling and topology.
- Complex organic shapes and detailed interiors.
- UV layouts and texture quality for hero assets.
- Visual style consistency.
- Correct vehicle proportions and recognizable silhouette.
- Final material appearance under runtime lighting.
- Collision and animation behavior in the actual game.

AI-generated geometry and text-to-3D outputs are starting points, not automatically production-ready assets. They may contain poor topology, holes, excessive polygons, overlapping surfaces, weak UVs or inconsistent scale. Cleanup and runtime validation remain required.

## 27.4 Asset-generation brief template

Every AI asset task should specify:
- Asset ID and intended in-game use.
- Reference images or visual description, where available.
- Real-world dimensions or target scale.
- Required geometry and separate components.
- Required pivot and orientation conventions.
- Material and texture expectations.
- LOD and collision requirements.
- Polygon / texture budget appropriate to importance.
- Export format and destination.
- Acceptance checks and preview requirements.

Claude must not invent a real-world license or claim an asset is legally cleared. All external and generated content must be tracked in the asset provenance register.

## 27.5 Safe automation rules

- Never overwrite the only copy of a `.blend` source file.
- Save a new version or create a backup before substantial scripted changes.
- Use a staging export directory.
- Do not execute untrusted downloaded Blender scripts without inspection.
- Do not expose the local Blender control endpoint to the public internet.
- Keep MCP permissions limited to the local project and required operations.
- Log the script, asset ID, export path and validation result for each automated batch.
- Require developer approval before an asset enters the release build.

## 27.6 AI agent responsibilities

A lightweight role model is sufficient; agents should be invoked only when their work is needed:
- **Asset planner:** translates GDD requirements into asset briefs and dependencies.
- **Blender artist agent:** writes and executes modeling, material, organization and export scripts.
- **Technical artist / optimizer:** checks scale, topology, LOD, texture and runtime budgets.
- **Game integration agent:** imports assets into PlayCanvas and checks materials, pivots and scene behavior.
- **QA reviewer:** checks visual defects, missing files, broken references and performance regressions.

Avoid having multiple agents edit the same `.blend` file or the same export manifest concurrently. Use sequential ownership or separate asset files.

---

# 28. Asset and Runtime Performance Budgets

## 28.1 Budget philosophy

Budgets are guardrails for early production, not universal engine limits. Measure real browser behavior and revise budgets when evidence supports it. The 4 GB VRAM development baseline makes texture size, material count, overdraw and large scene residency especially important.

## 28.2 Required measurements

For each representative scene and asset group, record:
- Download size and compressed size.
- Decoded texture dimensions and estimated GPU memory.
- Mesh vertex / index counts.
- Number of materials and draw calls.
- LOD transition distance.
- Collision complexity.
- CPU time for physics and world update.
- GPU frame time and frame pacing.
- Memory behavior during chunk load / unload.

## 28.3 Performance rules

- Do not load the complete world at startup.
- Keep the active high-detail world area bounded.
- Use instancing for repeated scenery where possible.
- Use low-detail collision for roadsides and environment props.
- Avoid large numbers of unique materials.
- Bound smoke, dust and skid-mark buffers.
- Avoid high-resolution textures where the player cannot perceive the difference.
- Test the game with the same browser settings and quality presets used by target players.
- Maintain a low-quality mode that reduces resolution scale, shadow distance, effects and vegetation density.

## 28.4 Browser quality tiers

The game should expose at least Low, Medium and High presets. Presets should map to actual measurable settings rather than merely changing a label.

- **Low:** reduced render scale, short shadow distance or disabled dynamic shadows, reduced vegetation and effects, conservative texture selection.
- **Medium:** balanced render scale, moderate shadows and effects, normal environment density.
- **High:** higher render scale, better shadows and effects, increased visible detail where hardware permits.

Feature detection and runtime profiling should determine available rendering paths. Do not assume WebGPU is available or stable on every supported browser. WebGL 2 remains the required fallback path for the intended desktop browser support matrix.

---

# 29. Final Implementation Order and Release Gate

The production order is binding unless a prototype reveals a technical blocker:

1. Project bootstrap and browser rendering.
2. Physics spike and a controllable four-wheel vehicle.
3. Tire behavior, drift initiation, countersteer and recovery.
4. Camera, controls and vehicle telemetry.
5. Small road test course and surface differences.
6. Drift detection and scoring.
7. Blender asset standards and one production-quality vehicle.
8. Garage, practice yard and first connected road loop.
9. Audio, smoke, skid marks and readable HUD.
10. Tuning, records, local saving and challenge flow.
11. World chunking and the remaining initial regions.
12. Browser profiling, optimization, regression testing and release preparation.

Do not spend substantial time building a large environment or generating a large vehicle roster before the vehicle handling prototype is accepted.

## 29.1 Prototype acceptance gate

The vehicle prototype must demonstrate:
- Stable movement and collision at the fixed simulation step.
- Predictable steering at low and high speed.
- Progressive rear grip loss and controllable oversteer.
- Meaningful countersteering and throttle response.
- Drift initiation through more than one input technique.
- Recovery from moderate slides without hidden automatic correction.
- Repeatable behavior across tested render frame rates.
- A measurable CPU cost compatible with the browser target.

## 29.2 Vertical-slice acceptance gate

The vertical slice must include one finished car, one polished route segment, a practice area, a functional drift score loop, camera and controls, basic audio and effects, a garage entry point, and at least Low / Medium / High graphics settings. It must be playable in the target desktop browser and show the intended art direction without relying on unbounded effects or oversized assets.

## 29.3 Release gate

The first release is ready only when the Definition of Done in Section 20 is met, shipped asset licenses are recorded, save data survives normal reloads, and performance has been measured on the declared browser / hardware matrix.

---

# 25. Final Product Vision

Driftbound should feel like a place players want to return to, not merely a sequence of drift score screens.

The player should be able to start the game, select a car, leave the garage, cruise through a scenic road, discover a technical corner, practice the line, adjust the differential, return to the same corner, and feel the difference.

The first version should be small, focused, and polished. Its success depends on a reliable vehicle controller, readable roads, responsive controls, and a world that invites exploration.

Build the driving experience first. Build the sandbox around it. Expand the world only when the existing world is fun to drive.

**End of GDD — Version 1.1 (Final Production Baseline)**
