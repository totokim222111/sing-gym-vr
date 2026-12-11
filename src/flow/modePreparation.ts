const sliceMs = 6;
/** Longest wait for a window frame before preparation moves on anyway. */
export const PREPARATION_FRAME_FALLBACK_MS = 50;

/**
 * The next window frame, or a short timer when no window frame comes. Quest Browser stops window frames as soon as an
 * immersive session is granted, and the session itself gives no frames until it is bound to the renderer: preparation
 * that runs in that gap (entry warm-up before `renderer.xr.setSession`) must not wait for a frame that never arrives.
 */
export const preparationFrame = () => new Promise<void>(resolve => {
  let done = false, frame = 0;
  const finish = () => {
    if (done) return;
    done = true;
    clearTimeout(timer);
    if (frame && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(frame);
    resolve();
  };
  const timer = setTimeout(finish, PREPARATION_FRAME_FALLBACK_MS);
  if (typeof requestAnimationFrame === 'function') frame = requestAnimationFrame(finish);
});

/** Each step owns one indivisible constructor, shader submission or upload. */
export async function prepareInFrames<T>(steps: Generator<void | Promise<unknown>, T>, signal: AbortSignal,
  nextFrame=preparationFrame, oneStepPerFrame=false): Promise<T> {
  try {
    for (;;) {
      await nextFrame();
      const start = performance.now();
      do {
        signal.throwIfAborted();
        const step = steps.next();
        if (step.done) return step.value;
        if (step.value) {
          await step.value;
          break;
        }
      } while (!oneStepPerFrame && performance.now() - start < sliceMs);
    }
  } finally { steps.return(undefined as T); }
}
