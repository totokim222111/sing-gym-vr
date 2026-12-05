import type { Analysis } from '../../src/chartgen/analysis';
import { relativeDb } from '../../src/chartgen/loudness';
import { resolveSwordLimits, levels, type Settings } from '../../src/chartgen/settings';
import type { GeneratedSword } from '../../src/chartgen/swordChart';
import { bladeClear, families, flows, reachable, bodyAllows } from '../../src/chartgen/swordMotion';
import { inSpan } from '../../src/chartgen/swordScore';
import { intenseSpans } from '../../src/chartgen/musicalRests';
import type { Hand, SlashNote } from '../../src/game/types';
import { bodyEnd } from '../../src/game/bodyJudge';
import { lowerBound } from '../../src/chartgen/stemAnalysis';
import { writeFileSync } from 'node:fs';

function peak(notes: readonly { t: number }[], span: number) {
  return notes.reduce((max, n, i) => Math.max(max, lowerBound(notes, n.t + span - 1e-6) - i), 0);
}
export function measure(c: GeneratedSword, a: Analysis, s: Settings, end: number) {
  const cuts = c.notes.filter((n) => n.k === 'slash'),
    bodies = c.notes.filter((n) => n.k !== 'slash');
  const last: Partial<Record<Hand, SlashNote>> = {},
    limits = resolveSwordLimits(s, c.difficulty.id);
  const counts: Record<string, number> = {};
  let same = Infinity,
    alt = Infinity,
    flow = 0,
    travel = 0,
    collision = 0,
    pairs = 0,
    changed = 0,
    angle = '';
  const familyCounts = Object.fromEntries(families.map((f) => [f, 0]));
  const perMinute: number[] = [],
    arcGaps: number[] = [];
  let previousPair = -3,
    chains = 0,
    chainChanges = 0;
  for (const [i, n] of cuts.entries()) {
    const prior = last[n.hand],
      prev = cuts[i - 1];
    if (prior) {
      if (n.arc) arcGaps.push(n.t - prior.t);
      if (!n.arc) same = Math.min(same, n.t - prior.t);
      if (!flows(prior, n, limits)) flow++;
      if (!reachable(prior, n)) travel++;
    }
    if (prev?.t === n.t) {
      pairs++;
      if (!bladeClear(prev, n)) collision++;
      const shape = [prev, n]
        .sort((x, y) => x.hand.localeCompare(y.hand))
        .map((n) => n.dir)
        .join('/');
      if (i - previousPair === 2) {
        chains++;
        if (angle !== shape) chainChanges++;
      }
      previousPair = i;
      if (angle && angle !== shape) changed++;
      angle = shape;
    } else if (prev && n.hand !== prev.hand) alt = Math.min(alt, n.t - prev.t);
    last[n.hand] = n;
    for (const key of ['lane ' + n.col, 'row ' + n.row, 'dir ' + n.dir]) counts[key] = (counts[key] ?? 0) + 1;
    const phrase = c.phrases.find((p) => inSpan(n.t, p));
    if (phrase) familyCounts[phrase.family]++;
  }
  // A family can leave a moving minute only at a phrase end. Check each boundary.
  for (const t of [5, ...c.phrases.map((p) => p.end), end - 60])
    if (t >= 5 && t + 60 <= end + 1e-6)
      perMinute.push(
        new Set(c.phrases.filter((p) => p.end > t && p.start < t + 60).map((p) => p.family)).size,
      );
  // Measure the loud body in 100 ms frames, using the identical mask for cuts and time.
  const loud = (t: number) => !a.loudness || relativeDb(a.loudness, t) >= -8;
  let seconds = 0;
  for (let t = 5; t < end; t += 0.1) if (loud(t)) seconds += Math.min(0.1, end - t);
  const rests = c.musicalRests;
  const intense = intenseSpans(
    cuts.map((n) => ({ ...n, k: 'punch' as const, dir: 'F' as const, row: 'mid' as const })),
    c.difficulty.id,
    end,
  );
  const metrics: Record<string, number> = {
    '곡 본체 베기/초': cuts.filter((n) => loud(n.t)).length / Math.max(0.1, seconds),
    '1초 최대 베기': peak(cuts, 1),
    '같은 손 최소 간격(아크 제외)': Number.isFinite(same) ? same : NaN,
    '교대 최소 간격(동시 제외)': Number.isFinite(alt) ? alt : NaN,
    '아크 최소 간격': arcGaps.length ? Math.min(...arcGaps) : NaN,
    '아크 최대 간격': arcGaps.length ? Math.max(...arcGaps) : NaN,
    '붙어 있는 동시 타격 쌍': chains,
    '붙어 있는 동시 타격 각도 변경(%)': chains ? (100 * chainChanges) / chains : NaN,
    '15초 최대 노트': peak(c.notes, 15),
    '60초당 패턴 종류(최소)': perMinute.length ? Math.min(...perMinute) : NaN,
    '양손 동시 비율(%)': (200 * pairs) / Math.max(1, cuts.length),
    '연속 양손 각도 변경(%)': pairs > 1 ? (100 * changed) / (pairs - 1) : NaN,
    '몸 동작/분': (60 * bodies.length) / c.duration,
    '휴식 수': rests.length,
    '몸 동작 없는 휴식': rests.filter((r) => !bodies.some((n) => inSpan(n.t, r))).length,
    '휴식 합계(초)': rests.reduce((n, r) => n + r.end - r.start, 0),
    '최장 강한 구간(초)': Math.max(0, ...intense.map((r) => r.end - r.start)),
    '바깥 두 열 (%)': (100 * ((counts['lane -2'] ?? 0) + (counts['lane 2'] ?? 0))) / Math.max(1, cuts.length),
    '흐름 위반': flow,
    '도달 위반': travel,
    '양검 충돌': collision,
    '몸 자세 위반': cuts.filter((n) => !bodyAllows(n, bodies)).length,
    '종료 뒤 노트': c.notes.filter((n) => (n.k === 'slash' ? n.t : bodyEnd(n)) > end + 1e-6).length,
  };
  for (const [prefix, keys] of [
    ['lane', [-2, -1, 0, 1, 2]],
    ['row', [0, 1, 2]],
    ['dir', ['U', 'D', 'L', 'R', 'UL', 'UR', 'DL', 'DR', 'any']],
  ] as const)
    for (const key of keys)
      metrics[prefix + ' ' + key + ' (%)'] =
        (100 * (counts[prefix + ' ' + key] ?? 0)) / Math.max(1, cuts.length);
  for (const f of families) {
    metrics[f + ' 구절/분'] = (60 * c.phrases.filter((p) => p.family === f).length) / c.duration;
    metrics[f + ' (%)'] =
      (100 * familyCounts[f]) /
      Math.max(
        1,
        Object.values(familyCounts).reduce((a, b) => a + b, 0),
      );
  }
  return metrics;
}

