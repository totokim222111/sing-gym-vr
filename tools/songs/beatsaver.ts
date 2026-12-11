/**
 * Import BeatSaver maps as songs for a private server.
 *
 *   npm run songs:beatsaver -- convert <key|url|zip> --out <songs dir> [--no-fill] [--density]
 *   npm run songs:beatsaver -- report <key…>
 *
 * By default, assign ranked sources to hard, normal and easy, deriving lower levels when missing.
 *
 * Downloads are cached in .local/beatsaver-cache/. Archives are read in memory
 * by the names their Info.dat gives; nothing is written under an archive name.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { analyze, sampleRate, type Analysis } from '../../src/chartgen/analysis';
import { generate, levels } from '../../src/chartgen/generate';
import { trimChartLeadIn } from '../../src/chartgen/leadIn';
import { generateSwordSet } from '../../src/chartgen/swordChart';
import {
  averageEdges, beatClock, convertMap, densityBands, downloadMapZip, hardCeiling, importNotice, importSettings, judgeLevel, keyFromFileName,
  MapError, maxFarShare, minApproxNotes, momentaryEdges, openMap, parseMapKey, readApiMap, ruleLabels, songTiming, sourceLabel,
  swordRuleViolations, swordStyle, fetchApiMap, usableDifficulties,
  type ApiMap, type ApproxReport, type ChartReport, type Conversion, type ImportMode, type OpenedMap, type RuleName, type UsableDifficulty,
} from '../../src/chartgen/beatsaver';
import { punchKind } from '../../src/chartgen/beatsaver/map';
import { difficultyNames } from '../../src/chartgen/beatsaver/convert';
import { maxDisplacedShare } from '../../src/chartgen/beatsaver/rules';
import { strongPeaks } from '../../src/chartgen/rhythm';
import { bodyAllows } from '../../src/chartgen/swordMotion';
import { LEAD_IN_SECONDS, readChart } from '../../src/game/chart';
import type { SlashNote, SwordChart } from '../../src/game/types';
import type { SwordBody } from '../../src/chartgen/swordMotion';
import { saveStudioAnalysis } from '../../src/lab/chartMakerSong';
import { packageFiles, type SongPackage } from '../../src/songs/format';
import type { Difficulty } from '../../src/songs/library';
import { checkGeneratedRules } from './checkRules';
import { rebuild } from './manifest';
import { saveFolder } from './save';

const cache = resolve('.local/beatsaver-cache');
const headers = { 'User-Agent': 'vr-gym-map-import/0.1' };
const fetcher = (url: string, init?: RequestInit) => fetch(url, { ...init, headers: { ...headers, ...init?.headers } });

function decodeOgg(bytes: Uint8Array) {
  const run = spawnSync('ffmpeg', ['-v', 'error', '-i', 'pipe:0', '-vn', '-t', '901', '-ar', String(sampleRate), '-ac', '1', '-f', 'f32le', 'pipe:1'],
    { input: bytes, maxBuffer: 120 * 1024 * 1024 });
  if (run.error && (run.error as NodeJS.ErrnoException).code === 'ENOENT') throw Error('FFmpeg를 설치하고 PATH에 추가해 주세요.');
  if (run.error) throw run.error;
  if (run.status !== 0) throw Error(run.stderr.toString() || 'ffmpeg 디코딩 실패');
  return new Float32Array(run.stdout.buffer, run.stdout.byteOffset, run.stdout.length / 4);
}

async function load(input: string): Promise<{ bytes: Uint8Array; api?: ApiMap; key?: string }> {
  mkdirSync(cache, { recursive: true });
  if (/\.zip$/i.test(input) && existsSync(input)) {
    if (statSync(input).size > 256 * 1024 * 1024) throw new MapError('맵 zip이 너무 커요.');
    return { bytes: new Uint8Array(readFileSync(input)), key: keyFromFileName(basename(input)) };
  }
  const key = parseMapKey(input);
  if (!key) throw new MapError('BeatSaver 맵 번호나 주소, 또는 맵 zip 경로를 입력해 주세요 · ' + input);
  const metaPath = join(cache, key + '.json');
  let raw: unknown;
  if (existsSync(metaPath)) raw = JSON.parse(readFileSync(metaPath, 'utf8'));
  else {
    // fetchApiMap validates; keep the raw answer so a later run needs no request.
    let body: unknown;
    await fetchApiMap(key, async (url, init) => {
      const response = await fetcher(url, init);
      body = await response.clone().json().catch(() => undefined);
      return response;
    });
    raw = body;
    writeFileSync(metaPath, JSON.stringify(raw));
  }
  const api = readApiMap(raw);
  if (!/^[0-9a-f]{40}$/.test(api.hash)) throw new MapError('맵 해시가 올바르지 않아요.');
  const zipPath = join(cache, api.hash + '.zip');
  if (!existsSync(zipPath)) writeFileSync(zipPath, await downloadMapZip(api, fetcher));
  return { bytes: new Uint8Array(readFileSync(zipPath)), api, key };
}

interface Imported {
  /** Seconds spent in convertMap. */
  seconds: number;
  map: OpenedMap;
  analysis: Analysis;
  conversion: Conversion;
  settings: ReturnType<typeof importSettings>;
  /** The usable difficulties by label, as convertMap saw them (approximated data for extension maps). */
  usable: Map<string, UsableDifficulty>;
}
async function importMap(input: string, fillEmpty = false, order: 'rank' | 'density' = 'rank'): Promise<Imported> {
  const { bytes, api, key } = await load(input);
  const map = await openMap(bytes, { api, key });
  const analysis = analyze(decodeOgg(map.files.audio));
  const settings = importSettings(map);
  const boxing = generate(analysis, settings);
  const sword = generateSwordSet(analysis, settings, boxing);
  const started = performance.now();
  const conversion = convertMap({ files: map.files, identity: map.identity, analysis, settings, auto: { boxing, sword }, fillEmpty, order });
  const seconds = (performance.now() - started) / 1000;
  const { usable } = usableDifficulties(map.files, map.identity.api, songTiming(map.files), boxing.normal.duration);
  return { map, analysis, conversion, settings, seconds, usable: new Map(usable.map((u) => [u.label, u])) };
}

