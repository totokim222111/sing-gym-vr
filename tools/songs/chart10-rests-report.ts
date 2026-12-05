import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { restoreAnalysis, type Analysis } from '../../src/chartgen/analysis';
import { punchStretches } from '../../src/chartgen/breathers';
import { workPhrases } from '../../src/chartgen/musicPhrases';
import { clearsRestMove } from '../../src/chartgen/restMoves';
import { loudnessScale } from '../../src/chartgen/loudness';
import { LEAD_IN_SECONDS, readSongChart } from '../../src/game/chart';
import { generate, type GeneratedChart, type GeneratedCharts } from '../../src/chartgen/generate';
import { intenseSpans } from '../../src/chartgen/musicalRests';
import type { Span } from '../../src/chartgen/pacing';
import { bodyKinds, levels, resolveRestLimits, type Settings } from '../../src/chartgen/settings';
import { musicalEnd } from '../../src/chartgen/songPlan';
import { bodyEnd } from '../../src/game/bodyJudge';
import { saveStudioAnalysis } from '../../src/lab/chartMakerSong';
import { readChart as readNasChart } from '../../server/song-format.mjs';
import { checkGeneratedRules } from './checkRules';
import { handMetrics } from './chart10-hand-metrics';
import { measureLadder } from './ladder-report';

const review = '.local/review/chart10', baseline = join(review, 'baseline'), out = '.local/chart10';
const priorRests = join(review, 'baseline-10b');
const cf = '.local/cf-songs/files', nas = '.local/nas-songs-1125';
const world = 'world-hold-on-children-of-the-sky-mxppprdhrde';
const heading = '## 음악에 따른 손 패턴과 전신 회복 (CHART-10c)';
const eps = 1e-6;
const labels = { easy: '쉬움', normal: '보통', hard: '어려움' };
const f = (value: number) => value.toFixed(2);
const time = (p: Span) => f(p.start) + '–' + f(p.end);
const json = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
const punches = (c: GeneratedChart) => c.notes.filter((n) => n.k === 'punch');
const median = (xs: number[]) => {
  const sorted = xs.slice().sort((a, b) => a - b);
  return (sorted[Math.floor((sorted.length - 1) / 2)] + sorted[Math.floor(sorted.length / 2)]) / 2;
};
const longest = (spans: Span[]) => Math.max(0, ...spans.map((p) => p.end - p.start));

const inside = (span: Span, t: number) => t >= span.start - eps && t < span.end - eps;
const bodyLabels = { squat: '스쿼트', weave: '위빙', step: '스텝', guard: '가드' };

function measureBody(c: GeneratedChart, end: number) {
  const rests = c.musicalRests ?? [];
  const seconds = rests.reduce((sum, r) => sum + r.end - r.start, 0);
  const bodies = c.notes.filter((n) => n.k !== 'punch');
  const measure = (inRest: boolean) => ({
    seconds: inRest ? seconds : Math.max(0, end - LEAD_IN_SECONDS - seconds),
    counts: bodyKinds.map((kind) => bodies.filter((n) => n.k === kind &&
      rests.some((r) => inside(r, n.t)) === inRest).length),
  });
  return { rest: measure(true), work: measure(false) };
}

function recoveryMix(c: GeneratedChart) {
  return (c.musicalRests ?? []).map((r) => {
    const notes = c.notes.filter((n) => inside(r, n.t));
    const hasBody = notes.some((n) => n.k !== 'punch');
    return hasBody ? notes.some((n) => n.k === 'punch') ? 'mixed' : 'body' : notes.length ? 'punch' : 'empty';
  });
}

