# Prototype gate results (GDD 29.1)

2026-12-28. Unit tests: `npm run test:unit`. Real-time runs: the single-file build in Chrome at 1280x720 on the
laptop's Intel UHD graphics, driven by on/off keys with a 0.2 s reaction and no assist.

Second round. The first car was rejected as too hard to control. The setup now has more rear grip, a gentler falloff past
the grip peak, less torque, a heavier engine, slower rotation and calmer steering at speed (`src/data/vehicle_coupe.json`).

| Keyboard player, no assist, 12 drives each | First car | This car |
|---|---|---|
| 0.15 s reaction | 3 spins | 0 spins |
| 0.2 s reaction | 12 spins | 0 spins |
| 0.25 s reaction | 12 spins | 0 spins |
| 0.25 s reaction, half the anticipation | 12 spins | 7 spins (3 with the assist), measured before the last steering change |

| Gate item | Result | Evidence |
|---|---|---|
| Stable movement and collision at the fixed step | Pass | `vehicle.test.ts`: rest, drop, barrier, rollover; `course.test.ts`: a full lap |
| Predictable steering at low and high speed | Pass | `vehicle.test.ts`: 5, 12, 22 and 32 m/s |
| Progressive rear grip loss, controllable oversteer | Pass | `drift-handling.test.ts`: angle rises with throttle; 30 and 45 degree drifts held |
| Meaningful countersteer and throttle | Pass | Same slide: recovers with countersteer, goes right round without (20 and 22 m/s); below about 18 m/s the car now settles by itself as it slows |
| More than one initiation technique | Pass | Power, handbrake, clutch kick |
| Recovery without hidden correction | Pass | Assist off by default; no input leaves the wheels straight |
| Repeatable across render rates | Pass | `stepper.test.ts`: identical at 30, 60, 144 fps and uneven frames |
| CPU cost fits the browser | Pass | 0.1 to 0.6 ms a step in Node; about 0.2 ms a frame in Chrome |
| Fun and feel | Accepted by the user | "Feels good now", 2026-12-28 |

| Real-time run | fps | 99th percentile frame | Time in drift | Spins | Errors |
|---|---|---|---|---|---|
| WebGPU, medium | 159 | 13.9 ms | 85% | 0 | 0 |
| WebGL 2, medium | 165 | 7.8 ms | 81% | 0 | 0 |
| WebGPU, high | 164 | 8.4 ms | 84% | 0 | 0 |
| WebGL 2, low | 165 | 8.2 ms | 82% | 0 | 0 |

Not assessed: a physical gamepad, Firefox and Edge, the RTX 3050 Ti, bumps, crests and banked roads, long sessions,
and loading a GLB car (GDD Phase 0).
Known limits: a feint or lifting off the throttle no longer starts a slide, and trail braking adds only about 3 degrees.
Every setup tried that brought feints back also brought the spins back.
