import { trimLeadIn } from '../game/chart';
import type { Chart } from '../game/types';
import type { Motif } from './motifs';

export function trimChartLeadIn<T extends Chart & { motifs?: Motif[] }>(chart: T): T {
  const trimmed = trimLeadIn(chart);
  if (trimmed === chart || !chart.motifs) return trimmed;
  const punches = new Set(trimmed.notes.filter((n) => n.k === 'punch').map((n) => n.t));
  const bodies = new Set(trimmed.notes.filter((n) => n.k !== 'punch').map((n) => n.t));
  return { ...trimmed, motifs: chart.motifs.filter((m) => m.hits.every((t) => punches.has(t)))
    .map((m) => m.body !== undefined && !bodies.has(m.body) ? { ...m, body: undefined } : m) };
}
