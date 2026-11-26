import { at, round, type Analysis, type Section } from './analysis';
import type { Settings, Tuning } from './settings';

export interface Span { start: number; end: number }
interface SectionPlan extends Span { section: Section; weight: number; rhythm: number[] }
export interface IntensityPoint extends Span { rate: number; rest: boolean }

export function overlaps(a: Span, b: Span) {
  return a.start < b.end && a.end > b.start;
}

function mean(values: readonly number[]) {
  return values.reduce((sum, v) => sum + v, 0) / Math.max(1, values.length);
}

export function planPacing(a: Analysis, s: Settings, p: Tuning) {
  const period = 60 / s.bpm;
  const time = (beat: number) => s.offset + beat * period;
  const beat = (t: number) => (t - s.offset) / period;
  const energy = (t: number) => at(a.energy, t / a.hopSeconds);
  const volume = (start: number, end: number) => mean(Array.from({ length: 24 }, (_, i) =>
    energy(start + ((i + 0.5) * (end - start)) / 24)));

  const introEnd = Math.max(0, Math.min(time(16), a.duration * 0.14));
  const outroStart = Math.max(introEnd, Math.min(time(Math.floor(beat(a.duration - 4 * period) / 8) * 8), a.duration * 0.97));
  const boundaries = [0, introEnd];
  for (let b = 32; time(b) < outroStart - 4 * period; b += 32) {
    if (time(b) > introEnd + 4 * period) boundaries.push(time(b));
  }
  boundaries.push(outroStart, a.duration);
  const blocks: SectionPlan[] = [];
  for (let i = 1; i < boundaries.length; i++) {
    const start = boundaries[i - 1], end = boundaries[i];
    if (end <= start) continue;
    const rhythm = Array.from({ length: 16 }, (_, j) => {
      const t = start + ((j + 0.5) * (end - start)) / 16;
      return volume(t - period / 2, t + period / 2) + 0.35 * at(a.onsetBands.low, t / a.hopSeconds);
    });
    blocks.push({ start, end, section: { t: round(start), energy: round(volume(start, end), 4), type: 'mid' },
      weight: 0.9, rhythm });
  }

  const middle = blocks.slice(1, -1);
  const energies = middle.map((b) => b.section.energy).sort((x, y) => x - y);
  const spread = at(energies, (energies.length - 1) * 0.85) - at(energies, (energies.length - 1) * 0.15);
  const confidence = Math.max(0, Math.min(1, ((spread || 0) - 0.025) / 0.16));
  const typical = mean(energies);
  let finalChorus: SectionPlan | undefined;
  let chorusScore = -Infinity;
  for (const [i, block] of middle.entries()) {
    const e = block.section.energy;
    if (e > typical + Math.max(0.012, (spread || 0) * 0.23)) {
      block.section.type = 'high';
      block.weight = 1.25;
    }
    if (block.start < a.duration * 0.53 || e < typical * 0.9) continue;
    const repetition = Math.max(0, ...middle.slice(0, i).map((other) => {
      const distance = mean(block.rhythm.map((v, j) => Math.abs(v - other.rhythm[j])));
      return Math.max(0, 1 - distance / Math.max(0.05, typical * 0.45));
    }));
    const score = e / Math.max(0.05, typical) + 0.3 * repetition + 0.36 * (block.end / a.duration);
    if (score > chorusScore) {
      chorusScore = score;
      finalChorus = block;
    }
  }
  if (finalChorus) {
    finalChorus.section.type = 'chorus';
    finalChorus.weight = 1.35;
  }
  blocks[0].section.type = 'intro';
  blocks[0].weight = 0.6;
  if (blocks.length > 1) {
    blocks[blocks.length - 1].section.type = 'outro';
    blocks[blocks.length - 1].weight = 0.5;
  }
  for (const block of blocks) {
    const certainty = block.section.type === 'intro' || block.section.type === 'outro' ? 1 : 0.25 + 0.75 * confidence;
    block.weight = Math.max(0.2, 1 + (block.weight - 1) * p.intensity * certainty);
  }

  let midRest: Span | undefined;
  const midLength = p.midRest * period;
  if (midLength && a.duration >= Math.max(20, midLength * 3)) {
    let best = Infinity;
    for (let b = Math.ceil(beat(a.duration * 0.3 - midLength / 2)); time(b) + midLength / 2 <= a.duration * 0.7; b++) {
      const start = time(b), end = start + midLength;
      const score = volume(start, end) + 0.12 * Math.abs((start + midLength / 2) / a.duration - 0.5)
        + (b % 8 === 0 ? 0 : b % 4 === 0 ? 0.012 : 0.032);
      if (score < best) { best = score; midRest = { start, end }; }
    }
  }
  const rests: Span[] = midRest ? [midRest] : [];
  if (p.shortRest) {
    for (let b = 32; time(b) < outroStart; b += 32) {
      const rest = { start: time(b - p.shortRest), end: time(b) };
      if (midRest && overlaps({ start: rest.start - 8 * period, end: rest.end + 8 * period }, midRest)) continue;
      rests.push(rest);
    }
    rests.sort((x, y) => x.start - y.start);
  }
  const weight = (t: number) => blocks.find((b) => t < b.end)?.weight ?? blocks[blocks.length - 1].weight;
  return { sections: blocks.map((b) => b.section), rests, midRest, weight };
}
