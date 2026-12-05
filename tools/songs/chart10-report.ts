import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { restoreAnalysis, sampleRate, type Analysis } from '../../src/chartgen/analysis';
import { generate, type GeneratedChart, type GeneratedCharts } from '../../src/chartgen/generate';
import { loudnessFromSavedRms, measureLoudness, relativeDb, type LoudnessCurve } from '../../src/chartgen/loudness';
import { levels, savedRuleSettings } from '../../src/chartgen/settings';
import { bodyEnd } from '../../src/game/bodyJudge';
import { readSongChart } from '../../src/game/chart';
import type { StudioAnalysis } from '../../src/lab/chartMakerNas';
import { saveStudioAnalysis } from '../../src/lab/chartMakerSong';
import { readChart as readNasChart } from '../../server/song-format.mjs';
import { handMetrics } from './chart10-hand-metrics';
import { checkGeneratedRules } from './checkRules';
import { decode } from './decode';
import { measureLadder } from './ladder-report';

const eps = 1e-6;
const cf = '.local/cf-songs/files', refs = '.local/nas-songs-1125', mirror = '.local/nas-mirror/data/songs';
const cfIndex = '.local/cf-sing-gym-vr/songs/index.json';
const out = '.local/chart10', review = '.local/review/chart10';
const world = 'world-hold-on-children-of-the-sky-mxppprdhrde';
const labels = { easy: '쉬움', normal: '보통', hard: '어려움' };
const ids = (dir: string) => readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name);
const json = (dir: string, name: string) => JSON.parse(readFileSync(join(dir, name + '.json'), 'utf8'));
const text = (s: string) => s.replaceAll('|', '\\|');
const f = (n: number) => n.toFixed(2);

function quietIntro(curve: LoudnessCurve) {
  let uninterrupted = 0;
  for (const [i, db] of curve.db.entries()) {
    uninterrupted = db - curve.reference >= -8 ? uninterrupted + 1 : 0;
    if (uninterrupted >= Math.ceil(1 / curve.step)) return (i + 1 - uninterrupted) * curve.step;
  }
  return curve.effectiveEnd;
}

function measure(chart: GeneratedChart, a: Analysis, intro: number) {
  const curve = a.loudness!, end = curve.effectiveEnd;
  const punches = chart.notes.filter((n) => n.k === 'punch');
  const hands = handMetrics(chart, end);
  let start = 0, notes15 = 0;
  for (const [i, n] of chart.notes.entries()) {
    while (n.t - chart.notes[start].t >= 15 - eps) start++;
    notes15 = Math.max(notes15, i - start + 1);
  }
  let calm = 0, missedCalm = 0, last = 5;
  for (let t = 5; t < end; t += 0.5) {
    const section = chart.sections.filter((s) => s.t <= t).at(-1);
    if (section?.type === 'high' || relativeDb(curve, t) <= -18) continue;
    calm += 0.5;
    if (calm < 30) continue;
    if (!hands.sameHand.some((time) => time >= last && time < t + 0.5)) missedCalm++;
    calm = 0;
    last = t + 0.5;
  }
  const bodyStart = Math.max(5, intro);
  const bodyHits = punches.filter((n) => n.t >= bodyStart - eps && n.t <= end + eps).length;
  return {
    hits: punches.length, bodies: chart.notes.length - punches.length, notes: chart.notes.length,
    avg: bodyHits / Math.max(1, end - bodyStart), notes15, ...hands,
    late: chart.notes.filter((n) => n.t > end + eps).map((n) => n.t),
    intro: chart.notes.filter((n) => n.t < intro - eps && relativeDb(curve, n.t) < -8).length, missedCalm,
  };
}

const all = new Map(ids(refs).map((id) => [id, join(refs, id)]));
for (const id of ids(cf)) all.set(id, join(cf, id));
const cfMeta = new Map<string, { artist?: string; environment?: string }>(existsSync(cfIndex)
  ? (JSON.parse(readFileSync(cfIndex, 'utf8')) as { id: string; artist?: string; environment?: string }[])
    .map((song) => [song.id, song]) : []);
