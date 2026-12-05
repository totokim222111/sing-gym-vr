import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { restoreAnalysis, type Analysis } from '../../src/chartgen/analysis';
import { punchStretches } from '../../src/chartgen/breathers';
import { generate, musicalChartEnd, type GeneratedChart, type GeneratedCharts } from '../../src/chartgen/generate';
import { planHandPhrases } from '../../src/chartgen/phraseCombos';
import { levels, type Settings } from '../../src/chartgen/settings';
import { readSongChart } from '../../src/game/chart';
import { saveStudioAnalysis } from '../../src/lab/chartMakerSong';
import { readChart as readNasChart } from '../../server/song-format.mjs';
import { handMetrics } from './chart10-hand-metrics';
import { checkGeneratedRules } from './checkRules';
import { measureLadder } from './ladder-report';

const review = '.local/review/chart10', out = '.local/chart10';
const baseline = join(review, 'baseline'), prior = join(review, 'baseline-10c');
const cf = '.local/cf-songs/files', nas = '.local/nas-songs-1125';
const worldId = 'world-hold-on-children-of-the-sky-mxppprdhrde';
const exampleIds = ['arcade-legends', 'echoes-of-the-heart', 'primal-ascent'];
const heading = '## 강한 구절의 복싱 콤보와 측정 연타 (CHART-10d)';
const eps = 1e-6;
const labels = { easy: '쉬움', normal: '보통', hard: '어려움' };
const familyLabels = {
  roll: '양손 연타', 'double-jab': '더블 잽·크로스', 'double-hook': '더블 훅·크로스',
  'hook-uppercut': '훅·어퍼', 'cross-hook-cross': '크로스·훅·크로스',
};
const f = (n: number) => n.toFixed(2);
const json = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
const punches = (chart: GeneratedChart) => chart.notes.filter((n) => n.k === 'punch');
const median = (sorted: number[]) => (sorted[Math.floor((sorted.length - 1) / 2)] + sorted[Math.floor(sorted.length / 2)]) / 2;
const sorted = (ns: number[]) => ns.sort((a, b) => a - b);
const inPhrase = (p: { start: number; end: number }, t: number) => t >= p.start - eps && t < p.end - eps;
const time = (p: { start: number; end: number }) => f(p.start) + '–' + f(p.end);
type Payload = {
  charts: GeneratedCharts; meta: { title: string; duration: number };
  analysis: Analysis & { studio: { settings: Settings } };
};

function validate(previous: GeneratedChart, next: GeneratedChart) {
  const id = next.songId + '/' + next.difficulty.id;
  readSongChart(next);
  readNasChart(next);
  checkGeneratedRules(next);
  const timing = (chart: GeneratedChart) => chart.notes.map((n) => n.k === 'punch' ? [n.k, n.t, n.b] : n);
  const recovery = (chart: GeneratedChart) => chart.notes.filter((n) => chart.musicalRests?.some((r) => inPhrase(r, n.t)));
  assert.deepEqual(timing(next), timing(previous), id + ' 타점 또는 몸 동작 변경');
  assert.deepEqual(recovery(next), recovery(previous), id + ' 회복 동작 변경');
  for (const key of ['difficulty', 'motifs', 'musicalRests', 'editRests', 'arrangement'] as const)
    assert.deepEqual(next[key], previous[key], id + ' ' + key + ' 변경');
  if (next.difficulty.id === 'hard') {
    const hits = new Map(punches(next).map((n) => [n.t, n]));
    const oldHits = new Map(punches(previous).map((n) => [n.t, n]));
    for (const motif of next.motifs?.filter((m) => m.kind !== 'accents') ?? []) {
      for (const [i, t] of motif.hits.entries()) {
        const before = oldHits.get(t)!;
        assert.equal(hits.get(t)?.row, before.row, id + ' 측정 연타 높이 변경');
        if (i && oldHits.get(motif.hits[i - 1])!.hand !== before.hand)
          assert.notEqual(hits.get(t)!.hand, hits.get(motif.hits[i - 1])!.hand, id + ' 측정 연타 교대 손실');
      }
    }
  }
}

