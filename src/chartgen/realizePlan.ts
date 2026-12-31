import { bodyEnd, inSquatPunchWindow } from '../game/bodyJudge';
import { LEAD_IN_SECONDS } from '../game/chart';
import type { BodyNote, Hand, PunchNote } from '../game/types';
import type { Difficulty } from '../songs/library';
import { chartStats } from '../records/chartStats';
import { type Analysis, round } from './analysis';
import { bodyLead, bodyRecovery } from './body';
import {clearsGuard,GUARD_CHANGE_SECONDS} from '../game/guardSpacing';
import { type GeneratedChart } from './generate';
import { handPhases } from './hands';
import { otherHand, type Motif } from './motifs';
import { powerRecovery, punchGap } from './playability';
import { candidateSettings, idleLimits, presets, punchKinds, rates, resolveTuning, usesRuleDensity, type Settings } from './settings';
import { between, type SongPlan, type PlanBeat, type PunchSource, type LimitNote } from './songPlan';
import { lowerBound } from './stemAnalysis';
import type { StemRun } from './stemPhrases';
import { finishRuleChart } from './ruleLimits';

interface Hit {
  t: number;
  source: PunchSource;
  weight: number;
  beat: PlanBeat;
  run?: StemRun;
  low?: boolean;
}
export interface ArrangementRecord {
  settings: Settings;
  sources: PunchSource[];
  handovers: number[];
  limits: LimitNote[];
}
function takeRunOnset(
  index: number,
  last: number,
  mode: 'all' | 'thin' | 'ends',
  cap: Settings['maxRun'],
  division: number,
) {
  if (mode === 'ends') return index === 0 || index === last;
  if (mode === 'thin') {
    const stride = cap && cap !== 'all' ? 2 * Math.max(1, Math.ceil(last / (2 * (cap - 1)))) : 2;
    return index === last || index % stride === 0;
  }
  if (!cap || cap === 'all' || division === 2 || last < cap) return true;
  const full = Math.min(cap, last - 1);
  return index < full || (index > full && (last - index) % 2 === 0);
}

