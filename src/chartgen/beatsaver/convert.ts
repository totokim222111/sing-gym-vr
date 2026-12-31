import type { Hand, SwordChart } from '../../game/types';
import type { Difficulty } from '../../songs/library';
import { noteStats, songId, type ChartOrigin, type SongSource } from '../../songs/format';
import type { Analysis } from '../analysis';
import { musicalChartEnd, type GeneratedChart } from '../generate';
import { levels, resolveSwordLimits, type Settings } from '../settings';
import type { GeneratedSword } from '../swordChart';
import type { ApiMap } from './api';
import type { MapFiles, SourceDifficulty, InfoDifficulty } from './format';
import { assignLevels, densityBands, judgeLevel, momentaryRate, pickArranged, type ImportMode, type JudgedSource, type Treatment } from './levels';
import { arrangeBoxing, boxingDensity } from './arrange';
import { approximate, type ApproxReport } from './approx';
import { collapseClusters, mapBoxing, mapWalls, timeNotes, timed, type Punch, type TimedNote, type WallOutcome } from './map';
import { bodyQuota, type BoxingResult, type Drops, type RuleContext } from './rules';
import { literalNotes, literalSword, swordDensity, type LiteralNotes, type SwordBodies } from './sword';
import { beatClock } from './timing';
import { arrangeHints, reducedHints } from '../swordHints';
import { rankedPick, rankedSources, rankTarget, withinImportLimit, type ImportOrder } from '../importOrder';
import { MapError } from './zip';

export const importNotice = '가져온 맵은 개인 플레이용입니다. 다시 배포하려면 맵 제작자의 허락이 필요합니다.';
export const difficultyNames: Record<string, string> = {
  Easy: 'Easy', Normal: 'Normal', Hard: 'Hard', Expert: 'Expert', ExpertPlus: 'Expert+',
};
/** Requirements whose difficulties are imported only as an approximation (`approx.ts`). */
export const extensionRequirements = ['Noodle Extensions', 'Mapping Extensions'];

export interface MapIdentity {
  /** BeatSaver key when known. */
  key?: string;
  hash?: string;
  api?: ApiMap;
}

/** Timing of the song in our terms. BPM outside 40–300 is folded by octaves. */
export function songTiming(files: MapFiles) {
  const first = files.difficulties.find((d) => d.data)?.data;
  const clock = beatClock(files.info.bpm, files.info.songTimeOffset, first?.bpmEvents ?? [], files.audioData);
  let bpm = files.info.bpm;
  while (bpm > 300) bpm /= 2;
  while (bpm < 40) bpm *= 2;
  const offset = timed(clock(0));
  if (Math.abs(offset) > 5) throw new MapError('맵의 첫 박이 5초보다 멀리 있어 가져올 수 없어요.');
  return { bpm: timed(bpm), offset, folded: bpm !== files.info.bpm };
}

export function songIdentity(files: MapFiles, identity: MapIdentity) {
  const { info } = files;
  const key = identity.key ?? identity.api?.id;
  const hash = (identity.hash ?? identity.api?.hash ?? '').toLowerCase();
  const id = 'bs-' + (key ?? 'x' + hash.slice(0, 10));
  if (id !== songId(id) || id === 'bs-x') throw new MapError('맵 번호를 알 수 없어요. BeatSaver 번호나 주소로 가져와 주세요.');
  const title = [info.songName.trim() || identity.api?.songName || '제목 없음', info.songSubName.trim()].filter(Boolean).join(' ').slice(0, 100);
  return {
    id,
    key: key ?? '',
    hash,
    title,
    artist: (info.songAuthorName.trim() || identity.api?.songAuthorName || '').slice(0, 100),
    mapper: (info.levelAuthorName.trim() || identity.api?.levelAuthorName || '').slice(0, 200),
    automapper: !!identity.api?.automapper,
  };
}