function measureFamilies(c: GeneratedChart, a: Analysis, s: Settings, end: number) {
  const { choices, hits } = planHandPhrases(c, a, s, end);
  const phraseRows = choices.map(({ phrase, combo }) => {
    const local = hits.filter((h) => inPhrase(phrase, h.note.t));
    const repeat = local.filter(({ note }, i) => i && note.hand === local[i - 1].note.hand).length;
    const family = combo?.family ?? 'roll';
    return { ...phrase, family, hits: local.length, repeat,
      rollHits: local.filter((h) => h.measured || h.roll).length };
  });
  const windows = Array.from({ length: Math.max(1, Math.round((end - 5) / 60)) }, (_, i) => {
    const start = 5 + i * 60, stop = Math.min(end, start + 60);
    const families = new Set<string>();
    const strokes = new Set<string>();
    const window = hits.filter(({ note }) => note.t >= start && note.t < stop);
    for (const [j, h] of window.entries()) {
      const previous = window[j - 1], third = window[j + 1];
      if (h.choice && !h.rest) families.add(h.choice.combo?.family ?? 'roll');
      if (!previous || h.rest || previous.rest || h.note.t - previous.note.t > 2.5) continue;
      if (h.measured && h.measured === previous.measured || h.roll && h.roll === previous.roll) {
        if (h.note.hand !== previous.note.hand) strokes.add('roll');
        continue;
      }
      const stroke = (dir: string) => /[LR]$/.test(dir) ? 'hook' : dir;
      const pair = stroke(previous.note.dir) + '/' + stroke(h.note.dir);
      if (h.note.hand === previous.note.hand) {
        if (pair === 'F/F') strokes.add('double-jab');
        if (pair === 'hook/hook') strokes.add('double-hook');
        if (pair === 'hook/U') strokes.add('hook-uppercut');
        if (pair === 'F/hook' || pair === 'hook/F') strokes.add('straight-hook');
      } else if (h.note.t - previous.note.t <= 1) {
        if (pair === 'F/F') strokes.add('one-two');
        if (third && !third.rest && third.note.hand === previous.note.hand && third.note.t - h.note.t <= 1) {
          const triplet = pair + '/' + stroke(third.note.dir);
          if (triplet === 'F/F/hook' || triplet === 'F/F/U') strokes.add('one-two-power');
          if (triplet === 'F/hook/F') strokes.add('cross-hook-cross');
        }
      }
    }
    const roll = window.filter((h) => h.measured || h.roll).length;
    return { start, stop, families: families.size, strokes: strokes.size, roll, punches: window.length };
  });
  const average = (key: 'families' | 'strokes') => windows.reduce((sum, n) => sum + n[key], 0) / windows.length;
  const longest = hits.reduce((best, h, i) => {
    const prev = hits[i - 1], alternate = prev && prev.note.hand !== h.note.hand;
    const count = alternate ? best.current + 1 : 1;
    const inRoll = h.measured || h.roll ? 1 : 0;
    const roll = (alternate ? best.currentRoll : 0) + inRoll;
    return { current: count, currentRoll: roll, max: Math.max(best.max, count),
      maxRoll: count > best.max ? roll : best.maxRoll };
  }, { current: 0, currentRoll: 0, max: 0, maxRoll: 0 });
  return { phraseRows, windows, families: average('families'), strokes: average('strokes'), longest };
}

const ids = readdirSync(prior, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name);
let world = '';
const rows = ids.map((id, i) => {
  const previous = json(join(prior, id, 'payload.json')) as Payload;
  const chart10 = json(join(baseline, id, 'payload.json')) as Payload;
  const source = existsSync(join(cf, id, 'analysis.json')) ? cf : nas;
  const a = restoreAnalysis(json(join(source, id, 'analysis.json')));
  a.loudness ??= previous.analysis.loudness;
  const s = previous.analysis.studio.settings;
  const charts = generate(a, s);
  const end = musicalChartEnd(charts.normal, a);
  const data = levels.map((d) => {
    const next = charts[d], before = previous.charts[d];
    validate(before, next);
    return { hands: [chart10.charts[d], before, next].map((c) => handMetrics(c, end)),
      notes: [before.notes.length, next.notes.length], punches: [punches(before).length, punches(next).length],
      ...measureFamilies(next, a, s, end) };
  });
  if (id === worldId) {
    const before = previous.charts.hard, after = charts.hard;
    const old = measureLadder(before), next = measureLadder(after);
    const change = 100 * (after.notes.length / before.notes.length - 1);
    assert(Math.abs(change) <= 5 && next.blockLength.toFixed(1) === '5.5' && f(next.blockRate) === '4.65',
      'World, Hold On 어려움 기준');
    const block = punchStretches(punches(after)).find((p) => Math.abs(p.start - 315.34) <= 0.01);
    assert(block && Math.abs(block.end - 320.89) <= 0.01, 'World, Hold On 어려움 315초 연타');
    const count = punches(after).filter((n) => n.t >= block.start && n.t <= block.end).length;
    world = `전체 노트 ${before.notes.length} → ${after.notes.length} (${f(change)}%). 펀치 ${old.punches} → ${next.punches}. ` +
      `연속 타격 블록 중앙값 ${f(next.blockLength)}초, ${f(next.blockRate)}타/초. ` +
      `${time(block)}초의 ${count}타도 같은 타점을 유지했다 (${f(count / (block.end - block.start))}타/초).`;
  }
  writeFileSync(join(out, id, 'payload.json'), JSON.stringify({ ...previous, charts,
    analysis: saveStudioAnalysis(a, s, charts.normal) }) + '\n');
  console.log(`${i + 1}/${ids.length} ${id}`);
  return { id, title: s.title, duration: a.duration, data, rests: charts.normal.musicalRests ?? [] };
});

