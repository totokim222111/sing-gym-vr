import { STEM_ORDER, type StemPcm } from '../chartgen/stemTypes';
import { setChoice } from './chartMakerControls';

const helperUrl = 'http://127.0.0.1:8765';
const preferenceKey = 'vrgym.note.analysis-mode';
export type AnalysisMode = 'stems' | 'mix';
export type StemDevice = 'cpu' | 'gpu';
export type ProgressStage = 'read' | 'separate' | 'analyze' | 'generate' | 'arrange' | 'validate' | 'save' | 'done';

export class StemHelperError extends Error {}
export const helperOff = '이 PC의 악기 분리 도우미가 꺼져 있어요.';

export async function helperHealth(signal?: AbortSignal, base = helperUrl): Promise<{ device: StemDevice; busy: boolean } | undefined> {
  const timeout = AbortSignal.timeout(1500);
  const response = await fetch(base + '/health', {
    cache: 'no-store', signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  });
  if (!response.ok) return;
  const status = await response.json();
  if (status.ok && typeof status.device === 'string' && status.device) {
    return { device: status.device.toLowerCase() === 'cpu' ? 'cpu' : 'gpu', busy: status.busy === true };
  }
}

export function helperLabel(device?: StemDevice) {
  return '악기 분리 도우미 · ' + (device ? `켜짐 · ${device.toUpperCase()}` : '꺼짐');
}

export function readStemWav(bytes: ArrayBuffer): StemPcm {
  const view = new DataView(bytes);
  const tag = (at: number) => String.fromCharCode(...new Uint8Array(bytes, at, 4));
  const invalid = () => new StemHelperError('도우미가 보낸 분리 음원을 읽지 못했어요.');
  if (view.byteLength < 12 || tag(0) !== 'RIFF' || tag(8) !== 'WAVE') throw invalid();
  const end = 8 + view.getUint32(4, true);
  if (end > view.byteLength) throw invalid();
  const channels = STEM_ORDER.length;
  const frameBytes = channels * 2;
  let format = -1;
  let data = -1;
  let size = 0;
  for (let at = 12; at + 8 <= end;) {
    const length = view.getUint32(at + 4, true);
    const payload = at + 8;
    const next = payload + length + (length % 2);
    if (next > end) throw invalid();
    if (tag(at) === 'fmt ' && length >= 16) format = payload;
    if (tag(at) === 'data') {
      data = payload;
      size = length;
    }
    at = next;
  }
  if (format < 0 || data < 0 || !size || size % frameBytes ||
      view.getUint16(format, true) !== 1 || view.getUint16(format + 2, true) !== channels ||
      view.getUint32(format + 4, true) !== 22050 || view.getUint16(format + 12, true) !== frameBytes ||
      view.getUint16(format + 14, true) !== 16) throw invalid();
  const frames = size / frameBytes;
  const stems = { sampleRate: 22050, drums: new Float32Array(frames), bass: new Float32Array(frames),
    other: new Float32Array(frames), vocals: new Float32Array(frames) };
  for (const [channel, name] of STEM_ORDER.entries()) {
    const samples = stems[name];
    for (let i = 0, at = data + channel * 2; i < frames; i++, at += frameBytes)
      samples[i] = view.getInt16(at, true) / 32768;
  }
  return stems;
}

function waitForRetry(signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    signal.throwIfAborted();
    const abort = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', abort);
      resolve();
    }, 2000);
    signal.addEventListener('abort', abort, { once: true });
  });
}

