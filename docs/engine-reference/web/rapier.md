# Rapier: notes for this project

Last verified: 2026-12-28 | Pinned: `@dimforge/rapier3d-compat` 0.21.0

**Grades:** **[S]** read in the installed package's type files; **[R]** seen running in this project.

- The `-compat` package carries its WASM inside the JavaScript, so it also works in the single-file build opened
  from disk and in Node tests. Await `RAPIER.init()` once before anything else. **[R]**
- `world.timestep` is set once to the fixed step; `world.step(eventQueue)` advances exactly that much. **[R]**
- `castRayAndGetNormal(ray, maxToi, solid, filterFlags, filterGroups)` returns `timeOfImpact` and `normal`, or null. **[R]**
- Collision groups are one 32-bit number: membership in the high 16 bits, filter in the low 16. **[R]**
- A chassis with its own mass: `setAdditionalMassProperties(mass, com, principalInertia, frame)` on the body
  description, and `setDensity(0)` on its collider. **[R]**
- Hits: `ActiveEvents.CONTACT_FORCE_EVENTS` with `setContactForceEventThreshold`, then
  `eventQueue.drainContactForceEvents(e => e.totalForceMagnitude())`. The event is only valid inside the callback. **[S]**
- `applyImpulseAtPoint` takes newton-seconds: multiply a force by the step. **[R]**
- `World` and `EventQueue` hold WASM memory: call `free()`. **[S]**
