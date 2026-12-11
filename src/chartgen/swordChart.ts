import { relativeDb } from './loudness';
import { bodyEnd } from '../game/bodyJudge';
import type { CutDirection, Hand, SlashNote, SwordChart } from '../game/types';
import type { Difficulty } from '../songs/library';
import { chartStats } from '../records/chartStats';
import { at, type Analysis } from './analysis';
import { musicalChartEnd, type GeneratedChart } from './generate';
import { fitsNoteWindow } from './ruleLimits';
import { levels, minLadderRatio, resolveSwordLimits, seededRandom, type Settings, type SwordLimits } from './settings';
import { lowerBound } from './stemAnalysis';
import { planSong, type SongPlan } from './songPlan';
import {
  armWindow,
  chooseCut,
  compass,
  handRest,
  opposite,
  reversalAngle,
  turnAngle,
  type Counts,
  type Family,
} from './swordMotion';
import { inSpan, phraseScore, selectSlots, swordBodies, swordTiming, type SwordPhrase } from './swordScore';
import { intenseSpans, scheduleMusicalRests, type MusicalRest } from './musicalRests';
import { resolveRestLimits } from './settings';

export type GeneratedSword = SwordChart & { phrases: SwordPhrase[]; musicalRests: MusicalRest[] };
export type SwordSet = Record<Difficulty, GeneratedSword>;
const pairs: [CutDirection, CutDirection][] = [
  ['D', 'D'],
  ['U', 'U'],
  ['DR', 'DL'],
  ['UL', 'UR'],
  ['L', 'R'],
  ['R', 'L'],
  ['D', 'U'],
  ['U', 'D'],
  ['DL', 'DR'],
  ['UR', 'UL'],
];
/** The sword spacing rule: the per-level minimum gap between strike times
 * (both hands) and, where a level caps fast runs, the breather that follows a
 * burst. The generator and the BeatSaver importer share this one rule. */
