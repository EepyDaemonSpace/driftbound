import { Game } from './app/Game';
import { SaveManager, isQuality } from './core/SaveManager';
import { loadSqueal } from './audio/squeal';
import text from './data/ui_strings.json';
import { install, manual, params } from './hook';
import { PhysicsWorld } from './physics/PhysicsWorld';
import { Renderer, type Backend } from './rendering/Renderer';
import './ui/style.css';
import { loadVehicleModel } from './vehicle/VehicleModel';
import vehicle from './data/vehicle_coupe.json';

// Address options besides those in hook.ts: ?renderer=webgpu|webgl2 and ?quality=low|medium|high, which is
// remembered; ?scene=play starts driving without the main menu.
const hud = document.querySelector<HTMLElement>('#hud')!, menu = document.querySelector<HTMLElement>('#menu')!;

async function start(): Promise<void> {
  hud.textContent = text.loading;
  const asked = params.get('renderer'), wanted = params.get('quality'), save = await SaveManager.open();
  if (isQuality(wanted)) save.data.settings.quality = wanted;
  const backends: Backend[] = asked === 'webgpu' || asked === 'webgl2' ? [asked] : ['webgpu', 'webgl2'];
  const [renderer, squeal] = await Promise.all([
    Renderer.create(document.querySelector<HTMLCanvasElement>('#game')!, backends, save.data.settings),
    loadSqueal(),
    PhysicsWorld.init(),
  ]);
  const model = await loadVehicleModel(renderer.app, vehicle.id);
  const game = new Game(renderer, { hud, menu }, model, squeal, save);
  if (params.get('scene') !== 'play') game.open('main');
  if (manual) renderer.app.autoRender = false; // the hook's step() draws
  else renderer.app.on('update', (dt: number) => game.frame(dt));
  renderer.app.start();
  install(game.hook());
}

start().catch((error: unknown) => {
  console.error(error);
  hud.className = 'failed';
  hud.textContent = `${text.failed}. ${text.failed_hint}`;
});
