import { difficulties, noteStats, type SongPackage } from './format';
import type { SongEntry } from './library';
import { withoutSwordArcs } from '../game/chart';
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
  const {id,meta,audio}=song;
  const makeRecord=(old?:Stored)=>{
    const charts=Object.keys(song.charts).length?song.charts:old?.charts??{};
    const sword=song.sword ? {charts:Object.fromEntries(Object.entries(song.sword.charts)
      .map(([level,chart])=>[level,withoutSwordArcs(chart)]))} : old?.sword;
    if(sword)for(const c of [...Object.values(charts),...Object.values(sword.charts)]){
      if(c.bpm!==meta.bpm||c.duration!==meta.duration||c.offset!==meta.offset)
        throw Error('모드별 채보의 BPM·길이·오프셋을 확인하세요.');
    }
    const size=audio.size+new Blob([JSON.stringify({meta,charts,sword})]).size;
    return {id,meta,audio,charts,sword,size,version:crypto.randomUUID()};
  };
  let conflict:unknown;
  await transaction('readwrite',store=>{
    if(!replace)return store.add(makeRecord());
    const previous=store.get(id);
    previous.onsuccess=()=>{
      try{store.put(makeRecord(previous.result));}
      catch(error){conflict=error;store.transaction.abort();}
    };
    return previous;
  }).catch(error=>{throw conflict??error;});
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
      imported:s.meta.source,
      audioUrl,
      difficulties: [],
      stats: {},
      chartUrl: { easy: undefined, normal: undefined, hard: undefined },
    };
    if(s.sword)entry.sword={difficulties:[],stats:{},chartUrl:{easy:undefined,normal:undefined,hard:undefined}};
    for(const mode of ['boxing','sword'] as const)for(const d of difficulties){
      const group=mode==='boxing'?entry:entry.sword;
      const storedChart=mode==='boxing'?s.charts[d]:s.sword?.charts[d];
      if(!group)continue;
      if (!storedChart) continue;
      const chart=withoutSwordArcs(storedChart);
      const url = URL.createObjectURL(
        new Blob([JSON.stringify({ ...chart, songId: id, audio: audioUrl })], { type: 'application/json' }),
      );
      group.difficulties.push(d);
      group.stats![d] = noteStats(chart);
      group.chartUrl[d] = url;
      created.push(url);
    }
    urls.set(s.id, { entry, urls: created, version });
    return entry;
  });
}