const corpus = rows.filter((r) => Math.round(r.duration) === 131);
const report = [heading, '',
  'CHART-10c는 힘이 세고 규칙적인 박을 연타와 같은 것으로 취급했다. 반복 리프도 세 번째 방문 전에는 손을 주로 바꿨고, 지정한 콤보의 간격이 부족하면 교대로 돌아갔다. 어려움의 별도 손 선택기는 대개 0.33초가 지나야 같은 손을 골랐다.', '',
  '악기별 또는 드럼 음색별 연속 타점과 명시된 빌드업에 교대 연타를 배치한다. 다른 구절은 같은 손이 회복된 타점에 더블 잽·훅·어퍼 콤보를 배치하고, 촘촘한 타점은 원투·훅 등 회복 가능한 순서로 이어 간다. 반복 리프의 다른 콤보나 반대 리드를 선호한다.', '',
  `같은 원본 분석으로 131초 곡 ${corpus.length}개를 비교했다. 교대 비율은 연속 두 펀치의 손이 다른 비율이다. 최장 교대는 곡별 최장 연속 타수의 95백분위 / 최댓값이다. 60초 창은 5초부터 세며 마지막 30초 이상도 한 창으로 센다. 콤보 선택과 실제 손·방향으로 확인한 조합을 각각 집계했다.`, '',
  '| 난이도 | 교대 중앙값 CHART-10 → 10c → 10d | 최장 교대 p95 / 최대 CHART-10 → 10c → 10d | 분당 패턴 선택 / 실제 조합 중앙값 | 펀치 중앙값 10c → 10d | 전체 노트 중앙값 10c → 10d |',
  '|---|---:|---:|---:|---:|---:|'];
for (const [i, d] of levels.entries()) {
  const data = corpus.map((song) => song.data[i]);
  const versions = (field: 'alternation' | 'longest') => [0, 1, 2].map((v) => {
    const ns = sorted(data.map((m) => m.hands[v][field]));
    return field === 'alternation' ? f(median(ns)) + '%' : ns[Math.ceil(ns.length * 0.95) - 1] + ' / ' + ns.at(-1);
  }).join(' → ');
  const beforeAfter = (key: 'notes' | 'punches') => [0, 1].map((v) => median(sorted(data.map((m) => m[key][v])))).join(' → ');
  report.push(`| ${labels[d]} | ${versions('alternation')} | ${versions('longest')} | ${f(median(sorted(data.map((m) => m.families))))} / ${f(median(sorted(data.map((m) => m.strokes))))} | ${beforeAfter('punches')} | ${beforeAfter('notes')} |`);
}
report.push('', `총 ${rows.length}곡의 세 난이도에서 타점·박·몸 동작·회복 구절·난이도 지표가 CHART-10c와 같았다.`, '',
  '| 난이도 | 90초 초과 곡 중 모든 창에서 패턴 선택 3종 이상 | 실제 조합 3종 이상 | 최장 교대 곡과 구간 내 연타 타점 |',
  '|---|---:|---:|---|');
const long = rows.filter((r) => r.duration > 90);
for (const [i, d] of levels.entries()) {
  const coverage = (key: 'families' | 'strokes') => long.filter((r) => r.data[i].windows.every((w) => w[key] >= 3)).length;
  const max = rows.reduce((best, r) => r.data[i].longest.max > best.data[i].longest.max ? r : best);
  const { max: count, maxRoll } = max.data[i].longest;
  report.push(`| ${labels[d]} | ${coverage('families')}/${long.length} | ${coverage('strokes')}/${long.length} | ${max.title.replaceAll('|', '\\|')} · ${count}타 중 연타 ${maxRoll}타 |`);
}
const narrow = long.flatMap((r) => r.data[2].windows.filter((w) => w.strokes < 3)
  .map((w) => `${r.title} ${f(w.start)}–${f(w.stop)}초 (${w.strokes}종 · 연타 ${w.roll}/${w.punches}타)`));
report.push('', '어려움에서 실제 조합이 3종 미만인 창은 ' + narrow.join(', ') + '이다.',
  '', '### World, Hold On 어려움', '', world, '', '### 보통 구절별 패턴 예시', '',
  '한 구절 안의 측정 연타에는 교대 손 순서를 먼저 적용한다. 예시의 콤보는 그 사이를 채우는 패턴이다.');
for (const { title, data, rests } of rows.filter((r) => exampleIds.includes(r.id))) {
  report.push('', '#### ' + title, '', '| 구절(초) | 패턴 | 펀치 / 같은 손 연결 / 연타 타점 |',
    '|---|---|---:|');
  const timeline = [
    ...data[1].phraseRows.map((p) => ({ ...p, label: familyLabels[p.hits === p.rollHits ? 'roll' : p.family],
      counts: `${p.hits} / ${p.repeat} / ${p.rollHits}` })),
    ...rests.map((r) => ({ ...r, label: '회복', counts: '—' })),
  ].sort((x, y) => x.start - y.start);
  for (const p of timeline) report.push(`| ${time(p)} | ${p.label} | ${p.counts} |`);
}
const path = join(review, 'report.md');
const history = readFileSync(path, 'utf8').split('\n' + heading)[0].trimEnd();
writeFileSync(path, history + '\n\n' + report.join('\n') + '\n');
