import { analyze, restoreAnalysis, type Analysis } from './analysis';
import { generateRuleSet, levels, type GeneratedChart, type Settings } from './generate';
import { generateSwordSet } from './swordChart';
import { rates, resolveTuning } from './settings';
import type { Difficulty } from '../songs/library';
import type { StemPcm } from './stemTypes';
import { convertMap, MapError, type MapFiles, type MapIdentity } from './beatsaver';
import { convertOsu, type OpenedOsu } from './osu';
import type { ImportOrder } from './importOrder';

type ImportInput = { kind: 'beatsaver'; files: MapFiles; identity: MapIdentity } | { kind: 'osu'; set: OpenedOsu };
let imported: ImportInput | undefined;
let analysis: Analysis;
self.onmessage = (
  event: MessageEvent<{
    restored?: Analysis;
    channels?: Float32Array[];
    /** Optional separated stems for the same audio (see stemTypes.ts). */
    stems?: StemPcm;
    settings?: Settings;
    storedCharts?: Partial<Record<Difficulty, GeneratedChart>>;
    imported?: ImportInput;
    importOptions?: { order: ImportOrder; fillEmpty: boolean };
    revision: number;
  }>,
) => {
  const { channels, settings, revision } = event.data;
  try {
    if (channels?.length || event.data.restored) imported = event.data.imported;
    if (channels?.length) {
      const pcm = channels[0];
      if (channels.length > 1)
        for (let i = 0; i < pcm.length; i++) {
          let sum = 0;
          for (const channel of channels) sum += channel[i];
          pcm[i] = sum / channels.length;
        }
      analysis = event.data.restored && !event.data.stems
        ? restoreAnalysis(event.data.restored, pcm)
        : analyze(pcm, (p) => self.postMessage({ progress: p }), event.data.stems);
      self.postMessage({ analysis });
    } else if (event.data.restored) {
      analysis = restoreAnalysis(event.data.restored);
      self.postMessage({ analysis });
    }
    if (settings) {
      const stored = event.data.storedCharts;
      const reference = levels.map((d) => stored?.[d]).find((chart) => chart !== undefined);
      const versions = generateRuleSet(analysis, settings, (d, error) => {
          // Opening a saved chart does not require enough attacks to regenerate it.
          if (!reference) throw error;
          const chart = stored?.[d] ?? { ...reference, notes: [], motifs: [],
            difficulty: { ...reference.difficulty, id: d, avgHPM: 0, peakHPM: 0 } };
          const width = 480 / chart.bpm;
          const curve = Array.from({ length: Math.ceil(chart.duration / width) }, (_, i) => ({
            start: i * width, end: Math.min(chart.duration, (i + 1) * width), rate: 0, rest: false,
          }));
          const targets = rates(settings, d, resolveTuning(settings, d));
          return { chart, curve, targets, midRest: undefined, combos: [], rests: [], omissions: [],
            rhythm: chart.editGrid ?? reference.editGrid! };
      });
      const charts = Object.fromEntries(levels.map((d) => [d, versions[d].chart])) as Record<Difficulty,GeneratedChart>;
      const previews = Object.fromEntries(
        levels.map((d) => {
          const { curve, targets, midRest } = versions[d];
          return [d, { curve, targets, midRest }];
        }),
      );
      const sword = { charts: generateSwordSet(analysis, settings, charts) };
      // Share the same analysis and native generation pass. Chart conversion and its repeated
      // motion checks can take seconds on dense maps and must not block playback or cancellation.
      const common = { analysis, settings, auto: { boxing: charts, sword: sword.charts }, ...event.data.importOptions };
      const conversion = !imported ? undefined : imported.kind === 'osu'
        ? convertOsu({ ...common, set: imported.set })
        : convertMap({ ...common, files: imported.files, identity: imported.identity });
      if (conversion) {
        for (const report of conversion.reports) {
          // Per-hit diagnostics are for the offline report only.
          report.trace = [];
        }
      }
      self.postMessage({ charts, sword, previews, revision, conversion });
    }
  } catch (e) {
    self.postMessage({ error: e instanceof Error ? e.message : String(e), mapError: e instanceof MapError, revision });
  }
};