const results = [];
mkdirSync(review, { recursive: true });
for (const [id, folder] of [...all].sort(([a], [b]) => a.localeCompare(b))) {
  const before = Object.fromEntries(levels.map((d) => [d, json(folder, 'chart.' + d)])) as GeneratedCharts;
  const raw = json(folder, 'analysis') as StudioAnalysis;
  const audioFolder = folder === join(cf, id) ? folder : join(mirror, id);
  const audioName = readdirSync(audioFolder).find((name) => /^audio\.(mp3|ogg|m4a|flac|wav)$/i.test(name));
  const a = restoreAnalysis(raw);
  if (!a.loudness) {
    if (folder === join(cf, id) && audioName) a.loudness = measureLoudness(decode(join(audioFolder, audioName)), sampleRate);
    else if (raw.energy?.length) a.loudness = loudnessFromSavedRms(raw.energy, a.hopSeconds, a.duration);
    else throw Error(id + ' 음량을 복원할 분석이 없습니다.');
  }
  const savedMeta = existsSync(join(folder, 'song.json')) ? json(folder, 'song')
    : existsSync(join(mirror, id, 'song.json')) ? json(join(mirror, id), 'song') : cfMeta.get(id);
  const { title, bpm, offset, audio } = before.normal;
  const s = savedRuleSettings({ id, title, bpm, offset, audio }, raw.studio?.settings);
  const after = generate(a, s);
  for (const d of levels) {
    readSongChart(after[d]);
    readNasChart(after[d]);
    checkGeneratedRules(after[d]);
    if (after[d].notes.some((n) => (n.k === 'punch' ? n.t : bodyEnd(n)) > a.loudness!.effectiveEnd + eps))
      throw Error(id + '/' + d + ' 음악 종료 이후 노트');
  }
  const intro = quietIntro(a.loudness);
  const metrics = (charts: Record<string, GeneratedChart>) => levels.map((d) => measure(charts[d], a, intro));
  results.push({ id, title, end: a.loudness.effectiveEnd, before: metrics(before), after: metrics(after),
    reference: id === world ? [measureLadder(before.hard, a.loudness.effectiveEnd),
      measureLadder(after.hard, a.loudness.effectiveEnd)] : undefined });
  const payload = {
    meta: { audio, title, artist: savedMeta?.artist ?? '', bpm, offset, duration: a.duration, environment: savedMeta?.environment },
    charts: after, analysis: saveStudioAnalysis(a, s, after.normal),
    published: savedMeta?.published ?? false, revision: (savedMeta?.revision ?? 0) + 1,
  };
  mkdirSync(join(out, id), { recursive: true });
  writeFileSync(join(out, id, 'payload.json'), JSON.stringify(payload) + '\n');
  console.log(`${results.length}/${all.size} ${id}`);
}

function distribution(values: number[]) {
  values.sort((a, b) => a - b);
  const i = Math.floor(values.length / 2);
  return [(values[i] + values[Math.floor((values.length - 1) / 2)]) / 2,
    values[Math.ceil(values.length * 0.95) - 1], values.at(-1)!].map(f).join(' / ');
}
const metrics = [
  ['곡 본체 평균 펀치/초', 'avg'], ['1초 교대 펀치 수', 'peakAlt'], ['같은 손 피크 타/초', 'handRate'],
  ['15초 최대 노트 수', 'notes15'], ['전체 교대 비율(%)', 'alternation'], ['측정 연타 밖 교대 비율(%)', 'outside'],
  ['최장 교대 펀치 수', 'longest'], ['분당 서로 다른 프레이즈', 'phraseTypes'], ['종료 이후 노트 수', 'late'],
  ['조용한 도입부 노트 수', 'intro'],
] as const;
const report = [
  '# CHART-10 채보 검증', '',
  `총 ${results.length}곡. 사용자 캐시 ${ids(cf).length}곡은 원곡에서 계산했고, 겹치지 않는 NAS 참조 ${results.length - ids(cf).length}곡은 저장된 믹스 RMS를 사용했다. 같은 ID는 한 번 집계했다.`, '',
  '각 칸은 중앙값 / 95백분위 / 최댓값이다. 1초 교대 피크는 반열린 1초 창의 최장 교대 타수이고, 같은 손 피크는 인접한 같은 손 타점 간격의 역수다. 평균은 첫 5초와 조용한 도입부 이후부터 음악 종료까지의 펀치 수를 기준으로 한다. 프레이즈는 배치된 손·방향 조합을 읽어 60초 창별로 집계했다.', '',
  '| 난이도 | 지표 | 전 | 후 |', '|---|---|---:|---:|',
];
for (const [i, d] of levels.entries()) for (const [label, key] of metrics) {
  const group = (version: 'before' | 'after') => distribution(results.map((song) => {
    const value = song[version][i][key];
    return typeof value === 'number' ? value : value.length;
  }));
  report.push(`| ${labels[d]} | ${label} | ${group('before')} | ${group('after')} |`);
}
report.push('', '## 보통 펀치 수 변화 상위 10곡', '',
  '| 곡 | 펀치 수 전 → 후 | 변화율 |', '|---|---:|---:|');
