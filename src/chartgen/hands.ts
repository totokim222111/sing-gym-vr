import type { Slot } from './timing';

/** A copied note keeps its hand. Adjacent notes may change the alternating phase only across a full recovery gap. */
export function handPhases(slots: Pick<Slot,'t'|'key'|'motif'>[], powerGap: number, onlyStraightDoubles = false) {
  const parent = slots.map((_, i) => i);
  const phase = new Uint8Array(slots.length);
  const root = (i: number): number => {
    const p = parent[i];
    if (p === i) return i;
    parent[i] = root(p);
    phase[i] ^= phase[p];
    return parent[i];
  };
  const link = (i: number, j: number, delta: number) => {
    const a = root(i), b = root(j);
    const difference = phase[i] ^ phase[j] ^ delta;
    if (a === b) return difference === 0;
    parent[a] = b;
    phase[a] = difference;
    return true;
  };
  const first = new Map<number, number>();
  const optional: number[] = [];
  const forcedPower = (n: Pick<Slot,'motif'>) => n.motif?.kind === 'drum' || (n.motif?.kind === 'accents' && n.motif.index % 2 === 1);
  for (const [i, n] of slots.entries()) {
    const copy = first.get(n.key);
    if (copy !== undefined && !link(i, copy, 0)) return;
    first.set(n.key, i);
    if (!i) continue;
    const previous = slots[i - 1];
    if ((n.motif && previous.motif?.start === n.motif.start) || n.t - previous.t < powerGap - 1e-6 ||
      (onlyStraightDoubles && (forcedPower(n) || forcedPower(previous)))) {
      if (!link(i, i - 1, 1)) return;
    } else optional.push(i);
  }
  for (const i of optional) link(i, i - 1, 1);
  const result = slots.map((_, i) => {
    root(i);
    return phase[i];
  });
  if (result.some((hand, i) => i >= 2 && result[i - 1] === hand && result[i - 2] === hand)) return;
  return result;
}
