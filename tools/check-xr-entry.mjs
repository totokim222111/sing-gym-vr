import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { parseArgs } from 'node:util';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import { withCaptureLock } from './gen/env/zenith/capture-lock.mjs';

// Use Vite dev because the game only installs IWER and exposes its renderer in dev.
const { values: options } = parseArgs({
  options: {
    'quest-raf-gap': { type: 'boolean', default: true },
    'no-quest-raf-gap': { type: 'boolean' },
  },
});
const questGap = options['quest-raf-gap'] && !options['no-quest-raf-gap'];
const port = 5321;
const deadlineMs = 15_000;
if (process.platform === 'win32') {
  assert(spawn[Symbol.for('codex.isolatedChromium')], 'Start Node with the BrowserStation preload in NODE_OPTIONS.');
}

function installProbe({ mode, questGap, control, deadlineMs }) {
  localStorage.setItem('vrgym.flow.opening', '1');
  localStorage.setItem('vrgym.flow.setup', '1');
  localStorage.setItem('vrgym.flow.voiceDay', new Date().toLocaleDateString('en-CA'));
  localStorage.setItem('vrgym.profile', JSON.stringify({
    mode, height: 175, reach: .68, environment: 'classic', coach: 'claude',
    voiceEnabled: true, lobbyMusicEnabled: true,
  }));

  const nativeRAF = window.requestAnimationFrame.bind(window);
  const nativeCancel = window.cancelAnimationFrame.bind(window);
  const nativeTimeout = window.setTimeout.bind(window);
  const callbacks = new Map();
  const attempts = [];
  let frameId = 0, gap, session;

  function queue(frame) {
    frame.deferred = true;
    gap.deferredFrames++;
  }
  function schedule(id, frame) {
    frame.nativeId = nativeRAF(time => {
      frame.nativeId = undefined;
      if (gap) {
        queue(frame);
        return;
      }
      callbacks.delete(id);
      frame.callback(time);
    });
  }
  if (questGap) {
    window.requestAnimationFrame = callback => {
      const id = ++frameId;
      const frame = { callback, deferred: false };
      callbacks.set(id, frame);
      if (gap) queue(frame);
      else schedule(id, frame);
      return id;
    };
    window.cancelAnimationFrame = id => {
      const frame = callbacks.get(id);
      if (frame?.nativeId !== undefined) nativeCancel(frame.nativeId);
      callbacks.delete(id);
    };
    window.setTimeout = (callback, delay, ...args) => {
      const attempt = gap;
      // Instrument only preparationFrame's fallback. All other game and browser timers run normally.
      if (attempt && delay === 50 && new Error().stack.includes('/src/flow/modePreparation.ts')) {
        return nativeTimeout((...timerArgs) => {
          if (control && gap === attempt) attempt.suppressedFallbacks++;
          else {
            attempt.firedFallbacks++;
            callback(...timerArgs);
          }
        }, delay, ...args);
      }
      return nativeTimeout(callback, delay, ...args);
    };
  }

  function release(attempt) {
    if (gap !== attempt) return;
    attempt.releasedAt = performance.now();
    gap = undefined;
    for (const [id, frame] of callbacks) {
      if (!frame.deferred) continue;
      frame.deferred = false;
      schedule(id, frame);
    }
  }

  document.addEventListener('click', event => {
    if (event.target.closest('#launch')) {
      attempts.push({ clickedAt: performance.now(), deferredFrames: 0, firedFallbacks: 0,
        suppressedFallbacks: 0, renderedFrames: 0 });
    }
  }, { capture: true });

  window.xrEntryCheck = {
    attach(renderer) {
      const xr = navigator.xr;
      const requestSession = xr.requestSession;
      xr.requestSession = async function (kind, ...args) {
        if (kind !== 'immersive-vr') return requestSession.call(this, kind, ...args);
        const attempt = attempts.at(-1);
        attempt.requestedAt = performance.now();
        const granted = await requestSession.call(this, kind, ...args);
        attempt.grantedAt = performance.now();
        session = granted;
        const update = granted.updateRenderState;
        granted.updateRenderState = function (state) {
          const result = update.call(this, state);
          if ((state?.baseLayer || state?.layers?.length) && attempt.layerSetAt === undefined) {
            attempt.layerSetAt = performance.now();
            // IWER applies the pending render state on its next window frame.
            release(attempt);
          }
          return result;
        };
        if (questGap) {
          gap = attempt;
          // Box or re-entry may bind before a native window tick is due. Probe the gate even then.
          window.requestAnimationFrame(() => { attempt.probeDeliveredAt = performance.now(); });
        }
        granted.addEventListener('end', () => {
          attempt.endedAt = performance.now();
          release(attempt);
        }, { once: true });
        return granted;
      };

      const setSession = renderer.xr.setSession;
      renderer.xr.setSession = async function (value) {
        const attempt = attempts.at(-1);
        attempt.bindCalledAt = performance.now();
        await setSession.call(this, value);
        if (this.isPresenting && this.getSession() === value) attempt.boundAt = performance.now();
      };

      let lastDrawnFrame;
      const render = renderer.render;
      renderer.render = function (...args) {
        const calls = this.info.render.calls;
        const result = render.apply(this, args);
        const frame = this.xr.getFrame();
        const attempt = attempts.at(-1);
        if (frame && frame !== lastDrawnFrame && this.xr.enabled && this.xr.isPresenting &&
            frame.session === session && (session.renderState.baseLayer || session.renderState.layers?.length) &&
            this.info.render.calls > calls) {
          lastDrawnFrame = frame;
          const now = performance.now();
          if (++attempt.renderedFrames === 60) attempt.frame60At = now;
          const flow = document.body.dataset.flow;
          if (flow === 'lobby' || flow === 'setup') {
            attempt.screen ??= flow;
            attempt.screenDrawAt ??= now;
          }
          if (attempt.frame60At !== undefined && attempt.screenDrawAt !== undefined) attempt.readyAt ??= now;
        }
        return result;
      };
    },
    snapshot() {
      const attempt = attempts.at(-1);
      if (!attempt) return;
      const { renderer, objects } = window.vrgym;
      return {
        ...attempt,
        flow: document.body.dataset.flow,
        activeMode: objects.blades ? 'sword' : 'boxing',
        presenting: renderer.xr.isPresenting,
        baseLayer: Boolean(session?.renderState.baseLayer || session?.renderState.layers?.length),
        gated: gap === attempt,
        observedAt: performance.now(),
        status: document.querySelector('#landing-status')?.textContent,
      };
    },
    finished() {
      const attempt = attempts.at(-1);
      return attempt && (attempt.readyAt !== undefined || performance.now() - attempt.clickedAt >= deadlineMs);
    },
    endSession: () => session.end(),
  };
}

