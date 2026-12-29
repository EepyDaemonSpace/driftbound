# ADR-0001: Vehicle physics with a custom tire and drivetrain layer

## Status

Accepted

## Date

2026-12-28

## Last Verified

2026-12-29

## Decision Makers

Drafted by Claude Code from the GDD; accepted by the user on 2026-12-28 after driving the second setup.

## Amendment, 2026-12-29: Godot and Jolt

The game moved to Godot 4.8, so Jolt now does what this record says Rapier does. Everything else holds: the substeps,
the tire curve, the couplings and the assists were translated line by line. Recorded drives of the browser car are
matched within 0.003 m/s on the straight and 1 degree in slides (`godot/tests/drives_test.gd`). The code named below is now in
`godot/src/vehicle/`. The text below is the original record.

## Summary

The GDD (25A.2) asks for proof that Rapier can carry a drift car before it is locked in. The prototype keeps Rapier as
the only physics authority for the chassis and computes suspension, tires and drivetrain in our own code.

## Engine Compatibility

| Field | Value |
|-------|-------|
| **Engine** | Web: PlayCanvas 2.25.0, Rapier 0.21.0 |
| **Domain** | Physics |
| **Layer** | Foundation |
| **Knowledge Risk** | HIGH: both pins may be newer than the model's training |
| **References Consulted** | `docs/engine-reference/web/rapier.md`, the installed packages' type files |
| **Post-Cutoff APIs Used** | None known |
| **Verification Required** | A person's verdict on feel; frame cost on the GDD's baseline machine |

## ADR Dependencies

| Field | Value |
|-------|-------|
| **Depends On** | None |
| **Enables** | World, vehicle art, audio and effects work (GDD 29, steps 7 on) |
| **Blocks** | All of the above until the 29.1 gate is accepted |
| **Ordering Note** | None |

## Context

Drifting needs tires that share one grip limit between throttle and cornering, wheels that spin and lock, and a
clutch and differential the player can feel. Tires and clutches are very stiff: solved directly at 60 Hz they
oscillate, worst near a standstill. The GDD fixes the step at 60 Hz to start and allows one physics authority.

## Decision

- Rapier integrates the chassis, casts the wheel rays and resolves collisions. Nothing else moves the car.
- Once per 60 Hz step, `Vehicle.applyForces` finds each wheel's contact and load, then runs 8 substeps of tires,
  wheels, clutch and differential against a predicted planar motion of the chassis. Rapier gets the mean force as one
  impulse per contact.
- Wheel speed is solved implicitly. Clutch and differential are friction couplings limited by their capacity.
- The tire is one normalized combined-slip curve (`TireModel`): peak at slip 1, then a slow fall, so slides stay catchable.
- In a slide the steering limit opens on the countersteer side. That gives reach, not steering: with no input the wheels
  point straight. The stability assist is separate, on by default, optional and shown on the HUD.
- A shut throttle brakes the rear wheels well beyond plain engine friction (`closed_throttle_nm_per_rads`), so lifting off in
  a corner starts a slide (GDD 6.9). Plain friction acts at part throttle too: raising that instead spoiled held drifts and cruising.

## Alternatives Considered

- **Rapier's built-in raycast vehicle controller:** least code, but not tried. The GDD needs custom combined-slip tires
  and a drivetrain, which would sit outside it anyway.
- **A higher global rate (240 to 480 Hz):** simpler code, but pays for collision and raycasts at that rate too.
- **An arcade model that sets the slide angle:** ruled out by GDD 6.1.

## Consequences

- Same input gives the same path at any render rate, and the whole car runs in Node tests with no browser.
- The substep prediction is planar. Banked or crested roads and bumps have not been tested.
- Tire temperature, pressure and camber are not modeled.
- The first setup was rejected as too hard to control. The current one favors catching slides: feints and lifting off no
  longer start a drift (GDD 6.9), and trail braking adds little.

## GDD Requirements Addressed

6.2 to 6.11 and 6.13 (steering assist, automatic gearbox), 7.1 to 7.5, 13.5, 13.6, 14.4, and the 29.1 gate.