function examples(c: GeneratedChart, a: Analysis, end: number) {
  const rests = c.musicalRests ?? [];
  const hits = punches(c);
  const phrases = workPhrases(c, a, c.editGrid?.meter ?? 4, end, rests);
  const kinds = phrases.flatMap((p) => {
    const notes = hits.filter((n) => inside(p, n.t));
    if (notes.length < 6) return [];
    const repeat = notes.filter((n, i) => i > 0 && n.hand === notes[i - 1].hand).length;
    const straight = notes.filter((n) => n.dir === 'F').length;
    const label = repeat === 0 && straight === notes.length ? '양손 교대 직선' :
      repeat > (notes.length - 1) / 2 ? '한 손 묶음' : repeat || straight < notes.length ? '복싱 콤보' : '양손 교대';
    return [{ ...p, label, detail: time(p) + ' ' + label + ' (' + notes.length + '타, 첫 손 ' +
      (notes[0].hand === 'L' ? '왼손' : '오른손') + ')' }];
  });
  const switchAt = kinds.findIndex((p, i) => i > 0 && p.label !== kinds[i - 1].label && p.start - kinds[i - 1].end < eps);
  const followedByRest = rests.find((r) => kinds.some((p) => Math.abs(r.start - p.end) < eps));
  const transition = switchAt > 0 ? kinds.slice(switchAt - 1, switchAt + 1).map((p) => p.detail) : [];
  const formatRest = (r: Span) => {
    const notes = c.notes.filter((n) => inside(r, n.t));
    const body = notes.flatMap((n) => n.k === 'punch' ? [] : [bodyLabels[n.k]]);
    return time(r) + ' 회복 (' + [...body, notes.filter((n) => n.k === 'punch').length + '타'].join(' · ') + ')';
  };
  const recovery = followedByRest ? [kinds.find((p) => Math.abs(followedByRest.start - p.end) < eps)!.detail, formatRest(followedByRest)] :
    rests.slice(0, 2).map(formatRest);
  return { transition: transition.join(' → '), recovery: recovery.join(' → ') };
}

const ids = readdirSync(baseline, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name);
const rows = ids.map((id, i) => {
  const previous = json(join(baseline, id, 'payload.json')) as {
    charts: GeneratedCharts; analysis: Analysis & { studio: { settings: Settings } };
  };
  const restBaseline = json(join(priorRests, id, 'payload.json')) as typeof previous;
  const s = previous.analysis.studio.settings;
  const source = existsSync(join(cf, id, 'analysis.json')) ? cf : nas;
  const raw = json(join(source, id, 'analysis.json')) as Analysis;
  const a = restoreAnalysis(raw);
  a.loudness ??= previous.analysis.loudness;
  const next = generate(a, s);
  const loudEnd = a.loudness?.effectiveEnd ?? a.duration;
  const end = Math.min(loudEnd, a.stems ? musicalEnd(a.stems, a.duration) : a.duration);
  for (const [index, d] of levels.entries()) {
    const c = next[d], limits = resolveRestLimits(s, d);
    readSongChart(c);
    readNasChart(c);
    checkGeneratedRules(c);
    assert(c.notes.every((n) => loudnessScale(a.loudness, n.t) > 0 &&
      (n.k === 'punch' ? n.t : bodyEnd(n)) <= loudEnd + eps), id + '/' + d + ' 음량·종료 제한');
    assert(longest(intenseSpans(c.notes, d, end)) <= limits.maxSeconds + eps, id + '/' + d + ' 연타 길이 초과');
    for (const p of c.musicalRests ?? []) {
      const approximate = limits.minSeconds === 8 ? 0.5 : 0;
      assert(p.end - p.start >= limits.minSeconds - approximate - eps, id + '/' + d + ' 휴식 길이 부족');
      const moves = c.notes.filter((n) => inside(p, n.t));
      const strikes = moves.reduce((count, n) => count + (n.k === 'punch' ? 1 : n.k === 'guard' ? n.count : 0), 0);
      assert(strikes <= limits.density * (p.end - p.start) + eps, id + '/' + d + ' 휴식 밀도 초과');
      assert(moves.every((n) => n.k === 'punch' || moves.every((hit) => hit.k !== 'punch' ||
        clearsRestMove(hit.t, n))), id + '/' + d + ' 휴식의 몸 동작 앞뒤 간격');
    }
    if (index > 0) {
      const prior = next[levels[index - 1]], ratio = d === 'normal' ? 1.25 : 1.4;
      assert(punches(c).length >= punches(prior).length * ratio && c.notes.length >= prior.notes.length * ratio,
        id + '/' + d + ' 난이도 밀도 역전');
      assert(c.notes.length - punches(c).length > prior.notes.length - punches(prior).length,
        id + '/' + d + ' 몸 동작 역전');
    }
  }
  const levelsData = levels.map((d) => ({
    before: handMetrics(json(join(source, id, `chart.${d}.json`)), loudEnd),
    chart10: handMetrics(previous.charts[d], loudEnd),
    after: handMetrics(next[d], loudEnd),
    restBefore: measureBody(restBaseline.charts[d], end),
    restAfter: measureBody(next[d], end),
    mix: recoveryMix(next[d]),
    maxEffort: longest(intenseSpans(next[d].notes, d, end)),
  }));
  const sample = ['gouryella-extended-mix-z8kqdwybi6g', world, 'sandstorm-5rk8u2ftag0'].includes(id)
    ? examples(next.normal, a, end) : undefined;
  writeFileSync(join(out, id, 'payload.json'), JSON.stringify({ ...previous, charts: next,
    analysis: saveStudioAnalysis(a, s, next.normal) }) + '\n');
  console.log(`${i + 1}/${ids.length} ${id}`);
  const reference = id === world ? { before: previous.charts.hard, after: next.hard } : undefined;
  return { id, title: s.title, levelsData, sample, reference };
});

