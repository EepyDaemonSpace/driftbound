// The single-file build opened from disk and driven through the player's own keys (src/hook.ts).
import { expect, test, type Page } from '@playwright/test';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

interface State {
  x: number; y: number; z: number; speed: number; forwardSpeed: number; driftAngle: number; gear: number; automatic: boolean;
  drift: string; pending: number; banked: number; time: number; backend: string;
}

/** Opens the build with the loop stopped, and collects page and console errors. */
async function open(page: Page, query = 'manual=1&scene=play&renderer=webgl2&quality=low'): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(`${pathToFileURL(resolve('dist-single/index.html')).href}?${query}`);
  await expect.poll(() => page.evaluate(() => typeof window.game?.step), { timeout: 45_000 }).toBe('function');
  return errors;
}
/** Holds keys for some steps, then lets go and returns the state. */
const drive = (page: Page, keys: string[], steps: number): Promise<State> => page.evaluate(([k, n]) => {
  const g = window.game!;
  for (const code of k as string[]) g.hold(code, true);
  g.step(n as number, false);
  for (const code of k as string[]) g.hold(code, false);
  return g.state as State;
}, [keys, steps] as const);

test('boots to a drivable car with no errors @boot', async ({ page }) => {
  const errors = await open(page);
  expect(await page.evaluate(() => window.game!.scene)).toBe('play');
  await page.evaluate(() => window.game!.step(1));
  await expect(page.locator('.speed')).toHaveText('0');
  expect(errors).toEqual([]);
});

test('keys accelerate, slide, score and reset the car', async ({ page }) => {
  const errors = await open(page);
  const fast = await drive(page, ['KeyW'], 200);
  expect(fast.forwardSpeed).toBeGreaterThan(10);
  const sliding = await drive(page, ['KeyA', 'Space'], 60);
  expect(sliding.drift).toBe('drift');
  expect(sliding.pending).toBeGreaterThan(0);
  const press = (key: string): Promise<State> => page.evaluate(k => { window.game!.press(k); window.game!.step(1); return window.game!.state as State; }, key);
  const back = await press('KeyR'); // onto the road beside it, not to the start
  expect(Math.abs(back.speed)).toBeLessThan(0.5);
  expect(Math.round(back.x)).toBe(0);
  expect(Math.abs(back.z - sliding.z)).toBeLessThan(10);
  const garage = await press('Backspace');
  expect([Math.round(garage.x), Math.round(garage.z)]).toEqual([0, 42]);
  expect(errors).toEqual([]);
});

test('pause stops the simulation and one press shifts one gear', async ({ page }) => {
  await open(page);
  await page.evaluate(() => { window.game!.press('Escape'); window.game!.step(1); });
  const before = await drive(page, ['KeyW'], 30), after = await drive(page, ['KeyW'], 30);
  expect(after.time).toBe(before.time);
  await expect(page.getByRole('dialog', { name: 'Paused' })).toBeVisible();
  const state = await page.evaluate(() => {
    const g = window.game!;
    g.press('Escape'); g.step(1, false); // the menu drops keys pressed with it
    g.press('KeyM'); g.step(1, false); g.press('KeyE'); g.step(20);
    return g.state as { gear: number; automatic: boolean };
  });
  expect(state).toMatchObject({ gear: 2, automatic: false });
});

test('the menu starts a challenge, and driving through the gate starts a run', async ({ page }) => {
  const errors = await open(page);
  await page.evaluate(() => { window.game!.press('Escape'); window.game!.step(1); });
  await page.getByRole('button', { name: 'Challenges' }).click();
  await page.getByRole('button', { name: /Pagoda Sweep/ }).click();
  await page.evaluate(() => window.game!.step(1));
  await expect(page.locator('.zone-title')).toHaveText('Pagoda Sweep');
  const state = await page.evaluate(() => {
    const g = window.game!;
    const zone = () => (g.state as { zone: { running: boolean; progress: number } }).zone;
    g.hold('KeyW', true);
    for (let i = 0; i < 600 && zone().progress < 2; i++) g.step(1, false); // 10 s at most
    g.hold('KeyW', false);
    g.step(1);
    return zone();
  });
  expect(state.running).toBe(true);
  await expect(page.locator('.zone-line')).toContainText('Score');
  expect(errors).toEqual([]);
});

