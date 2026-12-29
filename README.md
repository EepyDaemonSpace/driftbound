# Driftbound

A small open world made for drifting, played in the browser. One rear-wheel-drive
car, a set of mountain, forest and valley roads, and nothing you have to do:
practise, explore, tune the car, or chase medals.

![The car sliding across the tarmac in a cloud of tire smoke](docs/images/drift.jpg)

## What's in it

- **Real sliding, not a scripted one.** The slide comes from tire grip, weight
  transfer, the differential and the throttle. Start one with the handbrake,
  with power, or by lifting off the gas in a fast corner. A steering assist
  helps you catch it, and can be switched off.
- **An open map** with a practice yard, a valley loop, a touge climb, a cedar
  forest, a small town and a mountain ridge, and nine places to discover.
- **Eight challenges** with bronze, silver, gold and elite medals: drift score,
  linked drifts, longest slide, clipping points and time trials.
- **A garage** with 22 tuning settings, four ready-made setups, 20 slots for
  your own, and paint and wheel colors, some of them unlocked by playing.
- **Keyboard and gamepad**, both with keys you can change, automatic or manual
  gears, and four camera views.
- **Low, Medium and High graphics.** High adds longer shadows and view
  distance, better clouds and denser smoke.

![The car's garage, with its sign and tool wall](docs/images/garage.jpg)

## Play it

You need [Node.js](https://nodejs.org) 22.12 or newer (22, 24 or 26 and up)
and a current desktop browser with WebGPU or WebGL 2.

```sh
npm install
npm run dev
```

Open the address it prints. The game takes several seconds to load.

For a copy that needs no server, run `npm run build:single` and open
`dist-single/index.html` with a double-click.

Progress, settings and setups are saved in your browser, on your computer only.

### If it runs slowly

On a laptop with two graphics chips, the browser may be using the slow one. The
game shows which chip it runs on under Settings, Graphics. On Windows, open
Settings > System > Display > Graphics, add your browser, choose
**High performance**, then restart the browser. Otherwise, pick a lower Quality.

## Controls

| Action | Keyboard | Gamepad (Xbox names) |
|---|---|---|
| Throttle | W or ↑ | RT |
| Brake and reverse | S or ↓ | LT |
| Steer | A / D or ← / → | Left stick |
| Handbrake | Space | A |
| Clutch | Shift | B |
| Shift up / down | E / Q | RB / LB |
| Automatic or manual | M | View |
| Start or restart a challenge, open the garage | F | X |
| Back on the nearest road | R | Y |
| Back to the garage | Backspace | |
| Change view | C | Left stick click |
| Headlights | L | D-pad right |
| Steering assist | T | D-pad up |
| Menu | Esc or P | Menu |
| Show or hide the list of keys | H | |
| Mute, volume | N, - / = | |
| Telemetry, tire forces | G, V | Right stick click (telemetry) |

You can change them under Controls in the menu. Esc always opens the menu.

**Your first drift:** get up to speed in second gear, steer into a corner and tap
the handbrake. Then steer the way the car is sliding and keep the throttle on.
Straighten up without hitting anything to bank the points.

## Working on it

Built with TypeScript, [PlayCanvas](https://playcanvas.com) for drawing,
[Rapier](https://rapier.rs) for physics and [Vite](https://vite.dev).

| Command | What it does |
|---|---|
| `npm run dev` | Runs the game and reloads it as you edit |
| `npm run build` | Checks types and builds the game into `dist/` |
| `npm run build:single` | Builds one HTML file into `dist-single/` |
| `npm run test:unit` | Runs the unit tests |
| `npm run test:e2e` | Builds the single file and tests it in a real browser |
| `npm test` | Runs both |

The browser tests use an installed Chrome, Edge or Chromium.

| Folder | What's there |
|---|---|
| `src/data/` | Every tuning value: car, map, challenges, sounds, text |
| `src/vehicle/`, `src/physics/` | Tires, drivetrain, steering, suspension, ground |
| `src/rendering/`, `src/effects/` | Roads, buildings, trees, sky, smoke, skid marks |
| `src/gameplay/`, `src/ui/` | Scoring, challenges, menus, on-screen display |
| `assets/` | The car model and tire sound, with where each came from |
| `tests/` | Unit and browser tests |

The design is in [design/driftbound-gdd.md](design/driftbound-gdd.md), and the
handling choices in
[docs/architecture/adr-0001-vehicle-physics.md](docs/architecture/adr-0001-vehicle-physics.md).

## Credits

- Car model: ["Nissan S15 Drift [FREE]"](https://sketchfab.com/3d-models/nissan-s15-drift-free-18348c1698f74d9db1497a791bd21a2f)
  by autoNgraphic, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), modified.
- Tire squeal: ["Car tire squeal skid loop"](https://opengameart.org/content/car-tire-squeal-skid-loop)
  by audible-edge (Tom Haigh), [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/), modified.
- Project template: Claude Code Game Studios by Donchitos, under the MIT license
  in [LICENSE](LICENSE).

This is a hobby project that earns no money. It is not connected with or approved
by Nissan, whose design the car's shape is based on. The model and sound keep
their own licenses, listed in [assets/provenance.yaml](assets/provenance.yaml).
