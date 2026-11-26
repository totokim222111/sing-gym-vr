import { bodyEnd, inSquatPunchWindow } from '../../src/game/bodyJudge';
import { LEAD_IN_SECONDS } from '../../src/game/chart';
import { punchStretches } from '../../src/chartgen/breathers';
import { musicalEnd, type PunchSource } from '../../src/chartgen/songPlan';
import type { GeneratedChart } from '../../src/chartgen/generate';
import type { Analysis } from '../../src/chartgen/analysis';
import { lowerBound } from '../../src/chartgen/stemAnalysis';
import { STEM_ORDER } from '../../src/chartgen/stemTypes';
import { bodyKinds } from '../../src/chartgen/settings';

export function measure(c: GeneratedChart, a: Analysis) {
  const d = c.difficulty.id,
    punches = c.notes.filter((n) => n.k === 'punch'),
    bodies = c.notes.filter((n) => n.k !== 'punch');
  const end = a.stems ? musicalEnd(a.stems, c.duration) : c.duration;
  const gaps: number[] = [];
  let last = LEAD_IN_SECONDS;
  for (const n of c.notes) {
    if (n.t > end) break;
    if (n.t > last + 1e-7) gaps.push(n.t - last);
    last = Math.max(last, n.k === 'punch' ? n.t : bodyEnd(n));
  }
  if (end > last + 1e-7) gaps.push(end - last);
  gaps.sort((a, b) => a - b);
  const q = (p: number) => gaps[Math.max(0, Math.ceil(p * gaps.length) - 1)] ?? 0;
  const origins: Record<PunchSource, number> = { drums: 0, bass: 0, vocals: 0, other: 0, grid: 0, unknown: 0 };
  for (const [i, n] of punches.entries()) {
    const source = c.arrangement?.sources[i];
    if (source) {
      origins[source]++;
      continue;
    }
    // Older files have no attribution. A unique measured onset is evidence;
    // simultaneous attacks and unproven grid notes remain unknown.
    const matches = STEM_ORDER.filter((k) => {
      const events = a.stems?.events[k] ?? [],
        ix = lowerBound(events, n.t - 0.035);
      return events
        .slice(ix, ix + 3)
        .some((e) => Math.abs(e.t - n.t) < 1e-6 || (e.attack && e.attack[0] <= n.t && n.t <= e.attack[1]));
    });
    if (matches.length === 1) origins[matches[0]]++;
    else if (!matches.length && Math.abs(n.b * 4 - Math.round(n.b * 4)) < 1e-5) origins.grid++;
    else origins.unknown++;
  }
  const squatHits = bodies
    .filter((b) => b.k === 'squat')
    .map((b) => punches.filter((n) => inSquatPunchWindow(b, n.t)).length)
    .filter(Boolean);
  const work = c.editWork ?? [];
  const workRates = work.map(
    (w) => (lowerBound(punches, w.end - 1e-7) - lowerBound(punches, w.start - 1e-7)) / (w.end - w.start),
  );
  const stretches = punchStretches(punches);
  // The count changes only as a punch crosses a window edge. Include both endpoints.
  let minMinute = Infinity;
  if (c.duration >= 60)
    for (const start of [0, c.duration - 60, ...punches.map((n) => n.t + 1e-7)]) {
      if (start < 0 || start > c.duration - 60) continue;
      if (
        a.stems &&
        !STEM_ORDER.some((k) => lowerBound(a.stems!.events[k], start) < lowerBound(a.stems!.events[k], start + 60))
      )
        continue;
      minMinute = Math.min(minMinute, (lowerBound(punches, start + 60) - lowerBound(punches, start)) / 60);
    }
  const oldLeads = c.editGrid?.bars.map((b) => (b as { lead?: string }).lead);
  return {
    punches: punches.length,
    hps: punches.length / c.duration,
    mpm: (bodies.length * 60) / c.duration,
    kinds: bodyKinds.map((k) => (bodies.filter((b) => b.k === k).length * 60) / c.duration),
    blocks: squatHits.length,
    lowHits: squatHits.reduce((x, y) => x + y, 0),
    idle: [q(0.5), q(0.95), q(1)],
    over: gaps.filter((n) => n > { hard: 2, normal: 3, easy: 4.5 }[d] + 1e-6).length,
    origins,
    handovers:
      c.arrangement?.handovers.length ??
      (oldLeads?.some(Boolean) ? oldLeads.filter((v, i) => i > 0 && v !== oldLeads[i - 1]).length : null),
    work: work.length ? workRates.filter((r) => r >= 4 - 1e-7 && r <= 6 + 1e-7).length / work.length : null,
    stretch: Math.max(0, ...stretches.map((w) => w.end - w.start)),
    minMinute: Number.isFinite(minMinute) ? minMinute : null,
  };
}
export const headings =
  '| 난이도 · 버전 | 펀치 | 타/초 | 몸/분 | 스쿼트·위빙·스텝·가드 /분 | 스쿼트 블록 / 타 | 공백 p50 / p95 / 최대 초 | 초과 | 드럼·베이스·보컬·기타·그리드·미상 % | 리드 교대 | 작업 적중 % | 최장 연속 초 | 최저 60초 타/초 |\n|---|---:|---:|---:|---|---:|---|---:|---|---:|---:|---:|---:|';
export function metricRow(label: string, m: ReturnType<typeof measure>, hard: boolean) {
  const f = (x: number) => x.toFixed(2);
  return (
    '| ' +
    [
      label,
      m.punches,
      f(m.hps),
      f(m.mpm),
      m.kinds.map(f).join(' / '),
      m.blocks + ' / ' + m.lowHits,
      m.idle.map(f).join(' / '),
      m.over,
      Object.values(m.origins)
        .map((n) => ((100 * n) / Math.max(1, m.punches)).toFixed(1))
        .join(' / '),
      m.handovers ?? '—',
      hard && m.work !== null ? f(100 * m.work) : '—',
      hard ? f(m.stretch) : '—',
      hard && m.minMinute !== null ? f(m.minMinute) : '—',
    ].join(' | ') +
    ' |'
  );
}
