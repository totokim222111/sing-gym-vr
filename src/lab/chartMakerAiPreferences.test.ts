import { expect, it } from 'vitest';
import { aiPreferences } from './chartMakerAiPreferences';

it('restores each song’s latest wish', () => {
  const keys = new Map<string, string>();
  const storage = { getItem: (key: string) => keys.get(key) ?? null,
    setItem: (key: string, value: string) => keys.set(key, value) };
  const prefs = aiPreferences(storage);
  prefs.setWish('song', 'one', '후렴은 훅 위주로\n간주는 스쿼트로');
  prefs.setWish('song', 'two', '드럼을 따라가요.');
  prefs.setWish('range', 'one', '낮은 펀치로');
  const reloaded = aiPreferences(storage);
  expect(reloaded.wish('song', 'one')).toBe('후렴은 훅 위주로\n간주는 스쿼트로');
  expect(reloaded.wish('song', 'two')).toBe('드럼을 따라가요.');
  expect(reloaded.wish('range', 'one')).toBe('낮은 펀치로');
});
