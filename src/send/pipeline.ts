import type { Analysis } from '../chartgen/analysis';
import { ruleDefaults, type Settings } from '../chartgen/settings';
import type { SwordSet } from '../chartgen/swordChart';
import type { GeneratedChart } from '../chartgen/generate';
import { STEM_ORDER, type StemPcm } from '../chartgen/stemTypes';
import type { Difficulty } from '../songs/library';
import { detectedBpm, detectedOffsetMs, saveStudioAnalysis } from '../lab/chartMakerSong';

export function makeRuleDraft(
  channels: Float32Array<ArrayBuffer>[], stems: StemPcm,
  song: Pick<Settings, 'id' | 'title' | 'audio'>, generating: () => void, signal: AbortSignal,
) {
  return new Promise<{ settings: Settings; charts: Record<Difficulty, GeneratedChart>; sword: { charts: SwordSet }; analysis: Analysis }>((resolve, reject) => {
    signal.throwIfAborted();
    const worker = new Worker(new URL('../chartgen/worker.ts', import.meta.url), { type: 'module' });
    let analysis: Analysis | undefined;
    let settings: Settings;
    const abort = () => finish(signal.reason);
    function finish(error?: unknown) {
      worker.terminate();
      signal.removeEventListener('abort', abort);
      if (error) reject(error);
    }
    signal.addEventListener('abort', abort, { once: true });
    worker.onerror = (event) => {
      event.preventDefault();
      finish(Error('분석 도구를 실행하지 못했어요. 페이지를 새로고침하고 다시 시도해 주세요.'));
    };
    worker.onmessage = ({ data }) => {
      if (data.error) {
        finish(Error(settings
          ? '채보를 만들지 못했어요. 다시 시도하거나 다른 음원을 선택해 주세요.'
          : '박자를 찾지 못했어요. 소리가 담긴 다른 음원을 선택해 주세요.'));
      } else if (data.analysis) {
        const detected = data.analysis as Analysis;
        if (detected.source !== 'stems' || !detected.stems) {
          finish(Error('악기별 분석을 만들지 못했어요. 음원을 확인하고 다시 시도해 주세요.'));
          return;
        }
        analysis = detected;
        settings = {
          ...ruleDefaults,
          ...song, bpm: detectedBpm(analysis), offset: detectedOffsetMs(analysis) / 1000,
        };
        generating();
        worker.postMessage({ settings, revision: 1 });
      } else if (analysis && data.charts) {
        finish();
        resolve({ settings, charts: data.charts, sword: data.sword, analysis });
      }
    };
    try {
      const transfers = [...channels.map((channel) => channel.buffer), ...STEM_ORDER.map((name) => stems[name].buffer)];
      worker.postMessage({ channels, stems, revision: 0 }, transfers);
    } catch {
      finish(Error('음원을 분석하지 못했어요. 파일을 확인하고 다시 시도해 주세요.'));
    }
  });
}

export type RuleDraft = Awaited<ReturnType<typeof makeRuleDraft>>;

export function draftBody(draft: RuleDraft, source: string) {
  const { settings, charts, analysis } = draft;
  const { title, bpm, offset, audio } = settings;
  return JSON.stringify({
    id: settings.id, source, revision: 0, published: false,
    meta: { title, artist: '', bpm, offset, audio, duration: charts.normal.duration },
    charts, sword: draft.sword, analysis: saveStudioAnalysis(analysis, settings, charts.normal),
  });
}
