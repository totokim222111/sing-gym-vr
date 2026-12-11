import { afterEach, expect, it, vi } from 'vitest';
import { PREPARATION_FRAME_FALLBACK_MS, preparationFrame, prepareInFrames } from './modePreparation';

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

it('moves on when the browser gives no window frames (Quest between session grant and setSession)', async () => {
  vi.useFakeTimers();
  const requested = vi.fn(() => 7), cancelled = vi.fn();
  vi.stubGlobal('requestAnimationFrame', requested);
  vi.stubGlobal('cancelAnimationFrame', cancelled);
  let finished = false;
  function* steps() { yield; yield; return 'warm'; }
  const prepared = prepareInFrames(steps(), new AbortController().signal).then(value => { finished = true; return value; });
  await vi.advanceTimersByTimeAsync(PREPARATION_FRAME_FALLBACK_MS - 1);
  expect(finished).toBe(false);
  await vi.advanceTimersByTimeAsync(PREPARATION_FRAME_FALLBACK_MS * 3);
  expect(await prepared).toBe('warm');
  expect(requested).toHaveBeenCalled();
  expect(cancelled).toHaveBeenCalledWith(7);
});

it('still follows window frames when they come, and resolves once', async () => {
  vi.useFakeTimers();
  let callback: FrameRequestCallback | undefined;
  vi.stubGlobal('requestAnimationFrame', (next: FrameRequestCallback) => { callback = next; return 3; });
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  const resolved = vi.fn();
  void preparationFrame().then(resolved);
  callback!(16);
  await Promise.resolve();
  expect(resolved).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(PREPARATION_FRAME_FALLBACK_MS * 2);
  expect(resolved).toHaveBeenCalledTimes(1);
});
