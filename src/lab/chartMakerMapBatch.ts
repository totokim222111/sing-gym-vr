import { parseMapKey } from '../chartgen/beatsaver';

export const MAX_MAP_BATCH = 300;

export interface InvalidBatchLine {
  line: number;
  text: string;
}

export interface ParsedMapBatch {
  /** Valid, unique BeatSaver map keys in the order they first appeared. */
  keys: string[];
  /** Number of duplicate valid keys removed. */
  duplicates: number;
  /** Non-empty lines that could not be recognized as a BeatSaver map key or link. */
  invalid: InvalidBatchLine[];
  /** True when unique valid keys exceed MAX_MAP_BATCH. */
  overLimit: boolean;
}

export function parseMapBatchInput(text: string, maxItems = MAX_MAP_BATCH): ParsedMapBatch {
  const seen = new Set<string>();
  const keys: string[] = [];
  const invalid: InvalidBatchLine[] = [];
  let duplicates = 0;
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (!trimmed) continue;
    const key = parseMapKey(trimmed);
    if (!key) {
      invalid.push({ line: i + 1, text: trimmed });
      continue;
    }
    if (seen.has(key)) {
      duplicates++;
      continue;
    }
    seen.add(key);
    keys.push(key);
  }
  return { keys, duplicates, invalid, overLimit: keys.length > maxItems };
}

export interface ExistingMapLike {
  id: string;
  source?: string | { kind?: string; id?: string };
}

export function mapKeyOfSong(song: ExistingMapLike): string | undefined {
  if (typeof song.source === 'object' && song.source?.kind === 'beatsaver' && song.source.id) {
    return song.source.id.toLowerCase();
  }
  const match = /^bs-([0-9a-f]{1,8})$/i.exec(song.id);
  return match?.[1].toLowerCase();
}

export function collectExistingMapKeys(songs: readonly ExistingMapLike[]): Set<string> {
  const set = new Set<string>();
  for (const song of songs) {
    const key = mapKeyOfSong(song);
    if (key) set.add(key);
  }
  return set;
}

export function findExistingMapSong<T extends ExistingMapLike>(
  songs: readonly T[],
  key: string,
  canonicalId?: string,
): T | undefined {
  const lower = key.toLowerCase();
  const targetId = (canonicalId ?? 'bs-' + lower).toLowerCase();
  return songs.find(
    (s) => s.id.toLowerCase() === targetId || mapKeyOfSong(s) === lower,
  );
}

export interface BatchPreviewSummary {
  /** Number of songs that will actually be queued (equals parsed.keys.length). */
  queueCount: number;
  /** Number of songs expected to be fetched (excluding skipped existing songs). */
  fetchCount: number;
  /** Number of queued songs already present in the library. */
  existingCount: number;
  /** Whether the user can start the batch import right now. */
  canStart: boolean;
  /** Short status text shown under the textarea. */
  message: string;
  /** True when the status message represents an error/warning state. */
  error: boolean;
}

export function summarizeMapBatch(
  parsed: ParsedMapBatch,
  existingKeys: ReadonlySet<string>,
  skipExisting: boolean,
  maxItems = MAX_MAP_BATCH,
): BatchPreviewSummary {
  const queueCount = parsed.keys.length;
  let existingCount = 0;
  for (const key of parsed.keys) if (existingKeys.has(key)) existingCount++;
  const fetchCount = skipExisting ? queueCount - existingCount : queueCount;

  if (parsed.overLimit) {
    return {
      queueCount,
      fetchCount,
      existingCount,
      canStart: false,
      message: `한 번에 최대 ${maxItems}개까지 넣을 수 있어요. (현재 ${queueCount}개)`,
      error: true,
    };
  }
  if (!queueCount) {
    if (parsed.invalid.length) {
      const sample = parsed.invalid.slice(0, 5).map((item) => `${item.line}번 줄`).join(', ');
      const rest = parsed.invalid.length > 5 ? ` 외 ${parsed.invalid.length - 5}줄` : '';
      return {
        queueCount: 0,
        fetchCount: 0,
        existingCount: 0,
        canStart: false,
        message: `가져올 BeatSaver 링크가 없어요. 형식 오류: ${sample}${rest}`,
        error: true,
      };
    }
    return {
      queueCount: 0,
      fetchCount: 0,
      existingCount: 0,
      canStart: false,
      message: '',
      error: false,
    };
  }

  const parts: string[] = [];
  if (skipExisting && existingCount) {
    parts.push(`새로 가져올 맵 ${fetchCount}개`);
    parts.push(`이미 있는 곡 ${existingCount}개 건너뜀`);
  } else if (existingCount) {
    parts.push(`가져올 맵 ${queueCount}개 (이미 있는 곡 ${existingCount}개 덮어쓰기)`);
  } else {
    parts.push(`가져올 맵 ${queueCount}개`);
  }
  if (parsed.duplicates) parts.push(`중복 ${parsed.duplicates}개 제외`);
  if (parsed.invalid.length) {
    const sample = parsed.invalid.slice(0, 4).map((item) => `${item.line}번 줄`).join(', ');
    const rest = parsed.invalid.length > 4 ? ` 외 ${parsed.invalid.length - 4}줄` : '';
    parts.push(`형식 오류 ${parsed.invalid.length}줄 건너뜀 (${sample}${rest})`);
  }
  const canStart = fetchCount > 0;
  if (!canStart) {
    parts.push('이미 모두 가져온 곡이에요.');
  }
  return {
    queueCount,
    fetchCount,
    existingCount,
    canStart,
    message: parts.join(' · '),
    error: parsed.invalid.length > 0,
  };
}

export function formatMapBatchResult(counts: { done: number; skipped: number; failures: number }): string {
  const parts: string[] = [];
  if (counts.done) parts.push(`${counts.done}곡을 저장했어요.`);
  if (counts.skipped) parts.push(`이미 있는 곡 ${counts.skipped}곡은 건너뛰었어요.`);
  if (counts.failures) parts.push(`실패한 곡은 ${counts.failures}곡이에요.`);
  return parts.length ? parts.join(' ') : '가져온 곡이 없어요.';
}

export function formatQueueProgress(counts: {
  processed: number;
  total: number;
  done: number;
  skipped: number;
  failures: number;
}): string {
  const parts = [`${counts.processed} / ${counts.total}곡`];
  if (counts.done) parts.push(`완료 ${counts.done}`);
  if (counts.skipped) parts.push(`건너뜀 ${counts.skipped}`);
  if (counts.failures) parts.push(`실패 ${counts.failures}`);
  return parts.join(' · ');
}

export function abortableDelay(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return signal?.aborted ? Promise.reject(abortError()) : Promise.resolve();
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(abortError());
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      reject(abortError());
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError';
}

function abortError(): Error {
  const error = new Error('작업을 취소했어요.');
  error.name = 'AbortError';
  return error;
}
