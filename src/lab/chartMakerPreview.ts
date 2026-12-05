import { ORB_SPEED_STEP, orbSpeedAtBpm, readOrbSpeed } from '../game/punchSpeed';
import { FLIGHT_LEAD, readFlightLead } from '../game/trajectory';
import { icon, repeatStep } from './chartMakerControls';
import type { RangeDocument } from './chartMakerRange';
import type { NotePreview, PreviewChart } from './notePreview';

export function mountChartMakerPreview(audio: HTMLAudioElement, redraw: () => void, onMode: () => void) {
  const el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
  const timeline = el<HTMLButtonElement>('show-timeline');
  const vr = el<HTMLButtonElement>('show-vr');
  const timelineView = el('timeline-view');
  const vrView = el('vr-view');
  const stage = el('vr-stage');
  const screen = el('vr-screen');
  const status = el('vr-status');
  const full = el<HTMLButtonElement>('vr-fullscreen');
  const fullPlay = el<HTMLButtonElement>('vr-play');
  const play = el<HTMLButtonElement>('play');
  const rate = el<HTMLInputElement>('preview-rate-value');
  const auto = el<HTMLInputElement>('vr-speed-auto');
  const autoValue = el<HTMLOutputElement>('vr-auto-speed');
  const demo = el<HTMLInputElement>('vr-demo');
  const labels = el<HTMLInputElement>('vr-labels');
  const grid = el<HTMLInputElement>('vr-grid');
  const gridName = el('vr-grid-name');
  let active = false;
  let loading = false;
  let generation = 0;
  let preview: NotePreview | undefined;

  el('preview-modes').hidden = el('preview-rate').hidden = false;
  audio.preservesPitch = true;
  rate.onchange = () => { audio.defaultPlaybackRate = audio.playbackRate = Number(rate.value); };
  function stepper(id: string, value: number, unit: string, delta: number, normalize: (value: number) => number) {
    const output = el<HTMLOutputElement>(id + '-value');
    for (const button of el(id).querySelectorAll<HTMLButtonElement>('button')) {
      repeatStep(button, () => {
        const next = normalize(value + Number(button.dataset.previewDelta) * delta);
        if (next === value) return false;
        value = next;
        output.value = value.toFixed(1) + unit;
        redraw();
        return true;
      });
    }
    return () => value;
  }
  const speed = stepper('vr-speed', 8, ' m/s', ORB_SPEED_STEP, readOrbSpeed);
  const lead = stepper('vr-lead', FLIGHT_LEAD, '초', .2, readFlightLead);
  auto.onchange = () => {
    el('vr-speed').hidden = auto.checked;
    autoValue.hidden = !auto.checked;
    redraw();
  };
  for (const control of [demo, labels, grid]) control.onchange = redraw;

  function message(text: string) {
    status.textContent = text;
    status.hidden = !text;
  }
  function fullscreen() {
    return document.fullscreenElement === stage || stage.classList.contains('vr-expanded');
  }
  function syncFullscreen() {
    const text = fullscreen() ? '전체 화면 닫기' : '전체 화면';
    full.innerHTML = icon(fullscreen() ? 'exitFullscreen' : 'fullscreen');
    full.setAttribute('aria-label', text);
    full.title = text;
  }
  function exitFullscreen() {
    if (document.fullscreenElement === stage) void document.exitFullscreen().catch(() => {});
    stage.classList.remove('vr-expanded');
    syncFullscreen();
  }
  function syncPlay(playing: boolean) {
    const text = playing ? '일시정지' : '재생';
    if (fullPlay.getAttribute('aria-label') === text && fullPlay.hasChildNodes()) return;
    fullPlay.innerHTML = icon(playing ? 'pause' : 'play');
    fullPlay.setAttribute('aria-label', text);
    fullPlay.title = text;
  }
  fullPlay.onclick = () => play.click();
  syncPlay(!audio.paused);
  full.onclick = async () => {
    if (fullscreen()) {
      exitFullscreen();
      return;
    }
    try {
      await stage.requestFullscreen();
      if (!active) exitFullscreen();
    } catch {
      if (active) stage.classList.add('vr-expanded');
    }
    syncFullscreen();
  };
  document.addEventListener('fullscreenchange', syncFullscreen);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && stage.classList.contains('vr-expanded')) exitFullscreen();
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) redraw();
  });
  syncFullscreen();

  function select(next: boolean) {
    active = next;
    timeline.setAttribute('aria-pressed', String(!next));
    vr.setAttribute('aria-pressed', String(next));
    timelineView.hidden = next;
    vrView.hidden = !next;
    if (!next) exitFullscreen();
    onMode();
  }
  timeline.onclick = () => select(false);
  vr.onclick = async () => {
    select(true);
    vrView.scrollIntoView({ block: 'nearest' });
    if (preview || loading) {
      redraw();
      return;
    }
    const job = generation;
    loading = true;
    message('VR 시점을 준비하고 있어요…');
    try {
      const { NotePreview } = await import('./notePreview');
      if (job !== generation || !active) return;
      preview = new NotePreview(screen, redraw);
      message('');
      redraw();
    } catch {
      if (job === generation) message('VR 시점을 열 수 없어요. WebGL을 지원하는 브라우저에서 다시 시도해 주세요.');
    } finally {
      if (job === generation) loading = false;
    }
  };
  return {
    draw(chart: PreviewChart, time: number, edits: RangeDocument['edits'], playing: boolean) {
      if (!active || document.hidden) return;
      syncPlay(playing);
      const gridText = chart.mode === 'sword' ? '베기 격자' : '바닥 격자';
      if (gridName.textContent !== gridText) gridName.textContent = gridText;
      const reading = orbSpeedAtBpm(chart.bpm).toFixed(1) + ' m/s';
      if (autoValue.value !== reading) autoValue.value = reading;
      preview?.draw(chart, time, auto.checked ? undefined : speed(), lead(), demo.checked,
        labels.checked, grid.checked, edits);
    },
    reset() {
      generation++;
      loading = false;
      preview?.dispose();
      preview = undefined;
      message('');
      select(false);
    },
  };
}
