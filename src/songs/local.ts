import { difficulties, noteStats, type SongPackage } from './format';
import type { SongEntry } from './library';
const dbName = 'vrgym-song-library',
  table = 'songs';
type Stored = Omit<SongPackage, 'analysis'> & { size: number };
function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(dbName, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(table, { keyPath: 'id' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function transaction<T>(
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(table, mode),
      request = action(tx.objectStore(table));
    tx.oncomplete = () => {
      db.close();
      resolve(request.result);
    };
    tx.onabort = () => {
      db.close();
      reject(tx.error ?? request.error ?? Error('곡 저장소 접근 실패'));
    };
  });
}
export const libraryEvent = 'vrgym:songs-changed';
function notify() {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new Event(libraryEvent));
  try {
    localStorage.setItem(libraryEvent, crypto.randomUUID());
  } catch {
    /* Private storage */
  }
}
if (typeof window !== 'undefined')
  window.addEventListener('storage', (e) => {
    if (e.key === libraryEvent) window.dispatchEvent(new Event(libraryEvent));
  });
export async function saveLocal(song: SongPackage, replace = false) {
  const { id, meta, audio, charts } = song;
  const size = audio.size + new Blob([JSON.stringify({ meta, charts })]).size;
  const record = { id, meta, audio, charts, size, version: crypto.randomUUID() };
  await transaction('readwrite', (s) => (replace ? s.put(record) : s.add(record)));
  notify();
}
const urls = new Map<string, { entry: SongEntry; urls: string[]; version: string }>();
function release(id: string) {
  for (const url of urls.get(id)?.urls ?? []) URL.revokeObjectURL(url);
  urls.delete(id);
}
export async function deleteLocal(id: string) {
  await transaction('readwrite', (s) => s.delete(id));
  release(id);
  notify();
}
type LocalRecord = Stored & { version?: string };
async function all(): Promise<LocalRecord[]> {
  if (typeof indexedDB === 'undefined') return [];
  return transaction('readonly', (s) => s.getAll());
}
export async function localUsage() {
  return (await all()).map((s) => ({ id: s.id, title: s.meta.title, size: s.size }));
}
export async function localLibrary(): Promise<SongEntry[]> {
  const records = await all();
  for (const id of urls.keys()) if (!records.some((s) => s.id === id)) release(id);
  return records.map((s) => {
    const version = s.version ?? String(s.size);
    const previous = urls.get(s.id);
    if (previous?.version === version) return previous.entry;
    release(s.id);
    const audioUrl = URL.createObjectURL(s.audio),
      created = [audioUrl],
      id = 'local:' + s.id;
    const entry: SongEntry = {
      ...s.meta,
      id,
      source: 'local',
      audioUrl,
      difficulties: [],
      stats: {},
      chartUrl: { easy: undefined, normal: undefined, hard: undefined },
    };
    for (const d of difficulties) {
      const chart = s.charts[d];
      if (!chart) continue;
      const url = URL.createObjectURL(
        new Blob([JSON.stringify({ ...chart, songId: id, audio: audioUrl })], { type: 'application/json' }),
      );
      entry.difficulties.push(d);
      entry.stats![d] = noteStats(chart);
      entry.chartUrl[d] = url;
      created.push(url);
    }
    urls.set(s.id, { entry, urls: created, version });
    return entry;
  });
}