async function run({ name, mode, entries = 1, control = false }) {
  // A fresh Chromium process uses a new Playwright temporary profile for each case.
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: [
    '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
    '--autoplay-policy=no-user-gesture-required',
  ] });
  try {
    const context = await browser.newContext({ viewport: { width: 1200, height: 800 } });
    try {
      await context.addInitScript(installProbe, { mode, questGap, control, deadlineMs });
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.stack));
      page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
      try {
        await page.goto(`http://127.0.0.1:${port}/?emulate=quest&devui=0&env=classic&fx=low`, {
          waitUntil: 'commit',
        });
        const launch = page.getByRole('button', { name: 'VR 입장', exact: true });
        await launch.waitFor({ timeout: 60_000 });
        await page.evaluate(() => {
          const { renderer } = vrgym;
          renderer.xr.setFramebufferScaleFactor(.55);
          quest.stereoEnabled = true;
          quest.position.set(0, 1.64, 0);
          quest.controllers.left.position.set(-.48, 1.22, -.30);
          quest.controllers.right.position.set(.48, 1.22, -.30);
          xrEntryCheck.attach(renderer);
        });
        for (let entry = 1; entry <= entries; entry++) {
          await launch.click({ timeout: 15_000 });
          // rAF-based polling would itself stall in the negative control.
          await page.waitForFunction(() => xrEntryCheck.finished(), undefined, { polling: 50, timeout: 17_000 });
          const result = await page.evaluate(() => xrEntryCheck.snapshot());
          const { clickedAt, grantedAt, releasedAt, requestedAt, boundAt, readyAt, observedAt } = result;
          console.log(JSON.stringify({
            case: name, entry, ...result, errors,
            windowGapMs: !questGap || grantedAt === undefined ? null : (releasedAt ?? observedAt) - grantedAt,
            requestToBoundMs: boundAt === undefined ? null : boundAt - requestedAt,
            clickToReadyMs: readyAt === undefined ? null : readyAt - clickedAt,
          }));
          assert.deepEqual(errors, [], 'Browser errors');
          assert.equal(result.activeMode, mode, 'Active game mode');
          assert(grantedAt !== undefined, 'Immersive session was granted');
          if (control) {
            assert(result.gated && result.deferredFrames > 0 && result.suppressedFallbacks > 0,
              'The control must exercise the frame gate and block the preparation timer');
            assert(observedAt - clickedAt >= deadlineMs && result.flow === 'entering' &&
              result.bindCalledAt === undefined && result.layerSetAt === undefined &&
              !result.presenting && !result.baseLayer && result.renderedFrames === 0,
              'Expected the old behavior to stall before binding for the full deadline');
          } else {
            assert(result.presenting && result.baseLayer && boundAt !== undefined &&
              result.renderedFrames >= 60 && readyAt - clickedAt <= deadlineMs,
              'Expected bound XR and 60 scene draws with the lobby or setup visible within 15 s');
            if (questGap) {
              assert(releasedAt >= grantedAt && result.deferredFrames > 0 &&
                result.probeDeliveredAt >= releasedAt, 'The window frame probe must wait for the layer');
              if (mode === 'sword' && entry === 1) {
                assert(result.firedFallbacks > 0, 'First sword entry must exercise the preparation timer');
              }
            }
          }
          if (entry < entries) {
            await page.evaluate(() => xrEntryCheck.endSession());
            await page.waitForFunction(() => document.body.dataset.flow === 'landing' &&
              !vrgym.renderer.xr.isPresenting, undefined, { polling: 50, timeout: 15_000 });
          }
        }
      } catch (error) {
        if (errors.length) console.error(`${name} browser errors:`, errors);
        throw error;
      }
    } finally {
      await context.close();
    }
  } finally {
    await browser.close();
  }
}

await withCaptureLock(process.cwd(), async () => {
  const server = await createServer({ server: { host: '127.0.0.1', port, strictPort: true } });
  try {
    await server.listen();
    const cases = [
      { name: 'A', mode: 'sword' },
      { name: 'B', mode: 'boxing' },
      { name: 'C', mode: 'sword', entries: 2 },
    ];
    if (questGap) cases.push({ name: 'control', mode: 'sword', control: true });
    for (const test of cases) {
      try { await run(test); }
      catch (error) {
        console.error(`${test.name}:`, error);
        process.exitCode = 1;
      }
    }
  } finally {
    await server.close();
  }
});