export async function separateStems(file: File, signal: AbortSignal,
  report: (busy: boolean, elapsed: number, working: number) => void, base = helperUrl) {
  const start = performance.now();
  let activeSince = start;
  let busy = false;
  const update = () => {
    const now = performance.now();
    report(busy, Math.floor((now - start) / 1000), busy ? 0 : (now - activeSince) / 1000);
  };
  const timer = setInterval(update, 1000);
  update();
  try {
    while (true) {
      const response = await fetch(base + '/separate', {
        method: 'POST', body: file, signal, headers: { 'Content-Type': 'application/octet-stream' },
      });
      if (response.status === 409) {
        await response.body?.cancel();
        busy = true;
        update();
        while (busy) {
          await waitForRetry(signal);
          const health = await helperHealth(signal, base);
          if (!health) throw new StemHelperError(helperOff);
          busy = health.busy;
        }
        activeSince = performance.now();
        update();
        continue;
      }
      if (!response.ok) {
        const detail = await response.json().catch(() => undefined);
        throw new StemHelperError(typeof detail?.error === 'string' && detail.error || '악기 분리를 완료하지 못했어요.');
      }
      const order = response.headers.get('X-Stems-Order');
      if (order && order !== STEM_ORDER.join(',')) throw new StemHelperError('분리 음원의 악기 순서를 확인할 수 없어요.');
      return readStemWav(await response.arrayBuffer());
    }
  } catch (error) {
    signal.throwIfAborted();
    if (error instanceof StemHelperError) throw error;
    throw new StemHelperError('악기 분리 중 도우미와 연결이 끊겼어요.');
  } finally {
    clearInterval(timer);
  }
}

export const analysisLabel = (mode: AnalysisMode) => mode === 'stems' ? '악기별\u00a0분석' : '기본 분석';

export function mountStemControls() {
  const get = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
  const segments = document.querySelectorAll<HTMLInputElement>('.analysis-mode input');
  const health = get('stem-health'), checkButton = get<HTMLButtonElement>('stem-check');
  const help = get<HTMLButtonElement>('stem-help'), helpText = get('stem-help-text');
  const panel = get('stem-recovery'), retry = get<HTMLButtonElement>('stem-retry'), basic = get<HTMLButtonElement>('stem-basic');
  let mode: AnalysisMode = 'stems';
  let device: StemDevice | undefined;
  let checking: Promise<boolean> | undefined;
  let waiting: { title: string; resume: (mode: AnalysisMode) => Promise<void> } | undefined;
  const offNotice = (title: string) =>
    `악기 분리 도우미가 꺼져 있어 ${title} 채보 만들기를 멈췄어요. 이 PC에서 npm run stems를 실행한 뒤 계속하세요.`;
  try {
    if (localStorage.getItem(preferenceKey) === 'mix') mode = 'mix';
  } catch { /* The default works when storage is unavailable. */ }
  for (const segment of segments) {
    setChoice(segment, mode);
    segment.addEventListener('change', () => {
      mode = segment.value === 'mix' ? 'mix' : 'stems';
      for (const other of segments) setChoice(other, mode);
      try { localStorage.setItem(preferenceKey, mode); } catch { /* Keep this session's choice. */ }
    });
  }
  function toggleHelp(open: boolean) {
    helpText.hidden = !open;
    help.setAttribute('aria-expanded', String(open));
  }
  help.onclick = () => toggleHelp(Boolean(helpText.hidden));
  help.parentElement!.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !helpText.hidden) {
      toggleHelp(false);
      help.focus();
    }
  });
  function check() {
    if (checking) return checking;
    checkButton.disabled = true;
    checking = (async () => {
      device = (await helperHealth().catch(() => undefined))?.device;
      const on = !!device;
      health.textContent = helperLabel(device);
      health.dataset.on = String(on);
      help.hidden = on;
      if (on) toggleHelp(false);
      return on;
    })().finally(() => {
      checking = undefined;
      checkButton.disabled = false;
    });
    return checking;
  }
  checkButton.onclick = () => void check();
  window.addEventListener('focus', () => void check());
  void check();
  function clear() {
    waiting = undefined;
    panel.hidden = true;
  }
  function recover(title: string, resume: (mode: AnalysisMode) => Promise<void>, message?: string) {
    get('stem-error').textContent = message ?? offNotice(title);
    waiting = { title, resume };
    panel.hidden = false;
    panel.scrollIntoView({ block: 'nearest' });
  }
  async function retryWith(next: AnalysisMode) {
    const action = waiting;
    if (!action) return;
    retry.disabled = basic.disabled = true;
    try {
      if (next === 'stems' && !(await check())) {
        if (waiting === action) get('stem-error').textContent = offNotice(action.title);
        return;
      }
      if (waiting !== action) return;
      clear();
      await action.resume(next);
    } finally {
      retry.disabled = basic.disabled = false;
    }
  }
  retry.onclick = () => void retryWith('stems');
  basic.onclick = () => void retryWith('mix');
  return { mode: () => mode, device: () => device, check, clear, recover };
}
