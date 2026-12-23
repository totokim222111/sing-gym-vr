import { describe, expect, it } from 'vitest';
import type { SlashNote } from '../game/types';
import { beatGrid, type Analysis } from './analysis';
import { barLikeness, findReturns } from './musicEcho';
import { generate } from './generate';
import { levels, ruleDefaults } from './settings';
import { generateSwordSet, type GeneratedSword } from './swordChart';
import { swordRuleViolations } from './beatsaver/validate';

const bar = 2, hop = 0.02;
/** A song of eight-second parts. Parts with one letter share harmony, melody and beat; every playing differs a little. */
function song(parts: string): Analysis {
  const duration = parts.length * 8, frames = Math.round(duration / hop);
  const wobble = (seed: number) => { const x = Math.sin(seed * 12.9898) * 43758.5453; return x - Math.floor(x); };
  const part = (t: number) => parts.charCodeAt(Math.min(parts.length - 1, Math.floor(t / 8)));
  const strikes: { t: number; band: number }[] = [];
  for (let step = 0; step * bar / 16 < duration; step++) {
    const t = step * bar / 16, at = step % 64, key = part(t) * 131 + at;
    if (step % 4 === 0 || wobble(key) > 0.55) strikes.push({ t, band: step % 8 === 0 ? 0 : wobble(key + 7) > 0.5 ? 1 : 2 });
  }
  const bands = [0, 1, 2].map((band) => {
    const xs = Array.from({ length: frames }, (_, i) => 0.05 * wobble(i + band * 9973));
    for (const s of strikes) if (s.band === band) xs[Math.round(s.t / hop)] = 0.9 + 0.2 * wobble(s.t * 31);
    return xs;
  });
  const chroma = Array.from({ length: Math.ceil(frames / 8) }, (_, i) => {
    const t = i * 8 * hop, tone = Math.floor(12 * wobble(part(t) * 17 + Math.floor((t % 8) / 0.5)));
    return Array.from({ length: 12 }, (_, j) => (j === tone ? 1 : 0.1) + 0.15 * wobble(i * 12 + j));
  });
  const energy = Array.from({ length: frames }, () => 0.7);
  return {
    duration, bpm: 120, offset: 0, rawTrackerBPM: 120, hopSeconds: hop, energy, sections: [], waveform: [], trackedBeats: [],
    beats: beatGrid(duration, 120, 0), chroma, onsetBands: { low: bands[0], mid: bands[1], high: bands[2] },
    stems: {
      levels: { drums: energy, other: [], vocals: [], bass: [] }, bars: [], holds: [],
      events: { vocals: [], other: [], bass: [], drums: strikes.map(({ t, band }) => ({ t, strength: 1, voice: (['kick', 'snare', 'hat'] as const)[band] })) },
    },
  };
}
const phrases = (a: Analysis) => Array.from({ length: a.duration / 8 - 1 }, (_, i) => ({ start: 8 * (i + 1), end: 8 * (i + 2) }));

describe('되풀이되는 음악 찾기', () => {
  it('후렴이 돌아오는 곳과 그 거리를 찾고, 새 음악은 그대로 둔다', () => {
    const a = song('iABCABDE'), like = barLikeness(a, 120, 0, 4)!;
    expect(like.of(4, 16)).toBeGreaterThan(0.75);
    expect(like.of(4, 8)).toBeLessThan(0.45);
    const found = findReturns(phrases(a), like);
    expect(found.map((r) => r && Math.round(r.lag))).toEqual([undefined, undefined, undefined, 24, 24, undefined, undefined]);
    expect(found[3]!.flip).toBe(false);
  });
  it('바로 뒤에 되풀이되면 거울로 답하고, 세 번째는 새 동작을 준 뒤 처음으로 돌아간다', () => {
    const a = song('iAAAABBB'), found = findReturns(phrases(a), barLikeness(a, 120, 0, 4)!);
    expect(found.map((r) => r?.flip)).toEqual([undefined, true, undefined, false, undefined, true, undefined]);
  });
  it('쉰 구간은 되풀이할 동작이 없다', () => {
    const a = song('iABCAB'), spans = phrases(a).filter((p) => p.start !== 8);
    expect(findReturns(spans, barLikeness(a, 120, 0, 4)!).map((r) => r && Math.round(r.lag))).toEqual([undefined, undefined, undefined, 24]);
  });
  it('화음이나 타격 정보가 없는 옛 분석은 되풀이를 찾지 않는다', () => {
    const a = song('iAB');
    expect(barLikeness({ ...a, chroma: undefined }, 120, 0, 4)).toBeUndefined();
    expect(barLikeness({ ...a, onsetBands: { low: [], mid: [], high: [] } }, 120, 0, 4)).toBeUndefined();
  });
});

describe('돌아온 음악의 동작', () => {
  const a = song('iABCDABCDE'), settings = { ...ruleDefaults, id: 'echo', title: '되풀이', audio: 'a.ogg', bpm: 120, offset: 0 };
  const cuts = (c: GeneratedSword, from: number, to: number) => c.notes.filter((n): n is SlashNote => n.k === 'slash' && n.t >= from - 0.045 && n.t < to - 0.045);
  const turned: Record<string, string> = { U: 'U', D: 'D', L: 'R', R: 'L', UL: 'UR', UR: 'UL', DL: 'DR', DR: 'DL', any: 'any' };
  const plain = (n: SlashNote) => [n.hand, n.dir, n.col, n.row].join(), mirror = (n: SlashNote) => [n.hand === 'L' ? 'R' : 'L', turned[n.dir], -n.col, n.row].join();
  it.each([0, 7, 23])('시드 %i: 규칙을 지키면서 같은 동작이 돌아온다', (seed) => {
    const s = { ...settings, seed }, set = generateSwordSet(a, s, generate(a, s));
    for (const d of levels) {
      const c = set[d];
      expect(swordRuleViolations(c, s)).toEqual([]);
      const backs = c.phrases.filter((p) => p.back);
      expect(backs.length).toBeGreaterThanOrEqual(3);
      let same = 0, all = 0;
      for (const p of backs) {
        const first = cuts(c, p.start - p.back!.lag, p.end - p.back!.lag);
        for (const n of cuts(c, p.start, p.end)) {
          const then = first.filter((o) => Math.abs(o.t + p.back!.lag - n.t) <= 0.045);
          all++;
          if (then.some((o) => plain(o) === plain(n) || mirror(o) === plain(n))) same++;
        }
      }
      // Dodges, squats and the way back into step cost some of them.
      expect(same / all).toBeGreaterThanOrEqual({ easy: 0.4, normal: 0.45, hard: 0.4 }[d]);
    }
  });
});