export interface UsableDifficulty {
  meta: InfoDifficulty;
  name: string;
  /** Unique label: `name`, prefixed by the characteristic when it is not Standard (e.g. "Lawless Expert+"). */
  label: string;
  characteristic: string;
  data: SourceDifficulty;
  /** Set when the difficulty needs Noodle or Mapping Extensions and was approximated (`approx.ts`). */
  approx?: ApproxReport;
  clock: (beat: number) => number;
  /** Notes in seconds before any of our processing. */
  timed: TimedNote[];
  clustered: number;
  outside: number;
  /** Sword: the colour notes as placed, from the lead-in on. */
  sword: LiteralNotes;
  punches: Punch[];
  walls: ReturnType<typeof mapWalls>;
  /** Mapping density before our rules (hits per second). */
  density: Record<ImportMode, number>;
  /** Densest 5 s of the same notes (sword: the literal notes; boxing: the mapped punches), per second. */
  momentary: Record<ImportMode, number>;
  /** The map's own beat times, where body moves may go. */
  beats: number[];
}
export interface SkippedDifficulty {
  name: string;
  characteristic: string;
  reason: string;
  /** Approximation counts when an extension difficulty was rejected. */
  approx?: ApproxReport;
}

/** Characteristics whose notes we use, in order of preference (Standard first, see `assignLevels`). */
export const sourceCharacteristics = ['Standard', 'Lawless', 'Legacy', 'NoArrows', 'OneSaber'];
const excludedCharacteristics: Record<string, string> = {
  '90Degree': '90도 회전 모드는 가져오지 않음',
  '360Degree': '360도 회전 모드는 가져오지 않음',
  Lightshow: '조명 전용 모드라 노트가 없음',
};
export const sourceLabel = (characteristic: string, name: string) => (characteristic === 'Standard' ? name : characteristic + ' ' + name);

/**
 * §3.1 as amended: Standard, Lawless, Legacy, NoArrows and OneSaber difficulties are sources;
 * a difficulty that needs Noodle or Mapping Extensions is approximated (`approx.ts`) or, when
 * too far from the mapper's chart, left out with its reason.
 */
export function usableDifficulties(files: MapFiles, api: ApiMap | undefined, timing: { bpm: number; offset: number }, duration: number) {
  const skipped: SkippedDifficulty[] = [];
  const usable: UsableDifficulty[] = [];
  for (const d of files.difficulties) {
    const name = difficultyNames[d.meta.difficulty] ?? d.meta.difficulty;
    const characteristic = d.meta.characteristic;
    const skip = (reason: string, approx?: ApproxReport) => skipped.push({ name, characteristic, reason, ...(approx && { approx }) });
    if (!sourceCharacteristics.includes(characteristic)) {
      skip(excludedCharacteristics[characteristic] ?? `${characteristic || '이름 없는'} 모드는 가져오지 않음`);
      continue;
    }
    if (!d.data) { skip(d.skipped ?? '파일 없음'); continue; }
    const flags = api?.diffs.find((x) => x.characteristic === characteristic && x.difficulty === d.meta.difficulty);
    const extended = d.meta.requirements.some((r) => extensionRequirements.includes(r)) || !!flags?.ne || !!flags?.me;
    let data = d.data,
      approx: ApproxReport | undefined;
    if (extended) {
      const result = approximate(d.data);
      approx = result.report;
      if (approx.reject) { skip('확장 모드 근사 불가: ' + approx.reject, approx); continue; }
      data = result.data;
    }
    const clock = beatClock(files.info.bpm, files.info.songTimeOffset, data.bpmEvents, files.audioData);
    const { notes, outside } = timeNotes(data, clock, duration);
    if (!notes.length) { skip('노트 없음'); continue; }
    const { kept, dropped } = collapseClusters(notes);
    const punches = mapBoxing(kept);
    const sword = literalNotes(data, clock, duration, timing.offset, 60 / timing.bpm);
    usable.push({
      meta: d.meta, name, label: sourceLabel(characteristic, name), characteristic, data, ...(approx && { approx }),
      clock, timed: notes, clustered: dropped, outside, sword, punches,
      walls: mapWalls(data.walls, clock, timing.offset, 60 / timing.bpm, duration),
      density: { sword: swordDensity(sword.notes.length, duration), boxing: punches.length / duration },
      momentary: { sword: momentaryRate(sword.notes.map((n) => n.t)), boxing: momentaryRate(punches.map((p) => p.t)) },
      beats: Array.from({ length: 6000 }, (_, k) => timed(clock(k))).filter((t) => t >= 0 && t < duration),
    });
  }
  if (!usable.length)
    throw new MapError('가져올 수 있는 난이도가 없어요. ' +
      (skipped.length ? skipped.map((s) => `${sourceLabel(s.characteristic, s.name)}: ${s.reason}`).join(' · ') : '맵에 난이도가 없어요.'));
  return { usable, skipped };
}

