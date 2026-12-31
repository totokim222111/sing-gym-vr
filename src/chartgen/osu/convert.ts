import type { SlashNote, SwordChart } from '../../game/types';
import type { Difficulty } from '../../songs/library';
import { noteStats, type ChartOrigin, type ImportedLevels, type OsuSource as OsuSongSource } from '../../songs/format';
import type { Analysis } from '../analysis';
import { musicalChartEnd, type GeneratedChart } from '../generate';
import { levels, resolveSwordLimits, type Settings } from '../settings';
import type { GeneratedSword } from '../swordChart';
import { arrangeBoxing, boxingDensity, buildBoxing, hitTimes, type BoxingSource, type BuiltBoxing } from '../beatsaver/arrange';
import type { ChartReport, LevelTreatment, SkippedDifficulty } from '../beatsaver/convert';
import {
  densityBands, harder, judgeLevel, momentaryRate, pickArranged, thinMomentary, thinToCount, thinWindow, type ImportMode, type JudgedSource, type RatedSource,
} from '../beatsaver/levels';
import { bodyQuota, type BoxingResult, type RuleContext } from '../beatsaver/rules';
import { literalSword, swordDensity, type LiteralSword } from '../beatsaver/sword';
import { swordRuleViolations } from '../beatsaver/validate';
import { rankedPick, rankedSources, rankTarget, withinImportLimit, type ImportOrder } from '../importOrder';
import {LEAD_IN_SECONDS} from '../../game/chart';
import { MapError } from '../beatsaver/zip';
import { arrangeSword, hitCount, osuBeats, osuGuards, osuHits, osuPunches, type OsuHit, type SwordArrangement } from './arrange';
import type { OpenedOsu } from './osz';
import { modeNames, type OsuBeatmap } from './parse';

export const osuNotice = '가져온 osu! 비트맵은 개인 플레이용입니다. 다시 배포하려면 비트맵 제작자의 허락이 필요합니다.';

/**
 * Our own 140 sword hard charts in the catalogue the BeatSaver bands came from (NAS snapshot of
 * 2026-12-01, `.local/nas-mirror-1201b`, measured by `.local/osu-ceil.ts`): the highest average rate
 * (cuts per second over the chart; metal-rowing-through-the-storm, 4.1262) and the highest momentary
 * rate (densest 5 s; saltwater-original-by-chicane, 43 cuts in 5 s). Averages span 2.669–4.126,
 * median 3.463; momentary median 6.2.
 */
export const swordHardMaxAverage = 4.126;
export const swordHardMaxMomentary = 8.6;
/**
 * The hard ceiling for arranged osu! charts (these charts were not written for arms): no osu! hard
 * chart outside what our own hard charts span.
 * Sword: both the highest average and the highest momentary rate of our own sword hard charts.
 * Boxing: the existing hard ceiling (4.2 hits per second on average) and the approved hardest
 * passage (World Hold On, 4.65 hits per second over 5.5 s) as the momentary limit.
 */
export const osuHardCeiling = {
  sword: { average: swordHardMaxAverage, momentary: swordHardMaxMomentary },
  boxing: { average: densityBands.boxing.hard.hi, momentary: 4.65 },
} as const;
export const inHardRange = (mode: ImportMode, r: { average: number; momentary: number }) =>
  r.average <= osuHardCeiling[mode].average + 1e-9 && r.momentary <= osuHardCeiling[mode].momentary + 1e-9;
/** How far a chart is over the hard ceiling (1 = at the ceiling). */
export const overCeiling = (mode: ImportMode, r: { average: number; momentary: number }) =>
  Math.max(r.average / osuHardCeiling[mode].average, r.momentary / osuHardCeiling[mode].momentary);

/**
 * Hard: in-range candidates are preferred and the harder wins; only when no candidate is in range
 * is the least-over one returned for thinning.
 */
export function pickHard(mode: ImportMode, arranged: readonly RatedSource[], byRank = false) {
  const judged: (JudgedSource & { inRange: boolean })[] = arranged.map((s) => ({ ...s, level: judgeLevel(mode, s.average, s.momentary),
    inRange: inHardRange(mode, s) }));
  const hard = judged.filter((s) => byRank ? s.average > 0 : s.level === 'hard');
  const pick = harder(hard.filter((s) => s.inRange));
  if (pick) {
    pick.used = 'hard';
    pick.usedAt = ['hard'];
    return { pick, judged };
  }
  const thin = hard.reduce<(typeof judged)[number] | undefined>((a, b) => (!a || overCeiling(mode, b) < overCeiling(mode, a) ? b : a), undefined);
  return { thin, judged };
}

