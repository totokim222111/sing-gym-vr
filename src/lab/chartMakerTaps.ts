import { LEAD_IN_SECONDS } from '../game/chart';
import type { Chart } from '../game/types';
import type { Analysis } from '../chartgen/analysis';
import type { Span } from '../chartgen/pacing';
import { snapTaps, suggestTapOffset, type Tap } from '../chartgen/taps';
import { icon } from './chartMakerControls';

export interface Take {
  range: Span;
  taps: Tap[];
  seed: number;
  syncMs: number;
  snap: boolean;
  earlyTaps: number;
}

interface Playback {
  context: AudioContext;
  output: GainNode;
  song: AudioBufferSourceNode;
  start: number;
  from: number;
  end: number;
  speed: number;
  beat: number;
  recording: boolean;
}

const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const btn = (id: string) => el<HTMLButtonElement>(id);
const inp = (id: string) => el<HTMLInputElement>(id);
const syncKey = 'vrgym.range-tap-sync-ms';
const seed = () => crypto.getRandomValues(new Uint32Array(1))[0];

function tone(context: AudioContext, output: AudioNode, when: number, pitch: number, volume: number, hit = false) {
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  const length = hit ? 0.09 : 0.038;
  oscillator.type = hit ? 'triangle' : 'sine';
  oscillator.frequency.setValueAtTime(pitch, when);
  if (hit) oscillator.frequency.exponentialRampToValueAtTime(65, when + length);
  gain.gain.setValueAtTime(0.001, when);
  gain.gain.linearRampToValueAtTime(volume, when + 0.003);
  gain.gain.exponentialRampToValueAtTime(0.001, when + length);
  oscillator.connect(gain).connect(output);
  oscillator.start(when);
  oscillator.stop(when + length);
  oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
}

function songTime(playback: Playback, timeStamp = performance.now()) {
  const { context, start, from, speed } = playback;
  if (timeStamp > performance.timeOrigin) timeStamp -= performance.timeOrigin;
  const eventTime = context.currentTime + (timeStamp - performance.now()) / 1000;
  return from + (eventTime - (context.outputLatency || 0) - start) * speed;
}