async function convert(input: string, out: string, fillEmpty: boolean, order: 'rank' | 'density') {
  const { map, analysis, conversion, settings } = await importMap(input, fillEmpty, order);
  const { meta } = conversion;
  const pkg: SongPackage = {
    id: meta.id,
    meta: { title: meta.title, artist: meta.artist, bpm: meta.bpm, offset: meta.offset, duration: analysis.duration, audio: settings.audio,
      source: conversion.source },
    audio: new Blob([map.files.audio as BlobPart]),
    charts: Object.fromEntries(levels.flatMap((d) => (conversion.boxing[d] ? [[d, trimChartLeadIn(conversion.boxing[d])]] : []))),
    sword: { charts: conversion.sword },
    analysis: saveStudioAnalysis(analysis, settings, conversion.boxing.normal ?? Object.values(conversion.boxing)[0] ?? boxing.normal),
  };
  const root = resolve(out);
  mkdirSync(root, { recursive: true });
  await saveFolder(root, meta.id, packageFiles(pkg), true);
  if (root === resolve('public/songs')) rebuild(root);
  console.log(`${join(root, meta.id)} · ${meta.title} · ${meta.bpm} BPM`);
  for (const r of conversion.reports)
    console.log(r.treatment === 'missing' ? `${r.mode} ${r.level} · 없음` :
      `${r.mode} ${r.level} ← ${r.from ?? '자동 채보'} · ${r.treatment} · ${r.finalHits}타 · 초당 ${r.finalDensity.toFixed(2)}`);
  console.log(importNotice);
}

// ---- report ---------------------------------------------------------------------------------

const pct = (n: number, d: number) => (d ? ((100 * n) / d).toFixed(1) + '%' : '–');
const ok = (pass: boolean) => (pass ? '통과' : '**실패**');
const names: Record<Difficulty, string> = { easy: '쉬움', normal: '보통', hard: '어려움' };
const treatmentNames: Record<string, string> = { 'as-is': '그대로', thinned: '줄임', approx: '근사', auto: '자동 채보', missing: '없음' };

/**
 * The source each level should use, recomputed here from the judged rates (not with the importer's
 * own function): the higher of the average and momentary levels; Standard first; the harder wins.
 */
function expectedSource(mode: ImportMode, d: Difficulty, candidates: ChartReport['candidates']) {
  const landed = candidates.filter((c) => judgeLevel(mode, c.average, c.momentary) === d);
  const pool = landed.some((c) => c.standard) ? landed.filter((c) => c.standard) : landed;
  return pool.slice().sort((a, b) => b.average - a.average || b.momentary - a.momentary)[0]?.name;
}
const judgedText = (mode: ImportMode, candidates: ChartReport['candidates']) => candidates.map((c) =>
  `${c.name} 평균 ${c.average.toFixed(3)}·순간 ${c.momentary.toFixed(2)} → ${names[c.level]}${c.used ? '' : ' (안 씀)'}`).join(', ');

/** The difficulty behind a label, as convertMap used it (approximated for extension maps). */
function entry(imported: Imported, label: string) {
  const u = imported.usable.get(label);
  if (!u) throw Error('원본 난이도를 찾지 못함 · ' + label);
  return u;
}
function sourceTimes(imported: Imported, name: string, ignoreBpmChanges = false) {
  const { files } = imported.map;
  const u = entry(imported, name);
  const clock = ignoreBpmChanges ? beatClock(files.info.bpm, files.info.songTimeOffset, []) : u.clock;
  return [...new Set(u.data.notes.map((n) => Math.round(clock(n.beat) * 1e6) / 1e6))].sort((a, b) => a - b);
}
function entryTimes(imported: Imported, name: string, events: { beat: number; bpm: number }[]) {
  const { files } = imported.map;
  const clock = beatClock(files.info.bpm, files.info.songTimeOffset, events);
  return [...new Set(entry(imported, name).data.notes.map((n) => Math.round(clock(n.beat) * 1e6) / 1e6))].sort((a, b) => a - b);
}
function nearest(sorted: number[], t: number) {
  let lo = 0,
    hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sorted[mid] < t) lo = mid + 1;
    else hi = mid;
  }
  return Math.min(Math.abs((sorted[lo] ?? Infinity) - t), Math.abs((sorted[lo - 1] ?? Infinity) - t));
}