test('keeps settings and the best combo across a reload', async ({ page }) => {
  test.setTimeout(90_000); // loads twice
  const errors = await open(page);
  await drive(page, ['KeyW'], 200);
  await drive(page, ['KeyA', 'Space'], 60);
  const read = (): Promise<{ bank: string; mode: string; volume: number; automatic: boolean; assist: boolean }> => page.evaluate(() => {
    window.game!.step(1);
    const s = window.game!.state as { volume: number; automatic: boolean; assist: boolean }, text = (q: string) => document.querySelector(q)!.textContent!;
    return { bank: text('.bank').split('·')[1], mode: text('.mode'), volume: s.volume, automatic: s.automatic, assist: s.assist };
  });
  await page.evaluate(() => { for (const k of ['KeyM', 'KeyT', 'KeyH', 'Minus']) { window.game!.press(k); window.game!.step(1, false); } window.game!.step(400, false); });
  const before = await read();
  expect(before).toMatchObject({ automatic: false, assist: false });
  expect(before.bank).toMatch(/[1-9]/);
  const stored = () => page.evaluate(() => new Promise<unknown>(done => {
    const open = indexedDB.open('driftbound');
    open.onsuccess = () => { const got = open.result.transaction('saves').objectStore('saves').get('save'); got.onsuccess = () => { open.result.close(); done((got.result as { settings?: { volume: number } } | undefined)?.settings?.volume); }; };
  }));
  await expect.poll(stored, { timeout: 15_000 }).toBe(before.volume); // software drawing holds the save up
  await page.reload();
  await expect.poll(() => page.evaluate(() => typeof window.game?.step), { timeout: 30_000 }).toBe('function');
  expect(await read()).toEqual(before);
  await expect(page.locator('.help')).toBeHidden();
  expect(errors).toEqual([]);
});

test('shows a clear message when no graphics backend is available', async ({ page }) => {
  await page.addInitScript(() => { HTMLCanvasElement.prototype.getContext = () => null; });
  await page.goto(`${pathToFileURL(resolve('dist-single/index.html')).href}?renderer=webgl2`);
  await expect(page.locator('#hud')).toContainText('could not start');
});

test('the first key press starts the sound, pause silences it, N mutes it', async ({ page }) => {
  await page.addInitScript(() => {
    const ctx = window.GAME_AUDIO = new AudioContext(), tap = ctx.createAnalyser(), data = new Float32Array(tap.fftSize);
    const connect = AudioNode.prototype.connect as (this: AudioNode, to: AudioNode) => AudioNode;
    AudioNode.prototype.connect = function (this: AudioNode, to: AudioNode) { if (to === ctx.destination) connect.call(this, tap); return connect.call(this, to); } as typeof AudioNode.prototype.connect;
    Object.assign(window, { loudness: () => { tap.getFloatTimeDomainData(data); return Math.max(...data.map(Math.abs)); } });
  });
  test.setTimeout(60_000); // software drawing in real time is slow
  const errors = await open(page, 'renderer=webgl2&quality=low&scene=play');
  const loudness = () => page.evaluate(() => (window as unknown as { loudness(): number }).loudness());
  expect(await loudness()).toBe(0);
  await page.keyboard.down('KeyW');
  await expect.poll(loudness, { timeout: 15_000 }).toBeGreaterThan(0.05);
  await page.keyboard.up('KeyW');
  for (const key of ['KeyP', 'KeyN']) {
    await page.keyboard.press(key);
    await expect.poll(loudness, { timeout: 15_000 }).toBeLessThan(0.002);
    await page.keyboard.press(key);
    await expect.poll(loudness, { timeout: 15_000 }).toBeGreaterThan(0.02);
  }
  expect(errors).toEqual([]);
});

