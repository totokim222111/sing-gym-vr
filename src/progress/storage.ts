import { RECORDS_KEY } from '../records/store';
import type { RunRecord } from '../records/run';
import { migrateRecords, readProgressJSON } from './archive';
import type { MilestoneStage } from './milestones';
import { createProgress, recordRun, recordTraining } from './progress';
import type { Progress, ProgressUpdate, Session, Training } from './progress';

export const PROGRESS_KEY = 'vrgym.progress.v1';
const DB_NAME = 'vrgym.progress';
const OBJECT_STORE = 'snapshots';

type LocalStorageAccess = Pick<Storage, 'getItem' | 'setItem'>;
interface Backend {
  source: 'local' | 'idb';
  read(key: string): Promise<string | null>;
  write(key: string, raw: string): Promise<void>;
}
interface Copy {
  backend: Backend;
  raw: string | null;
  writable: boolean;
}

export interface ProgressStoreOptions {
  localStorage?: LocalStorageAccess | null;
  indexedDB?: IDBFactory | null;
  requestPersistence?: (() => Promise<boolean>) | null;
  now?: () => number;
}

export interface ProgressStore {
  load(): Promise<Progress>;
  addRun(run: RunRecord, session?: Session): Promise<ProgressUpdate>;
  addTraining(training: Training, session?: Session): Promise<MilestoneStage[]>;
  exportJSON(): Promise<string>;
  /** Replaces the current progress with a validated export. A bad import returns false. */
  importJSON(raw: string): Promise<boolean>;
}

function available<T>(read: () => T | undefined): T | undefined {
  try { return read(); }
  catch { return undefined; }
}

function localBackend(storage: LocalStorageAccess): Backend {
  return {
    source: 'local',
    async read(key) { return storage.getItem(key); },
    async write(key, raw) { storage.setItem(key, raw); },
  };
}

function indexedBackend(factory: IDBFactory): Backend {
  let connection: Promise<IDBDatabase> | undefined;
  function open(): Promise<IDBDatabase> {
    connection ??= new Promise<IDBDatabase>((resolve, reject) => {
      const request = factory.open(DB_NAME, 1);
      let blocked = false;
      request.onupgradeneeded = () => request.result.createObjectStore(OBJECT_STORE);
      request.onblocked = () => {
        blocked = true;
        reject(new Error('IndexedDB 업그레이드가 대기 중입니다.'));
      };
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        if (blocked) { db.close(); return; }
        db.onversionchange = () => { db.close(); connection = undefined; };
        db.onclose = () => { connection = undefined; };
        resolve(db);
      };
    }).catch(error => { connection = undefined; throw error; });
    return connection;
  }

  async function transact<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(OBJECT_STORE, mode);
      const request = action(tx.objectStore(OBJECT_STORE));
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error ?? request.error);
    });
  }

  return {
    source: 'idb',
    async read(key) {
      const value: unknown = await transact('readonly', store => store.get(key));
      return typeof value === 'string' ? value : value === undefined ? null : JSON.stringify(value) ?? '';
    },
    async write(key, raw) { await transact('readwrite', store => store.put(raw, key)); },
  };
}

let pending: Promise<unknown> = Promise.resolve();
let quarantineSerial = 0;

function exclusive<T>(operation: () => Promise<T>): Promise<T> {
  const result = pending.then(async () => {
    const locks = available(() => globalThis.navigator?.locks);
    if (!locks) return operation();
    let entered = false;
    try {
      return await locks.request(PROGRESS_KEY, () => {
        entered = true;
        return operation();
      });
    } catch (error) {
      if (entered) throw error;
      return operation();
    }
  });
  pending = result.catch(() => undefined);
  return result;
}

async function tryWrite(backend: Backend, key: string, raw: string): Promise<boolean> {
  try { await backend.write(key, raw); return true; }
  catch { return false; }
}

