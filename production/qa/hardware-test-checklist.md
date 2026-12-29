# Hardware and browser test checklist

Covers what the [prototype gate](evidence/prototype-gate/results.md) left untested: the RTX 3050 Ti, Firefox, Edge, a
gamepad and long sessions (GDD 14.1, 17.3, 20 and 29.3). Do section 1 first. The rest can be done in any order, on any day.

Mark each box, or write what happened beside it. A failed item is a result too: note it and carry on.

| Tested on (date) | Commit | Chrome version | Edge version | Firefox version | Gamepad model |
|---|---|---|---|---|---|
| | | | | | |

## Start the game

1. In the project folder: `npm run build`, then `npx vite preview --port 4173`. Leave it running; Ctrl+C stops it.
2. Plug in the charger and close other games, videos and heavy apps.
3. Use these addresses. Quality in the address is remembered, so always name it.

| Run | Address |
|---|---|
| WebGPU | `http://localhost:4173/?renderer=webgpu&quality=medium` |
| WebGL 2 | `http://localhost:4173/?renderer=webgl2&quality=medium` |
| Whatever the browser picks | `http://localhost:4173/?quality=medium` |

Change `medium` to `low` or `high` as needed. While driving, **G** shows telemetry: the graphics path (`webgpu` or
`webgl2`) and fps are on its first line.

If a WebGPU run says "Driftbound could not start", that browser has no working WebGPU. Write "not available"; it is a
failure only if the third address does not start either.

**The standard drive**, about 5 minutes: garage, practice yard (hold a slide with plenty of smoke), one lap of the valley
loop, then the forest road to the settlement, and up to the ridge viewpoint.

## 1. RTX 3050 Ti

The laptop also has Intel graphics, and Windows may use that instead.

- [ ] Windows Settings > System > Display > Graphics: set Chrome, Edge and Firefox to **High performance**, then restart them.
- [ ] While the game runs, Task Manager > Performance shows the load on the **NVIDIA** GPU, not the Intel one.
      If it does not, stop here: the numbers below would be for the wrong GPU.

Do the standard drive for each row, in Chrome. Read fps during the smoky slide and on the forest road.

| Run | fps, smoke | fps, forest | Stutters seen (where) | GPU memory in Task Manager | Pass |
|---|---|---|---|---|---|
| WebGPU, medium | | | | | |
| WebGL 2, medium | | | | | |
| WebGPU, high | | | | | |
| WebGL 2, low | | | | | |

**Pass:** medium stays at 60 fps or more with no long freeze as new land appears (GDD 14.1). High and low have no set target;
record them.

## 2. Edge and Firefox

| Check | Edge | Firefox |
|---|---|---|
| Starts with no address options except quality; which path does G show? | | |
| WebGPU address: starts, or "not available" | | |
| WebGL 2 address: starts | | |
| Standard drive: fps during smoke / in the forest | | |
| Car, road, trees, shadows, sky and smoke look the same as in Chrome | | |
| Sound starts after the first key press; engine and tires have no crackle or gaps | | |
| Keys work, and Space, the arrows and Backspace do not scroll or leave the page | | |
| Finish one challenge, change the volume and paint, reload: all three are kept | | |
| Switch to another tab for a minute: the game pauses and goes silent, then resumes normally | | |
| Resize the window and go full screen (F11): picture and HUD still fit | | |
| Private window: the game still plays, even if it cannot save | | |

**Pass:** every row works. "Not available" is fine for WebGPU, as long as the first row works.

## 3. Gamepad

Use a pad the browser sees as standard, such as an Xbox one; the game ignores any other kind. If Menu > Controls says
"No gamepad found", press a button first. Names below are for Xbox.

- [ ] Connected **before** the page opens: it works.
- [ ] Connected **after** the page opens: it works without a reload.
- [ ] Unplugged while driving: the car does not stay on full throttle or full lock. Plugged back in: it works again.

| Control | Should | Works |
|---|---|---|
| Right / left trigger | Throttle / brake, and half a press gives about half | |
| Left stick | Steers smoothly; hands off, the car runs straight | |
| A | Handbrake | |
| B | Clutch | |
| RB / LB | Shift up / down (View first, for manual) | |
| View | Automatic or manual | |
| X | Start or restart a challenge | |
| Y | Back on the road | |
| Left stick click | Change view | |
| Right stick click | Telemetry | |
| D-pad up / right | Steering assist / headlights | |
| Menu | Pause | |
| D-pad, A and B in menus | Move, choose, go back | |

- [ ] Rebind the handbrake to another button, reload: the new button still works. Reset it afterwards.
- [ ] Change the dead zone and steering sensitivity: each makes a difference you can feel.
- [ ] Drift for 10 minutes in the yard and on the touge. Can you start, hold, link and catch slides? Easier or harder
      than on the keyboard?

Feel notes:

## 4. Long session

One hour in Chrome on WebGPU, medium. Then 30 minutes in the browser that did worst in section 2.

Open the browser's own task manager for the game tab's memory: **Shift+Esc** in Chrome and Edge, `about:processes` in
Firefox. Keep driving through every region, with plenty of slides, a few challenges, resets and garage visits. Note the
numbers at the same place each time, such as parked at the garage.

| Time | Tab memory | GPU memory (Task Manager) | fps | Notes |
|---|---|---|---|---|
| 5 min | | | | |
| 20 min | | | | |
| 40 min | | | | |
| 60 min | | | | |

- [ ] Memory levels off. Rising a little at first is normal; rising at every reading is a leak.
- [ ] fps at the end is close to fps at 5 minutes. If it drops, check whether the laptop is hot and slowing itself down.
- [ ] Sound still clean, controls still quick, no errors in the console (F12).
- [ ] Put the laptop to sleep for a minute and wake it: the game goes on, or a reload brings it back with nothing lost.

**Pass:** no crash, no steady memory growth, no lasting slowdown.

## Report

For each problem, note the browser, the graphics path from G, the quality, where on the map, and what you did just before.
Save a screenshot in `production/qa/evidence/hardware/`, and copy any red lines from the console (F12).

| # | Section | What happened | Every time? | Screenshot |
|---|---|---|---|---|
| 1 | | | | |

| Section | Result (pass / fail / partly) |
|---|---|
| 1. RTX 3050 Ti | |
| 2. Edge | |
| 2. Firefox | |
| 3. Gamepad | |
| 4. Long session | |