/** F4: how many note times sit on an onset our own analysis found in the audio. */
const onsetWindow = 0.04;
/** (a) must beat the +100 ms shift and the no-BPM-change control by this many points (a guess). */
const onsetMargin = 15;
function onsetCheck(imported: Imported) {
  const { analysis, map } = imported;
  const onsets = strongPeaks(analysis).map((f) => f * analysis.hopSeconds);
  // The densest usable difficulty, preferring ones taken as written over approximations.
  const all = [...imported.usable.values()];
  const plain = all.filter((u) => !u.approx);
  const densest = (plain.length ? plain : all).reduce((a, b) => (b.data.notes.length > a.data.notes.length ? b : a));
  const name = densest.label;
  const share = (times: number[]) => (100 * times.filter((t) => nearest(onsets, t) <= onsetWindow + 1e-9).length) / Math.max(1, times.length);
  const times = sourceTimes(imported, name).filter((t) => t >= 0 && t <= analysis.duration);
  const changes = densest.data.bpmEvents.some((e) => Math.abs(e.bpm - map.files.info.bpm) > 1e-3) || !!map.files.audioData;
  const a = share(times),
    b = share(times.map((t) => t + 0.1)),
    c = changes ? share(sourceTimes(imported, name, true).filter((t) => t >= 0 && t <= analysis.duration)) : undefined;
  // Diagnostic: the shift (−150…+150 ms, 5 ms steps) at which the note times sit best on the onsets.
  let bestShift = 0, bestShare = -1;
  for (let ms = -150; ms <= 150; ms += 5) {
    const v = share(times.map((t) => t + ms / 1000));
    if (v > bestShare + 1e-9 || (Math.abs(v - bestShare) < 1e-9 && Math.abs(ms) < Math.abs(bestShift))) [bestShift, bestShare] = [ms, v];
  }
  const editorEvents = densest.data.editorBpmChanges ?? [];
  const editor = editorEvents.length;
  // Where the map only has the editor's grid changes, show what applying them would give.
  const withEditor = editor ? share(entryTimes(imported, name, editorEvents).filter((t) => t >= 0 && t <= analysis.duration)) : undefined;
  const flags = [a < b + onsetMargin ? `(a) ${a.toFixed(1)}가 (b)보다 ${onsetMargin}점 이상 높지 않음` : '',
    c !== undefined && a < c + onsetMargin ? `(a) ${a.toFixed(1)}가 (c)보다 ${onsetMargin}점 이상 높지 않음` : ''].filter(Boolean);
  return { name: name + (densest.approx ? ' (근사)' : ''), notes: times.length, onsets: onsets.length, a, b, c, flags,
    offset: map.files.info.songTimeOffset, bestShift, bestShare, editor, withEditor };
}

interface Row {
  rules: boolean;
  lines: string[];
  cells: string[];
  /** Sword with a map source: source colour notes at or after 5 s, how many are present exactly, and chart notes with no source. */
  literal?: { expected: number; matched: number; extra: number };
}

function evaluate(imported: Imported, r: ChartReport, duration: number): Row {
  if (r.treatment === 'missing') {
    const expected = expectedSource(r.mode, r.level, r.candidates);
    const branchOk = expected === undefined;
    return {
      rules: branchOk,
      lines: [`이 난이도로 판정된 원본 없음 (다시 계산한 기대값: ${expected ?? '없음'}) ${ok(branchOk)} · ${judgedText(r.mode, r.candidates)}`],
      cells: [imported.conversion.meta.id, r.mode === 'sword' ? '소드' : '복싱', names[r.level], '–', '없음', '–', '–', '–', '–', '–', '–', ok(branchOk)],
    };
  }
  return r.mode === 'sword' ? evaluateSword(imported, r, duration) : evaluateBoxing(imported, r);
}
const rates = (r: ChartReport) => r.average === undefined ? '–' : `${r.average.toFixed(2)} / ${r.momentary!.toFixed(2)}`;

function evaluateBoxing(imported: Imported, r: ChartReport): Row {
  const { conversion } = imported;
  const chart = conversion.boxing[r.level]!;
  const band = densityBands[r.mode][r.level];
  const lines: string[] = [];
  let format = true;
  try {
    readChart(chart);
  } catch (e) {
    format = false;
    lines.push('readChart: ' + (e as Error).message);
  }
  let violations: string[] = [];
  try {
    checkGeneratedRules(chart);
  } catch (e) {
    violations = [(e as Error).message];
  }
  const expected = r.treatment === 'auto' ? undefined : expectedSource(r.mode, r.level, r.candidates);
  const branchOk = r.treatment === 'auto' ? expectedSource(r.mode, r.level, r.candidates) === undefined : expected === r.from;
  const final = r.finalDensity;
  const thinned = r.treatment === 'thinned' || !!r.thinned;
  // Thinned exactly when the chosen source's legal chart is above the band.
  const thinOk = r.treatment === 'auto' || thinned === ((r.legalDensity ?? 0) > band.hi + 1e-9);
  const window = r.goal;
  const bandOk = r.treatment === 'auto' || (thinned ? !!window && final >= window[0] - 1e-9 && final <= window[1] + 1e-9 : final <= band.hi + 1e-9);
  const bodyOk = r.bodies >= r.bodyQuota;
  const displacedShare = r.displaced / Math.max(1, r.finalHits + r.displaced);
  lines.push(`형식(readChart) ${ok(format)} · 규칙 검사 ${ok(!violations.length)}${violations.length ? ' — ' + violations.slice(0, 4).join('; ') + (violations.length > 4 ? ` 외 ${violations.length - 4}건` : '') : ''}`);
  lines.push(`이 난이도 규칙으로 편곡한 채보의 판정(초당): ${judgedText('boxing', r.candidates)} → ${r.from ?? '자동 채보'} (다시 계산한 기대값: ${expected ?? '없음'}) ${ok(branchOk)}`);
  if (r.treatment !== 'auto')
    lines.push(`합법 밀도 d ${r.legalDensity!.toFixed(3)} (구간 [${band.lo}, ${band.hi}]) → ${thinned ? '줄임' : '그대로'} (규칙 ${r.rule}) ${ok(thinOk)} · 최종 밀도 ${final.toFixed(3)} ${ok(bandOk)}` +
      (thinned ? ` · 줄임 목표 [${window![0].toFixed(3)}, ${window![1].toFixed(3)}] (원본 ${r.thinnedHits}타 남김, 시도 ${r.thinTrials}회)` : '') +
      (final < band.lo - 1e-9 ? ' · 구간 아래(원본이 이 난이도로 판정됨)' : ''));
  lines.push(`몸 동작 ${r.bodies}회 = 분당 ${r.bodiesPerMinute.toFixed(1)} (생성기 최소 ${r.bodyQuota}회) ${bodyOk ? '통과' : `**부족 ${r.bodyQuota - r.bodies}회**`} · 몸 동작 때문에 빠진 타격 ${r.displaced} (${(displacedShare * 100).toFixed(1)}%, 한도 ${maxDisplacedShare * 100}%)`);
  if (r.treatment !== 'auto') {
    const removed = Object.entries(r.drops).filter(([, n]) => n).sort((a, b) => b[1] - a[1]).map(([rule, n]) => `${ruleLabels[rule as RuleName]} ${n}`);
    lines.push(`규칙으로 지운 노트: ${removed.join(', ') || '없음'}${r.restError ? ` · 쉬는 구간 경고: ${r.restError}` : ''}`);
    const times = sourceTimes(imported, r.from!);
    const tolerance = 0.015,
      need = 0.95;
    const hits = chart.notes.filter((n) => n.k === 'punch');
    const close = hits.filter((n) => nearest(times, n.t) <= tolerance + 1e-9).length;
    lines.push(`시간 충실도 ${pct(close, hits.length)} (${close}/${hits.length}, ${tolerance * 1000} ms 이내, 기준 ${need * 100}%) ${ok(close >= need * hits.length)}`);
    const hand = r.trace.filter((t) => t.hand === (t.source.color === 0 ? 'L' : 'R')).length;
    const kind = r.trace.filter((t) => t.kind === punchKind(t.source.dir)).length;
    lines.push(`색→손 유지 ${pct(hand, r.trace.length)}, 화살표→펀치 종류 유지 ${pct(kind, r.trace.length)} (기준 없음)`);
  }
  const rules = format && !violations.length && branchOk && thinOk && bandOk;
  return {
    rules,
    lines,
    cells: [conversion.meta.id, '복싱', names[r.level], r.from ?? '자동 채보', treatmentNames[r.treatment] + (r.treatment === 'approx' && thinned ? '·줄임' : ''),
      rates(r), r.legalDensity === undefined ? '–' : r.legalDensity.toFixed(2), final.toFixed(2), ok(bandOk && thinOk),
      r.bodiesPerMinute.toFixed(1) + (bodyOk ? '' : ` (부족 ${r.bodyQuota - r.bodies})`), r.treatment === 'auto' ? '–' : String(r.displaced), ok(rules)],
  };
}