export interface SongReport {
  id: string;
  title: string;
  source: string;
  metrics: Record<string, Record<string, number>>;
  examples: string[];
}
export function writeReport(path: string, rows: SongReport[]) {
  const triplet = (xs: number[]) => {
    const values = xs.filter(Number.isFinite).sort((a, b) => a - b);
    return values.length
      ? [
          (values[Math.floor((values.length - 1) / 2)] + values[Math.floor(values.length / 2)]) / 2,
          values[Math.ceil(values.length * 0.95) - 1],
          values.at(-1)!,
        ]
          .map((v) => v.toFixed(3))
          .join(' / ')
      : '—';
  };
  const table = Object.keys(rows[0].metrics.easy).map(
    (k) => '| ' + k + ' | ' + levels.map((d) => triplet(rows.map((r) => r.metrics[d][k]))).join(' | ') + ' |',
  );
  const examples = [rows[0], rows[Math.floor(rows.length / 2)], rows.at(-1)!];
  writeFileSync(
    path,
    [
      '# 듀얼 소드 생성 결과',
      '',
      rows.length + '곡. 각 셀은 곡별 중앙값 / 95백분위 / 최댓값이다.',
      '곡 본체는 5초 이후 상대 음량 −8 dB 이상이다. 음량 자료가 없으면 음악 종료까지 센다. 패턴 점유율은 작업 구절에 속한 베기 기준이다.',
      '',
      '| 측정값 | 쉬움 | 보통 | 어려움 |',
      '|---|---:|---:|---:|',
      ...table,
      '',
      '## 곡별 구절 예시',
      '',
      ...examples.flatMap((r) => ['### ' + r.title, '', ...r.examples, '']),
    ].join('\n'),
  );
}