/** Largest keep count (up to `n`) whose build passes `ok`, by bisection; the result keeps its build. */
export function thinToFit<T>(n: number, build: (keep: number) => T, ok: (r: T) => boolean, maxTrials = 16) {
  let lo = 0,
    hi = n,
    best: { keep: number; result: T } | undefined,
    trials = 0;
  while (hi - lo > 1 && trials < maxTrials) {
    const keep = Math.round((lo + hi) / 2);
    const result = build(keep);
    trials++;
    if (ok(result)) {
      lo = keep;
      best = { keep, result };
    } else hi = keep;
  }
  return { best, trials };
}
/** Keep count whose build lands its average inside `[low, high]` and at level `d` (the closest miss otherwise). */
export function thinToWindow<T extends { average: number; momentary: number }>(mode: ImportMode, d: Difficulty, n: number,
  build: (keep: number) => T, maxTrials = 14) {
  const [low, high] = thinWindow(mode, d);
  let few = 0,
    many = n,
    trials = 0,
    best: { keep: number; result: T; miss: number } | undefined;
  while (many - few > 1 && trials < maxTrials) {
    const keep = Math.round((few + many) / 2);
    const result = build(keep);
    trials++;
    const f = result.average;
    const miss = (f < low ? low - f : f > high ? f - high : 0) + (judgeLevel(mode, f, result.momentary) === d ? 0 : 100);
    if (!best || miss < best.miss) best = { keep, result, miss };
    if (!miss) break;
    if (f < low) few = keep;
    else many = keep;
  }
  return { best: best && best.miss < 100 ? best : undefined, trials };
}

// ---- sources ---------------------------------------------------------------------------------

export interface OsuSourceDifficulty {
  /** Unique label: the difficulty name (Version), numbered when two share one. */
  label: string;
  file: string;
  map: OsuBeatmap;
  /** Circles and slider heads in the difficulty. */
  hitsIn: number;
  /** Hits inside the audio, in time order. */
  hits: OsuHit[];
  beats: number[];
  /** Spinners in the difficulty. */
  spinners: number;
}

/** Usable difficulties and the reasons the others are left out. */
export function osuDifficulties(set: Pick<OpenedOsu, 'difficulties' | 'audioName'>, duration: number) {
  const skipped: SkippedDifficulty[] = [];
  const usable: OsuSourceDifficulty[] = [];
  const names = new Map<string, number>();
  for (const d of set.difficulties) {
    const map = d.map;
    const name = (map?.difficultyName.trim() || d.file.replace(/\.osu$/i, '')).slice(0, 36);
    const skip = (reason: string, mode = map ? modeNames[map.mode] : 'osu!') => skipped.push({ name, characteristic: mode, reason });
    if (!map) { skip(d.error ?? '채보를 읽지 못함'); continue; }
    if (map.mode === 3) { skip(`osu!mania(${Math.round(map.circleSize)}키)는 가져오지 않음: 손이 아닌 건반 열 채보라 우리 손 규칙에 맞지 않음`); continue; }
    if (map.mode === 2) { skip('osu!catch는 가져오지 않음: 타격 시점이 아니라 받는 위치 채보임'); continue; }
    if (map.audioFilename.trim().toLowerCase() !== set.audioName.trim().toLowerCase()) { skip('다른 음원을 쓰는 난이도'); continue; }
    const hits = osuHits(map, duration);
    if (!hits.some((h) => h.t >= 5)) { skip('5초 이후 노트 없음'); continue; }
    const seen = names.get(name) ?? 0;
    names.set(name, seen + 1);
    usable.push({ label: seen ? `${name} (${seen + 1})` : name, file: d.file, map, hitsIn: hitCount(map), hits, beats: osuBeats(map, duration),
      spinners: map.objects.filter((o) => o.kind === 'spinner').length });
  }
  return { usable, skipped };
}

// ---- conversion ------------------------------------------------------------------------------

