import { IDBFactory } from 'fake-indexeddb';
import { expect, it, vi } from 'vitest';
import { createRecordsStore, RECORDS_KEY } from '../records';
import { createProgressStore, getDifficultyRecord, getSongBest, getTotalScore, PROGRESS_KEY, startSession } from './index';
import { run } from './testFixtures';

function localStorage() {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); },
  };
}

async function backupRequest<T>(factory: IDBFactory, mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = factory.open('vrgym.progress');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction('snapshots', mode);
      const request = action(tx.objectStore('snapshots'));
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

it('requests persistence at the first save and writes the same versioned snapshot to both copies', async () => {
  const local = localStorage(), idb = new IDBFactory(), persist = vi.fn(async () => false);
  const options = { localStorage: local, indexedDB: idb, requestPersistence: persist, now: () => 100 };
  const store = createProgressStore(options);
  const session = startSession();
  expect((await store.load()).lifetime.songs).toBe(0);
  expect(persist).not.toHaveBeenCalled();
  await store.addRun(run('first'), session);
  expect((await store.addRun(run('first'), session)).accepted).toBe(false);
  await store.addRun(run('second'), session);
  expect(persist).toHaveBeenCalledTimes(1);
  expect(session.results).toHaveLength(2);
  const raw = local.getItem(PROGRESS_KEY);
  expect(JSON.parse(raw!)).toMatchObject({ version: 1, updatedAt: 101, lifetime: { songs: 2 } });
  expect(await backupRequest(idb, 'readonly', store => store.get(PROGRESS_KEY))).toBe(raw);
  expect((await createProgressStore(options).load()).lifetime.songs).toBe(2);
  expect(persist).toHaveBeenCalledTimes(1);
});

it('chooses the newest intact copy in either direction and repairs the other', async () => {
  const local = localStorage(), idb = new IDBFactory();
  const options = { localStorage: local, indexedDB: idb, requestPersistence: null };
  const store = createProgressStore(options);
  await store.addRun(run('old'));
  const old = local.getItem(PROGRESS_KEY)!;
  await store.addRun(run('newer'));
  const newer = local.getItem(PROGRESS_KEY)!;
  local.setItem(PROGRESS_KEY, old);
  expect((await createProgressStore(options).load()).lifetime.songs).toBe(2);
  expect(local.getItem(PROGRESS_KEY)).toBe(newer);

  const localOnly = createProgressStore({ ...options, indexedDB: null });
  await localOnly.addRun(run('local-only'));
  expect((await createProgressStore(options).load()).lifetime.songs).toBe(3);
  expect(await backupRequest(idb, 'readonly', store => store.get(PROGRESS_KEY))).toBe(local.getItem(PROGRESS_KEY));
});

it('quarantines corrupt copies, recovers from a good backup, and resets if neither is usable', async () => {
  const local = localStorage(), idb = new IDBFactory();
  const options = { localStorage: local, indexedDB: idb, requestPersistence: null };
  await createProgressStore(options).addRun(run('saved'));
  const good = local.getItem(PROGRESS_KEY)!;
  const bad = JSON.stringify({ ...JSON.parse(good), updatedAt: 9999999999999, lifetime: { seconds: 600 } });
  local.setItem(PROGRESS_KEY, bad);
  expect((await createProgressStore(options).load()).lifetime.songs).toBe(1);
  expect(local.getItem(PROGRESS_KEY)).toBe(good);
  expect([...local.data].some(([key, raw]) => key.startsWith(PROGRESS_KEY + '.corrupt.local.') && raw === bad)).toBe(true);

  await backupRequest(idb, 'readwrite', store => store.put('broken idb', PROGRESS_KEY));
  local.setItem(PROGRESS_KEY, 'broken local');
  const reset = await createProgressStore(options).load();
  expect(reset.lifetime.songs).toBe(0);
  expect([...local.data.values()]).toContain('broken local');
  const keys = await backupRequest(idb, 'readonly', store => store.getAllKeys());
  const quarantined = keys.find(key => typeof key === 'string' && key.startsWith(PROGRESS_KEY + '.corrupt.idb.'));
  expect(await backupRequest(idb, 'readonly', store => store.get(quarantined!))).toBe('broken idb');
  expect(JSON.parse(local.getItem(PROGRESS_KEY)!)).toEqual(reset);
  expect(await backupRequest(idb, 'readonly', store => store.get(PROGRESS_KEY))).toBe(local.getItem(PROGRESS_KEY));
});

it('uses IndexedDB when localStorage is blocked and keeps in-memory progress when both fail', async () => {
  const idb = new IDBFactory();
  const blocked = {
    getItem: () => { throw new Error('denied'); },
    setItem: () => { throw new Error('denied'); },
  };
  const options = { localStorage: blocked, indexedDB: idb, requestPersistence: null };
  await createProgressStore(options).addRun(run('first'));
  expect((await createProgressStore(options).load()).lifetime.songs).toBe(1);

  const memory = createProgressStore({ ...options, indexedDB: null });
  await memory.addRun(run('first'));
  await memory.addRun(run('second'));
  expect((await memory.load()).lifetime.songs).toBe(2);
});

it('round-trips exports, replaces a prior profile, and preserves it on an invalid import', async () => {
  const a = createProgressStore({ localStorage: null, indexedDB: null, requestPersistence: null, now: () => 100 });
  const local = localStorage();
  const b = createProgressStore({ localStorage: local, indexedDB: null, requestPersistence: null, now: () => 100 });
  await a.addRun(run('exported', { duration: 1800, score: 123 }));
  await b.addRun(run('replaced', { score: 999 }));
  const exported = await a.exportJSON();
  expect(await b.importJSON(exported)).toBe(true);
  expect(await b.load()).toEqual({ ...JSON.parse(exported), updatedAt: 101 });
  expect(await b.importJSON('{"version":2}')).toBe(false);
  expect((await b.load()).recent.map(run => run.id)).toEqual(['exported']);
  expect([...local.data.values()]).toContain('{"version":2}');
});

it('serializes concurrent writers across instances and deduplicates retried runs', async () => {
  const options = { localStorage: localStorage(), indexedDB: new IDBFactory(), requestPersistence: null };
  const a = createProgressStore(options), b = createProgressStore(options);
  await Promise.all([
    a.addRun(run('a')),
    b.addRun(run('b')),
    a.addRun(run('c')),
    b.addRun(run('a')),
  ]);
  expect((await a.load()).lifetime.songs).toBe(3);
  expect((await b.load()).runIds).toEqual(['a', 'b', 'c']);
});

it('migrates once with original statistics where available and preserves evicted best scores', async () => {
  const local = localStorage();
  const legacy = createRecordsStore(local);
  legacy.addRun(run('evicted', { songId: 'old-song', score: 999, createdAt: new Date(2026, 10, 22).toISOString() }));
  const originalBest = run('highest', { score: 500, accuracy: 80 });
  legacy.addRun(originalBest);
  for (let i = 0; i < 499; i++) legacy.addRun(run(`old-${i}`, { score: 100, accuracy: 99 }));
  const previous = local.getItem(RECORDS_KEY);

  const options = { localStorage: local, indexedDB: null, requestPersistence: null };
  const state = await createProgressStore(options).load();
  expect(local.getItem(RECORDS_KEY)).toBe(previous);
  expect(state.recent).toHaveLength(200);
  expect(state.lifetime).toMatchObject({ songs: 500, seconds: 60_000 });
  expect(getDifficultyRecord(state, 'echo', 'normal')).toMatchObject({ plays: 500, best: { run: originalBest } });
  expect(getDifficultyRecord(state, 'old-song', 'normal')).toMatchObject({ plays: 1, lastPlayedAt: null });
  expect(getSongBest(state, 'old-song')).toEqual({ score: 999, run: null });
  expect(getTotalScore(state)).toBe(1499);
  legacy.addRun(run('old-client-write', { score: 9999 }));
  expect(await createProgressStore(options).load()).toEqual(state);
});

it('quarantines unreadable legacy data and starts a fresh archive', async () => {
  const local = localStorage();
  local.setItem(RECORDS_KEY, 'broken legacy archive');
  const options = { localStorage: local, indexedDB: null, requestPersistence: null };
  const reset = await createProgressStore(options).load();
  expect(reset.runIds).toEqual([]);
  expect([...local.data].some(([key, value]) =>
    key.startsWith(PROGRESS_KEY + '.corrupt.legacy.') && value === 'broken legacy archive')).toBe(true);
  expect(await createProgressStore(options).load()).toEqual(reset);
});
