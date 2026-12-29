import { AudioManager } from '../audio/AudioManager';
import type { Around } from '../audio/AmbientAudio';
import { ChaseCamera } from '../camera/ChaseCamera';
import type { SaveData, SaveManager } from '../core/SaveManager';
import settings from '../data/app_settings.json';
import audio from '../data/audio.json';
import text from '../data/ui_strings.json';
import { VehicleEffects } from '../effects/VehicleEffects';
import type { Challenge } from '../gameplay/Challenge';
import { LESSONS, nextLesson } from '../gameplay/Lessons';
import { progressOf } from '../gameplay/progress';
import type { GameHook } from '../hook';
import { InputManager } from '../input/InputManager';
import { PhysicsStepper } from '../physics/PhysicsStepper';
import { BuildingView } from '../rendering/BuildingView';
import { CourseView } from '../rendering/CourseView';
import type { Renderer } from '../rendering/Renderer';
import { Horizon } from '../rendering/Horizon';
import { SceneryView } from '../rendering/SceneryView';
import { SkyView } from '../rendering/SkyView';
import { Streamer } from '../rendering/Streamer';
import { HUD, type FrameStats } from '../ui/HUD';
import { Menu, RELOADS, colorOf, type MenuHost } from '../ui/Menu';
import { KNOBS } from '../vehicle/setup';
import type { VehicleModel } from '../vehicle/VehicleModel';
import { VehicleVisuals } from '../vehicle/VehicleVisuals';
import { Simulation } from './Simulation';

const VIEWS = ['chase', 'close', 'hood', 'bumper'] as const, bay = settings.camera.showcase;
/** Inside the garage, near enough to open its menu. */
const BAY_M = 9;

/** Joins input, fixed steps and drawing in the order of GDD 13.5. */
export class Game implements MenuHost {
  readonly sim = new Simulation();
  readonly input: InputManager;
  readonly save: SaveData;
  readonly menu: Menu;
  private readonly stepper = new PhysicsStepper(this.sim.stepS, settings.physics.max_steps_per_frame);
  private readonly course: CourseView;
  private readonly scenery: SceneryView;
  private readonly horizon: Horizon;
  private readonly sky: SkyView | null;
  private readonly car: VehicleVisuals;
  private readonly camera: ChaseCamera;
  private readonly effects: VehicleEffects;
  private readonly audio: AudioManager;
  private readonly hud: HUD;
  private readonly streamer = new Streamer();
  /** The settings the game was started with, for those that need a new start. */
  private readonly started: string;
  private readonly around: Around = { forest: 0, settlement: 0 };
  private lookAround = 0;
  private onShow = false;
  private lessonsOn = true;
  private heard: object | null = null;
  private readonly stats: FrameStats;
  private showForces = false;
  private impact = 0;

  constructor(private readonly renderer: Renderer, roots: { hud: HTMLElement; menu: HTMLElement }, model: VehicleModel, squeal: Float32Array, private readonly saves: SaveManager) {
    const own = (this.save = saves.data).settings;
    this.started = this.needNewStart();
    this.input = new InputManager(window, this.save);
    this.audio = new AudioManager(window, squeal, own);
    this.horizon = new Horizon(this.sim.surfaces.terrain ? (x, z) => this.sim.surfaces.height(x, z) : null, renderer.shadowDistance);
    this.course = new CourseView(renderer.app, this.sim.course, this.sim.surfaces, renderer.sky, this.horizon, this.streamer, renderer.groundDetail);
    new BuildingView(renderer.app, this.sim.course, this.sim.surfaces, renderer.sky);
    this.sky = renderer.paintsSky ? new SkyView(renderer.app, renderer.toSun) : null;
    this.scenery = new SceneryView(renderer.app, this.sim.course, this.sim.surfaces, this.sim.plants, renderer.scenery, this.horizon, this.streamer);
    this.car = new VehicleVisuals(renderer.app, this.sim.vehicle, model, renderer.sky);
    this.camera = new ChaseCamera(renderer.camera, { height: (x, z) => this.sim.surfaces.height(x, z), clearView: (a, b) => this.sim.physics.clearView(a, b) }, own);
    this.effects = new VehicleEffects(renderer.app, renderer.camera, renderer.toSun, renderer.smoke);
    this.hud = new HUD(roots.hud, this.input);
    this.menu = new Menu(roots.menu, this);
    document.addEventListener('visibilitychange', () => { if (document.hidden && !this.paused) this.open('pause'); });
    this.stats = { fps: 0, physicsMs: 0, backend: renderer.backend };
    this.restore();
    this.camera.snap(this.heading, this.sim.vehicle.position);
    this.streamer.loadAll();
    renderer.warmUp();
    this.draw(1 / 60);
    renderer.app.render(); // over the picture the warm-up left
  }