// ---- sword: literal check, recomputed from the map file --------------------------------------

const lanes = [-2, -1, 1, 2],
  directions = ['U', 'D', 'L', 'R', 'UL', 'UR', 'DL', 'DR', 'any'];
const timeTolerance = 0.002;
const houseRules = ['되받아치기(R1)', '팔 꼬임(R2)', '과녁 겹침'];

/**
 * The mapper's colour notes of one difficulty, read again from the parsed (for extension maps,
 * approximated) file: plain notes and chain heads (a head on a plain note is that note). Arc ends are ribbons, not notes.
 */
function mapperNotes(imported: Imported, name: string) {
  const u = entry(imported, name);
  const data = u.data;
  const key = (n: { beat: number; color: number; x: number; y: number }) => `${n.beat}|${n.color}|${n.x}|${n.y}`;
  const plain = new Set(data.notes.filter((n) => n.from === 'note').map(key));
  const notes = data.notes.filter((n) => n.from === 'note' || (n.from === 'chain' && !plain.has(key(n))))
    .map((n) => ({ t: u.clock(n.beat), hand: n.color === 0 ? 'L' : 'R', col: lanes[n.x], row: n.y, dir: directions[n.dir] }));
  return { entry: data, notes };
}

/** Match every source colour note at or after 5 s to one chart note: time within 2 ms, hand, lane, row and direction equal. */
function literalCheck(imported: Imported, r: ChartReport, duration: number) {
  const { entry: data, notes } = mapperNotes(imported, r.from!);
  const chart = imported.conversion.sword[r.level]!;
  const slashes = chart.notes.filter((n): n is SlashNote => n.k === 'slash');
  const leadIn = notes.filter((n) => n.t < LEAD_IN_SECONDS).length;
  const outside = notes.filter((n) => n.t >= LEAD_IN_SECONDS && n.t > duration).length;
  const expected = notes.filter((n) => n.t >= LEAD_IN_SECONDS && n.t <= duration);
  const used = new Uint8Array(slashes.length);
  const misses = { time: 0, hand: 0, lane: 0, row: 0, dir: 0, other: 0 };
  let matched = 0;
  for (const n of expected) {
    let lo = 0,
      hi = slashes.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (slashes[mid].t < n.t - timeTolerance - 1e-9) lo = mid + 1;
      else hi = mid;
    }
    let found = -1;
    const near: SlashNote[] = [];
    for (let k = lo; k < slashes.length && slashes[k].t <= n.t + timeTolerance + 1e-9; k++) {
      if (used[k]) continue;
      const s = slashes[k];
      near.push(s);
      if (s.hand === n.hand && s.col === n.col && s.row === n.row && s.dir === n.dir) {
        found = k;
        break;
      }
    }
    if (found >= 0) {
      used[found] = 1;
      matched++;
      continue;
    }
    // Name the first attribute that differs on the nearest candidate, for the report only.
    const s = near[0];
    if (!s) misses.time++;
    else if (s.hand !== n.hand) misses.hand++;
    else if (s.col !== n.col) misses.lane++;
    else if (s.row !== n.row) misses.row++;
    else if (s.dir !== n.dir) misses.dir++;
    else misses.other++;
  }
  return { source: notes.length, bombs: data.bombs, chainLinks: data.chainLinks ?? 0, leadIn, outside, expected: expected.length, matched,
    extra: slashes.length - matched, misses, slashes };
}