for (const song of results.slice().sort((a, b) => Math.abs(b.after[1].hits - b.before[1].hits) -
  Math.abs(a.after[1].hits - a.before[1].hits)).slice(0, 10)) {
  report.push(`| ${text(song.title)} | ${song.before[1].hits} → ${song.after[1].hits} | ${f(100 * (song.after[1].hits / song.before[1].hits - 1))}% |`);
}
const late = results.filter((song) => song.before.some((m) => m.late.length));
report.push('', `## 기존 채보의 음악 종료 이후 노트 · ${late.length}곡`, '',
  '| 곡 | 음악 끝(초) | 기존 노트 시각(초) |', '|---|---:|---|');
for (const song of late)
  report.push(`| ${text(song.title)} | ${f(song.end)} | ${levels.flatMap((d, i) => song.before[i].late.length
    ? [labels[d] + ' ' + song.before[i].late.map(f).join(', ')] : []).join(' · ')} |`);
report.push('', '## 난이도 및 프레이즈 목표에서 벗어난 곡', '',
  '| 곡 | 항목 |', '|---|---|');
for (const song of results) {
  const [easy, normal, hard] = song.after;
  const issues: string[] = [];
  for (const [name, lower, higher, ratio] of [['보통/쉬움', easy, normal, 1.25], ['어려움/보통', normal, hard, 1.4]] as const) {
    if (higher.hits < lower.hits * ratio || higher.notes < lower.notes * ratio || higher.bodies <= lower.bodies)
      issues.push(`${name} 펀치 ${f(higher.hits / Math.max(1, lower.hits))}배 · 노트 ${f(higher.notes / Math.max(1, lower.notes))}배 · 몸 ${lower.bodies}→${higher.bodies}`);
  }
  for (const [i, m] of song.after.entries()) {
    const label = labels[levels[i]];
    if (i < 2 && m.missedCalm) issues.push(`${label} 한 손 구절이 없는 저·중강도 30초 구간 ${m.missedCalm}개`);
  }
  if (issues.length) report.push(`| ${text(song.title)} | ${issues.join(' · ')} |`);
}
const reference = results.find((song) => song.id === world)!;
const [previous, next] = reference.reference!;
report.push('', '## World, Hold On 어려움 승인 기준', '',
  '| 지표 | 기존 | 재생성 |', '|---|---:|---:|',
  `| 펀치 수 | ${previous.punches} | ${next.punches} (${f(100 * (next.punches / previous.punches - 1))}%) |`,
  `| 전체 노트 | ${reference.before[2].notes} | ${reference.after[2].notes} |`,
  `| 연속 타격 블록 길이 중앙값(초) | ${f(previous.blockLength)} | ${f(next.blockLength)} |`,
  `| 연속 타격 블록 타/초 중앙값 | ${f(previous.blockRate)} | ${f(next.blockRate)} |`, '');
writeFileSync(join(review, 'report.md'), report.join('\n'));
if (Math.abs(next.punches / previous.punches - 1) > 0.02 ||
  next.blockLength.toFixed(1) !== '5.5' || next.blockRate.toFixed(2) !== '4.65')
  throw Error('World, Hold On 어려움 승인 기준을 벗어났습니다.');