  get paused(): boolean { return this.menu.screen !== null; }
  get challenges(): Challenge[] { return this.sim.challenges; }
  get landmarks(): NonNullable<typeof this.sim.course.landmarks> { return this.sim.course.landmarks ?? []; }
  get chip(): string { return this.renderer.chip; }
  get stale(): boolean { return this.needNewStart() !== this.started; }

  /** Opens a menu over the game, which stops. */
  open(screen: 'main' | 'pause' | 'garage'): void {
    this.input.inMenu = true;
    this.input.clear();
    this.hud.shown = false;
    this.menu.show(screen);
  }
  /** Goes on with the drive; from the garage, by driving out of it. */
  resume(): void {
    if (this.onShow) { this.sim.reset(); this.moved(); }
    this.close();
  }
  /** Drives off from a landmark, or from the garage if it has no start. */
  drive(from: string): void {
    const place = this.landmarks.find(l => l.id === from && l.start && (l.id === 'garage' || this.save.found.includes(l.id)));
    if (place) { this.sim.startAt(place.start!); this.save.spawn = place.id; } else this.sim.reset();
    this.moved();
    this.close();
  }
  start(challenge: Challenge): void { this.sim.startZone(challenge); this.moved(); this.close(); }
  /** Puts the car on show in the garage. */
  show(): void {
    if (this.onShow) return;
    this.sim.startAt(bay);
    this.sim.settle();
    this.moved();
    this.onShow = true;
  }
  settingsChanged(): void {
    const { settings: own } = this.save, { vehicle } = this.sim;
    if (own.tutorial && !this.lessonsOn) this.save.lessons = 0;
    this.lessonsOn = own.tutorial;
    vehicle.transmission.automatic = own.automatic;
    vehicle.steering.assist = own.assist;
    vehicle.abs = own.abs;
    this.renderer.apply(own);
    this.hud.apply(own);
  }
  setupChanged(): void {
    const s = this.save.setup, usual = (id: string): number => KNOBS.find(k => k.id === id)!.default;
    this.sim.tune(s);
    this.car.camber = { front: s.front_camber - usual('front_camber'), rear: s.rear_camber - usual('rear_camber') };
    this.car.snap();
  }
  looksChanged(): void {
    const { look, found } = this.save, p = progressOf(this.challenges.map(c => c.medal), found.length);
    this.car.colors(colorOf('paints', look.paint, p), colorOf('rims', look.rims, p));
  }
  reload(): void {
    const to = new URL(location.href);
    to.searchParams.delete('quality'); // it would win over the menu
    this.keep();
    void this.saves.settled.then(() => { if (to.href === location.href) location.reload(); else location.replace(to); });
  }
  sound(kind: 'move' | 'press'): void { this.audio.tone(kind); }

  /** One rendered frame, `dt` seconds after the last. */
  frame(dt: number): void {
    this.input.sample(dt);
    this.commands();
    const start = performance.now();
    if (!this.paused) this.stepper.advance(dt, () => this.step());
    const blend = 0.05;
    this.stats.physicsMs += (performance.now() - start - this.stats.physicsMs) * blend;
    if (dt > 0) this.stats.fps += (1 / dt - this.stats.fps) * blend;
    this.listen(dt);
    this.audio.update(this.sim.vehicle, this.impact, this.around, this.paused, dt);
    this.impact = 0;
    this.draw(dt);
  }

