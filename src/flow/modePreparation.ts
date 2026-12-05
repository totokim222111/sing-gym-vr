const sliceMs = 6;

export const preparationFrame = () => new Promise<void>(resolve => requestAnimationFrame(() => resolve()));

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