function evaluateSword(imported: Imported, r: ChartReport, duration: number): Row {
  const { conversion } = imported;
  const chart = conversion.sword[r.level]!;
  const lines: string[] = [];
  let format = true;
  try {
    readChart(chart);
  } catch (e) {
    format = false;
    lines.push('readChart: ' + (e as Error).message);
  }
  const violations = swordRuleViolations(chart as SwordChart, imported.settings);
  const expected = expectedSource('sword', r.level, r.candidates);
  const branchOk = r.treatment === 'auto' ? expected === undefined : expected === r.from;
  lines.push(`원본 판정(그대로 채보, 노트/초): ${judgedText('sword', r.candidates)} → ${r.from ?? '자동 채보'} (다시 계산한 기대값: ${expected ?? '없음'}) ${ok(branchOk)}`);
  if (r.treatment === 'auto') {
    lines.push(`형식(readChart) ${ok(format)} · 우리 생성기 채보 규칙 검사 ${ok(!violations.length)}${violations.length ? ' — ' + violations.slice(0, 4).join('; ') : ''}`);
    lines.push(`밀도 ${r.finalDensity.toFixed(3)} · 몸 동작 ${r.bodies}회 = 분당 ${r.bodiesPerMinute.toFixed(1)}`);
    const rules = format && !violations.length && branchOk;
    return {
      rules,
      lines,
      cells: [conversion.meta.id, '소드', names[r.level], '자동 채보', '자동 채보', '–', '–', r.finalDensity.toFixed(2), ok(true), r.bodiesPerMinute.toFixed(1), '–', ok(rules)],
    };
  }
  const c = literalCheck(imported, r, duration);
  const literal = c.matched === c.expected && c.extra === 0;
  const detail = r.sword!;
  const bodies = chart.notes.filter((n): n is SwordBody => n.k !== 'slash');
  const conflicts = c.slashes.filter((n) => !bodyAllows(n, bodies)).length;
  const displaced = c.expected - c.matched + conflicts;
  const density = c.slashes.length / chart.duration;
  const bandOk = judgeLevel('sword', r.average!, r.momentary!) === r.level;
  lines.push(`원본 색 노트 ${c.source} (체인 머리 포함${r.approx ? ', 근사 후' : ''}) · 버림: 5초 전 ${c.leadIn}, 곡 밖 ${c.outside} · 노트로 세지 않고 버림: 폭탄 ${c.bombs}, 체인 링크 ${c.chainLinks} · 남김 ${c.matched}`);
  lines.push(`5초 이후 원본 색 노트가 모두 있음(시각 2 ms·손·레인·높이·방향 일치): ${c.matched}/${c.expected} = ${pct(c.matched, c.expected)} ${ok(literal)}` +
    ` (없거나 다른 것: 시각 ${c.misses.time}, 손 ${c.misses.hand}, 레인 ${c.misses.lane}, 높이 ${c.misses.row}, 방향 ${c.misses.dir}, 기타 ${c.misses.other} · 원본에 없는 노트 ${c.extra})`);
  lines.push(`형식(readChart) ${ok(format)}`);
  lines.push(`몸 동작 때문에 빠지거나 못 치게 된 노트: ${displaced} ${ok(displaced === 0)}`);
  // Information only: how far the map is from our house style.
  let shortest = Infinity,
    sameHand = Infinity;
  const last: Partial<Record<string, number>> = {};
  for (const [i, n] of c.slashes.entries()) {
    const p = c.slashes[i - 1];
    if (p && n.t > p.t) shortest = Math.min(shortest, n.t - p.t);
    const h = last[n.hand];
    if (h !== undefined && n.t > h) sameHand = Math.min(sameHand, n.t - h);
    last[n.hand] = n.t;
  }
  const ms = (v: number) => (Number.isFinite(v) ? (v * 1000).toFixed(v < 0.01 ? 2 : 0) + ' ms' : '–');
  const b = detail.bodies;
  const wallDrops = Object.entries(b.wallLimits).filter(([, n]) => n).map(([rule, n]) => `${ruleLabels[rule as RuleName]} ${n}`);
  lines.push(`참고: 밀도 ${density.toFixed(3)}/초 · 순간 ${r.momentary!.toFixed(2)}/초 (${names[r.level]} 판정 ${ok(bandOk)}) · 가장 짧은 간격 ${ms(shortest)} (같은 손 ${ms(sameHand)})`);
  lines.push(`참고: 몸 동작 ${r.bodies}회 = 분당 ${r.bodiesPerMinute.toFixed(1)} (생성기 최소 ${r.bodyQuota}회${r.bodies < r.bodyQuota ? `, 부족 ${r.bodyQuota - r.bodies}` : ''}) · 벽 ${b.walls}개 중 몸 동작 ${b.wallsKept}, 노트와 겹쳐 버림 ${b.wallsOnNotes}${wallDrops.length ? ', 몸 동작 한도로 버림 ' + wallDrops.join(', ') : ''} · 생성기가 더한 몸 동작 ${b.added} (노트에 닿아 뺀 것 ${b.addedRejected})`);
  const counts: Record<string, number> = {};
  for (const v of violations) {
    const rule = v.split(' @ ')[0].split(':')[0];
    counts[rule] = (counts[rule] ?? 0) + 1;
  }
  const others = Object.entries(counts).filter(([k]) => !houseRules.includes(k)).map(([k, n]) => `${k} ${n}`);
  lines.push(`참고(우리 생성기 규칙을 어기는 횟수, 판정 안 함): ${houseRules.map((k) => `${k} ${counts[k] ?? 0}`).join(' · ')}${others.length ? ' · 그 밖에 ' + others.join(', ') : ''}`);
  const style = swordStyle(chart as SwordChart);
  lines.push(`참고(생성기 스타일): 양손 동시 비율 ${(style.doubles * 100).toFixed(1)}%, 같은 각도 연속 양손 ${style.repeatedAngles}회`);
  const rules = literal && format && displaced === 0 && branchOk;
  return {
    rules,
    lines,
    literal: { expected: c.expected, matched: c.matched, extra: c.extra },
    cells: [conversion.meta.id, '소드', names[r.level], r.from!, treatmentNames[r.treatment], rates(r), r.legalDensity!.toFixed(2), density.toFixed(2), ok(bandOk),
      r.bodiesPerMinute.toFixed(1) + (r.bodies >= r.bodyQuota ? '' : ` (부족 ${r.bodyQuota - r.bodies})`), String(displaced), ok(rules)],
  };
}

