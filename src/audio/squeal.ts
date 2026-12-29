const HEADER_BYTES = 44, SILENCE = new Float32Array(1);

/** The recorded tire squeal, 24 kHz mono (tools/audio/make_tire_loop.py writes it). Without it the game still runs, only quieter. */
export async function loadSqueal(): Promise<Float32Array> {
  try {
    const response = await fetch(new URL('../../assets/runtime/audio/tire_squeal_loop.wav', import.meta.url).href);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return Float32Array.from(new Int16Array(await response.arrayBuffer(), HEADER_BYTES), v => v / 32768);
  } catch (error) {
    console.warn('The tire sound could not be loaded', error);
    return SILENCE;
  }
}
