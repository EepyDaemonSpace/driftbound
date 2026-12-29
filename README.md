# Driftbound

A small open world made for drifting, for Windows. One rear-wheel-drive car, a set of mountain, forest and valley roads, and nothing you have to do:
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
  gears, and five camera views, one of them from the driver's seat.
- **Low, Medium and High graphics.** High adds bounced light, reflections,
  longer shadows and denser smoke.

![The main menu, with the car parked in its garage](docs/images/garage.jpg)

## Play it

There is no ready-made download yet. You need [Godot 4.8](https://godotengine.org),
the standard build, and a graphics card with Vulkan or Direct3D 12.

1. Open `godot/project.godot` in Godot. The first time, it takes a while to
   prepare the car and textures.
2. Press F5.

Progress, settings and setups are saved on your computer only, in
`%APPDATA%\Godot\app_userdata\Driftbound`.

### If it runs slowly

Pick a lower Quality or Resolution scale under Settings, Graphics. On a laptop
with two graphics chips, open Windows Settings > System > Display > Graphics and
set the game to **High performance**. Speed on an RTX 3050 Ti laptop at
1920 × 1080, measured on 2026-12-29:

| Quality | Frames a second | Video memory |
|---|---|---|
| High | 62 to 79 | 1.1 GB |
| Medium | 82 to 105 | 0.6 GB |
| Low | 109 to 129 | 0.4 GB |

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

Built with [Godot](https://godotengine.org) 4.8 and GDScript, with Jolt for
physics and [gdUnit4](https://github.com/godot-gdunit-labs/gdUnit4) for tests.

| Folder | What's there |
|---|---|
| `godot/data/` | Every tuning value: car, map, challenges, sounds, text |
| `godot/src/` | The game's code, one folder for each part |
| `godot/assets/` | The car, buildings, plants, textures, sounds and the built map |
| `godot/tests/` | The tests |
| `assets/source/`, `tools/` | Blender and downloaded sources, and the scripts that turn them into game files |

From this folder, with `godot` standing for the Godot program, run the tests with:

```sh
godot --headless --path godot --import
godot --headless --fixed-fps 60 --path godot -s -d --remote-debug tcp://127.0.0.1:0 res://addons/gdUnit4/bin/GdUnitCmdTool.gd -a res://tests --ignoreHeadlessMode
```

After changing `world_sandbox.json` or `scenery.json`, rebuild the map. It must
have a window, so not with `--headless`:

```sh
godot --path godot -s res://tools/build_map.gd
```

The design is in [design/driftbound-gdd.md](design/driftbound-gdd.md), and the
handling choices in
[docs/architecture/adr-0001-vehicle-physics.md](docs/architecture/adr-0001-vehicle-physics.md).
An earlier version ran in the browser; it is in the git history up to `74fbed8`.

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