// ---- per difficulty: what each map difficulty gave ------------------------------------------

const distanceText = (a: ApproxReport) => {
  const d = a.distances, n = Math.max(1, d.none + d.half + d.one + d.two + d.more);
  return [`0 ${pct(d.none, n)}`, `≤0.5 ${pct(d.half, n)}`, `≤1 ${pct(d.one, n)}`, `≤2 ${pct(d.two, n)}`, `>2 ${pct(d.more, n)}`].join(' · ');
};
interface DifficultyRow { map: string; label: string; approx?: ApproxReport; cells: string[] }
function difficultyRows(imported: Imported): DifficultyRow[] {
  const { conversion, map } = imported;
  const id = conversion.meta.id;
  const out: DifficultyRow[] = [];
  const served = (mode: ImportMode, label: string) => {
    const j = conversion.judged[mode].find((x) => x.name === label)!;
    if (mode === 'boxing') return j.usedAt?.length ? j.usedAt.map((d) => names[d]).join('·') : '안 씀 (편곡한 채보가 모든 난이도에서 밀리거나 맞지 않음)';
    return `${names[j.level]}${j.used ? '' : ' (같은 난이도의 더 어려운 원본에 밀림)'}`;
  };
  for (const d of map.files.difficulties) {
    const name = difficultyNames[d.meta.difficulty] ?? d.meta.difficulty;
    const label = sourceLabel(d.meta.characteristic, name);
    const u = imported.usable.get(label);
    const skip = conversion.skipped.find((s) => s.characteristic === d.meta.characteristic && s.name === name);
    const a = u?.approx ?? skip?.approx;
    const src = conversion.sources.find((s) => s.name === label);
    const flags = map.identity.api?.diffs.find((x) => x.characteristic === d.meta.characteristic && x.difficulty === d.meta.difficulty);
    const needs = [...d.meta.requirements.filter((r) => r === 'Noodle Extensions' || r === 'Mapping Extensions').map((r) => r === 'Noodle Extensions' ? 'NE' : 'ME'),
      ...(flags?.ne && !d.meta.requirements.includes('Noodle Extensions') ? ['NE(API만)'] : []),
      ...(flags?.me && !d.meta.requirements.includes('Mapping Extensions') ? ['ME(API만)'] : [])];
    out.push({ map: id, label, approx: a, cells: [
      id, label, needs.join(', ') || '–', u ? (u.approx ? '근사' : '그대로') : '제외',
      a ? String(a.sourceNotes) : u ? String(u.data.notes.length) : '–',
      a ? String(a.dropped) : '–',
      a ? `${a.snapped} (${pct(a.snapped, Math.max(1, a.sourceNotes - a.dropped))}) · 방향 ${a.angles}` : '–',
      a ? `${distanceText(a)} · 한 칸 넘게 ${pct(a.far, Math.max(1, a.sourceNotes - a.dropped))}` : '–',
      a ? String(a.duplicates) : '–',
      src ? `${src.density.sword.toFixed(2)} / ${src.momentary.sword.toFixed(2)}` : '–',
      src ? `${src.density.boxing.toFixed(2)} / ${src.momentary.boxing.toFixed(2)}` : '–',
      u ? `소드 ${served('sword', label)} · 복싱 ${served('boxing', label)}` : skip?.reason ?? '–',
    ] });
  }
  return out;
}

