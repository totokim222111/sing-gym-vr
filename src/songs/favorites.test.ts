import { expect, it } from 'vitest';
import { createFavorites, FAVORITES_KEY, presentFavorites } from './favorites';

function memoryStorage(raw?: string) {
  const entries = new Map(raw === undefined ? [] : [[FAVORITES_KEY, raw]]);
  return {
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => { entries.set(key, value); },
  };
}

it('persists stars and the filter and reloads them, including IDs with slashes', () => {
  const storage = memoryStorage();
  const favorites = createFavorites(storage);
  expect([...favorites.ids]).toEqual([]);
  expect(favorites.only).toBe(false);

  favorites.toggle('local/song');
  favorites.setOnly(true);
  expect(JSON.parse(storage.getItem(FAVORITES_KEY)!)).toEqual({ ids: ['local/song'], only: true });
  const reloaded = createFavorites(storage);
  expect([...reloaded.ids]).toEqual(['local/song']);
  expect(reloaded.only).toBe(true);

  reloaded.toggle('local/song', false);
  expect(JSON.parse(storage.getItem(FAVORITES_KEY)!)).toEqual({ ids: [], only: false });
});

it.each(['{broken', 'null', '{"ids":[1],"only":true}', '{"ids":["a"],"only":1}'])('starts empty with invalid storage %s', raw => {
  const storage = memoryStorage(raw);
  const favorites = createFavorites(storage);
  expect([...favorites.ids]).toEqual([]);
  expect(favorites.only).toBe(false);
  favorites.toggle('a');
  expect(createFavorites(storage).ids.has('a')).toBe(true);
});

it('keeps changes in memory when storage is missing or throws on access', () => {
  const unavailable = () => { throw new Error('Storage unavailable'); };
  for (const storage of [null, { getItem: unavailable, setItem: unavailable }]) {
    const favorites = createFavorites(storage);
    favorites.toggle('a');
    favorites.setOnly(true);
    expect([...favorites.ids]).toEqual(['a']);
    expect(favorites.only).toBe(true);
    favorites.toggle('b');
    expect([...favorites.ids]).toEqual(['a', 'b']);
  }
});

it('finds present favorites in library order and retains missing IDs on save', () => {
  const storage = memoryStorage('{"ids":["b","missing","a"],"only":true}');
  const favorites = createFavorites(storage);
  const library = [{ id: 'a' }, { id: 'c' }, { id: 'b' }];
  expect(presentFavorites(library, favorites.ids)).toEqual([library[0], library[2]]);
  favorites.toggle('a');
  expect([...createFavorites(storage).ids]).toEqual(['b', 'missing']);
});