  /** What automated checks drive (src/hook.ts); it uses the same input path as a player. */
  hook(): GameHook {
    const game = this, dt = this.sim.stepS;
    return {
      get scene() { return game.menu.screen ?? 'play'; },
      get state() {
        const { vehicle: v, detector, scoring, time } = game.sim;
        return {
          time, x: v.position.x, y: v.position.y, z: v.position.z, speed: v.speed, forwardSpeed: v.forwardSpeed, driftAngle: v.driftAngle,
          gear: v.transmission.gear, automatic: v.transmission.automatic, assist: v.steering.assist, drift: detector.state,
          pending: scoring.pending, banked: scoring.banked, multiplier: scoring.multiplier, backend: game.stats.backend,
          zone: game.sim.zone && { name: game.sim.zone.name, running: game.sim.zone.running, progress: game.sim.zone.progress, score: game.sim.zone.score(scoring), result: game.sim.zone.result, best: game.sim.zone.best },
          fps: game.stats.fps, physicsMs: game.stats.physicsMs,
          volume: game.save.settings.muted ? 0 : game.save.settings.volume, view: game.save.settings.camera, lights: game.car.lights, found: [...game.save.found], pieces: game.streamer.counts, fov: game.renderer.camera.camera!.fov, ...game.effects.counts, scenery: game.scenery.inView(game.renderer.camera),
        };
      },
      press(code) { game.input.key(code, true); game.input.key(code, false); },
      hold(code, on) { game.input.key(code, on); },
      step(n = 1, draw = true) {
        for (let i = 0; i < n; i++) {
          game.input.sample(dt);
          game.commands();
          if (!game.paused) { game.step(); game.camera.update(dt, game.sim.vehicle.position, game.car.rotation, game.heading, game.sim.vehicle.driftAngle, game.sim.vehicle.speed); }
        }
        if (draw) { game.draw(0); game.renderer.app.render(); }
      },
    };
  }

  /** Puts back what the last visit left. */
  private restore(): void {
    const { scores } = this.save;
    this.sim.scoring.best = scores.combo;
    for (const c of this.challenges) c.best = (c.lowWins ? scores.times : scores.zones)[c.name] ?? 0;
    this.settingsChanged();
    if (KNOBS.some(k => this.save.setup[k.id] !== k.default)) this.setupChanged();
    this.looksChanged();
  }

  /** Saves whatever changed. */
  private keep(): void {
    const { scores } = this.save;
    scores.combo = this.sim.scoring.best;
    for (const c of this.challenges) if (c.best > 0) (c.lowWins ? scores.times : scores.zones)[c.name] = c.best;
    void this.saves.write(this.save);
  }

  private needNewStart(): string { return JSON.stringify(RELOADS.map(id => (this.save.settings as unknown as Record<string, unknown>)[id])); }

  private close(): void {
    this.menu.close();
    this.input.inMenu = false;
    this.input.clear();
    this.hud.shown = true;
    this.onShow = false;
  }

  /** After the car was put somewhere else. */
  private moved(): void { this.onShow = false; this.stepper.reset(); this.car.snap(); this.effects.reset(); this.camera.snap(this.heading, this.sim.vehicle.position); }

  /** Notes what is around the car a few times a second. */
  private listen(dt: number): void {
    if ((this.lookAround -= dt) > 0) return;
    this.lookAround = 0.4;
    const p = this.sim.vehicle.position, a = audio.ambience, town = this.landmarks.find(l => l.id === 'settlement');
    let trees = 0;
    for (const t of this.sim.plants) if (t.solid > 0 && t.kind !== 'rock' && Math.hypot(t.x - p.x, t.z - p.z) < a.trees_near_m) trees++;
    this.around.forest = Math.min(1, trees / a.trees_full);
    this.around.settlement = town ? Math.max(0, 1 - Math.hypot(town.x - p.x, town.z - p.z) / a.settlement_m) : 0;
  }

  private get inBay(): boolean { const p = this.sim.vehicle.position; return Math.hypot(p.x - bay.x, p.z - bay.z) < BAY_M && this.sim.vehicle.speed < 3; }

