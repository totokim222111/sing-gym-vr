export const FAVORITES_KEY = 'vrgym.favorites';

type FavoritesStorage = Pick<Storage, 'getItem' | 'setItem'>;

export interface FavoritesState {
  readonly ids: ReadonlySet<string>;
  readonly only: boolean;
}

export interface FavoritesStore extends FavoritesState {
  toggle(id: string, nextOnly?: boolean): void;
  setOnly(only: boolean): void;
}

export function createFavorites(storage?: FavoritesStorage | null): FavoritesStore {
  const ids = new Set<string>();
  let only = false;
  try {
    if (storage === undefined) storage = globalThis.localStorage;
    const raw = storage?.getItem(FAVORITES_KEY);
    const saved = raw ? JSON.parse(raw) : null;
    if (Array.isArray(saved?.ids) && saved.ids.every((id: unknown) => typeof id === 'string') && typeof saved.only === 'boolean') {
      for (const id of saved.ids) ids.add(id);
      only = saved.only;
    }
  } catch { /* Keep the in-memory state available. */ }

  function save() {
    try { storage?.setItem(FAVORITES_KEY, JSON.stringify({ ids: [...ids], only })); }
    catch { /* Keep the in-memory state available. */ }
  }

  return {
    ids,
    get only() { return only; },
    toggle(id, nextOnly = only) {
      if (!ids.delete(id)) ids.add(id);
      only = nextOnly;
      save();
    },
    setOnly(value) {
      if (value === only) return;
      only = value;
      save();
    },
  };
}

export function presentFavorites<T extends { id: string }>(songs: readonly T[], ids: ReadonlySet<string>): T[] {
  return songs.filter(song => ids.has(song.id));
}
