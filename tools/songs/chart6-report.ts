import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { readChart as nasReadChart } from '../../server/song-format.mjs';
import { LEAD_IN_SECONDS, readSongChart } from '../../src/game/chart';
import { squatPunchIndices } from '../../src/game/punchLayout';
import { analyze } from '../../src/chartgen/analysis';
import { generateDetailed, levels } from '../../src/chartgen/generate';
import { activeEnergyThreshold } from '../../src/chartgen/intervals';
import { noteShape } from '../../src/chartgen/noteShape';
import { resolveTuning } from '../../src/chartgen/settings';
import { noteStats, type SongMeta } from '../../src/songs/format';
import { checkDetailed } from './checkRules';
import { decode } from './decode';
import { rebuild } from './manifest';
import { loadStems } from './stemInput';

const root = 'public/songs', out = '.local/chart6';
const backup = '.local/backup/public-songs-pre-play8/songs';
const songs = ['bittersweet-echoes', 'bloodstained-bus-ride', 'boogie-till-dawn', 'boulevard-fever'];
const json = (p: string) => JSON.parse(readFileSync(p, 'utf8'));
const fmt = (n: number) => n.toFixed(2);
const pct = (n: number, total: number) => total ? (100 * n / total).toFixed(1) + '%' : '—';
const median = (xs: number[]) => {
  const sorted = xs.slice().sort((a, b) => a - b);
  return (sorted[Math.floor((sorted.length - 1) / 2)] + sorted[Math.floor(sorted.length / 2)]) / 2;
};
const bounds = (xs: number[]) => [median(xs), Math.min(...xs), Math.max(...xs)].map(fmt).join(' / ');
const output = new Map<string, string>();
const summary = [], workout = [];

for (const id of songs) {
  const folder = join(root, id), meta: SongMeta = json(join(folder, 'song.json'));
  const settings = { ...meta, id };
  const analysis = analyze(decode(join(folder, meta.audio)), undefined, loadStems(join('.local/stems', id)));
  assert(Math.abs(analysis.duration - meta.duration) < .05, id + ' audio duration');
  analysis.duration = meta.duration;
  const stats: NonNullable<SongMeta['stats']> = {};
  for (const d of levels) {
    const g = generateDetailed(analysis, settings, d);
    const { chart, intervals } = g;
    checkDetailed(g, resolveTuning(settings, d));
    assert.equal(readSongChart(chart), chart);
    assert.equal(nasReadChart(chart), chart);
    stats[d] = noteStats(chart);
    output.set(join(folder, 'chart.' + d + '.json'), JSON.stringify(chart) + '\n');
    const punches = chart.notes.filter((n) => n.k === 'punch');
    const hits = chart.notes.reduce((sum, note) => sum + (note.k === 'punch' ? 1 : note.k === 'guard' ? note.count : 0), 0);
    const oldLevel = d === 'easy' ? 'normal' : 'hard';
    const baseline = d === 'hard' ? '—' : json(join(backup, id, 'chart.' + oldLevel + '.json')).notes.length;
    summary.push([meta.title, { easy: '쉬움', normal: '보통', hard: '어려움' }[d], chart.notes.length, punches.length,
      stats[d].bodyMoves, fmt(hits / (chart.duration - LEAD_IN_SECONDS)), fmt(stats[d].hpm), stats[d].peakHPM, baseline]);
    if (!intervals) continue;
    const { work, breathers, active } = intervals;
    const rates = work.map((w) => punches.filter((n) => n.t >= w.start - 1e-6 && n.t < w.end - 1e-6).length / (w.end - w.start));
    const onTarget = rates.filter((r) => r >= 4 - 1e-6 && r <= 6 + 1e-6).length;
    assert(onTarget / work.length >= .85, id + ' workout density');
    const lengths = (xs: { start: number; end: number }[]) => xs.map((x) => x.end - x.start);
    const kinds = (['squat', 'weave', 'step'] as const).map((kind) => breathers.filter((b) => b.kind === kind).length);
    const noRest = active.flatMap((span) => {
      const inside = breathers.filter((b) => b.start >= span.start && b.end <= span.end + 1e-6);
      return [...inside.map((b, i) => b.start - (inside[i - 1]?.end ?? span.start)), span.end - (inside.at(-1)?.end ?? span.start)];
    });
    const measured = punches.filter((n) => g.measuredTimes?.has(n.t)).length + squatPunchIndices(chart.notes).size;
    const repeats = g.rhythm.bars.filter((bar) => bar.first !== bar.index);
    const barStart = (index: number) => chart.offset + index * g.rhythm.meter * 60 / chart.bpm;
    const barNotes = (index: number) => chart.notes.filter((n) =>
      n.t >= barStart(index) - 1e-6 && n.t < barStart(index + 1) - 1e-6);
    const matched = repeats.filter((bar) => {
      const first = barNotes(bar.first), next = barNotes(bar.index);
      const shift = barStart(bar.index) - barStart(bar.first);
      return next.length === first.length && next.every((note, i) =>
        noteShape(note) === noteShape(first[i]) && Math.abs(note.t - first[i].t - shift) <= .035);
    }).length;
    workout.push([meta.title, work.length, bounds(lengths(work)), fmt(median(rates)), pct(onTarget, work.length),
      bounds(lengths(breathers)), kinds.join(' / '), fmt(Math.max(...noRest)), pct(measured, punches.length),
      pct(punches.length - measured, punches.length), repeats.length ? matched + '/' + repeats.length : '—']);
  }
  output.set(join(folder, 'song.json'), JSON.stringify({ ...meta, stats }, null, 2) + '\n');
}

const table = (heads: string[], rows: (string | number)[][]) => [heads, heads.map(() => '---'), ...rows]
  .map((r) => '| ' + r.join(' | ') + ' |');
const lines = [
  '# CHART-6 번들 채보', '',
  '각 곡의 분리 스템을 다시 분석했다. 초당 타격의 분모는 5초 이후부터 곡 종료까지다. HPM은 기존 게임 통계와 같이 곡 전체를 분모로 하며 가드 타격을 포함한다. 피크는 10초 창을 분당으로 환산했다.', '',
  ...table(['곡', '난이도', '노트', '펀치', '몸 동작', '타격/초', '평균 HPM', '피크 HPM', '기존 한 단계 위 노트'], summary), '',
  '## 어려움 운동 구간', '',
  `활성 마디는 네 스템 RMS의 제곱합 제곱근이 곡 내 85백분위의 ${activeEnergyThreshold * 100}% 이상이며 절대 RMS 0.006 이상인 마디다. 측정 타점은 스템에서 선택한 타점과 측정 연타의 보정 타점을 세며 펄스 채움과 배타적이다. 쉬지 않은 최장은 활성 구간 가장자리와 회복 사이를 모두 센다.`, '',
  ...table(['곡', '작업 수', '작업 초 중앙/최소/최대', '작업 타격/초 중앙', '4–6회 작업', '회복 초 중앙/최소/최대',
    '스쿼트/위빙/스텝 회복', '최장 연속 활성 초', '측정 타점', '펄스 채움', '반복 안무 일치(35ms)'], workout), '',
];
mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'report.md'), lines.join('\n'));
if (process.argv.includes('--write')) {
  for (const [path, data] of output) writeFileSync(path, data);
  assert.equal(rebuild(root).length, songs.length);
}
console.table(summary);
console.table(workout);