/** Boxing: one kept punch and the source note behind it. */
export interface TraceRow {
  t: number;
  hand: Hand;
  /** Punch kind after our rules. */
  kind?: string;
  source: TimedNote;
}
/** Sword: what the literal chart kept and discarded. */
export interface SwordDetail {
  /** Colour notes in the source (plain notes and chain heads). */
  sourceNotes: number;
  /** Discarded colour notes: before the lead-in, outside the audio. */
  leadIn: number;
  outside: number;
  bodies: SwordBodies;
}
/** How a level was filled: the map's chart as is, thinned, approximated (extension maps), our auto chart, or left out. */
export type LevelTreatment = Treatment | 'approx' | 'missing';
export interface ChartReport {
  mode: ImportMode;
  level: Difficulty;
  treatment: LevelTreatment;
  from?: string;
  /** Characteristic of the source difficulty. */
  characteristic?: string;
  /** Source difficulty note count (bombs excluded; sword: colour notes and chain heads). */
  sourceNotes: number;
  /** 1 in band, 2 thinned, 3 below the band, auto or missing. */
  rule: 1 | 2 | 3;
  /** Every usable source as judged for this mode: rates, level, and the level it serves (if any). */
  candidates: JudgedSource[];
  /** The source's average and momentary rate (the numbers that judged its level). */
  average?: number;
  momentary?: number;
  /** Legal density `d` of the chosen source at this level (boxing; sword: the literal density). */
  legalDensity?: number;
  /** Final density window when thinned. */
  goal?: readonly [number, number];
  /** Source hits kept by thinning, and how many thinning trials it took. */
  thinnedHits?: number;
  thinTrials?: number;
  finalHits: number;
  finalDensity: number;
  bodies: number;
  bodyQuota: number;
  bodiesPerMinute: number;
  /** Hits removed by the added body moves. */
  displaced: number;
  kept: number;
  drops: Drops;
  restError?: string;
  /** Boxing only. */
  trace: TraceRow[];
  /** Sword with a map source only. */
  sword?: SwordDetail;
  /** The source was an extension difficulty, approximated. */
  approx?: ApproxReport;
  /** The boxing chart from an approximated source was also thinned. */
  thinned?: boolean;
}
export interface Conversion {
  meta: { id: string; title: string; artist: string; bpm: number; offset: number; mapper: string; automapper: boolean; folded: boolean };
  /** Levels with no source are absent unless the import fills them with our auto charts. */
  boxing: Partial<Record<Difficulty, GeneratedChart>>;
  sword: Partial<Record<Difficulty, GeneratedSword | SwordChart>>;
  reports: ChartReport[];
  sources: { name: string; characteristic: string; notes: number; density: Record<ImportMode, number>; momentary: Record<ImportMode, number>;
    clustered: number; bombs: number; walls: Partial<Record<WallOutcome, number>>;
    format: number; arcsAndChains: number; bpmChanges: number; approx?: ApproxReport;
    /** Sword: colour notes (plain and chain heads), chain links and arc ends (not notes), notes before 5 s and outside the audio, kept. */
    sword: { colourNotes: number; headsOnNotes: number; chainLinks: number; arcEnds: number; looseArcEnds: number; offGrid: number;
      leadIn: number; outside: number; kept: number } }[];
  skipped: SkippedDifficulty[];
  /** Per mode, every usable source with its rates, level and the level it serves. */
  judged: Record<ImportMode, JudgedSource[]>;
  source: SongSource;
}