export function swordPacer(limits: SwordLimits) {
  const fast = limits.gap * 1.25;
  let burstStart = -Infinity,
    previous = -Infinity;
  return {
    allows(t: number) {
      const delta = t - previous;
      return !(
        delta < limits.gap - 1e-6 ||
        (limits.burst &&
          previous - burstStart >= limits.burst - fast - 1e-6 &&
          (delta <= fast + 1e-6 ? t - burstStart > limits.burst + 1e-6 : delta < limits.breather - 1e-6))
      );
    },
    /** A new strike time was placed. */
    accept(t: number) {
      if (t - previous > fast + 1e-6) burstStart = t;
      previous = t;
    },
  };
}
function realize(
  a: Analysis,
  s: Settings,
  c: GeneratedChart,
  plan: SongPlan,
  timing: ReturnType<typeof swordTiming>,
  foundation: readonly SlashNote[],
  minimumBodies: number,
  maxCuts = Infinity,
): GeneratedSword {
  const d = c.difficulty.id,
    limits = resolveSwordLimits(s, d),
    end = musicalChartEnd(c, a);
  const random = seededRandom(s.id, d, s.seed),
    period = plan.period;
  const bodies = swordBodies(c, a, s, end, minimumBodies);
  const phrases = phraseScore(c, a, s, end, random);
  const { chosen, occupied } = selectSlots(
    a,
    s,
    c,
    plan,
    end,
    bodies,
    limits,
    random,
    Math.max(1, Math.floor(maxCuts * (1 - limits.doubles / 2))),
    timing,
    foundation,
  );
  const dirs: CutDirection[] =
    limits.patterns === 'cardinal' ? ['U', 'D', 'L', 'R', 'any'] : [...compass, 'any'];
  const cuts: SlashNote[] = [],
    last: Partial<Record<Hand, SlashNote>> = {};
  const counts: Counts = { row: [0, 0, 0], col: [0, 0, 0, 0, 0], dir: {}, total: 0 };
  let doubles = 0,
    doubleAngle = '',
    next: Hand = random() < 0.5 ? 'L' : 'R';
  const pace = swordPacer(limits);
  let phraseIndex = 0,
    ordinal = 0;
  const usedFamilies: { t: number; family: Family }[] = [];
  const handCuts: Record<Hand, number> = { L: 0, R: 0 };
  function record(n: SlashNote) {
    cuts.push(n);
    handCuts[n.hand]++;
    last[n.hand] = n;
    counts.total++;
    counts.row[n.row]++;
    counts.col[n.col + 2]++;
    counts.dir[n.dir] = (counts.dir[n.dir] ?? 0) + 1;
  }
  for (const [i, hit] of chosen.entries()) {
    const t = hit.t;
    while (phraseIndex < phrases.length && phrases[phraseIndex].end <= t) {
      phraseIndex++;
      ordinal = 0;
    }
    const p = phrases[phraseIndex],
      work = !!p && inSpan(t, p);
    const family = work
      ? hit.roll && (d === 'hard' || (phraseIndex % 3 === 0 && p.family === 'stream'))
        ? 'rolls'
        : p.family
      : 'oneHand';
    const mirror = p?.mirror ?? false;
    if (!pace.allows(t)) continue;
    const active = bodies.filter((b) => b.t <= t + 0.48 && bodyEnd(b) >= t - 0.48);
    const energy = a.loudness ? (relativeDb(a.loudness, t) + 8) / 8 : at(a.energy, t / a.hopSeconds);
    const beat = (t - s.offset) / period;
    const share = (doubles * 2) / Math.max(1, cuts.length);
    const requestDouble =
      work &&
      doubles + chosen.length < maxCuts &&
      family !== 'oneHand' &&
      family !== 'rolls' &&
      !(d === 'hard' && chosen[i + 1]?.roll && chosen[i + 1].t - t < limits.sameHandGap) &&
      limits.doubles > 0 &&
      (family === 'doubles' ? share < limits.doubles + 0.035 : share < limits.doubles - 0.012) &&
      (!limits.notes15s || fitsNoteWindow(occupied, t, limits.notes15s));
    // R1: take the next double shape in the cycle that swings both hands back (or that hand has rested).
    const reverses = (q: [CutDirection, CutDirection]) => (['L', 'R'] as const).every((h, k) => {
      const prior = last[h];
      if (!prior || prior.dir === 'any' || t - prior.t >= handRest - 1e-6) return true;
      const angle = turnAngle(prior.dir, q[k]);
      return angle !== undefined && angle >= reversalAngle - 1e-6;
    });
    const cycle = pairs.map((_, k) => pairs[(doubles + k) % pairs.length]);
    const pair = cycle.find((q) => dirs.includes(q[0]) && dirs.includes(q[1]) && q.join('/') !== doubleAngle && reverses(q)) ??
      pairs[doubles % pairs.length];
    function single(hand: Hand, dual: boolean, partner?: SlashNote) {
      const prior = last[hand],
        sign = hand === 'L' ? -1 : 1;
      const phase = ordinal + (mirror ? 1 : 0);
      let lane = sign * (phase % 4 < (energy > 0.7 ? 3 : 1) ? 2 : 1),
        height = hit.high;
      let dir: CutDirection = prior?.dir === 'D' ? 'U' : 'D';
      // Each hand turns its windmill 135° per cut: every direction in turn, always swinging back.
      if (family === 'windmill') dir = compass[(3 * handCuts[hand] + (mirror ? 4 : 0) + (hand === 'R' ? 2 : 0)) % 8];
      if (family === 'sweeps') {
        dir = prior?.dir === 'L' ? 'R' : 'L';
        lane = sign * (Math.floor(phase / 2) % 3);
        height = Math.floor(phase / 6) % 3;
      }
      if (family === 'crossovers') lane = phase % 6 === 0 ? -sign : sign;
      if (family === 'jumps') lane = 2 * sign;
      if (family === 'rolls') {
        dir = phase % 4 === 0 ? 'any' : dir;
        lane = sign;
        height = 1;
      }
      if (family === 'arcs') dir = height === 2 ? 'D' : height === 0 ? 'U' : sign === 1 ? 'L' : 'R';
      if (dual) {
        dir = pair[hand === 'L' ? 0 : 1];
        lane = sign * (1 + (doubles % 2));
      } else if (prior && prior.dir !== 'any' && t - prior.t < handRest - 1e-6) {
        // R1: swing back. A pattern's direction that would not reverse the hand's last cut gives way.
        const angle = turnAngle(prior.dir, dir);
        if (angle !== undefined && angle < reversalAngle - 1e-6) dir = compass[(compass.indexOf(prior.dir) + 4) % 8];
      }
      if (!dirs.includes(dir)) dir = sign === 1 ? 'R' : 'L';
      if (dir === 'U') height = Math.min(1, height);
      if (dir === 'D') height = Math.max(1, height);
      const forbid =
        partner && partner.dir === doubleAngle.split('/')[0]
          ? (doubleAngle.split('/')[1] as CutDirection)
          : undefined;
      return chooseCut(
        { t, b: beat, hand },
        prior,
        limits,
        counts,
        dirs,
        dir,
        lane,
        height,
        active,
        partner,
        forbid,
        cuts.slice(lowerBound(cuts, t - armWindow + 1e-9)),
        d === 'hard' && family === 'crossovers',
      );
    }
    let notes: SlashNote[] = [];
    if (requestDouble) {
      const l = single('L', true),
        r = l && single('R', true, l);
      if (l && r) {
        notes = [l, r];
        doubles++;
        doubleAngle = l.dir + '/' + r.dir;
        occupied.splice(lowerBound(occupied, t), 0, { t });
      }
    }
    if (!notes.length) {
      const hand: Hand = family === 'oneHand' ? (mirror ? 'R' : 'L') : next;
      const n = single(hand, false) ?? (family === 'oneHand' ? undefined : single(opposite(hand), false));
      if (!n) continue;
      notes = [n];
      next = opposite(n.hand);
    }
    pace.accept(t);
    notes.forEach(record);
    if (work) usedFamilies.push({ t, family: notes.length === 2 ? 'doubles' : family });
    ordinal++;
  }
  // Store the actual roll boundaries so the report and editor describe audible changes.
  const realized: SwordPhrase[] = [];
  for (const p of phrases) {
    const rows = usedFamilies.slice(lowerBound(usedFamilies, p.start), lowerBound(usedFamilies, p.end));
    if (!rows.length) continue;
    let start = p.start,
      family = rows[0].family === 'rolls' ? 'rolls' : p.family;
    for (const row of rows) {
      const f = row.family === 'rolls' ? 'rolls' : p.family;
      if (f !== family) {
        realized.push({ ...p, start, end: row.t, family });
        start = row.t;
        family = f;
      }
    }
    realized.push({ ...p, start, family });
  }
  const chart: GeneratedSword = {
    format: 2,
    mode: 'sword',
    songId: s.id,
    title: s.title,
    audio: s.audio,
    duration: c.duration,
    bpm: s.bpm,
    offset: s.offset,
    difficulty: { ...c.difficulty, focus: '듀얼 소드' },
    notes: [...bodies, ...cuts].sort((x, y) => x.t - y.t),
    phrases: realized,
    musicalRests: c.musicalRests ?? [],
  };
  const stats = chartStats(chart);
  chart.difficulty.avgHPM = Number(stats.avgHPM.toFixed(2));
  chart.difficulty.peakHPM = stats.peakHPM;
  return chart;
}
export function generateSwordSet(
  a: Analysis,
  s: Settings,
  boxing: Record<Difficulty, GeneratedChart>,
): SwordSet {
  const plan = planSong(a, s),
    timing = swordTiming(a),
    charts = {} as SwordSet;
  function levelChart(d: Difficulty, bodyMinimum: number, maxCuts = Infinity) {
    let c = boxing[d];
    const end = musicalChartEnd(c, a);
    const lower = d === 'hard' ? charts.normal : d === 'normal' ? charts.easy : undefined;
    const foundation = lower?.notes.filter((n): n is SlashNote => n.k === 'slash') ?? [];
    let sword = realize(a, s, c, plan, timing, foundation, bodyMinimum, maxCuts);
    // Re-evaluate effort after adding doubles and measured rolls. Reuse the boxing
    // rest planner on strike times when this realization creates a longer work span.
    const rest = resolveRestLimits(s, d);
    for (let pass = 0; ; pass++) {
      const probe: GeneratedChart = {
        ...c,
        notes: sword.notes.map((n) =>
          n.k === 'slash' ? { k: 'punch', t: n.t, b: n.b, dir: 'F', row: 'mid', hand: n.hand, col: 0 } : n,
        ),
      };
      const spans = intenseSpans(probe.notes, d, end);
      const forced = spans.find((p) => p.end - p.start > rest.maxSeconds + 1e-6);
      if (!forced && (pass || !spans.some((p) => p.end - p.start > rest.targetSeconds + 10))) break;
      const scheduled = scheduleMusicalRests(probe, a, s, end);
      const added = (scheduled.musicalRests ?? []).filter(
        (p) => !(c.musicalRests ?? []).some((q) => q.start < p.end && p.start < q.end),
      );
      if (!added.length && forced) {
        const bar = plan.period * plan.meter;
        const start = s.offset + Math.ceil((forced.start + rest.targetSeconds - s.offset) / bar) * bar;
        const from = Math.min(start, forced.end - rest.minSeconds);
        added.push({
          start: from,
          end: Math.min(end, from + bar * Math.ceil(rest.minSeconds / bar)),
          kind: 'phrase',
        });
      }
      if (!added.length) break;
      const rests = [...(c.musicalRests ?? []), ...added].sort((x, y) => x.start - y.start);
      const notes = [
        ...c.notes.filter((n) => !added.some((p) => inSpan(n.t, p))),
        ...scheduled.notes.filter((n) => added.some((p) => inSpan(n.t, p)) && (n.k !== 'punch' || !forced)),
      ].sort((x, y) => x.t - y.t);
      c = { ...c, notes, musicalRests: rests };
      sword = realize(a, s, c, plan, timing, foundation, bodyMinimum, maxCuts);
    }
    return sword;
  }
  const cutCount = (c: SwordChart) => c.notes.filter((n) => n.k === 'slash').length;
  let bodyMinimum = 0;
  for (const d of levels) {
    charts[d] = levelChart(d, bodyMinimum);
    bodyMinimum = charts[d].notes.length - cutCount(charts[d]);
  }
  for (const [lower, upper] of [
    ['normal', 'hard'],
    ['easy', 'normal'],
  ] as const) {
    const cap = Math.max(1, Math.floor(cutCount(charts[upper]) / minLadderRatio));
    if (cutCount(charts[lower]) > cap) {
      const bodies = charts[lower].notes.length - cutCount(charts[lower]);
      charts[lower] = levelChart(lower, bodies, cap);
    }
  }
  return charts;
}
