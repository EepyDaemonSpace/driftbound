import { Asset, type AppBase, type Entity } from 'playcanvas';

/** A car model cut into the parts the game moves. Node names follow design/art/asset-standards.md. */
export interface VehicleModel {
  body: Entity;
  /** FL, FR, RL, RR, each with its origin at the hub. */
  wheels: Entity[];
}

const WHEELS = ['FL', 'FR', 'RL', 'RR'];
// Still in staging: a model moves to assets/runtime/ when the user approves it (GDD 27.2).
const MODELS: Record<string, string> = {
  silvia_s15_drift: new URL('../../assets/staging/vehicles/vehicle_silvia_s15_drift.glb', import.meta.url).href,
};

/** Loads a car's GLB. Throws when the file or one of its named parts is missing. */
export async function loadVehicleModel(app: AppBase, id: string): Promise<VehicleModel> {
  const url = MODELS[id];
  if (!url) throw new Error(`No model for vehicle "${id}"`);
  // Fetched here, not by the engine, because the single-file build carries the model as a data URL.
  const contents = await (await fetch(url)).arrayBuffer();
  const asset = new Asset(id, 'container', { url: `${id}.glb`, filename: `${id}.glb`, contents });
  await new Promise<void>((resolve, reject) => {
    asset.once('load', () => resolve());
    asset.once('error', (e: unknown) => reject(new Error(String(e))));
    app.assets.add(asset);
    app.assets.load(asset);
  });
  const root = (asset.resource as { instantiateRenderEntity(): Entity }).instantiateRenderEntity();
  const part = (name: string): Entity => {
    const found = root.findByName(`VEH_${id}_${name}`);
    if (!found) throw new Error(`Vehicle model "${id}" has no part VEH_${id}_${name}`);
    return found as Entity;
  };
  return { body: part('Body'), wheels: WHEELS.map(w => part(`Wheel_${w}`)) };
}