export interface OsuChartReport extends ChartReport {
  /** Circles and slider heads in the source difficulty. */
  hitsIn: number;
  /** Sword: what the arrangement dropped and moved; the rule check of the final chart. */
  arrangement?: { drops: SwordArrangement['drops']; moved: number; offered: number; violations: string[] };
  /** Easy and normal: the densest 5-s windows were thinned so the momentary rate no longer lifts the chart above its level. */
  momentaryThinning?: { trials: number; removed: number };
  /** Hard: whether the chosen chart is inside the osu! hard ceiling. */
  inRange?: boolean;
  /** Why a level is missing. */
  reason?: string;
}
export interface OsuSourceSummary {
  name: string;
  mode: string;
  hitsIn: number;
  spinners: number;
  /** Uninherited points (BPM changes + 1), kiai sections, breaks. */
  redPoints: number;
  kiai: number;
  breaks: number;
  /** Hits before 5 s. */
  leadIn: number;
}
export interface OsuConversion {
  meta: { id: string; title: string; artist: string; bpm: number; offset: number; mapper: string; automapper: false; folded: boolean; preview?: number;
    /** How the audio entry was found in the .osz (`fallback`: no name matched, the only or largest audio entry was used). */
    audioMatch: OpenedOsu['audioMatch'] };
  boxing: Partial<Record<Difficulty, GeneratedChart>>;
  sword: Partial<Record<Difficulty, GeneratedSword | SwordChart>>;
  reports: OsuChartReport[];
  sources: OsuSourceSummary[];
  skipped: SkippedDifficulty[];
  /** Per mode, every source with its rates, level and the level it serves (boxing sources: taiko only without standard). */
  judged: Record<ImportMode, JudgedSource[]>;
  /** Which osu! mode fed boxing. */
  boxingFrom: 'standard' | 'taiko' | 'none';
  source: OsuSongSource;
}
export interface OsuConvertInput {
  set: OpenedOsu;
  analysis: Analysis;
  settings: Settings;
  auto: { boxing: Record<Difficulty, GeneratedChart>; sword: Record<Difficulty, SwordChart> };
  /** Fill a level no source lands on: thin the nearest harder source first, our auto chart last. Off by default. */
  fillEmpty?: boolean;
  order?: ImportOrder;
}

const levelRank: Record<Difficulty, number> = { easy: 0, normal: 1, hard: 2 };
const fromLabel = (label: string) => label.slice(0, 40);
const slashes = (c: { notes: readonly { k: string }[] }) => c.notes.filter((n): n is SlashNote => n.k === 'slash');