export function mountTapTake(hooks: {
  read: () => { range?: Span; chart?: Chart; analysis?: Analysis; file?: File; ready: boolean };
  context: () => AudioContext;
  pause: () => void;
  showView: (vr: boolean) => void;
  position: (time: number) => void;
  draw: () => void;
  changed: () => void;
  preview: () => Chart | undefined;
  apply: (take: Take) => boolean;
  report: (text: string, error?: boolean, persistent?: boolean) => void;
}) {
  let draft: Take | undefined;
  let recording: Take | undefined;
  let playback: Playback | undefined;
  let pending: 'record' | 'listen' | undefined;
  let job = 0;
  let raf = 0;
  let decoded: { file: File; audio: Promise<AudioBuffer> } | undefined;
  let lastSync = 0;
  try {
    const saved = Number(localStorage.getItem(syncKey));
    if (Number.isSafeInteger(saved)) lastSync = saved;
  } catch { /* Storage can be unavailable in a private session. */ }

  function updateControls() {
    const capture = !!recording || pending === 'record';
    const listen = !!playback && !playback.recording || pending === 'listen';
    const start = btn('tap-start');
    start.textContent = capture ? '취소' : '두드리기 시작';
    start.classList.toggle('quiet', capture);
    start.classList.toggle('ice-action', !capture);
    const { ready, range } = hooks.read();
    start.disabled = !capture && (!ready || !range);
    el('tap-capture-controls').hidden = !!draft;
    el('tap-review').hidden = !draft;
    el('tap-count-in').hidden = !capture;
    el('tap-speed-label').parentElement!.inert = capture;
    for (const id of ['tap-left', 'tap-right']) btn(id).disabled = !recording;
    const button = btn('tap-listen');
    button.innerHTML = icon(listen ? 'pause' : 'play') + (listen ? '정지' : '들어 보기');
    button.disabled = !listen && !hooks.preview();
    if (draft) {
      const ms = draft.syncMs;
      el<HTMLOutputElement>('tap-sync-value').value = ms === 0 ? '0 ms'
        : `${Math.abs(ms)} ms ${ms > 0 ? '늦게' : '빠르게'}`;
    }
  }

  function stop() {
    ++job;
    pending = undefined;
    cancelAnimationFrame(raf);
    const active = playback;
    playback = undefined;
    if (!active) return;
    active.song.stop();
    active.song.disconnect();
    active.output.disconnect();
  }

  function reset() {
    const changed = !!(recording || draft || pending || playback);
    stop();
    draft = recording = undefined;
    updateCount('');
    if (changed) hooks.changed();
    updateControls();
  }

  function finish(active: Playback) {
    stop();
    if (recording) {
      const take = recording;
      recording = undefined;
      if (take.taps.length) draft = take;
      if (!draft) {
        const early = take.earlyTaps ? ` 처음 ${LEAD_IN_SECONDS}초에 누른 입력은 제외했어요.` : '';
        hooks.report('구간 안에서 두드린 박자가 없어요. 다시 두드려 주세요.' + early, false, true);
      }
      hooks.changed();
    }
    hooks.position(active.recording ? active.from + active.beat * 4 : active.end);
    updateControls();
  }

  function updateCount(label: string, counting = false) {
    const value = el('tap-count-value');
    if (value.textContent !== label) value.textContent = label;
    el('tap-count-caption').hidden = !counting;
    el('tap-count-in').classList.toggle('counting', counting);
  }

  function frame() {
    if (!playback) return;
    const time = songTime(playback);
    if (time >= playback.end) { finish(playback); return; }
    if (recording) {
      const remaining = Math.ceil((recording.range.start - time) / playback.beat);
      const label = remaining > 0 ? String(Math.min(4, remaining)) : '두드리는 중';
      updateCount(label, remaining > 0);
    }
    hooks.draw();
    raf = requestAnimationFrame(frame);
  }

  async function play(record: boolean) {
    const { range, chart, file, ready } = hooks.read();
    const listenChart = hooks.preview();
    if (!ready || !file || !chart || !range || (!record && (!draft || !listenChart))) return;
    const span = record ? range : draft!.range;
    const current = ++job;
    hooks.pause();
    pending = record ? 'record' : 'listen';
    if (record) {
      draft = undefined;
      hooks.report('');
      updateCount('음원을 준비하고 있어요…');
      hooks.changed();
    }
    updateControls();
    try {
      const context = hooks.context();
      const resume = context.resume();
      if (decoded?.file !== file) decoded = { file, audio: file.arrayBuffer().then((bytes) => context.decodeAudioData(bytes)) };
      const [, buffer] = await Promise.all([resume, decoded.audio]);
      if (current !== job) return;
      const beat = 60 / chart.bpm;
      const from = record ? span.start - 4 * beat : span.start;
      const speed = record ? Number(inp('tap-speed').value) : 1;
      const start = context.currentTime + 0.08;
      const end = span.end;
      const output = context.createGain();
      const song = context.createBufferSource();
      song.buffer = buffer;
      song.playbackRate.value = speed;
      song.connect(output).connect(context.destination);
      song.start(start + Math.max(0, -from) / speed, Math.max(0, from));
      song.stop(start + (end - from) / speed);
      if (record) {
        recording = { range: { ...span }, taps: [], earlyTaps: 0, seed: seed(), syncMs: lastSync, snap: inp('tap-snap').checked };
        for (let i = 0; i < 4; i++) tone(context, output, start + i * beat / speed, i ? 670 : 900, 0.065);
      } else {
        for (const note of listenChart!.notes) {
          if (note.t >= span.start && note.t < end)
            tone(context, output, start + note.t - from, note.k === 'punch' && note.hand === 'R' ? 240 : 310, 0.20, true);
        }
      }
      playback = { context, song, output, start, from, end, speed, beat, recording: record };
      pending = undefined;
      hooks.showView(!record);
      updateControls();
      frame();
    } catch {
      if (current !== job) return;
      decoded = undefined;
      reset();
      hooks.report('음원을 재생할 수 없어요. 다시 시도해 주세요.', true);
    }
  }

  function register(event: PointerEvent | KeyboardEvent | MouseEvent, hand?: Tap['hand']) {
    if (!recording || !playback) return;
    const t = songTime(playback, event.timeStamp);
    if (t < LEAD_IN_SECONDS) recording.earlyTaps++;
    if (t < recording.range.start || t >= recording.range.end) return;
    recording.taps.push({ t, hand });
    hooks.draw();
  }
  window.addEventListener('keydown', (event) => {
    if (!recording || event.ctrlKey || event.altKey || event.metaKey || event.isComposing ||
      el('workspace').inert || document.querySelector('dialog[open]')) return;
    const hand = { KeyF: 'L', KeyD: 'L', KeyJ: 'R', KeyK: 'R' }[event.code] as Tap['hand'];
    if (!hand && event.code !== 'Space') return;
    event.preventDefault();
    if (!event.repeat) register(event, hand);
  }, true);
  for (const [id, hand] of [['tap-left', 'L'], ['tap-right', 'R']] as const) {
    btn(id).onpointerdown = (event) => { if (event.button === 0) register(event, hand); };
    btn(id).onclick = (event) => { if (!event.detail) register(event, hand); };
  }

  function updateDraft() {
    if (playback || pending) stop();
    hooks.changed();
    updateControls();
  }
  function cancel() {
    reset();
    hooks.report('두드리기를 취소했어요.');
  }
  btn('tap-start').onclick = () => { if (recording || pending) cancel(); else void play(true); };
  btn('tap-retake').onclick = () => { stop(); void play(true); };
  btn('tap-cancel').onclick = cancel;
  btn('tap-listen').onclick = () => {
    if (playback || pending) { stop(); updateControls(); hooks.draw(); }
    else void play(false);
  };
  btn('tap-align').onclick = () => {
    const { analysis } = hooks.read();
    if (!draft || !analysis) return;
    const taps = draft.snap ? snapTaps(analysis, draft.taps, draft.range) : draft.taps;
    draft.syncMs = Math.round(1000 * suggestTapOffset(analysis, taps, draft.range));
    updateDraft();
  };
  btn('tap-reroll').onclick = () => {
    if (!draft) return;
    const next = seed();
    draft.seed = next === draft.seed ? (next + 1) >>> 0 : next;
    updateDraft();
  };
  inp('tap-snap').onchange = () => {
    if (!draft) return;
    draft.snap = inp('tap-snap').checked;
    updateDraft();
  };
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-sync-step]')) {
    button.onclick = (event) => {
      if (!draft) return;
      draft.syncMs += Number(button.dataset.syncStep) * (event.shiftKey ? 50 : 10);
      updateDraft();
    };
  }
  btn('tap-apply').onclick = () => {
    if (!draft || !hooks.apply(draft)) return;
    lastSync = draft.syncMs;
    try { localStorage.setItem(syncKey, String(lastSync)); } catch { /* Keep it for this session. */ }
    reset();
  };

  return {
    reset,
    discardAudio() { reset(); decoded = undefined; },
    updateControls,
    draft: () => draft,
    marks: () => recording?.taps,
    capturing: () => !!recording || pending === 'record',
    active: () => !!pending || !!playback || !!draft,
    transportActive: () => !!playback || !!pending,
    time: () => playback && Math.max(0, Math.min(playback.end, songTime(playback))),
    interrupt() {
      if (recording || pending === 'record') { cancel(); return true; }
      if (!playback && !pending) return false;
      const time = playback && songTime(playback);
      stop();
      if (time !== undefined) hooks.position(time);
      updateControls();
      hooks.draw();
      return true;
    },
  };
}
