import type { ChallengeKind, Tier } from './Challenge';

/** What the player has done, counted from records and landmarks, so nothing about unlocks is saved twice. */
export interface Progress { medals: number; golds: number; found: number }
export type Needs = Partial<Progress>;

export function progressOf(medals: (Tier | null)[], found: number): Progress {
  const held = medals.filter(m => m !== null);
  return { medals: held.length, golds: held.filter(m => m === 'gold' || m === 'elite').length, found };
}

/** True when nothing is missing for a reward (GDD 12.3). Rewards are only looks; every road is open from the start. */
export const unlocked = (needs: Needs | undefined, p: Progress): boolean => Object.entries(needs ?? {}).every(([k, n]) => p[k as keyof Progress] >= n);

/** A challenge's result in its own unit. */
export function resultText(kind: ChallengeKind, n: number, words: { links: string; points: string }): string {
  switch (kind) {
    case 'drift': return Math.round(n).toLocaleString('en');
    case 'chain': return `${n} ${words.links}`;
    case 'hold': return `${n.toFixed(1)} s`;
    case 'precision': return `${n} ${words.points}`;
    case 'time': return `${Math.floor(n / 60)}:${(n % 60).toFixed(1).padStart(4, '0')}`;
  }
}