  /** What a drive earns besides points: landmarks, lessons, and the colors they open. */
  private progress(): void {
    const { save, sim } = this, p = sim.vehicle.position;
    for (const l of this.landmarks) if (!save.found.includes(l.id) && Math.hypot(l.x - p.x, l.z - p.z) < l.radius) {
      save.found.push(l.id);
      this.hud.showFound(l.name);
      this.audio.tone('good');
    }
    if (save.settings.tutorial && save.lessons < LESSONS) save.lessons = nextLesson(save.lessons, sim);
    const result = sim.chosen?.result ?? null;
    if (result && result !== this.heard) this.audio.tone(result.tier ? 'good' : 'end');
    this.heard = result;
  }

  private get heading(): number { const f = this.sim.vehicle.forward; return Math.atan2(-f.x, -f.z); }

  private step(): void {
    this.car.beforeStep();
    this.sim.step(this.input.driver);
    this.input.consumeShifts();
    this.car.afterStep();
    this.effects.step(this.sim.vehicle, this.sim.stepS);
    this.progress();
    this.camera.knock(this.sim.physics.impactForce);
    this.impact = Math.max(this.impact, this.sim.physics.impactForce);
  }

  private commands(): void {
    const { input, sim, save: { settings: own } } = this;
    if (this.paused) {
      this.menu.pad(input.pressed);
      if (this.paused && input.take('pause')) this.menu.back();
      return;
    }
    if (input.take('pause')) { this.open('pause'); return; }
    const garage = input.take('garage'), zone = input.take('zone');
    if (zone && this.inBay) { this.open('garage'); return; }
    if (input.take('reset') || garage || zone) { if (garage) sim.reset(); else if (zone) sim.startZone(); else sim.recover(); this.moved(); }
    let changed = false;
    for (const [action, id] of [['transmission', 'automatic'], ['assist', 'assist'], ['help', 'help'], ['mute', 'muted']] as const) if (input.take(action)) {
      own[id] = !own[id];
      changed = true;
      if (action === 'mute') this.hud.showVolume(own.muted ? 0 : own.volume);
    }
    if (input.take('camera')) { own.camera = VIEWS[(VIEWS.indexOf(own.camera) + 1) % VIEWS.length]; this.camera.snap(this.heading, sim.vehicle.position); }
    if (changed) this.settingsChanged();
    if (input.take('lights')) this.car.lights = !this.car.lights;
    if (input.take('telemetry')) this.hud.toggleTelemetry();
    for (const [action, steps] of [['volume_down', -1], ['volume_up', 1]] as const) if (input.take(action)) {
      this.audio.changeVolume(steps);
      this.hud.showVolume(own.volume);
    }
    if (input.take('forces')) this.showForces = !this.showForces;
  }

  private draw(dt: number): void {
    const v = this.sim.vehicle;
    this.car.update(this.stepper.alpha);
    if (this.onShow) this.camera.showcase(dt, this.car.position, this.heading); else this.camera.update(this.paused ? 0 : dt, this.car.position, this.car.rotation, this.heading, v.driftAngle, v.speed);
    const { frustum } = this.renderer.camera.camera!, eye = this.renderer.camera.getPosition(), pace = Math.max(v.speed, 1);
    this.streamer.update(eye.x, eye.z, v.velocity.x / pace, v.velocity.z / pace);
    this.horizon.update(this.renderer.camera.getPosition(), box => frustum.containsAabb(box));
    this.course.update(this.sim.physics);
    this.sky?.update(this.renderer.camera.getPosition());
    this.scenery.update(this.renderer.camera.getPosition());
    this.effects.draw();
    if (this.showForces) this.car.drawForces();
    const { save } = this;
    this.hud.showLesson(save.settings.tutorial && save.lessons < LESSONS ? text.lessons[save.lessons] : '');
    this.hud.update(this.sim, this.stats, this.inBay ? text.open_garage : '');
    this.keep(); // at once: a browser does not finish a save begun while the page closes
  }
}
