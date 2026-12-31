import { describe, expect, it, vi } from 'vitest';
import { fetchApiMap, MapError } from '../chartgen/beatsaver';
import {
  abortableDelay,
  collectExistingMapKeys,
  findExistingMapSong,
  formatMapBatchResult,
  formatQueueProgress,
  isAbortError,
  MAX_MAP_BATCH,
  parseMapBatchInput,
  summarizeMapBatch,
} from './chartMakerMapBatch';

describe('chartMakerMapBatch', () => {
  it('parses newline-separated BeatSaver URLs/keys, deduplicates, and records invalid lines', () => {
    const raw = [
      '',
      'https://beatsaver.com/maps/1a0b6',
      '  !bsr 25F  ',
      'beatsaver://1A0B6/',
      'not-a-valid-link',
      'beatsaver.com/maps/abc12?ref=list',
      'https://example.com/maps/9999',
      'deadbeef',
    ].join('\r\n');

    const parsed = parseMapBatchInput(raw);
    expect(parsed.keys).toEqual(['1a0b6', '25f', 'abc12', 'deadbeef']);
    expect(parsed.duplicates).toBe(1);
    expect(parsed.invalid).toEqual([
      { line: 5, text: 'not-a-valid-link' },
      { line: 7, text: 'https://example.com/maps/9999' },
    ]);
    expect(parsed.overLimit).toBe(false);
  });

  it('allows up to 300 unique links and rejects 301', () => {
    const makeLines = (count: number) =>
      Array.from({ length: count }, (_, i) => `https://beatsaver.com/maps/${(i + 1).toString(16)}`).join('\n');

    const exact = parseMapBatchInput(makeLines(MAX_MAP_BATCH));
    expect(exact.keys).toHaveLength(300);
    expect(exact.overLimit).toBe(false);
    expect(summarizeMapBatch(exact, new Set(), true).canStart).toBe(true);

    const over = parseMapBatchInput(makeLines(MAX_MAP_BATCH + 1));
    expect(over.keys).toHaveLength(301);
    expect(over.overLimit).toBe(true);
    const summary = summarizeMapBatch(over, new Set(), true);
    expect(summary.canStart).toBe(false);
    expect(summary.error).toBe(true);
    expect(summary.message).toContain('300');
    expect(summary.message).toContain('301');
  });

  it('detects existing BeatSaver songs and computes skip vs overwrite summary', () => {
    const songs = [
      { id: 'bs-1a0b6', source: { kind: 'beatsaver', id: '1a0b6' } },
      { id: 'bs-25f' },
      { id: 'osu-1234', source: { kind: 'osu', id: '1234' } },
      { id: 'my-song', source: 'my-song.mp3' },
    ];
    const existing = collectExistingMapKeys(songs);
    expect([...existing]).toEqual(['1a0b6', '25f']);
    expect(findExistingMapSong(songs, '1A0B6')?.id).toBe('bs-1a0b6');
    expect(findExistingMapSong(songs, '0025f', 'bs-25f')?.id).toBe('bs-25f');

    const parsed = parseMapBatchInput('1a0b6\n25f\nabc12');
    const skipped = summarizeMapBatch(parsed, existing, true);
    expect(skipped.fetchCount).toBe(1);
    expect(skipped.existingCount).toBe(2);
    expect(skipped.canStart).toBe(true);

    const overwrite = summarizeMapBatch(parsed, existing, false);
    expect(overwrite.fetchCount).toBe(3);
    expect(overwrite.canStart).toBe(true);

    const allExisting = summarizeMapBatch(parseMapBatchInput('1a0b6\n25f'), existing, true);
    expect(allExisting.fetchCount).toBe(0);
    expect(allExisting.canStart).toBe(false);
  });

  it('formats queue progress and completion summaries cleanly', () => {
    expect(formatQueueProgress({ processed: 12, total: 300, done: 9, skipped: 2, failures: 1 })).toBe(
      '12 / 300곡 · 완료 9 · 건너뜀 2 · 실패 1',
    );
    expect(formatMapBatchResult({ done: 5, skipped: 2, failures: 1 })).toBe(
      '5곡을 저장했어요. 이미 있는 곡 2곡은 건너뛰었어요. 실패한 곡은 1곡이에요.',
    );
    expect(formatMapBatchResult({ done: 0, skipped: 3, failures: 0 })).toBe(
      '이미 있는 곡 3곡은 건너뛰었어요.',
    );
  });

  it('aborts delay and BeatSaver API fetches promptly on cancellation and retries 429', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(abortableDelay(5000, controller.signal)).rejects.toSatisfy(isAbortError);

    vi.useFakeTimers();
    try {
      let calls = 0;
      const fetcher = async () => {
        calls++;
        if (calls === 1) {
          return new Response(null, { status: 429, headers: { 'Retry-After': '1' } });
        }
        return new Response(
          JSON.stringify({
            id: '1a0b6',
            name: 'Test Map',
            metadata: { songName: 'Test', songSubName: '', songAuthorName: 'Artist', levelAuthorName: 'Mapper', bpm: 120, duration: 90 },
            versions: [{ hash: 'a'.repeat(40), downloadURL: 'https://r2cdn.beatsaver.com/map.zip', diffs: [] }],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      };
      const pending = fetchApiMap('1a0b6', fetcher);
      await vi.advanceTimersByTimeAsync(1100);
      const map = await pending;
      expect(calls).toBe(2);
      expect(map.id).toBe('1a0b6');

      const always429 = async () => new Response(null, { status: 429, headers: { 'Retry-After': '1' } });
      const failPromise = fetchApiMap('1a0b6', always429);
      const rejected = expect(failPromise).rejects.toBeInstanceOf(MapError);
      await vi.advanceTimersByTimeAsync(3000);
      await rejected;
    } finally {
      vi.useRealTimers();
    }
  });
});
