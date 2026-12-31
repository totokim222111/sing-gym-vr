import { bodyEnd } from '../game/bodyJudge';
import { clearsGuard, GUARD_CHANGE_SECONDS } from '../game/guardSpacing';
import type { BodyKind, BodyNote, Hand, Note } from '../game/types';
import { at, type Analysis } from './analysis';
import { bodyLead, bodyRecovery } from './body';
import type { GeneratedChart } from './generate';
import { loudnessScale } from './loudness';
import type { Span } from './pacing';
import { timeEpsilon as eps } from './playability';
import { fitsNoteWindow } from './ruleLimits';
import { bodyKinds, levels, presets, rates, resolveRateLimits, resolveTuning, type Settings } from './settings';
import { fitsLegLoad } from './songBodies';
import { lowerBound } from './stemAnalysis';

export const clearsRestMove = (t: number, body: BodyNote) =>
  body.k==='guard'?clearsGuard(t,body):t <= body.t - bodyLead + eps || t >= bodyEnd(body) + bodyRecovery - eps;

export function addRestMoves(notes: Note[], rest: Span, chart: GeneratedChart, a: Analysis, s: Settings,
  recipe: readonly BodyKind[], strikeBudget: number, variation: number) {
  const d = chart.difficulty.id;
  const tune = resolveTuning(s, d);
  const rate = rates(s, d, tune).mpm;
  if (!rate) return strikeBudget;
  const caps = d === 'hard' ? undefined : resolveRateLimits(s, d);
  const period = 60 / chart.bpm;
  const slots = Math.min(5, Math.max(1, Math.round((levels.indexOf(d) + 2) * rate / presets[d].mpm)));
  const beats = Array.from({ length: Math.ceil((rest.end - rest.start) / period) }, (_, i) =>
    Math.ceil((rest.start + bodyLead - chart.offset) / period - eps) + i)
    .map((b) => ({ b, t: chart.offset + b * period }))
    .filter(({ t }) => t <= rest.end - bodyRecovery + eps && loudnessScale(a.loudness, t) > 0);
  if (!beats.length) return strikeBudget;
  const scale = beats.reduce((sum, { t }) => sum + loudnessScale(a.loudness, t), 0) / beats.length;
  const count = Math.max(1, Math.round(slots * scale));
  const bodies = notes.filter((n) => n.k !== 'punch');
  const existing = bodies.filter((n) => n.t >= rest.start - eps && n.t < rest.end - eps).length;
  const nearby = notes.filter((n) => n.t >= rest.start - GUARD_CHANGE_SECONDS - eps &&
    n.t <= rest.end + GUARD_CHANGE_SECONDS + eps);
  const varied = tune.bodyMix.filter(Boolean).length > 1;
  const maxRun = { weave: tune.weaveMax, step: tune.stepMax, squat: Infinity, guard: Infinity };

  for (let slot = 0, added = 0; slot < recipe.length && added < count - existing; slot++) {
    const kind = recipe[slot];
    const i = bodyKinds.indexOf(kind);
    // Stock hard uses guard in recovery only. Explicit mixes still control it.
    const weight = tune.bodyMix[i] || (d === 'hard' && kind === 'guard' && !s.tuning?.hard?.bodyMix ? 12 : 0);
    if (!weight || kind === 'guard' && strikeBudget < 2) continue;
    const anchor = rest.start + (slot + 0.5) * (rest.end - rest.start) / recipe.length;
    const ranked = beats.map(({ b, t }) => {
      const envelope = kind === 'guard' ? a.onsetBands.mid : a.onsetBands.low;
      const pulse = envelope?.length ? Math.min(1, at(envelope, t / a.hopSeconds)) : 0;
      const score = Math.abs(t - anchor) - pulse * 0.22 - (b % 2 === 0 ? 0.1 : 0);
      return { b, t, score };
    }).sort((x, y) => x.score - y.score || x.t - y.t);
    for (const { b, t } of ranked) {
      const index = lowerBound(bodies, t);
      const side: Hand = (bodies.slice(0, index).filter((n) => n.k === kind).length + variation) % 2 ? 'R' : 'L';
      const len = Math.min(4, Math.min(tune.squatBeats[0], Math.max(1, Math.floor(4 / period))) * period);
      const note: BodyNote = kind === 'squat' ? { k: kind, b, t, len } :
        kind === 'weave' ? { k: kind, b, t, dir: side === 'L' ? 'RL' : 'LR' } :
        kind === 'step' ? { k: kind, b, t, side } :
        { k: kind, b, t, count: 2, interval: Math.max(1, Math.ceil(1 / period)) * period };
      const end = bodyEnd(note);
      if (end > rest.end - bodyRecovery + eps || loudnessScale(a.loudness, end) <= 0 ||
          (caps && !fitsNoteWindow(notes, t, caps.notes15s))) continue;
      const before = bodies[index - 1], after = bodies[index];
      if (before && t - bodyEnd(before) < bodyLead + bodyRecovery - eps ||
          after && after.t - end < bodyLead + bodyRecovery - eps ||
          nearby.some((n) => n.k === 'punch' && !clearsRestMove(n.t, note))) continue;
      if (note.k === 'squat' && !fitsLegLoad(bodies.filter((n) => n.k === 'squat'), t, note.len, tune.squatGap)) continue;
      if (kind === 'weave' || kind === 'step') {
        const lateral = (n: BodyNote) => (n.k === 'weave' || n.k === 'step') && Math.abs(n.t - t) < tune.weaveMs / 1000 - eps;
        if (bodies.some(lateral)) continue;
      }
      let run = 1;
      for (let j = index - 1; bodies[j]?.k === kind; j--) run++;
      for (let j = index; bodies[j]?.k === kind; j++) run++;
      if (run > Math.min(varied ? 2 : Infinity, maxRun[kind])) continue;
      bodies.splice(index, 0, note);
      notes.splice(lowerBound(notes, t), 0, note);
      if (note.k === 'guard') strikeBudget -= note.count;
      added++;
      break;
    }
  }
  return strikeBudget;
}