const report = [heading, '',
  `${rows.length}곡의 같은 원본 분석과 BPM·첫 박을 사용했다. 교대 비율은 연속 두 펀치의 손이 다른 비율이며, 최장 교대는 같은 손이 다시 나오기 전까지의 펀치 수다. 분당 프레이즈는 이전 리포트와 같은 손·방향 조합을 60초 창에서 집계했다. 각 칸은 중앙값 / 최댓값이다.`, '',
  '| 난이도 | 지표 | CHART-10 이전 | CHART-10 | CHART-10c |',
  '|---|---|---:|---:|---:|'];
for (const [i, d] of levels.entries()) for (const [field, label] of [
  ['alternation', '교대 비율 (%)'], ['longest', '최장 교대 (타)'], ['phraseTypes', '분당 프레이즈 종류'],
] as const) {
  const columns = (['before', 'chart10', 'after'] as const).map((v) => {
    const values = rows.map((r) => r.levelsData[i][v][field]);
    const format = field === 'longest' ? String : f;
    return format(median(values)) + ' / ' + format(Math.max(...values));
  });
  report.push(`| ${labels[d]} | ${label} | ${columns.join(' | ')} |`);
}

report.push('', '### 회복 구절 안팎의 몸 동작', '',
  '각 구간의 몸 동작 수를 같은 구간의 코퍼스 전체 시간으로 나눴다. 시작 5초 이후에서 음악 종료까지 집계했다. 회복 시간은 난이도별로 각각 배치된 구절의 길이 합이다.', '',
  '| 난이도 | 구간 | 몸 동작/분 CHART-10b → CHART-10c | 회복 구절이 있는 곡 CHART-10b → CHART-10c |',
  '|---|---|---:|---:|');