async function report(keys: string[]) {
  const out = resolve('.local/review/beatsaver');
  mkdirSync(out, { recursive: true });
  const sections: string[] = [];
  const table: string[] = ['| 맵 | 모드 | 우리 난이도 | 원본 | 처리 | 평균 / 순간 | 합법 d | 최종 | 구간 | 몸 동작/분 | 빠진 타격 | 규칙 |', '|---|---|---|---|---|---|---|---|---|---|---|---|'];
  const diffTable: string[] = ['| 맵 | 원본 난이도 | 확장 | 처리 | 원본 노트 | 가짜·상호작용 없음 뺌 | 옮김 (비율) | 옮긴 거리 (칸) | 겹쳐서 뺌 | 소드 평균 / 순간 | 복싱 대응 펀치 평균 / 순간 (참고) | 소드 판정 · 복싱이 맡은 난이도, 또는 제외 이유 |',
    '|---|---|---|---|---|---|---|---|---|---|---|---|'];
  const onsetTable: string[] = ['| 맵 | 기준 난이도 | 노트 시각 | 온셋 | (a) 변환 | (b) +100 ms | (c) BPM 변경 무시 | 가장 잘 맞는 이동 | 판정 |', '|---|---|---|---|---|---|---|---|---|'];
  const approxAll: DifficultyRow[] = [];
  let ceilings = 0;
  const fidelity = [0, 0];
  const literal = { charts: 0, passed: 0, expected: 0, matched: 0, extra: 0 };
  for (const key of keys) {
    console.log('맵 ' + key + ' …');
    let imported: Imported;
    try {
      imported = await importMap(key, false, 'density');
    } catch (e) {
      sections.push(`## ${key}\n\n가져오기 실패: ${(e as Error).message}\n`);
      diffTable.push(`| ${key} | 가져오기 실패 | | | | | | | | | | ${(e as Error).message} |`);
      continue;
    }
    const { conversion, analysis } = imported;
    const m = conversion.meta;
    if (conversion.reports.some((r) => r.mode === 'boxing' && r.level === 'hard' && (r.treatment === 'thinned' || r.thinned))) ceilings++;
    const onset = onsetCheck(imported);
    onsetTable.push(`| ${m.id} | ${onset.name} | ${onset.notes} | ${onset.onsets} | ${onset.a.toFixed(1)}% | ${onset.b.toFixed(1)}% | ${onset.c === undefined ? (onset.editor ? `공식 BPM 변경 없음 · 편집기용 _BPMChanges ${onset.editor}개를 적용하면 ${onset.withEditor!.toFixed(1)}%` : '해당 없음') : onset.c.toFixed(1) + '%'} | ${onset.bestShift} ms (${onset.bestShare.toFixed(1)}%) | ${onset.flags.length ? '**표시** ' + onset.flags.join('; ') : '통과'} |`);
    const rows = difficultyRows(imported);
    for (const row of rows) {
      diffTable.push('| ' + row.cells.join(' | ') + ' |');
      if (row.approx) approxAll.push(row);
    }
    const lines = [`## ${m.id} · ${m.title} — ${m.artist} (맵: ${m.mapper})${m.automapper ? ' · 자동 생성 맵' : ''}`, '',
      `BPM ${m.bpm}${m.folded ? ` (원본 ${imported.map.files.info.bpm}, 40–300 범위로 접음)` : ''} · 첫 박 ${m.offset}초 · _songTimeOffset ${onset.offset} · 길이 ${analysis.duration.toFixed(1)}초 · Info v${imported.map.files.info.format} · 변환 ${(imported.seconds).toFixed(1)}초`, '',
      '| 원본 난이도 | 형식 | 노트 (아크·체인) | BPM 변경 | 폭탄 | 70 ms 묶음 | 벽(스쿼트/스텝/위빙/무시) | 소드 초당 평균 / 순간 | 복싱 초당 평균 / 순간 (대응만) | 소드: 색 노트 (체인 머리 중 색 노트 위) | 버림: 체인 링크 · 5초 전 · 곡 밖 | 아크 끝 (색 노트 없는 곳, 노트 아님) | 소드 남김 |', '|---|---|---|---|---|---|---|---|---|---|---|---|---|'];
    for (const s of conversion.sources) {
      const w = s.walls;
      const ignored = (w.short ?? 0) + (w.outer ?? 0) + (w.low ?? 0) + (w.blocked ?? 0);
      const k = s.sword;
      lines.push(`| ${s.name}${s.approx ? ' (근사)' : ''} | v${s.format} | ${s.notes} (${s.arcsAndChains}) | ${s.bpmChanges} | ${s.bombs} | ${s.clustered} | ${w.squat ?? 0}/${w.step ?? 0}/${w.weave ?? 0}/${ignored} | ${s.density.sword.toFixed(3)} / ${s.momentary.sword.toFixed(2)} | ${s.density.boxing.toFixed(3)} / ${s.momentary.boxing.toFixed(2)} | ${k.colourNotes} (${k.headsOnNotes}) | ${k.chainLinks} · ${k.leadIn} · ${k.outside} | ${k.arcEnds} (${k.looseArcEnds}) | ${k.kept}${k.offGrid ? ` (격자 밖 ${k.offGrid} 제외)` : ''} |`);
    }
    for (const s of conversion.skipped) lines.push(`| ${sourceLabel(s.characteristic, s.name)} | 제외: ${s.reason} | | | | | | | | | | | |`);
    lines.push('');
    for (const r of conversion.reports) {
      const row = evaluate(imported, r, analysis.duration);
      table.push('| ' + row.cells.join(' | ') + ' |');
      lines.push(`### ${r.mode === 'sword' ? '소드' : '복싱'} ${names[r.level]} ← ${r.treatment === 'missing' ? '없음' : r.from ?? '자동 채보'} (${treatmentNames[r.treatment]})`, '', ...row.lines.map((l) => '- ' + l), '');
      if (row.literal) {
        literal.charts++;
        if (row.rules) literal.passed++;
        literal.expected += row.literal.expected;
        literal.matched += row.literal.matched;
        literal.extra += row.literal.extra;
      }
      if (r.mode === 'boxing' && r.from) {
        const hits = conversion.boxing[r.level]!.notes.filter((n) => n.k === 'punch');
        const times = sourceTimes(imported, r.from);
        fidelity[0] += hits.filter((n) => nearest(times, n.t) <= 0.015 + 1e-9).length;
        fidelity[1] += hits.length;
      }
    }
    sections.push(lines.join('\n'));
  }
  // The snap distances behind the 25 % rule, over every approximated difficulty (kept or rejected).
  const totals = approxAll.reduce((t, row) => {
    const d = row.approx!.distances;
    return { none: t.none + d.none, half: t.half + d.half, one: t.one + d.one, two: t.two + d.two, more: t.more + d.more };
  }, { none: 0, half: 0, one: 0, two: 0, more: 0 });
  const snapTable = ['| 맵 | 원본 난이도 | 남은 노트 | 0 | ≤0.5 | ≤1 | ≤2 | >2 | 한 칸 넘게 | 결과 |', '|---|---|---|---|---|---|---|---|---|---|',
    ...approxAll.map(({ map, label, approx: a }) => {
      const d = a!.distances, n = Math.max(1, d.none + d.half + d.one + d.two + d.more);
      return `| ${map} | ${label} | ${n} | ${pct(d.none, n)} | ${pct(d.half, n)} | ${pct(d.one, n)} | ${pct(d.two, n)} | ${pct(d.more, n)} | ${(a!.farShare * 100).toFixed(1)}% | ${a!.reject ? '제외: ' + a!.reject : '근사로 가져옴'} |`;
    }),
    (() => {
      const n = Math.max(1, totals.none + totals.half + totals.one + totals.two + totals.more);
      return `| 전체 | | ${n} | ${pct(totals.none, n)} | ${pct(totals.half, n)} | ${pct(totals.one, n)} | ${pct(totals.two, n)} | ${pct(totals.more, n)} | ${pct(totals.two + totals.more, n)} | |`;
    })()];
  const body = [
    '# BeatSaver 가져오기 검수', '', importNotice, '',
    `소드 그대로·근사 가져오기: 원본 색 노트(5초 이후) ${literal.matched}/${literal.expected} = ${pct(literal.matched, literal.expected)} 그대로 · 원본에 없는 노트 ${literal.extra} · 채보 ${literal.passed}/${literal.charts}개 통과 · 복싱 시간 충실도 ${pct(fidelity[0], fidelity[1])} (15 ms)`,
    `어려움 상한까지 줄인 맵: 복싱 ${hardCeiling.boxing}타/초 ${ceilings}곡 (${keys.length}곡 중) · 소드는 줄이지 않고 어려움 상한이 없다`,
    '',
    `난이도 판정: 원본마다 평균 밀도(곡 길이 기준 초당)와 순간 밀도(가장 빽빽한 5초, 초당)를 우리 난이도로 바꿔 높은 쪽을 쓴다. 평균 경계 소드 ${averageEdges.sword.normal}/${averageEdges.sword.hard}, 복싱 ${averageEdges.boxing.normal}/${averageEdges.boxing.hard} · 순간 경계 소드 ${momentaryEdges.sword.normal}/${momentaryEdges.sword.hard}, 복싱 ${momentaryEdges.boxing.normal}/${momentaryEdges.boxing.hard}. 소드는 그대로 채보(5초 이후 색 노트)를 원본마다 한 번 잰다. 복싱은 우리 채보라서 난이도마다 모든 원본을 그 난이도 규칙으로 편곡해(구간 위면 줄여서) 편곡한 채보를 재고, 그 난이도로 판정된 것만 후보다(한 원본이 여러 난이도를 맡을 수 있다). 같은 난이도에 둘 이상이면 Standard가 먼저, 그다음 평균이 높은(같으면 순간이 높은) 원본을 쓴다. 아무 원본도 판정되지 않은 난이도는 "없음"이다.`,
    '복싱: "합법 d"는 고른 원본을 그 난이도 규칙(대응·모든 규칙·몸 동작)으로 만든 채보의 줄이기 전 밀도, "평균 / 순간"은 최종 편곡 채보의 값이다. 구간 위면 줄인다(쉬움·보통 목표 ±10 %, 어려움 [0.9·상한, 상한]). 복싱 규칙 검사는 tools/songs/checkRules.ts의 checkGeneratedRules다.',
    `소드: 맵의 색 노트를 그대로 옮긴다(폭탄, 체인 링크, 5초 전 노트만 버림). 확장 모드(Noodle·Mapping Extensions)가 필요한 난이도는 근사한다: 가짜·상호작용 없는 노트를 빼고, 정밀 위치·추가 레인·Noodle 좌표를 가장 가까운 네 레인·세 줄로, 각도를 여덟 방향으로 옮기며, 같은 손이 같은 칸·같은 시각이면 하나만 남긴다. 남은 노트가 ${minApproxNotes}개 미만이거나 ${maxFarShare * 100}%보다 많은 노트가 한 칸보다 멀리 옮겨지면 뺀다. "규칙"은 5초 이후 (근사한) 원본 색 노트가 시각 2 ms·손·레인·높이·방향까지 100 % 그대로인지, readChart, 몸 동작 때문에 빠진 노트 0, 난이도 판정을 본다.`, '',
    ...table, '',
    '## 난이도별 결과', '', ...diffTable, '',
    `## 근사: 옮긴 거리 분포 (${maxFarShare * 100}% 규칙의 근거)`, '', ...snapTable, '',
    `## 음원 온셋과의 일치 (F4, ${onsetWindow * 1000} ms 이내, 기준 난이도는 노트가 가장 많은 원본, 그대로 가져온 것 먼저)`, '',
    `(a) 실제 변환 시각, (b) 같은 시각 +100 ms, (c) BPM 변경을 무시한 시각. (a)가 (b)·(c)보다 ${onsetMargin}점 이상 높지 않으면 표시한다(기준값은 추정).`, '',
    ...onsetTable, '', ...sections, '',
  ].join('\n');
  writeFileSync(join(out, 'report.md'), body);
  console.log(join(out, 'report.md'));
}

