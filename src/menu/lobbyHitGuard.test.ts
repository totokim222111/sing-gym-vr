import {describe, expect, it} from 'vitest';
import {LobbyHitGuard} from './lobbyHitGuard';

describe('physical lobby input', () => {
  function clock() {
    const guard = new LobbyHitGuard();
    let ms = 0;
    return {guard, tick: (delta = 16, left = true, right = true) => guard.frame(ms += delta, left, right), now: () => ms};
  }

  it('blocks the request frame, preparation, and the 600 ms after reveal', () => {
    const {guard, tick, now} = clock();
    tick(); tick();
    guard.request();
    expect(guard.contact(0, 'start', false)).toBe(false);
    for (let i = 0; i < 60; i++) expect(tick()).toBe(false);
    guard.shown(now());
    for (let i = 0; i < 11; i++) expect(tick(50)).toBe(false);
    expect(tick(49)).toBe(false);
    expect(tick(1)).toBe(true);
  });

  it('arms each hand and target only after an outside observation', () => {
    const {guard, tick, now} = clock();
    guard.request(); tick(); guard.shown(now());
    for (let i = 0; i < 38; i++) tick();
    expect(guard.contact(0, 'start', true)).toBe(false);
    expect(guard.contact(0, 'start', true)).toBe(false);
    expect(guard.contact(0, 'start', false)).toBe(false);
    expect(guard.contact(0, 'start', true)).toBe(true);
    expect(guard.contact(1, 'start', true)).toBe(false);
    expect(guard.contact(0, 'choice', true)).toBe(false);
  });

  it('rejects the first frame after render or tracking loss and clears rearm history', () => {
    const {guard, tick} = clock();
    tick(); tick();
    guard.contact(0, 'start', false);
    expect(tick(100)).toBe(true);
    expect(tick(300)).toBe(false);
    expect(guard.contact(0, 'start', true)).toBe(false);
    expect(tick()).toBe(true);
    expect(guard.contact(0, 'start', true)).toBe(false);
    for (let i = 0; i < 7; i++) tick(16, false);
    guard.contact(1, 'choice', false);
    expect(tick()).toBe(false);
    expect(tick()).toBe(true);
    expect(guard.contact(1, 'choice', true)).toBe(false);
  });
});