export function realizePlan(m: SongPlan, a: Analysis, settings: Settings, d: Difficulty, raw = false): GeneratedChart {
  const s = candidateSettings(settings);
  const p = m.arrangement[d],
    { period, features } = m,
    { beats } = p,
    tune = resolveTuning(s, d);
  const limits = p.limits.map((x) => ({ ...x })),
    bodies = p.bodies.map((c) => ({ ...c, note: { ...c.note } }));
  const index = beats.map((b) => ({ t: b.start }));
  const beatAt = (t: number) => beats[lowerBound(index, t + 1e-8) - 1];
  const hitList: Hit[] = [];
  const additional: Hit[] = [];
  function limited(reason: string, b: PlanBeat, count = 1, measured?: LimitNote['measured']) {
    if (!count) return;
    const old = limits.find((x) => x.limit === reason && x.measured === measured && x.range[1] >= b.start - 1e-6 && x.range[0] <= b.end);
    if (old) {
      old.count += count;
      old.range = [Math.min(old.range[0], b.start), Math.max(old.range[1], b.end)];
    } else limits.push({ limit: reason, count, range: [b.start, b.end], ...(measured && { measured }) });
  }
  const recovery = (b: PlanBeat) => p.breathers.some((r) => b.start >= r.start - 1e-7 && b.start < r.end - 1e-7);
  const lowBeats = new Map<BodyNote, Set<number>>();
  if (d !== 'hard')
    for (const cue of bodies) {
      if (!cue.punches || cue.note.k !== 'squat') continue;
      const step = d === 'easy' ? period : period / 2;
      const slots = new Map<number, number>();
      for (const e of between(features.events[cue.punches], cue.note.t, bodyEnd(cue.note))) {
        if (!inSquatPunchWindow(cue.note, e.t)) continue;
        const cell = Math.round((e.t - s.offset) / step),
          target = s.offset + cell * step;
        const previous = slots.get(cell);
        if (previous === undefined || Math.abs(e.t - target) < Math.abs(previous - target)) slots.set(cell, e.t);
      }
      lowBeats.set(cue.note, new Set(slots.values()));
    }
  function open(h: Hit) {
    const { t, beat: b } = h;
    if (
      !b ||
      t >= m.end ||
      t >= a.duration ||
      t < LEAD_IN_SECONDS ||
      b.style === 'rest' ||
      b.style === 'weave-rest' ||
      recovery(b)
    )
      return false;
    for (const c of bodies) {
      if (c.note.t > t + GUARD_CHANGE_SECONDS + 1e-6) break;
      if (c.note.k==='guard'){
        if(!clearsGuard(t,c.note))return false;
        continue;
      }
      if (c.note.t > t + (d === 'hard' ? 0.08 : bodyLead)) continue;
      if (t > bodyEnd(c.note) + (d === 'hard' ? 0.08 : bodyRecovery)) continue;
      if (!inSquatPunchWindow(c.note, t) || !c.punches ||
          (c.punches !== h.source && !h.run &&
            !(h.source === 'grid' && (b.directive.gridFill || d === 'hard' && (c.inheritedTimes || c.pulseFill) && b.active)))) return false;
      const allowed = lowBeats.get(c.note);
      if (allowed && !allowed.has(t) && !h.run && h.source !== 'grid') return false;
      h.low = true;
    }
    return true;
  }
  function spacing(x: Hit, y: Hit) {
    if (x.low && y.low) return d === 'easy' && !(x.run && y.run) ? 0.225 : 1 / 6 - 0.001;
    if (x.run && y.run) return punchGap;
    if (x.beat.directive.density !== undefined && y.beat.directive.density !== undefined)
      return punchGap;
    return d === 'hard' ? 0.15 : Math.max(presets[d].gap, 0.225);
  }
  function insert(h: Hit, minimumGap?: number) {
    if (!open(h)) return false;
    const i = lowerBound(hitList, h.t);
    for (const other of [hitList[i - 1], hitList[i]])
      if (other && Math.abs(h.t - other.t) < (h.low && other.low ? spacing(h, other) : minimumGap ?? spacing(h, other)) - 1e-6) return false;
    if (d === 'hard' && h.source === 'grid' && h.beat.directive.density === undefined) {
      // A pulse fill never turns clustered spare subdivisions into an unmeasured fast run.
      for (let left = Math.max(0, i - 12); left <= i; left++) {
        const first = left === i ? h.t : hitList[left].t;
        const right = left + 12,
          last = right === i ? h.t : hitList[right - 1]?.t;
        if (last !== undefined && last - first < 2 - 1e-6) return false;
      }
    }
    hitList.splice(i, 0, h);
    return true;
  }
  const reserved = new Set<StemRun>();
  for (const run of p.runs) {
    const last = run.events.length - 1;
    const keepWhole = d === 'hard';
    let occupied = false;
    const cap = d === 'hard' ? 'all' : s.maxRun ?? 'all';
    for (const [i, e] of run.events.entries()) {
      const b = beatAt(e.t);
      if (!b || e.t >= m.end || (b.directive.lead && b.directive.lead !== 'auto' && b.directive.lead !== run.stem))
        continue;
      if ((!keepWhole || Object.keys(b.directive).length) &&
          run.stem !== b.lead && b.profiles[b.lead].onsetRate && run.stem !== b.support) continue;
      if ((b.directive.density !== undefined && !b.directive.runs) || b.directive.style === 'accent') continue;
      const mode = keepWhole ? 'all' : b.directive.runs ?? (d === 'easy' ? 'thin' : 'all');
      let begin = 0,
        end = last;
      if (b.directive.runs) {
        // A range cutting into a longer run has its own pickup and landing.
        begin = i;
        end = i;
        while (begin > 0 && beatAt(run.events[begin - 1].t)?.directive.runs === mode) begin--;
        while (end < last && beatAt(run.events[end + 1].t)?.directive.runs === mode) end++;
      }
      const bound = b.directive.runs || (mode === 'thin' && d !== 'easy') ? 'all' : cap;
      const take = takeRunOnset(i - begin, end - begin, mode, bound, run.division);
      occupied = true;
      if (!raw && d !== 'hard' && !Object.keys(b.directive).length && (take || cap === 'all'))
        additional.push({ t: e.t, source: run.stem, beat: b, run, weight: e.strength });
      if (take && hitList[lowerBound(hitList, e.t)]?.t !== e.t &&
          !insert({ t: e.t, source: run.stem, beat: b, run, weight: e.strength })) {
        const reason = recovery(b)
          ? 'measured onset in mandatory breather'
          : b.style === 'rest' || b.style === 'weave-rest'
            ? 'measured onset in requested rest'
            : open({ t: e.t, source: run.stem, beat: b, run, weight: e.strength })
              ? 'measured onset spacing'
              : 'measured onset in body transition';
        limited(reason, b, 1, p.longStreams.some((span) => e.t >= span.start && e.t <= span.end) ? 'long' : 'short');
      }
    }
    if (occupied) reserved.add(run);
  }
  for (const cue of bodies) {
    if (!cue.punches || !cue.inheritedTimes) continue;
    for (const t of cue.inheritedTimes) {
      const b = beatAt(t);
      const at = lowerBound(hitList, t);
      if (b && hitList[at]?.t !== t) insert({ t, source: cue.punches, beat: b, weight: 10 });
    }
  }
  for (const b of beats) {
    const width = b.end - b.start;
    if (b.targetDensity > b.density)
      limited('maximum target density', b, Math.round(width * b.targetDensity) - Math.round(width * b.density));
    if (b.style === 'rest' || b.style === 'weave-rest' || recovery(b)) {
      if (b.directive.density !== undefined && b.directive.style !== 'rest' && b.directive.style !== 'weave-rest')
        limited('punch-free recovery interval', b, Math.round((b.end - b.start) * b.density));
      continue;
    }
    const cue = bodies.find((c) => c.punches && c.note.t < b.end && bodyEnd(c.note) >= b.start);
    const lead = cue?.punches ?? b.lead;
    const candidates: Hit[] = [];
    const addEvents = (source: Exclude<PunchSource, 'grid' | 'unknown'>, support: boolean) => {
      for (const e of between(features.events[source], b.start, b.end)) {
        if (b.directive.style === 'accent' && e.strength < 0.45) continue;
        if (support && ((d === 'easy' && !b.directive.support) || e.strength < (d === 'normal' ? 0.52 : 0.32)))
          continue;
        candidates.push({ t: e.t, source, beat: b, weight: (support ? 3 : 6) + Math.min(1, e.strength) });
      }
    };
    addEvents(lead, false);
    if (b.support !== 'none' && b.support !== lead && !cue) addEvents(b.support, true);
    const hasDirective = Object.keys(b.directive).length > 0;
    if (!raw && d !== 'hard' && !hasDirective && b.active)
      for (const h of candidates)
        if (![...reserved].some((r) => h.t >= r.events[0].t && h.t <= r.events.at(-1)!.t)) additional.push(h);
    if (
      b.directive.lead &&
      b.directive.lead !== 'auto' &&
      !between(features.events[b.directive.lead], b.start, b.end).length
    )
      limited('selected lead has no measured attack', b, Math.round(width * b.density));
    const grid =
      b.directive.gridFill ??
      (b.directive.style === 'stream' || (b.active && (b.directive.density !== undefined || b.style === 'stream' && d !== 'easy')));
    const squatGrid = cue && (b.directive.gridFill || (d === 'hard' && (cue.inheritedTimes || cue.pulseFill) && b.active));
    if (grid && (!cue || squatGrid) || squatGrid)
      for (
        let cell = Math.ceil(((b.start - s.offset) / period) * 8 - 1e-7);
        s.offset + (cell * period) / 8 < b.end - 1e-8;
        cell++
      ) {
        const t = s.offset + (cell * period) / 8;
        candidates.push({ t, source: 'grid', beat: b, weight: cell % 4 === 0 ? 2 : cell % 2 === 0 ? 1 : 0.5 });
      }
    // Quantize the cumulative budget within each bar, avoiding independent beat rounding drift.
    const origin = s.offset + b.bar * m.meter * period;
    const rate = Math.max(0, b.density);
    let wanted = Math.round((b.end - origin) * rate) - Math.round((b.start - origin) * rate);
    if (b.directive.density !== undefined)
      wanted = Math.ceil((b.end - origin) * rate - 1e-8) - Math.ceil((b.start - origin) * rate - 1e-8);
    if (cue && b.directive.density === undefined)
      wanted = Math.ceil(width * (d === 'hard' ? 6 : d === 'normal' ? 2 / period : 1 / period)) + 1;
    if (!hasDirective && !b.active) wanted = Math.max(wanted, 1);
    let count = lowerBound(hitList, b.end) - lowerBound(hitList, b.start);
    for (const h of candidates.sort((x, y) => y.weight - x.weight || x.t - y.t)) {
      if (count >= wanted) break;
      if (
        !cue &&
        (b.directive.runs || (b.directive.density === undefined && b.directive.style !== 'accent')) &&
        [...reserved].some((r) => h.t >= r.events[0].t - 1e-7 && h.t <= r.events.at(-1)!.t + 1e-7)
      )
        continue;
      if (insert(h)) count++;
    }
    if (b.directive.density !== undefined && count < wanted) {
      const why =
        candidates.length < wanted
          ? 'insufficient source attacks or grid subdivisions'
          : cue
            ? 'squat entry, exit or low-punch recovery'
            : 'punch spacing or hand recovery';
      limited(why, b, wanted - count);
    }
  }

  // Reserve a phrase's measured runs first. Charge them to the same budget as
  // the ordinary punches, with body preparation and recovery taken out of work time.
  let phraseDebt = 0;
  const runRate = p.runs.reduce((total, r) => total + r.events.length, 0) / a.duration;
  const normalizedRunLoad = d === 'easy' ? 0 : Math.min(1, runRate / (presets.normal.hpm / 120));
  const stock = usesRuleDensity(s, d);
  if (d !== 'hard')
    for (let first = 0; first < m.bars.length; first += 4) {
      const start = Math.max(LEAD_IN_SECONDS, m.bars[first].start);
      const stop = Math.min(m.end, m.bars[Math.min(first + 3, m.bars.length - 1)].end);
      const phrase = beats.filter((b) => b.start < stop && b.end > start);
      if (stop <= start || phrase.some((b) => Object.keys(b.directive).length))
        continue;
      const slice = hitList.slice(lowerBound(hitList, start), lowerBound(hitList, stop));
      const occupied = bodies.reduce(
        (n, c) =>
          n + Math.max(0, Math.min(stop, bodyEnd(c.note) + bodyRecovery) - Math.max(start, c.note.t - bodyLead)),
        0,
      );
      const rate = rates(s, d, tune).hpm / 60;
      // Leave a preparation beat on either side of each body cue. During that beat
      // the hands are returning to the punching stance.
      const transitions = bodies.filter((c) => c.note.t >= start && c.note.t < stop).length;
      const guards = bodies.reduce(
        (sum, c) => sum + (c.note.k === 'guard' && c.note.t >= start && c.note.t < stop ? c.note.count : 0),
        0,
      );
      const inSquat = slice.filter((h) => h.low).length;
      const transitionTime = slice.some((h) => h.run) ? transitions * 2 * period : 0;
      const audible = phrase.reduce((n, b) => n + (b.active ? b.end - b.start : 0), 0);
      const budget = stock ? Math.round(audible * rate) : inSquat +
        Math.max(0, Math.floor((stop - start - normalizedRunLoad * (occupied + transitionTime)) * rate) - guards);
      const optional = slice.filter((h) => !h.run && !h.low).sort((x, y) => x.weight - y.weight);
      const repayment = Math.min(phraseDebt, Math.ceil(budget * 0.3));
      const removals = optional.slice(0, Math.max(0, slice.length - budget + repayment));
      for (const h of removals) hitList.splice(lowerBound(hitList, h.t), 1);
      let count = slice.length - removals.length;
      if (stock && d === 'normal' && count < budget - repayment) {
        const slots: Hit[] = [];
        for (const b of phrase.filter((b) => b.active && b.style === 'stream')) {
          for (let cell = Math.ceil((b.start - s.offset) / period * 8 - 1e-7); ; cell++) {
            const t = s.offset + cell * period / 8;
            if (t >= b.end - 1e-8) break;
            if (t < start || t >= stop || [...reserved].some((r) => t >= r.events[0].t && t <= r.events.at(-1)!.t)) continue;
            slots.push({ t, beat: b, source: 'grid', weight: cell % 8 === 0 ? 3 : cell % 4 === 0 ? 2 : cell % 2 === 0 ? 1 : 0 });
          }
        }
        for (const h of slots.sort((x, y) => y.weight - x.weight || x.t - y.t)) {
          if (count >= budget - repayment) break;
          if (insert(h)) count++;
        }
      }
      phraseDebt = Math.max(0, phraseDebt + count - budget);
    }

  if (d === 'hard')
    for (const w of p.work) {
      const workBeats = beats.filter((b) => b.start >= w.start - 1e-7 && b.start < w.end - 1e-7);
      if (!workBeats.length || workBeats.some((b) => Object.keys(b.directive).length)) continue;
      const pool = hitList.slice(lowerBound(hitList, w.start - 1e-7), lowerBound(hitList, w.end - 1e-7));
      const width = w.end - w.start,
        ceiling = Math.floor(6 * width + 1e-7);
      // Measured runs own their notes. Spend fewer grid and accompaniment slots in a run-heavy block.
      const expendable = pool.filter((h) => !h.run && !h.low).sort((x, y) => x.weight - y.weight);
      for (const h of expendable.slice(0, Math.max(0, pool.length - ceiling)))
        hitList.splice(lowerBound(hitList, h.t), 1);
      // On the edge of a breakdown make full use of the remaining audible beats.
      const sparse = beats.some((b) => Math.abs(b.start - w.start) < 36 && !b.active);
      const target = Math.floor((sparse ? 6 : Math.max(4.3, Math.min(6, workBeats[0].density))) * width);
      let missing = target - (lowerBound(hitList, w.end - 1e-7) - lowerBound(hitList, w.start - 1e-7));
      for (const division of [2, 4, 8]) {
        if (missing <= 0) break;
        for (const b of workBeats) {
          if (missing <= 0 || !b.active || (b.style !== 'stream' && b.style !== 'squat-run')) continue;
          for (let cell = Math.ceil(((b.start - s.offset) / period) * division - 1e-7); missing > 0; cell++) {
            const t = s.offset + (cell * period) / division;
            if (t >= b.end - 1e-7) break;
            if ([...reserved].some((r) => t >= r.events[0].t && t <= r.events.at(-1)!.t)) continue;
            if (insert({ t, source: 'grid', weight: 0, beat: b })) missing--;
          }
        }
      }
      // Spend a few spare slots between measured attacks when a squat or a
      // recovery transition has left the block below the lower density target.
      let floor = Math.ceil(4 * width - 1e-7) -
        (lowerBound(hitList, w.end - 1e-7) - lowerBound(hitList, w.start - 1e-7));
      for (const b of workBeats) {
        if (floor <= 0) break;
        if (!b.active || (b.style !== 'stream' && b.style !== 'squat-run')) continue;
        for (let cell = Math.ceil(((b.start - s.offset) / period) * 8 - 1e-7); floor > 0; cell++) {
          const t = s.offset + cell * period / 8;
          if (t >= b.end - 1e-7) break;
          if (insert({ t, source: 'grid', weight: 0, beat: b }, punchGap)) floor--;
        }
      }
    }

  if (d === 'hard' && !beats.some((b) => Object.keys(b.directive).length) && a.duration >= 60) {
    // A breakdown may span two adjacent work cycles. Recover the minute's budget
    // on audible beats while keeping the silent passage and every breather intact.
    const candidates: Hit[] = [];
    for (const b of beats)
      if (b.active && (b.style === 'stream' || b.style === 'squat-run') && !recovery(b)) {
        for (const source of [b.lead, b.support])
          if (source !== 'none')
            for (const e of between(features.events[source], b.start, b.end))
              candidates.push({ t: e.t, source, weight: 2 + Math.min(1, e.strength), beat: b });
        for (
          let j = Math.ceil(((b.start - s.offset) / period) * 8 - 1e-7);
          s.offset + (j * period) / 8 < b.end - 1e-7;
          j++
        )
          candidates.push({
            t: s.offset + (j * period) / 8,
            source: 'grid',
            weight: j % 4 === 0 ? 1.5 : j % 2 === 0 ? 1 : 0.5,
            beat: b,
          });
      }
    const slots = candidates
      .filter((h) => open(h) && ![...reserved].some((r) => h.t >= r.events[0].t && h.t <= r.events.at(-1)!.t))
      .sort((x, y) => x.t - y.t);
    // An added punch only increases a window count. Inspect the start and end
    // of the song and each possible fall just after an original punch.
    const starts = [0, ...hitList.map((h) => h.t + 1e-7), a.duration - 60].sort((x, y) => x - y);
    for (const start of starts) {
      if (start < 0 || start + 60 > a.duration + 1e-7) continue;
      let missing = 192 - (lowerBound(hitList, start + 60) - lowerBound(hitList, start));
      if (missing <= 0) continue;
      const pool = slots.slice(lowerBound(slots, start), lowerBound(slots, start + 60));
      const distance = (h: Hit) => {
        const i = lowerBound(hitList, h.t);
        return Math.min(h.t - (hitList[i - 1]?.t ?? -Infinity), (hitList[i]?.t ?? Infinity) - h.t);
      };
      pool.sort((x, y) => Math.min(0.32, distance(y)) - Math.min(0.32, distance(x)) || y.weight - x.weight);
      for (const h of pool) {
        const w = p.work.find((w) => h.t >= w.start - 1e-8 && h.t < w.end - 1e-8);
        if (
          w &&
          lowerBound(hitList, w.end - 1e-8) - lowerBound(hitList, w.start - 1e-8) >=
            Math.floor(6 * (w.end - w.start))
        )
          continue;
        if (insert(h, punchGap) && --missing === 0) break;
      }
    }
  }

  // Close uncovered gaps on the beat grid, counting the whole moving interval of a body cue.
  const maxIdle = idleLimits[d].target;
  const occupied = [
    ...hitList.map((h) => ({ t: h.t, end: h.t })),
    ...bodies.map((c) => ({ t: c.note.t, end: bodyEnd(c.note) })),
    { t: m.end, end: m.end },
  ].sort((x, y) => x.t - y.t);
  const silence = (b: PlanBeat) => b.style === 'rest' ? 'rest' : b.directive.body?.perMinute === 0 ? 'still' : undefined;
  const longSilences = new Set<PlanBeat>();
  for (let i = 0; i < beats.length; ) {
    const kind = silence(beats[i]);
    let stop = i + 1;
    while (stop < beats.length && silence(beats[stop]) === kind) stop++;
    if (kind && beats[stop - 1].end - beats[i].start > 4)
      for (const b of beats.slice(i, stop)) longSilences.add(b);
    i = stop;
  }
  let cursor = LEAD_IN_SECONDS;
  for (const n of occupied) {
    while (n.t - cursor > maxIdle + 1e-7) {
      const subdivision = period / Math.ceil((period / maxIdle) * 2);
      const snapped = s.offset + Math.floor((cursor + maxIdle - s.offset) / subdivision + 1e-8) * subdivision;
      const t = [snapped, Math.min(cursor + maxIdle, n.t - 0.48), cursor + 0.49].find((t) =>
        t > cursor + 0.01 && t < n.t - 1e-6 &&
        !bodies.some((c) => t < bodyEnd(c.note) + 0.48 && t > c.note.t - 0.48));
      if (t === undefined) break;
      const b = beatAt(t);
      const silentRest = b && silence(b);
      if (!b || b.directive.style === 'weave-rest' || silentRest && !longSilences.has(b)) {
        cursor = Math.max(cursor + 0.01, b?.end ?? n.t);
        continue;
      }
      // Keep the next measured attack playable; a step has no occupied tail.
      const prior = bodies.filter((c) => c.note.t < t).sort((x, y) => y.note.t - x.note.t);
      const following = bodies.filter((c) => c.note.t > t).sort((x, y) => x.note.t - y.note.t);
      const triple = (kind: 'weave' | 'step') =>
        (prior[0]?.note.k === kind && (prior[1]?.note.k === kind || following[0]?.note.k === kind)) ||
        (following[0]?.note.k === kind && following[1]?.note.k === kind);
      const weave = t + 0.25 + bodyRecovery < n.t && !triple('weave') &&
        !bodies.some((c) => t + 0.25 > c.note.t - 0.48 && t < bodyEnd(c.note) + 0.48);
      if (!weave && triple('step')) {
        cursor = Math.max(cursor + 0.01, Math.min(t, n.t));
        continue;
      }
      const note: BodyNote = weave
        ? { k: 'weave', dir: 'LR', t, b: (t - s.offset) / period }
        : { k: 'step', side: 'L', t, b: (t - s.offset) / period };
      if (t + 0.25 > m.end || bodies.some((c) => t < bodyEnd(c.note) + 0.48 && bodyEnd(note) > c.note.t - 0.48))
        break;
      bodies.push({ note });
      if (silentRest || b.directive.body?.kinds && !b.directive.body.kinds[note.k])
        limited('idle coverage and requested body mix', b);
      cursor = bodyEnd(note);
    }
    cursor = Math.max(cursor, n.end);
  }
  if (p.bodyCountTarget !== undefined && bodies.length < p.bodyCountTarget) {
    // Fit a step and weave within a rest when standing punches leave no room for another cue.
    for (const rest of p.breathers) {
      if (bodies.length >= p.bodyCountTarget) break;
      const inside = bodies.filter(({ note }) => note.t >= rest.start && bodyEnd(note) <= rest.end + 1e-7);
      if (inside.length > 1 || inside.some(({ note }) => note.k !== 'step' && note.k !== 'weave')) continue;
      const outside = bodies.filter((cue) => !inside.includes(cue)).map(({ note }) => note).sort((a, b) => a.t - b.t);
      const first = lowerBound(outside, rest.start);
      const start = Math.max(rest.start + 0.08, first ? bodyEnd(outside[first - 1]) + 0.48 : rest.start);
      const stop = Math.min(rest.end - 0.08, (outside[first]?.t ?? Infinity) - 0.48);
      if (stop - start < 0.73 - 1e-7) continue;
      for (const weaveFirst of [true, false]) {
        const time = weaveFirst ? start : stop - 0.25;
        const stepTime = weaveFirst ? stop : start;
        const weave: BodyNote = { k: 'weave', t: time, b: (time - s.offset) / period, dir: 'LR' };
        const step: BodyNote = { k: 'step', t: stepTime, b: (stepTime - s.offset) / period, side: 'L' };
        const pair = weaveFirst ? [weave, step] : [step, weave];
        const nearby = [...outside.slice(Math.max(0, first - 2), first), ...pair, ...outside.slice(first, first + 2)];
        if (nearby.some((n, i) => i >= 2 && n.k === nearby[i - 1].k && n.k === nearby[i - 2].k)) continue;
        if (inside.length) bodies.splice(bodies.indexOf(inside[0]), 1);
        bodies.push(...pair.map((note) => ({ note, recovery: true })));
        break;
      }
    }
  }
  bodies.sort((x, y) => x.note.t - y.note.t);
  let weaves = 0,
    steps = 0;
  for (const { note } of bodies) {
    if (note.k === 'weave') note.dir = weaves++ % 2 ? 'RL' : 'LR';
    if (note.k === 'step') note.side = steps++ % 2 ? 'R' : 'L';
  }
  // Align measured attack windows in repeated bars with the same arrangement role.
  // A run keeps its original onsets; a grid beat is already exact.
  const families = new Map<string, Hit[][]>();
  const keys = new Map<Hit, number>();
  let serial = 0;
  for (const [barIndex, bar] of m.bars.entries()) {
    const group = hitList.slice(lowerBound(hitList, bar.start - 1e-8), lowerBound(hitList, bar.end - 1e-8));
    if (!group.length) continue;
    const key =
      bar.first +
      '|' +
      group
        .map((h) =>
          [
            h.source,
            Math.round(((h.t - bar.start) * 16) / period),
            h.beat.style,
            h.beat.lead,
            !!h.low,
            !!h.run,
            JSON.stringify(h.beat.directive),
          ].join('/'),
        )
        .join(',');
    const family = families.get(key) ?? [];
    family.push(group);
    families.set(key, family);
  }
  for (const family of families.values())
    for (let i = 0; i < family[0].length; i++) {
      const copies = family.map((group) => group[i]);
      copies.forEach((h) => keys.set(h, serial));
      serial++;
      if (copies.length < 2 || copies.some((h) => h.run || h.low || h.source === 'grid' || h.source === 'unknown'))
        continue;
      const windows = copies.map((h) => {
        const list = features.events[h.source as keyof typeof features.events],
          event = list[lowerBound(list, h.t)];
        const start = m.bars[h.beat.bar].start;
        return event?.t === h.t && event.attack
          ? [event.attack[0] - start, event.attack[1] - start]
          : [h.t - start, h.t - start];
      });
      const relative = Math.max(...windows.map((w) => w[0]));
      if (windows.some((w) => relative > w[1] + 1e-7)) continue;
      const valid = copies.every((h) => {
        const t = m.bars[h.beat.bar].start + relative,
          index = lowerBound(hitList, h.t);
        return (
          t >= h.beat.start &&
          t < h.beat.end &&
          open({ ...h, t }) &&
          [hitList[index - 1], hitList[index + 1]].every((n) => !n || Math.abs(n.t - t) >= spacing(n, h) + 0.002)
        );
      });
      if (valid && (raw || d === 'hard'))
        copies.forEach((h) => {
          h.t = m.bars[h.beat.bar].start + relative;
        });
    }
  const phases = handPhases(
    hitList.map((h) => ({ t: h.t, key: keys.get(h) ?? serial++ })),
    Math.max(0.45, presets[d].powerGap),
    tune.sameHandMax === 1,
  );
  const notes: PunchNote[] = [];

  for (const [i, h] of hitList.entries()) {
    const b = h.beat,
      prev = notes.at(-1);
    const local = (h.t - s.offset) / period - b.bar * m.meter;
    const hand: Hand =
      tune.sameHandMax === 1
        ? i % 2
          ? 'R'
          : 'L'
        : phases
          ? phases[i] === phases[0]
            ? 'L'
            : 'R'
          : prev
            ? otherHand(prev.hand)
            : 'L';
    const weights = b.directive.moves ? punchKinds.map((k) => b.directive.moves![k] ?? 0) : tune.punchMix;
    const phase = ((Math.round(local * 16) * 37 + (s.seed ?? 0) * 17 + Math.round(h.weight * 5)) % 101) / 101;
    let pick = (phase < 0 ? phase + 1 : phase) * weights.reduce((n, v) => n + v, 0);
    let kind = punchKinds.find((_, j) => (pick -= weights[j]) < 0) ?? 'straight';
    if (h.run && !b.directive.moves) kind = 'straight';
    const next = hitList[i + 2];
    const recoveryTime = d === 'hard' || b.directive.moves ? powerRecovery : presets[d].powerGap;
    if (
      kind !== 'straight' &&
      ((h.low && kind !== 'hook') ||
        (next && next.t - h.t < recoveryTime - 1e-6) ||
        (hitList[i + 1] &&
          hitList[i + 1].beat.bar !== b.bar &&
          hitList[i + 1].t - h.t < recoveryTime &&
          d !== 'hard'))
    ) {
      if (b.directive.moves) limited('power stroke recovery or squat direction', b);
      kind = 'straight';
    }
    const dir = kind === 'straight' ? 'F' : kind === 'hook' ? otherHand(hand) : kind === 'upper' ? 'U' : 'D';
    const localIndex = i - lowerBound(hitList, m.bars[b.bar].start - 1e-8);
    const lanePhase = Math.floor(localIndex / 2) % 3;
    const row = h.low
      ? 'low'
      : h.run && d !== 'hard'
        ? 'mid'
        : dir === 'U'
          ? 'high'
          : dir === 'D'
            ? 'low'
            : d === 'hard'
              ? (['low', 'mid', 'high'] as const)[lanePhase]
              : 'mid';
    // Keep a straight before a short pause inside, leaving the outer lane
    // clear for the next attack. Easy's thinned runs use the wider lanes.
    const untilNext = (hitList[i + 1]?.t ?? Infinity) - h.t;
    const closePickup = h.run && h.t - (prev?.t ?? -Infinity) <= 0.12 && untilNext > 0.19 && untilNext < 0.29;
    const returnPickup = h.run && h.t - (prev?.t ?? -Infinity) > 0.55 && untilNext <= 0.115 &&
      bodies.some(({ note }) => h.t >= bodyEnd(note) + 0.08 && h.t - bodyEnd(note) < 0.7);
    const insideLane = h.low || (h.run && d === 'normal') ||
      (d === 'hard' && dir === 'F' && (closePickup || returnPickup));
    const n: PunchNote = {
      k: 'punch',
      hand,
      dir,
      t: h.t,
      b: (h.t - s.offset) / period,
      row,
      col: insideLane ? 0 : hand === 'L' ? -1 : 1,
    };
    notes.push(n);
  }
  const motifs: Motif[] = [];
  for (const run of reserved.keys()) {
    const hits = hitList.filter((h) => h.run === run && !h.low);
    if (hits.length >= 2)
      motifs.push({
        kind: 'jab',
        start: hits[0].t,
        end: hits.at(-1)!.t + 0.001,
        hits: hits.map((h) => h.t),
        eventTimes: hits.map((h) => h.t),
        division: run.division,
        group: hits[0].beat.bar,
        bands: [0, 1, 1],
      });
  }
  const chart: GeneratedChart = {
    format: 2,
    songId: s.id,
    title: s.title,
    audio: s.audio,
    bpm: s.bpm,
    offset: s.offset,
    duration: a.duration,
    difficulty: { id: d, focus: 'full', avgHPM: 0, peakHPM: 0 },
    sections: a.sections,
    cues: [],
    motifs,
    omissions: [],
    editGrid: m.rhythm,
    editRests: p.breathers,
    editWork: p.work,
    notes: [...notes, ...bodies.map((c) => c.note)].sort((x, y) => x.t - y.t),
    arrangement: {
      settings: { maxRun: 'all', ...s },
      sources: hitList.map((h) => h.source),
      handovers: p.handovers,
      limits,
    },
  };
  const stats = chartStats(chart);
  chart.difficulty.avgHPM = round(stats.avgHPM, 2);
  chart.difficulty.peakHPM = stats.peakHPM;
  if (raw) return chart;
  const sections = a.sections;
  const options = [...hitList.map((h, i) => ({ h, note: notes[i] }))];
  for (const h of additional) {
    if (!open(h)) continue;
    const i = lowerBound(hitList, h.t);
    if (hitList[i]?.t === h.t) continue;
    options.push({ h, note: { k: 'punch', t: h.t, b: (h.t - s.offset) / period, hand: 'L', dir: 'F',
      row: h.low ? 'low' : 'mid', col: h.low ? 0 : -1 } });
  }
  return finishRuleChart(chart, a, settings, options.map(({ h, note }) => {
    const section = sections[lowerBound(sections, h.t + 1e-8) - 1];
    const beatDistance = Math.abs(note.b - Math.round(note.b));
    const event = h.source !== 'grid' && h.source !== 'unknown'
      ? features.events[h.source][lowerBound(features.events[h.source], h.t - 1e-8)] : undefined;
    const strength = h.run ? h.weight : event && Math.abs(event.t - h.t) < 0.04 ? event.strength : 0;
    return {
      note, source: h.source, run: h.run,
      strength: Math.min(2, strength) * 3 + (h.source === 'grid' ? 0 : 2) + 0.7 * (1 - 2 * beatDistance),
      intensity: section?.type === 'high' ? 1 : section?.energy ?? 0.5,
      fixedShape: !!h.beat.directive.moves || !!settings.tuning?.[d]?.punchMix,
    };
  }), false, beats.some((b) => b.directive.density !== undefined));
}