export interface ConvertInput {
  files: MapFiles;
  identity: MapIdentity;
  analysis: Analysis;
  /** Settings for this song (id, title, audio, bpm and offset from `songTiming`). */
  settings: Settings;
  /** Our auto-generated charts for the same settings: chart headers, the rules' context and the auto-fill. */
  auto: { boxing: Record<Difficulty, GeneratedChart>; sword: Record<Difficulty, SwordChart> };
  /** Fill a level no source lands on with our auto chart (the studio's "빈 난이도는 자동 채보로 채우기"). Off by default. */
  fillEmpty?: boolean;
  order?: ImportOrder;
}

const levelOrder: Record<string, number> = { Easy: 0, Normal: 1, Hard: 2, Expert: 3, 'Expert+': 4 };
const approxOrigin = (a: ApproxReport) => ({ dropped: a.dropped, snapped: a.snapped });

export function convertMap({ files, identity, analysis, settings, auto, fillEmpty = false, order = 'rank' }: ConvertInput): Conversion {
  const ident = songIdentity(files, identity);
  const timing = songTiming(files);
  const duration = auto.boxing.normal.duration;
  const { usable: sources, skipped } = usableDifficulties(files, identity.api, timing, duration);
  const usable=order==='rank'?sources.filter(u=>{
    if(withinImportLimit(u.sword.notes.length,duration))return true;
    skipped.push({name:u.name,characteristic:u.characteristic,reason:'평균 300타/분 초과'});
    return false;
  }):sources;
  if(!usable.length)throw new MapError('평균 300타/분 이하인 난이도가 없어요.');
  if (order === 'rank' && !usable.some((u) => u.sword.notes.length))
    throw new MapError('첫 5초 뒤에 남는 노트가 없어요.');
  usable.sort((a, b) => (levelOrder[a.name] ?? 9) - (levelOrder[b.name] ?? 9) ||
    sourceCharacteristics.indexOf(a.characteristic) - sourceCharacteristics.indexOf(b.characteristic));
  const boxing: Conversion['boxing'] = {};
  const sword: Conversion['sword'] = {};
  const reports: ChartReport[] = [];
  const levelsOut: SongSource['levels'] = { boxing: {}, sword: {} };
  const minutes = duration / 60;
  const context = (d: Difficulty): RuleContext => {
    const base = auto.boxing[d];
    return { a: analysis, s: settings, d, base, end: musicalChartEnd(base, analysis) };
  };
  const rated = (mode: ImportMode) => usable.map((u) => ({ name: u.label, standard: u.characteristic === 'Standard',
    average: u.density[mode], momentary: u.momentary[mode] }));
  const ranked = order === 'rank';
  const ordered = rankedSources(usable.map((u) => ({
    name: u.label, standard: u.characteristic === 'Standard', family: sourceCharacteristics.indexOf(u.characteristic),
    rank: levelOrder[u.name] ?? u.meta.rank, average: u.density.sword, momentary: u.momentary.sword,
  })));
  const target = (d: Difficulty) => rankTarget(ordered, d, fillEmpty);
  const swordJudged = assignLevels('sword', rated('sword'));
  if (ranked) {
    for (const j of swordJudged.judged) { delete j.used; j.usedAt = []; }
    for (const d of levels) {
      const pick = swordJudged.judged.find((j) => j.name === target(d).source?.name);
      swordJudged.picks[d] = pick;
      if (pick) { pick.used = d; pick.usedAt!.push(d); }
    }
  }
  /** A level no source serves: our auto chart when filling, otherwise left out. */
  const empty = (mode: ImportMode, d: Difficulty, candidates: JudgedSource[]) => {
    const ctx = context(d);
    if (!fillEmpty) {
      reports.push({ mode, level: d, treatment: 'missing', rule: 3, candidates, sourceNotes: 0, finalHits: 0, finalDensity: 0, bodies: 0,
        bodyQuota: bodyQuota(ctx), bodiesPerMinute: 0, displaced: 0, kept: 0, drops: {}, trace: [] });
      return;
    }
    const stats = noteStats(mode === 'sword' ? (sword[d] = auto.sword[d]) : (boxing[d] = auto.boxing[d]));
    reports.push({ mode, level: d, treatment: 'auto', rule: 3, candidates, sourceNotes: 0, finalHits: stats.notes - stats.bodyMoves,
      finalDensity: stats.hpm / 60, bodies: stats.bodyMoves, bodyQuota: bodyQuota(ctx), bodiesPerMinute: stats.bodyMoves / minutes,
      displaced: 0, kept: 0, drops: {}, trace: [] });
    levelsOut[mode][d] = { from: '자동 채보', kept: 0, kind: 'auto' };
  };
  // Every real level stays literal. Only a missing lower slot goes through our motion planner.
  for (const d of levels) {
    const pick = swordJudged.picks[d];
    if (!pick) { empty('sword', d, swordJudged.judged); continue; }
    const ctx = context(d);
    const u = usable.find((x) => x.label === pick.name)!;
    const derived = ranked && d !== 'hard' && target(d).derived;
    const notes = derived ? arrangeHints(reducedHints(u.sword.notes, u.sword.source, d, settings.bpm), d, settings, ctx).notes
      : u.sword.notes;
    if (!notes.length) { empty('sword', d, swordJudged.judged); continue; }
    const built = literalSword(notes, u.walls.bodies, ctx, u.beats, derived ? resolveSwordLimits(settings, d).notes15s : 0);
    sword[d] = built.chart;
    const finalHits = built.chart.notes.filter((n) => n.k === 'slash').length;
    const bodies = built.chart.notes.length - finalHits;
    const kept = finalHits / Math.max(1, u.sword.sourceNotes);
    const treatment = derived ? 'thinned' : u.approx ? 'approx' : 'as-is';
    reports.push({ mode: 'sword', level: d, treatment, rule: derived ? 2 : 1, candidates: swordJudged.judged, from: u.label, characteristic: u.characteristic,
      average: notes.length / duration, momentary: derived ? momentaryRate(notes.map((n) => n.t)) : pick.momentary,
      sourceNotes: u.sword.sourceNotes, legalDensity: u.density.sword, finalHits, finalDensity: swordDensity(finalHits, built.chart.duration),
      bodies, bodyQuota: built.bodies.quota, bodiesPerMinute: bodies / minutes, displaced: built.displaced, kept,
      drops: { 'lead-in': u.sword.leadIn }, trace: [], ...(u.approx && { approx: u.approx }),
      sword: { sourceNotes: u.sword.sourceNotes, leadIn: u.sword.leadIn, outside: u.sword.outside, bodies: built.bodies } });
    levelsOut.sword[d] = { from: u.label, kept: Number(kept.toFixed(4)), kind: treatment, ...(!derived && u.approx && { approx: approxOrigin(u.approx) }) };
  }
  // Boxing follows the same source order, with each slot's punch and recovery limits.
  const boxingUse = new Map<string, { usedAt: Difficulty[]; rates?: JudgedSource; hard?: JudgedSource }>(usable.map((u) => [u.label, { usedAt: [] }]));
  for (const d of levels) {
    const ctx = context(d);
    const band = densityBands.boxing[d];
    const arrange = (u: UsableDifficulty) => ({ u, ...arrangeBoxing({ punches: u.punches, wallBodies: u.walls.bodies, beats: u.beats }, d, ctx) });
    const selected = target(d);
    const arranged = (ranked ? usable.filter((u) => u.label === selected.source?.name) : usable).map(arrange);
    const rates = arranged.map((a) => ({ name: a.u.label, standard: a.u.characteristic === 'Standard',
      average: a.average, momentary: a.momentary }));
    const { pick, judged } = ranked ? rankedPick('boxing', d, rates, selected.source?.name) : pickArranged('boxing', d, rates);
    for (const j of judged) {
      const use = boxingUse.get(j.name)!;
      if (j.used) { use.usedAt.push(d); use.rates = j; }
      if (d === 'hard') use.hard = j;
    }
    if (!pick) { empty('boxing', d, judged); continue; }
    const { u, built, trials, legalDensity, thin, goal } = arranged.find((a) => a.u.label === pick.name)!;
    if (!built.chart.notes.some((n) => n.k === 'punch')) { empty('boxing', d, judged); continue; }
    const derived = ranked && selected.derived;
    const rule: 1 | 2 | 3 = thin || derived ? 2 : legalDensity >= band.lo - 1e-9 ? 1 : 3;
    const treatment: LevelTreatment = u.approx ? 'approx' : thin || derived ? 'thinned' : 'as-is';
    const r: BoxingResult = built.legal.result;
    const report: ChartReport = { mode: 'boxing', level: d, treatment, rule, candidates: judged, from: u.label,
      characteristic: u.characteristic, average: pick.average, momentary: pick.momentary,
      sourceNotes: u.data.notes.length, legalDensity, goal, thinnedHits: built.thinned, thinTrials: trials,
      finalHits: 0, finalDensity: 0, bodies: built.legal.bodies, bodyQuota: built.legal.quota, bodiesPerMinute: built.legal.bodies / minutes,
      displaced: built.legal.displaced, kept: 0, drops: r.drops, restError: r.restError, trace: [],
      ...(u.approx && { approx: u.approx, thinned: thin }) };
    boxing[d] = r.chart;
    report.trace = r.chart.notes.flatMap((n) => {
      if (n.k !== 'punch') return [];
      const p = r.origin.get(n.t);
      return p ? [{ t: n.t, hand: n.hand, kind: n.dir === 'L' || n.dir === 'R' ? 'hook' : n.dir === 'U' ? 'upper' : 'straight', source: p.source }] : [];
    });
    report.finalHits = report.trace.length;
    report.finalDensity = boxingDensity(built.chart);
    report.kept = report.finalHits / Math.max(1, report.sourceNotes);
    reports.push(report);
    levelsOut.boxing[d] = { from: u.label, kept: Number(report.kept.toFixed(4)), kind: treatment as ChartOrigin['kind'],
      ...(u.approx && { approx: approxOrigin(u.approx) }) };
  }
  // Per source over all boxing levels: the levels it serves (rates of the highest), or its hard arrangement when it serves none.
  const boxingJudged: JudgedSource[] = usable.map((u) => {
    const use = boxingUse.get(u.label)!;
    const base = use.rates ?? use.hard ?? { name: u.label, standard: u.characteristic === 'Standard',
      average: u.density.boxing, momentary: u.momentary.boxing, level: judgeLevel('boxing', u.density.boxing, u.momentary.boxing) };
    return { ...base, used: use.usedAt.at(-1), usedAt: use.usedAt };
  });
  return {
    meta: { id: ident.id, title: ident.title, artist: ident.artist, bpm: timing.bpm, offset: timing.offset, mapper: ident.mapper,
      automapper: ident.automapper, folded: timing.folded },
    boxing,
    sword,
    reports,
    sources: usable.map((u) => ({ name: u.label, characteristic: u.characteristic, notes: u.data.notes.length, density: u.density, momentary: u.momentary,
      clustered: u.clustered, bombs: u.data.bombs, walls: u.walls.counts, format: u.data.format,
      arcsAndChains: u.data.notes.filter((n) => n.from !== 'note').length, bpmChanges: u.data.bpmEvents.length, ...(u.approx && { approx: u.approx }),
      sword: { colourNotes: u.sword.sourceNotes, headsOnNotes: u.sword.headsOnNotes, chainLinks: u.data.chainLinks ?? 0, arcEnds: u.sword.arcEnds,
        looseArcEnds: u.sword.looseArcEnds, offGrid: u.data.offGrid, leadIn: u.sword.leadIn, outside: u.sword.outside, kept: u.sword.notes.length } })),
    skipped,
    judged: { sword: swordJudged.judged, boxing: boxingJudged },
    source: { kind: 'beatsaver', id: ident.key, hash: ident.hash, mapper: ident.mapper,
      url: ident.key ? 'https://beatsaver.com/maps/' + ident.key : '', levels: levelsOut },
  };
}

/** Which levels an import fills, per mode. */
export const convertedLevels = (c: Pick<Conversion, 'boxing' | 'sword'>) => ({
  boxing: levels.filter((d) => !!c.boxing[d]),
  sword: levels.filter((d) => !!c.sword[d]),
});

export { densityBands };