test('a slide leaves marks and smoke', async ({ page }) => {
  const errors = await open(page);
  await drive(page, ['KeyW'], 200);
  const slid = await drive(page, ['KeyA', 'Space'], 60) as State & { particles: number; marks: number };
  expect(slid.particles).toBeGreaterThan(10);
  expect(slid.marks).toBeGreaterThan(20);
  await page.evaluate(() => window.game!.step(1));
  expect(errors).toEqual([]);
});

test('draws scenery whichever way the car faces', async ({ page }) => {
  const errors = await open(page), look = (steps: number): Promise<number> => page.evaluate(n => {
    const g = window.game!;
    for (const k of ['KeyW', 'KeyD']) g.hold(k, true);
    g.step(n);
    return (g.state as { scenery: number }).scenery;
  }, steps);
  for (const steps of [1, 130, 60, 60]) expect(await look(steps)).toBeGreaterThan(10);
  expect(errors).toEqual([]);
});

test('high quality draws the clouds, bloom, bounced light and reflections with no errors', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 180 }); // software drawing is slow
  const errors = await open(page, 'manual=1&scene=play&renderer=webgl2&quality=high');
  await page.evaluate(() => window.game!.step(2));
  const shades = await page.evaluate(() => {
    window.game!.step(1);
    const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d')!;
    canvas.width = 32; canvas.height = 18;
    ctx.drawImage(document.querySelector<HTMLCanvasElement>('#game')!, 0, 0, 32, 18);
    const d = ctx.getImageData(0, 0, 32, 18).data, mean = (from: number, to: number): number => { let s = 0; for (let i = from * 128; i < to * 128; i += 4) s += d[i] + d[i + 1] + d[i + 2]; return s / ((to - from) * 96); };
    return { sky: mean(0, 5), road: mean(13, 18) };
  });
  expect(shades.sky).toBeGreaterThan(90);
  expect(shades.road).toBeGreaterThan(20); // drawn
  expect(shades.road).toBeLessThan(shades.sky - 20); // and not washed out
  expect(errors).toEqual([]);
});

test('opens on the main menu, whose screens all work by keyboard alone', async ({ page }) => {
  const errors = await open(page, 'manual=1&renderer=webgl2&quality=low'), scene = () => page.evaluate(() => window.game!.scene);
  expect(await scene()).toBe('main');
  await expect(page.getByRole('button', { name: 'Drive', exact: true })).toBeFocused();
  for (const [name, author] of [['Challenges'], ['Garage'], ['Settings'], ['Controls'], ['Credits', 'Tom Haigh'], ['Start somewhere else']]) {
    await page.getByRole('button', { name, exact: true }).press('Enter');
    await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
    if (author) for (const who of [author, 'autoNgraphic']) await expect(page.getByText(who)).toBeVisible(); // their licences ask for it
    await page.keyboard.press('Escape');
    await page.evaluate(() => window.game!.step(1, false));
    expect(await scene()).toBe('main');
  }
  await page.keyboard.press('ArrowUp'); await page.keyboard.press('ArrowUp'); // round to the end and back up
  await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('button', { name: 'Start somewhere else' })).toBeFocused();
  await page.getByRole('button', { name: 'Drive', exact: true }).press('Enter');
  expect(await scene()).toBe('play');
  expect(errors).toEqual([]);
});

