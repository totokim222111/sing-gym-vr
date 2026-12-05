import type { GeneratedChart } from '../../src/chartgen/generate';
import type { PunchNote } from '../../src/game/types';

const eps = 1e-6;

export function handMetrics(chart: GeneratedChart, end: number) {
  const punches = chart.notes.filter((n) => n.k === 'punch');
  const runHits = new Set(chart.motifs?.filter((m) => m.kind !== 'accents').flatMap((m) => m.hits));
  let streak = 0, longest = 0, alt = 0, altOutside = 0, pairsOutside = 0, peakAlt = 0, handRate = 0;
  let start = 0, left = 0;
  const hand = { L: -Infinity, R: -Infinity };
  const windows = new Map<number, Set<string>>();
  const sameHand: number[] = [];
  const kind = (n: PunchNote) => n.dir === 'F' ? '직선' : n.dir === 'U' ? '어퍼' : n.dir === 'D' ? '해머' : '훅';
  for (const [i, n] of punches.entries()) {
    const prev = punches[i - 1], alternating = !!prev && n.hand !== prev.hand;
    if (alternating) { alt++; streak++; }
    else { start = i; streak = 1; }
    longest = Math.max(longest, streak);
    left = Math.max(start, left);
    while (n.t - punches[left].t >= 1 - eps) left++;
    peakAlt = Math.max(peakAlt, i - left + 1);
    handRate = Math.max(handRate, 1 / (n.t - hand[n.hand]));
    hand[n.hand] = n.t;
    if (prev && (!runHits.has(prev.t) || !runHits.has(n.t))) {
      pairsOutside++;
      if (alternating) altOutside++;
    }
    if (!prev || n.t - prev.t > 2.5) continue;
    const third = punches[i + 1];
    const phraseTypes = windows.get(Math.floor((prev.t - 5) / 60)) ?? new Set<string>();
    windows.set(Math.floor((prev.t - 5) / 60), phraseTypes);
    if (!alternating) {
      sameHand.push(prev.t);
      phraseTypes.add(kind(prev) + '·' + kind(n));
      if (third && n.hand !== third.hand && third.t - n.t <= 1 && third.dir === 'F')
        phraseTypes.add(kind(prev) + '·' + kind(n) + '·크로스');
    } else if (third && third.hand === prev.hand && third.t - n.t <= 0.9 && prev.dir === 'F' && n.dir === 'F') {
      phraseTypes.add(third.dir === 'F' ? '교대 직선' : '원투·' + kind(third));
    }
  }
  // The partial final minute is included when it contains at least 30 seconds.
  const minutes = Math.max(1, Math.floor(Math.max(0, end - 5) / 60 + 0.5));
  const phraseTypes = Array.from({ length: minutes }, (_, i) => windows.get(i)?.size ?? 0);
  return { longest, peakAlt, handRate, sameHand, alternation: 100 * alt / Math.max(1, punches.length - 1),
    outside: 100 * altOutside / Math.max(1, pairsOutside),
    phraseTypes: phraseTypes.reduce((a, b) => a + b, 0) / phraseTypes.length };
}