export function createProgressStore(options: ProgressStoreOptions = {}): ProgressStore {
  const storage = options.localStorage === undefined ? available(() => globalThis.localStorage) : options.localStorage;
  const factory = options.indexedDB === undefined ? available(() => globalThis.indexedDB) : options.indexedDB;
  const local = storage ? localBackend(storage) : undefined;
  const backup = factory ? indexedBackend(factory) : undefined;
  const backends = [local, backup].filter(backend => backend !== undefined);
  const now = options.now ?? Date.now;
  const storageManager = available(() => globalThis.navigator?.storage);
  const requestPersistence = options.requestPersistence === undefined
    ? () => storageManager?.persist?.()
    : options.requestPersistence;
  let latest: Progress | undefined;
  let persistenceRequested = false;

  function requestPersistentStorage(): void {
    if (persistenceRequested) return;
    persistenceRequested = true;
    void Promise.resolve().then(() => requestPersistence?.()).catch(() => undefined);
  }

  async function quarantine(raw: string, source: string, preferred?: Backend): Promise<boolean> {
    const key = `${PROGRESS_KEY}.corrupt.${source}.${now()}.${quarantineSerial++}`;
    if (preferred && await tryWrite(preferred, key, raw)) return true;
    for (const backend of backends) {
      if (backend !== preferred && await tryWrite(backend, key, raw)) return true;
    }
    return false;
  }

  async function readCopy(backend: Backend): Promise<Copy> {
    try { return { backend, raw: await backend.read(PROGRESS_KEY), writable: true }; }
    catch { return { backend, raw: null, writable: false }; }
  }

  async function sync(progress: Progress, copies: Copy[]): Promise<void> {
    const raw = JSON.stringify(progress);
    await Promise.all(copies.filter(copy => copy.writable && copy.raw !== raw).map(async copy => {
      if (await tryWrite(copy.backend, PROGRESS_KEY, raw)) copy.raw = raw;
    }));
  }

  async function save(progress: Progress, copies: Copy[]): Promise<void> {
    requestPersistentStorage();
    progress.updatedAt = Math.max(now(), (latest?.updatedAt ?? 0) + 1);
    latest = progress;
    await sync(progress, copies);
  }

  async function loadLatest(): Promise<{ progress: Progress; copies: Copy[] }> {
    const copies = await Promise.all(backends.map(readCopy));
    let chosen: Progress | undefined;
    let hadCorruptCopy = false;
    for (const copy of copies) {
      if (copy.raw === null) continue;
      const progress = readProgressJSON(copy.raw);
      if (progress) {
        persistenceRequested = true;
        if (!chosen || progress.updatedAt > chosen.updatedAt) chosen = progress;
      } else {
        hadCorruptCopy = true;
        copy.writable = await quarantine(copy.raw, copy.backend.source, copy.backend);
      }
    }
    if (latest && (!chosen || latest.updatedAt > chosen.updatedAt)) chosen = latest;
    if (chosen) {
      latest = chosen;
      await sync(chosen, copies);
      return { progress: chosen, copies };
    }

    let legacyRaw: string | null = null;
    try { legacyRaw = await local?.read(RECORDS_KEY) ?? null; }
    catch { /* Legacy storage may be unavailable. */ }
    const migrated = legacyRaw === null ? undefined : migrateRecords(legacyRaw);
    if (legacyRaw !== null && !migrated) await quarantine(legacyRaw, 'legacy', local);
    const progress = migrated ?? createProgress();
    if (migrated || hadCorruptCopy || legacyRaw !== null) await save(progress, copies);
    return { progress, copies };
  }

  return {
    load: () => exclusive(async () => structuredClone((await loadLatest()).progress)),
    addRun: (run, session) => {
      const input = structuredClone(run);input.mode??='boxing';
      return exclusive(async () => {
        const { progress, copies } = await loadLatest();
        const update = recordRun(progress, input, session);
        if (update.accepted) await save(progress, copies);
        return update;
      });
    },
    addTraining: (training, session) => exclusive(async () => {
      const { progress, copies } = await loadLatest();
      const unlocked = recordTraining(progress, training, session);
      await save(progress, copies);
      return unlocked;
    }),
    exportJSON: () => exclusive(async () => JSON.stringify((await loadLatest()).progress)),
    importJSON: raw => exclusive(async () => {
      const progress = readProgressJSON(raw);
      if (!progress) {
        await quarantine(raw, 'import');
        return false;
      }
      const { copies } = await loadLatest();
      await save(progress, copies);
      return true;
    }),
  };
}