for (const [i, d] of levels.entries()) for (const zone of ['rest', 'work'] as const) {
  const totals = (['restBefore', 'restAfter'] as const).map((v) => {
    const data = rows.map((r) => r.levelsData[i][v][zone]);
    const minutes = data.reduce((sum, n) => sum + n.seconds, 0) / 60;
    const rates = bodyKinds.map((_, k) => data.reduce((sum, n) => sum + n.counts[k], 0) / Math.max(eps, minutes));
    return { total: rates.reduce((sum, n) => sum + n, 0), rates };
  });
  const rates = bodyKinds.map((k, j) => bodyLabels[k] + ' ' + totals.map((t) => f(t.rates[j])).join(' → ')).join(' · ');
  const covered = (['restBefore', 'restAfter'] as const).map((v) =>
    rows.filter((r) => r.levelsData[i][v].rest.seconds > 0).length).join(' → ');
  report.push(`| ${labels[d]} | ${zone === 'rest' ? '회복' : '회복 밖'} | ${totals.map((t) => f(t.total)).join(' → ')} (${rates}) | ${zone === 'rest' ? covered + '곡' : '—'} |`);
}
const mix = rows.flatMap((r) => r.levelsData.flatMap((d) => d.mix));
const countMix = (type: (typeof mix)[number]) => mix.filter((v) => v === type).length;
report.push('', `회복 구절 ${mix.length}개 중 몸 동작만 배치한 구절은 ${countMix('body')}개, 가벼운 펀치를 섞은 구절은 ${countMix('mixed')}개, 펀치만 있는 구절은 ${countMix('punch')}개, 노트가 없는 구절은 ${countMix('empty')}개다.`, '',
  `재생성 채보의 최장 고강도 구간은 ${f(Math.max(...rows.flatMap((r) => r.levelsData.map((d) => d.maxEffort))))}초다.`,
  '', '### 보통 패턴 전환 예시', '',
  '| 곡 | 인접 구절 (초) | 회복 예시 (초) |', '|---|---|---|');
for (const r of rows) if (r.sample)
  report.push(`| ${r.title.replaceAll('|', '\\|')} | ${r.sample.transition || '—'} | ${r.sample.recovery || '—'} |`);

const reference = rows.find((r) => r.id === world)!.reference!;
const referenceChange = reference.after.notes.length / reference.before.notes.length - 1;
const oldPunches = punches(reference.before), nextPunches = punches(reference.after);
const nextTimes = new Set(nextPunches.map((n) => n.t));
const keptBlocks = punchStretches(oldPunches).flatMap((p) => {
  const length = p.end - p.start;
  if (length.toFixed(1) !== '5.5') return [];
  const hits = oldPunches.filter((n) => n.t >= p.start && n.t <= p.end);
  return hits.every((n) => nextTimes.has(n.t)) ? [{ ...p, length, rate: hits.length / length }] : [];
}).sort((a, b) => Math.abs(a.rate - 4.65) - Math.abs(b.rate - 4.65));
const kept = keptBlocks[0];
const beforeLadder = measureLadder(reference.before), afterLadder = measureLadder(reference.after);
assert(Math.abs(referenceChange) <= 0.08, 'World, Hold On 어려움 전체 노트 허용 범위 초과');
assert(kept && Math.abs(kept.rate - 4.65) <= 0.05, 'World, Hold On 어려움 연타 블록 누락');
assert(afterLadder.blockLength.toFixed(1) === '5.5' && afterLadder.blockRate.toFixed(2) === '4.65',
  'World, Hold On 어려움 승인 연타 지표 변경');
report.push('', '### World, Hold On 어려움', '',
  `전체 노트 ${reference.before.notes.length} → ${reference.after.notes.length} (${f(100 * referenceChange)}%). 펀치 ${oldPunches.length} → ${nextPunches.length}.`,
  `연속 타격 블록 중앙값은 ${f(beforeLadder.blockLength)} → ${f(afterLadder.blockLength)}초, ${f(beforeLadder.blockRate)} → ${f(afterLadder.blockRate)}타/초다. ${time(kept)}초의 ${f(kept.length)}초 블록은 기존 타점 전체를 유지했다 (${f(kept.rate)}타/초).`, '');

const path = join(review, 'report.md');
const former = readFileSync(path, 'utf8').split('\n' + heading)[0].trimEnd();
writeFileSync(path, former + '\n\n' + report.join('\n'));