export function convertOsu({ set, analysis, settings, auto, fillEmpty = false, order = 'rank' }: OsuConvertInput): OsuConversion {
  const duration = auto.boxing.normal.duration;
  const { usable:original, skipped } = osuDifficulties(set, duration);
  const usable=order==='rank'?original.filter(u=>{
    if(withinImportLimit(u.hits.filter(h=>h.t>=LEAD_IN_SECONDS).length,duration))return true;
    skipped.push({name:u.label,characteristic:modeNames[u.map.mode],reason:'평균 300타/분 초과'});
    return false;
  }):original;
  if (!usable.length) {
    // One line per reason, naming the difficulties it covers.
    const reasons = new Map<string, string[]>();
    for (const x of skipped) reasons.set(x.reason, [...(reasons.get(x.reason) ?? []), x.name]);
    throw new MapError('가져올 수 있는 난이도가 없어요. ' + (skipped.length
      ? [...reasons].map(([reason, list]) => `${reason} (${list.slice(0, 4).join(', ')}${list.length > 4 ? ` 외 ${list.length - 4}개` : ''})`).join(' · ')
      : '비트맵에 난이도가 없어요.'));
  }
  usable.sort((a, b) => a.hits.length - b.hits.length || a.label.localeCompare(b.label));
  const standard = usable.filter((u) => u.map.mode === 0);
  const taiko = usable.filter((u) => u.map.mode === 1);
  const boxingSources = standard.length ? standard : taiko;
  if (standard.length)
    for (const u of taiko)
      skipped.push({ name: u.label, characteristic: modeNames[1], reason: 'standard 난이도가 있어 쓰지 않음(taiko는 standard가 없을 때만 복싱 원본)' });

  // osu! Version names are free text. Rank the unarranged playable rhythm, before our
  // pacing rules compress different maps to almost identical hit rates.
  const ranked = order === 'rank';
  const sourceOrder = (pool: OsuSourceDifficulty[]) => rankedSources(pool.map((u) => {
    const times = u.hits.filter((h) => h.t >= LEAD_IN_SECONDS).map((h) => h.t);
    return { name: u.label, standard: true, average: times.length / duration, momentary: momentaryRate(times) };
  }));
  const swordOrder = sourceOrder(standard);
  const boxingOrder = sourceOrder(boxingSources);
  const minutes = duration / 60;
  const context = (d: Difficulty): RuleContext => {
    const base = auto.boxing[d];
    return { a: analysis, s: settings, d, base, end: musicalChartEnd(base, analysis) };
  };
  const boxing: OsuConversion['boxing'] = {};
  const sword: OsuConversion['sword'] = {};
  const reports: OsuChartReport[] = [];
  const levelsOut: ImportedLevels = { boxing: {}, sword: {} };
  const use = { sword: new Map<string, { usedAt: Difficulty[]; rates?: JudgedSource; last?: JudgedSource }>(),
    boxing: new Map<string, { usedAt: Difficulty[]; rates?: JudgedSource; last?: JudgedSource }>() };
  const track = (mode: ImportMode, d: Difficulty, judged: readonly JudgedSource[]) => {
    for (const j of judged) {
      const entry = use[mode].get(j.name) ?? { usedAt: [] };
      if (j.used) { entry.usedAt.push(d); entry.rates = j; }
      entry.last = j;
      use[mode].set(j.name, entry);
    }
  };
  const empty = (mode: ImportMode, d: Difficulty, candidates: JudgedSource[], reason: string) => {
    const ctx = context(d);
    if (!fillEmpty) {
      reports.push({ mode, level: d, treatment: 'missing', rule: 3, candidates, sourceNotes: 0, hitsIn: 0, finalHits: 0, finalDensity: 0, bodies: 0,
        bodyQuota: bodyQuota(ctx), bodiesPerMinute: 0, displaced: 0, kept: 0, drops: {}, trace: [], reason });
      return;
    }
    const stats = noteStats(mode === 'sword' ? (sword[d] = auto.sword[d]) : (boxing[d] = auto.boxing[d]));
    reports.push({ mode, level: d, treatment: 'auto', rule: 3, candidates, sourceNotes: 0, hitsIn: 0, finalHits: stats.notes - stats.bodyMoves,
      finalDensity: stats.hpm / 60, bodies: stats.bodyMoves, bodyQuota: bodyQuota(ctx), bodiesPerMinute: stats.bodyMoves / minutes,
      displaced: 0, kept: 0, drops: {}, trace: [], reason });
    levelsOut[mode][d] = { from: '자동 채보', kept: 0, kind: 'auto' };
  };

  // ---- sword (standard only) ----
  type SwordBuilt = { u: OsuSourceDifficulty; arrangement: SwordArrangement; built: LiteralSword; average: number; momentary: number;
    offered: readonly OsuHit[]; momentaryThinning?: { trials: number; removed: number } };
  const buildSword = (u: OsuSourceDifficulty, d: Difficulty, ctx: RuleContext, keep: number | readonly OsuHit[] = Infinity): SwordBuilt => {
    const offered = u.hits.filter((h) => h.t >= 5);
    const hits = typeof keep !== 'number' ? keep : Number.isFinite(keep) ? thinToCount(offered, keep) : u.hits;
    const arrangement = arrangeSword(hits, d, settings, ctx);
    const built = literalSword(arrangement.notes, [], ctx, u.beats, resolveSwordLimits(settings, d).notes15s);
    const cuts = slashes(built.chart);
    return { u, arrangement, built, average: swordDensity(cuts.length, duration), momentary: momentaryRate(cuts.map((n) => n.t)),
      offered: typeof keep === 'number' && !Number.isFinite(keep) ? offered : hits.filter((h) => h.t >= 5) };
  };
  /** Easy and normal: a chart whose average fits but whose densest 5 s judge it above the level gets those windows thinned. */
  const rescueSword = (x: SwordBuilt, d: Difficulty, ctx: RuleContext): SwordBuilt => {
    const byTime = new Map(x.offered.map((h) => [h.t, h]));
    const rescue = thinMomentary('sword', d, x.offered, x, (hits) => buildSword(x.u, d, ctx, hits), (r) => ({ average: r.average, momentary: r.momentary,
      hits: slashes(r.built.chart).map((n) => ({ t: n.t, item: byTime.get(n.t) })) }));
    return rescue ? { ...rescue.result, momentaryThinning: { trials: rescue.trials, removed: rescue.removed } } : x;
  };
  const rated = (list: readonly { u: OsuSourceDifficulty; average: number; momentary: number }[]) =>
    list.map((x) => ({ name: x.u.label, standard: true, average: x.average, momentary: x.momentary }));
  const swordReport = (d: Difficulty, x: SwordBuilt, treatment: LevelTreatment, candidates: JudgedSource[], thinned?: { keep: number; trials: number }) => {
    const chart = x.built.chart;
    const finalHits = slashes(chart).length;
    const bodies = chart.notes.length - finalHits;
    const kept = finalHits / Math.max(1, x.u.hitsIn);
    const violations = swordRuleViolations(chart, settings);
    sword[d] = chart;
    reports.push({ mode: 'sword', level: d, treatment, rule: treatment === 'thinned' ? 2 : 1, candidates, from: x.u.label, characteristic: modeNames[0],
      average: x.average, momentary: x.momentary, sourceNotes: x.u.hitsIn, hitsIn: x.u.hitsIn, legalDensity: x.average,
      ...(thinned && { thinnedHits: thinned.keep, thinTrials: thinned.trials, goal: d === 'hard' ? undefined : thinWindow('sword', d) }),
      finalHits, finalDensity: x.average, bodies, bodyQuota: x.built.bodies.quota, bodiesPerMinute: bodies / minutes, displaced: x.built.displaced,
      kept, drops: { 'lead-in': x.arrangement.drops.leadIn }, trace: [],
      arrangement: { drops: x.arrangement.drops, moved: x.arrangement.moved, offered: x.arrangement.offered, violations },
      ...(x.momentaryThinning && { momentaryThinning: x.momentaryThinning }),
      ...(d === 'hard' && { inRange: inHardRange('sword', x) }) });
    levelsOut.sword[d] = { from: fromLabel(x.u.label), kept: Number(kept.toFixed(4)), kind: treatment as ChartOrigin['kind'] };
  };
  for (const d of levels) {
    if (!standard.length) {
      empty('sword', d, [], taiko.length ? 'taiko만 있는 비트맵: 소드 원본 없음' : '소드 원본 없음');
      continue;
    }
    const ctx = context(d);
    const target = rankTarget(swordOrder, d, fillEmpty);
    const pool = ranked ? standard.filter((u) => u.label === target.source?.name) : standard;
    const arranged = pool.map((u) => buildSword(u, d, ctx));
    if (d === 'hard') {
      const { pick, thin, judged } = pickHard('sword', rated(arranged), ranked);
      track('sword', d, judged);
      if (pick) { swordReport(d, arranged.find((x) => x.u.label === pick.name)!, 'as-is', judged); continue; }
      if (thin) {
        const u = standard.find((x) => x.label === thin.name)!;
        const n = u.hits.filter((h) => h.t >= 5).length;
        // Weakest beats first until the 5-s window is inside the ceiling; the result must still be a hard chart.
        const fit = thinToFit(n, (keep) => buildSword(u, d, ctx, keep), (r) => inHardRange('sword', r));
        if (fit.best && fit.best.result.average > 0 &&
            (ranked || judgeLevel('sword', fit.best.result.average, fit.best.result.momentary) === 'hard')) {
          thin.used = 'hard';
          thin.usedAt = ['hard'];
          track('sword', d, [thin]);
          swordReport(d, fit.best.result, 'thinned', judged, { keep: fit.best.keep, trials: fit.trials });
          continue;
        }
      }
      empty('sword', d, judged, thin ? '어려움 상한까지 줄이면 어려움 밀도가 안 됨' : '어려움으로 판정된 원본 없음');
      continue;
    }
    const rescued = arranged.map((x) => rescueSword(x, d, ctx));
    const { pick, judged } = ranked ? rankedPick('sword', d, rated(rescued), target.source?.name)
      : pickArranged('sword', d, rated(rescued));
    track('sword', d, judged);
    if (pick) {
      const x = rescued.find((r) => r.u.label === pick.name)!;
      swordReport(d, x, x.momentaryThinning || (ranked && target.derived) ? 'thinned' : 'as-is', judged);
      continue;
    }
    if (fillEmpty) {
      // The nearest harder source (the lowest average among those judged above this level), thinned into the level's window.
      const above = judged.filter((j) => levelRank[j.level] > levelRank[d]).sort((a, b) => a.average - b.average)[0];
      if (above) {
        const u = standard.find((x) => x.label === above.name)!;
        const fit = thinToWindow('sword', d, u.hits.filter((h) => h.t >= 5).length, (keep) => buildSword(u, d, ctx, keep));
        if (fit.best) {
          above.used = d;
          above.usedAt = [d];
          track('sword', d, [above]);
          swordReport(d, fit.best.result, 'thinned', judged, { keep: fit.best.keep, trials: fit.trials });
          continue;
        }
      }
    }
    empty('sword', d, judged, '이 난이도로 판정된 원본 없음');
  }

  // ---- boxing (standard, or taiko without standard) ----
  type BoxingBuilt = { u: OsuSourceDifficulty; built: BuiltBoxing; trials: number; legalDensity: number; thin: boolean; goal?: readonly [number, number];
    average: number; momentary: number; momentaryThinning?: { trials: number; removed: number } };
  const sources = new Map(boxingSources.map((u) => {
    const ctx = context('normal');
    const source: BoxingSource = { punches: osuPunches(u.hits), wallBodies: [], beats: u.beats, guards: osuGuards(u.map, ctx) };
    return [u.label, source] as const;
  }));
  const boxingReport = (d: Difficulty, x: BoxingBuilt, treatment: LevelTreatment, candidates: JudgedSource[]) => {
    const r: BoxingResult = x.built.legal.result;
    boxing[d] = r.chart;
    const trace = r.chart.notes.flatMap((n) => {
      if (n.k !== 'punch') return [];
      const p = r.origin.get(n.t);
      return p ? [{ t: n.t, hand: n.hand, kind: n.dir === 'L' || n.dir === 'R' ? 'hook' : n.dir === 'U' ? 'upper' : 'straight', source: p.source }] : [];
    });
    const band = densityBands.boxing[d];
    const kept = trace.length / Math.max(1, x.u.hitsIn);
    reports.push({ mode: 'boxing', level: d, treatment, rule: x.thin || treatment === 'thinned' ? 2 : x.legalDensity >= band.lo - 1e-9 ? 1 : 3,
      candidates, from: x.u.label, characteristic: modeNames[x.u.map.mode], average: x.average, momentary: x.momentary,
      sourceNotes: x.u.hitsIn, hitsIn: x.u.hitsIn, legalDensity: x.legalDensity, goal: x.goal, thinnedHits: x.built.thinned, thinTrials: x.trials,
      finalHits: trace.length, finalDensity: boxingDensity(r.chart), bodies: x.built.legal.bodies, bodyQuota: x.built.legal.quota,
      bodiesPerMinute: x.built.legal.bodies / minutes, displaced: x.built.legal.displaced, kept, drops: r.drops, restError: r.restError, trace,
      ...(d === 'hard' && { inRange: inHardRange('boxing', x) }), ...(x.momentaryThinning && { momentaryThinning: x.momentaryThinning }) });
    levelsOut.boxing[d] = { from: fromLabel(x.u.label), kept: Number(kept.toFixed(4)), kind: treatment as ChartOrigin['kind'] };
  };
  for (const d of levels) {
    if (!boxingSources.length) { empty('boxing', d, [], '복싱 원본 없음'); continue; }
    const target = rankTarget(boxingOrder, d, fillEmpty);
    const pool = ranked ? boxingSources.filter((u) => u.label === target.source?.name) : boxingSources;
    const ctx = context(d);
    if (d === 'hard') {
      const arranged: BoxingBuilt[] = pool.map((u) => {
        const built = buildBoxing(sources.get(u.label)!, ctx);
        const average = boxingDensity(built.chart);
        return { u, built, trials: 0, legalDensity: average, thin: false, average, momentary: momentaryRate(hitTimes(built.chart)) };
      });
      const { pick, thin, judged } = pickHard('boxing', rated(arranged), ranked);
      track('boxing', d, judged);
      if (pick) { boxingReport(d, arranged.find((x) => x.u.label === pick.name)!, 'as-is', judged); continue; }
      if (thin) {
        const x = arranged.find((a) => a.u.label === thin.name)!;
        const source = sources.get(thin.name)!;
        const fit = thinToFit(source.punches.length, (keep) => {
          const built = buildBoxing(source, ctx, keep);
          return { built, average: boxingDensity(built.chart), momentary: momentaryRate(hitTimes(built.chart)) };
        }, (r) => inHardRange('boxing', r));
        if (fit.best && fit.best.result.average > 0 &&
            (ranked || judgeLevel('boxing', fit.best.result.average, fit.best.result.momentary) === 'hard')) {
          thin.used = 'hard';
          thin.usedAt = ['hard'];
          track('boxing', d, [thin]);
          boxingReport(d, { ...x, ...fit.best.result, trials: fit.trials, thin: true, goal: [0, osuHardCeiling.boxing.average] }, 'thinned', judged);
          continue;
        }
      }
      empty('boxing', d, judged, thin ? '어려움 상한까지 줄이면 어려움 밀도가 안 됨' : '어려움으로 판정된 원본 없음');
      continue;
    }
    // Easy and normal: the BeatSaver rule (each source arranged with the level's passes, thinned into the window when above the band).
    const arranged: BoxingBuilt[] = pool.map((u) => ({ u, ...arrangeBoxing(sources.get(u.label)!, d, ctx) }));
    const { pick, judged } = ranked ? rankedPick('boxing', d, rated(arranged), target.source?.name)
      : pickArranged('boxing', d, rated(arranged));
    track('boxing', d, judged);
    if (!pick && fillEmpty) {
      // The nearest harder source, thinned (weakest beats first, every pass re-run) until it lands on this level.
      const above = judged.filter((j) => levelRank[j.level] > levelRank[d]).sort((a, b) => a.average - b.average)[0];
      if (above) {
        const u = boxingSources.find((x) => x.label === above.name)!;
        const source = sources.get(u.label)!;
        const fit = thinToWindow('boxing', d, source.punches.length, (keep) => {
          const built = buildBoxing(source, ctx, keep);
          return { built, average: boxingDensity(built.chart), momentary: momentaryRate(hitTimes(built.chart)) };
        });
        if (fit.best) {
          above.used = d;
          above.usedAt = [d];
          track('boxing', d, [above]);
          const x = arranged.find((a) => a.u.label === above.name)!;
          boxingReport(d, { ...x, ...fit.best.result, trials: fit.trials, thin: true, goal: thinWindow('boxing', d) }, 'thinned', judged);
          continue;
        }
      }
    }
    if (!pick) { empty('boxing', d, judged, '이 난이도로 판정된 원본 없음'); continue; }
    const x = arranged.find((a) => a.u.label === pick.name)!;
    boxingReport(d, x, x.thin || (ranked && target.derived) ? 'thinned' : 'as-is', judged);
  }

  const judgedOf = (mode: ImportMode, list: readonly OsuSourceDifficulty[]): JudgedSource[] => list.flatMap((u) => {
    const entry = use[mode].get(u.label);
    const base = entry?.rates ?? entry?.last;
    if (base) return [{ ...base, used: entry!.usedAt.at(-1), usedAt: entry!.usedAt }];
    const unused = (mode === 'sword' ? swordOrder : boxingOrder).find((s) => s.name === u.label);
    return unused ? [{ ...unused, level: judgeLevel(mode, unused.average, unused.momentary), used: undefined, usedAt: [] as Difficulty[] }] : [];
  });
  const song = set.song;
  return {
    meta: { id: song.id, title: song.title, artist: song.artist, bpm: settings.bpm, offset: settings.offset, mapper: song.mapper, automapper: false,
      folded: song.folded, ...(song.preview !== undefined && { preview: song.preview }), audioMatch: set.audioMatch },
    boxing,
    sword,
    reports,
    sources: usable.map((u) => ({ name: u.label, mode: modeNames[u.map.mode], hitsIn: u.hitsIn, spinners: u.spinners,
      redPoints: u.map.timing.filter((t) => t.uninherited).length,
      kiai: u.map.timing.filter((t, i, all) => t.kiai && !all.slice(0, i).reverse().find((q) => q.time < t.time)?.kiai).length,
      breaks: u.map.breaks.length, leadIn: u.hits.filter((h) => h.t < 5).length })),
    skipped,
    judged: { sword: judgedOf('sword', standard), boxing: judgedOf('boxing', boxingSources) },
    boxingFrom: standard.length ? 'standard' : taiko.length ? 'taiko' : 'none',
    source: { kind: 'osu', id: song.setId, mapper: song.mapper, url: song.setId ? 'https://osu.ppy.sh/beatmapsets/' + song.setId : '', levels: levelsOut },
  };
}
