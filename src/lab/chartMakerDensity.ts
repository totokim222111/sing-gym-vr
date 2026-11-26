import { LEAD_IN_SECONDS } from '../game/chart';
import { guardTime } from '../records/chartStats';
import type { GeneratedCharts } from '../chartgen/generate';
import type { Span } from '../chartgen/pacing';
import { levels } from '../chartgen/settings';
import { timeEpsilon as eps } from '../chartgen/playability';

export function chartDensitySummary(charts: GeneratedCharts, fallbackWork: Span[] = []) {
  const work = (charts.hard.editWork ?? fallbackWork).map(({ start, end }) => ({
    start: Math.max(LEAD_IN_SECONDS, start), end: Math.min(charts.hard.duration, end),
  })).filter(({ start, end }) => end > start);
  const workSeconds = work.reduce((sum, { start, end }) => sum + end - start, 0);
  const labels = { easy: '쉬움', normal: '보통', hard: '어려움' };
  const rates = levels.map((level) => {
    const { duration, notes } = charts[level];
    const hits = notes.flatMap((n) => n.k === 'punch' ? [n.t] : n.k === 'guard' ?
      Array.from({ length: n.count }, (_, i) => guardTime(n, i)) : []);
    const playable = hits.filter((t) => t >= LEAD_IN_SECONDS && t < duration);
    const rate = duration > LEAD_IN_SECONDS ? playable.length / (duration - LEAD_IN_SECONDS) : 0;
    const label = `${labels[level]} ${level === 'easy' ? '초당 ' : ''}${rate.toFixed(1)}타`;
    if (level !== 'hard' || !workSeconds) return label;
    const workHits = playable.filter((t) => work.some(({ start, end }) => t >= start - eps && t < end - eps));
    return `${label} (작업 구간 ${(workHits.length / workSeconds).toFixed(1)}타)`;
  });
  return '밀도 · ' + rates.join(' · ');
}