test('settings, a new key and a tuned car take effect and outlive a reload', async ({ page }) => {
  test.setTimeout(120_000); // loads twice
  const errors = await open(page, 'manual=1&renderer=webgl2&quality=low'), step = () => page.evaluate(() => window.game!.step(1));
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'High', exact: true }).first().click();
  await expect(page.getByText('Load the game again')).toBeVisible();
  await page.getByRole('button', { name: 'Low', exact: true }).first().click();
  await expect(page.getByText('Load the game again')).toBeHidden();
  await page.getByRole('button', { name: 'Camera', exact: true }).click();
  await page.getByRole('slider', { name: 'Field of view' }).fill('80');
  await page.getByRole('button', { name: 'Display' }).click();
  await page.getByRole('switch', { name: 'High contrast' }).click();
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page.getByRole('button', { name: 'Controls' }).click();
  await page.getByRole('button', { name: /^Change view, Keyboard/ }).click();
  await page.keyboard.press('KeyW'); // taken from the throttle, which keeps its arrow
  await expect(page.getByRole('button', { name: /^Throttle, Keyboard/ })).toHaveText('↑');
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page.getByRole('button', { name: 'Garage' }).click();
  await page.getByRole('button', { name: /^Loose/ }).click();
  await page.getByRole('textbox', { name: 'Name this setup' }).fill('Mine <b>');
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Colors' }).click();
  await expect(page.getByRole('button', { name: /^Pagoda gold/ })).toBeDisabled();
  await page.getByRole('button', { name: 'Signal red' }).click();
  await step();
  const stored = () => page.evaluate(() => new Promise<unknown>(done => {
    const open = indexedDB.open('driftbound');
    open.onsuccess = () => { const got = open.result.transaction('saves').objectStore('saves').get('save'); got.onsuccess = () => { open.result.close(); done((got.result as { look?: { paint: string } } | undefined)?.look?.paint); }; };
  }));
  await expect.poll(stored, { timeout: 15_000 }).toBe('red');
  await page.reload();
  await expect.poll(() => page.evaluate(() => typeof window.game?.step), { timeout: 30_000 }).toBe('function');
  await page.getByRole('button', { name: 'Garage' }).click();
  await expect(page.getByRole('button', { name: 'Mine <b>', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape'); await step();
  await page.getByRole('button', { name: 'Drive', exact: true }).click();
  await expect(page.locator('#hud')).toHaveClass(/contrast/);
  const seen = await page.evaluate(() => {
    const g = window.game!, state = () => g.state as { view: string; fov: number; z: number };
    g.press('KeyW'); g.step(200, false);
    const first = state();
    g.hold('ArrowUp', true); g.step(150, false);
    return { view: first.view, fov: first.fov, stood: first.z, moved: state().z };
  });
  expect(seen.view).toBe('close');
  expect(seen.fov).toBeGreaterThan(75);
  expect(Math.abs(seen.stood - 42)).toBeLessThan(0.5);
  expect(seen.moved).toBeLessThan(35);
  expect(errors).toEqual([]);
});

test('the map loads and frees its pieces along a drive through every region, in every view', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 320, height: 180 });
  const errors = await open(page), start = await page.evaluate(() => { window.game!.press('KeyL'); window.game!.step(1); return window.game!.state as { pieces: { loaded: number; all: number }; found: string[]; lights: boolean }; });
  expect(start.pieces.loaded).toBeLessThan(start.pieces.all * 0.6);
  expect(start.lights).toBe(true);
  const visit = (name: RegExp) => page.evaluate(() => { window.game!.press('Escape'); window.game!.step(1, false); }).then(async () => {
    await page.getByRole('button', { name: 'Challenges' }).click();
    await page.getByRole('button', { name }).click();
    return page.evaluate(() => { window.game!.press('KeyC'); window.game!.step(2); return window.game!.state as { x: number; pieces: { loaded: number }; scenery: number; found: string[] }; });
  });
  const west = await visit(/^Clipping Points/);
  expect(west.x).toBeLessThan(-600);
  expect(west.scenery).toBeGreaterThan(10);
  await visit(/^Ridge Descent/); await visit(/^Touge Climb/);
  const back = await visit(/^Yard Hold/);
  expect(back.pieces.loaded).toBeLessThan(start.pieces.all * 0.7);
  expect(back.found).toEqual(expect.arrayContaining(['garage', 'viewpoint', 'yard']));
  expect(errors).toEqual([]);
});