async function main() {
  const { positionals, values } = parseArgs({ allowPositionals: true, options: { out: { type: 'string' }, fill: { type: 'boolean' }, 'no-fill': { type: 'boolean' }, density: { type: 'boolean' }, help: { type: 'boolean' } } });
  const [command, ...rest] = positionals;
  if (values.help || !command) {
    console.log(`사용법:
  npm run songs:beatsaver -- convert <맵 번호|주소|zip> --out <곡 폴더 루트> [--no-fill: 빈 단계 유지] [--density: 기존 운동 강도 기준으로 배정]
  npm run songs:beatsaver -- report <맵 번호…>   (.local/review/beatsaver/report.md)
${importNotice}`);
    return;
  }
  if (command === 'convert') {
    if (rest.length !== 1 || !values.out) throw Error('convert에는 맵 하나와 --out이 필요해요.');
    if (values.fill && values['no-fill']) throw Error('--fill과 --no-fill 중 하나만 선택하세요.');
    await convert(rest[0], values.out, !values['no-fill'], values.density ? 'density' : 'rank');
  } else if (command === 'report') {
    if (!rest.length) throw Error('report에는 맵 번호가 하나 이상 필요해요.');
    await report(rest);
  } else throw Error('알 수 없는 명령이에요 · ' + command);
}

main().catch((e) => {
  console.error((e as Error).message);
  process.exitCode = 1;
});
