import '../chartgen/studio.css';
import '../lab/chartMakerNas.css';
import './send.css';
import { audioName } from '../songs/format';
import { icon } from '../lab/chartMakerControls';
import { stamp } from '../lab/chartMakerTimeline';
import { decodeStudioAudio, newSongId, newSongTitle } from '../lab/chartMakerSong';
import { helperHealth, helperLabel, separateStems, type StemDevice } from '../lab/chartMakerStems';
import { draftBody, makeRuleDraft } from './pipeline';
import { mountLibrary, type LibraryQueueUpdate } from './library';

type Connection = 'checking' | 'ready' | 'key' | 'off';
type Outcome = 'waiting' | 'running' | 'done' | 'skipped' | 'error';
interface Config { configured: boolean; url: string; keyHint: string }
interface RemoteSong { id: string; title: string; size: number; sha256: string }
interface Row {
  file?: File;
  libraryUpdate?: (state: LibraryQueueUpdate) => void;
  element: HTMLLIElement;
  steps: HTMLLIElement[];
  time: HTMLTimeElement;
  estimate: HTMLElement;
  detail: HTMLElement;
  retry: HTMLButtonElement;
  link: HTMLAnchorElement;
  outcome: Outcome;
  started?: number;
  uploaded?: { url: string; source: string };
}

const phases = ['대기', '곡 읽기', '악기 분리', '분석', '채보 만들기', '보내기', '완료'];
const helperError = "분리 도우미에 연결하지 못했어요. 이 PC에서 '곡 보내기.cmd'를 다시 실행해 주세요.";
const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const connectionDetails = el<HTMLDetailsElement>('connection');
const address = el<HTMLInputElement>('nas-address'), key = el<HTMLInputElement>('nas-key');
const form = el<HTMLFormElement>('nas-form'), submit = form.querySelector('button')!;
const filePicker = el<HTMLInputElement>('songs-picker'), drop = el<HTMLButtonElement>('send-drop');
const rows: Row[] = [];
let connection: Connection = 'checking';
let nasUrl = address.value;
let helperDevice: StemDevice | null | undefined;
let configuring = false;
let reconnecting: AbortController | undefined;
let active: AbortController | undefined;

class SendError extends Error {
  constructor(readonly status: number, message: string, readonly root?: string) { super(message); }
}

async function request<T>(path: string, method = 'GET', body?: BodyInit, signal?: AbortSignal, expectedNas = nasUrl): Promise<T> {
  let response: Response;
  const timeout = AbortSignal.timeout(90_000);
  try {
    response = await fetch(path, {
      method, body, cache: 'no-store', credentials: 'omit', signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      keepalive: path === '/library/history',
      headers: {
        'X-Send': '1',
        ...(path.startsWith('/send/') || path === '/nas/check' || path === '/library/check' ? { 'X-Send-NAS': expectedNas } : {}),
        ...(body ? { 'Content-Type': typeof body === 'string' ? 'application/json' : 'application/octet-stream' } : {}),
      },
    });
  } catch {
    signal?.throwIfAborted();
    const slow = path.startsWith('/library') ? '음악 폴더 응답이 늦어요. 공유 폴더 연결을 확인해 주세요.'
      : 'NAS 응답이 늦어요. 잠시 뒤 다시 시도해 주세요.';
    throw new SendError(0, timeout.aborted ? slow : helperError);
  }
  const data = await response.json().catch(() => undefined);
  if (!response.ok || !data)
    throw new SendError(response.status, data?.error ?? '요청을 처리하지 못했어요. 페이지를 새로고침하고 다시 시도해 주세요.', data?.root);
  return data as T;
}

function notice(id: string, message: string) {
  const value = el(id);
  value.textContent = message;
  value.hidden = !message;
}
function chip(id: string, label: string, state: string) {
  const element = el(id);
  if (element.textContent !== label) element.textContent = label;
  element.dataset.state = state;
}
function showQueueNotices() {
  const waiting = rows.some((row) => row.outcome === 'waiting');
  el('queue-nas-hint').hidden = !waiting || connection === 'ready';
  el('queue-helper-hint').hidden = !waiting || helperDevice !== null;
}
function setConnection(state: Connection, message = '') {
  connection = state;
  const label = { checking: '확인 중', ready: '연결됨', key: '키 필요', off: '연결 안 됨' }[state];
  chip('nas-status', 'NAS · ' + label, state === 'ready' ? 'ready' : state === 'checking' ? '' : 'warning');
  notice('connection-message', message);
  el('drop-key-hint').hidden = state === 'ready';
  showQueueNotices();
  if (state === 'key' || state === 'off') connectionDetails.open = true;
}
function connectionFailure(error: SendError) {
  if ([401, 428, 429].includes(error.status)) setConnection('key', error.message);
  else if (error.status === 0 || error.status === 412 || error.status >= 500) setConnection('off', error.message);
  else notice('connection-message', error.message);
}
function manageForm() {
  for (const control of [submit, address, key]) control.disabled = configuring || !!active;
}
function syncKeyLink() {
  const link = el<HTMLAnchorElement>('key-link');
  try {
    const url = new URL(address.value);
    if (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(url.hostname))) throw Error();
    link.href = url.origin + '/note#upload-key';
  } catch {
    link.removeAttribute('href');
  }
}
function applyConfig(config: Config) {
  address.value = nasUrl = config.url;
  key.placeholder = config.keyHint;
  syncKeyLink();
}
async function verifyNas(url: string, signal?: AbortSignal) {
  const check = await request<{ ok: true } | { ok: false; status: number; error: string }>('/nas/check', 'POST', undefined, signal, url);
  if (!check.ok) throw new SendError(check.status, check.error);
}
async function connect(save = false) {
  if (configuring || active) return;
  reconnecting?.abort();
  configuring = true;
  manageForm();
  const previous = connection;
  setConnection('checking');
  try {
    const config = save
      ? await request<Config>('/nas', 'PUT', JSON.stringify({ url: address.value.trim(), key: key.value.trim() }))
      : await request<Config>('/nas');
    key.value = '';
    applyConfig(config);
    if (config.configured) {
      await verifyNas(config.url);
      setConnection('ready');
      connectionDetails.open = false;
    } else setConnection('key');
  } catch (error) {
    if (error instanceof SendError) {
      if (error.status === 400) setConnection(previous === 'ready' ? 'ready' : 'key', error.message);
      else connectionFailure(error);
    } else setConnection('off', 'NAS 연결을 확인하지 못했어요. 주소를 확인하고 다시 시도해 주세요.');
  } finally {
    configuring = false;
    manageForm();
    void runQueue();
  }
}

async function reconnect() {
  if (reconnecting || configuring || connection !== 'off' || !rows.some((row) => row.outcome === 'waiting')) return;
  const attempt = new AbortController();
  reconnecting = attempt;
  try {
    const config = await request<Config>('/nas', 'GET', undefined, attempt.signal);
    if (config.configured) await verifyNas(config.url, attempt.signal);
    attempt.signal.throwIfAborted();
    const editing = address.value !== nasUrl || !!key.value || form.matches(':focus-within');
    if (!editing) applyConfig(config);
    nasUrl = config.url;
    setConnection(config.configured ? 'ready' : 'key');
    if (config.configured && !editing) connectionDetails.open = false;
    void runQueue();
  } catch (error) {
    if (!attempt.signal.aborted && error instanceof SendError) connectionFailure(error);
  } finally {
    reconnecting = undefined;
  }
}

async function checkHelper() {
  const health = await helperHealth(undefined, '').catch(() => undefined);
  helperDevice = health?.device ?? null;
  chip('helper-status', helperLabel(health?.device), health ? 'ready' : 'warning');
  void runQueue();
  if (health) void reconnect();
}

function showStage(row: Row, index: number) {
  row.steps.forEach((step, position) => {
    step.classList.toggle('passed', position < index);
    if (position === index) step.setAttribute('aria-current', 'step');
    else step.removeAttribute('aria-current');
  });
  row.element.dataset.stage = String(index);
  row.estimate.hidden = true;
  if (row.outcome === 'running') row.libraryUpdate?.({ kind: 'pending', label: phases[index] });
}
function showResult(row: Row, outcome: Outcome, detail = '', link?: string) {
  row.outcome = outcome;
  row.element.dataset.result = outcome;
  row.detail.textContent = detail;
  if (outcome === 'skipped') {
    const label = document.createElement('strong');
    label.textContent = '건너뜀';
    row.detail.replaceChildren(label, ' · 이미 NAS에 있는 곡이에요. /note 곡 목록에서 열어 보세요.');
  }
  row.detail.hidden = !detail && outcome !== 'skipped';
  row.estimate.hidden = true;
  row.retry.hidden = outcome !== 'error';
  row.link.hidden = !link;
  if (link) row.link.href = link;
  if (outcome === 'waiting' || outcome === 'running') {
    row.libraryUpdate?.({ kind: 'pending', label: outcome === 'waiting' ? '대기 중' : phases[1] });
  } else if (outcome === 'error') row.libraryUpdate?.({ kind: 'error', message: detail });
}
function tick(row: Row) {
  const seconds = row.started === undefined ? 0 : Math.floor((performance.now() - row.started) / 1000);
  row.time.textContent = stamp(seconds);
  row.time.dateTime = `PT${seconds}S`;
}

function enqueue(files: File[], libraryUpdate?: Row['libraryUpdate']) {
  for (const file of files) {
    const element = document.createElement('li');
    element.className = 'send-row';
    const head = document.createElement('div'), name = document.createElement('b'), time = document.createElement('time');
    head.className = 'spread';
    name.textContent = file.name;
    time.setAttribute('aria-label', '경과 시간');
    head.append(name, time);
    const sequence = document.createElement('ol');
    sequence.className = 'send-steps';
    sequence.setAttribute('aria-label', '진행 단계');
    const steps = phases.map((phase) => {
      const step = document.createElement('li'), label = document.createElement('span');
      label.textContent = phase;
      step.append(label);
      sequence.append(step);
      return step;
    });
    const result = document.createElement('div'), detail = document.createElement('p'), estimate = document.createElement('p');
    const retry = document.createElement('button'), link = document.createElement('a');
    result.className = 'row-result';
    estimate.className = 'row-estimate hint';
    detail.className = 'row-message hint';
    detail.setAttribute('role', 'status');
    retry.type = 'button';
    retry.className = 'quiet';
    retry.textContent = '다시 시도';
    link.textContent = '/note에서 열기';
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    result.append(detail, retry, link);
    element.append(head, sequence, estimate, result);
    const row: Row = { file, libraryUpdate, element, steps, time, estimate, detail, retry, link, outcome: 'waiting' };
    retry.onclick = () => {
      row.started = undefined;
      tick(row);
      showStage(row, 0);
      showResult(row, 'waiting');
      void runQueue();
    };
    showStage(row, 0);
    showResult(row, 'waiting');
    tick(row);
    // Validate even if the NAS or helper has yet to connect.
    if (!audioName.test(file.name)) showResult(row, 'error', '이 파일 형식은 지원하지 않아요. MP3, M4A, OGG, WAV, FLAC 음원을 선택하세요.');
    else if (!file.size) showResult(row, 'error', '빈 파일이에요. 소리가 담긴 음원을 선택하세요.');
    else if (file.size > 60_000_000) showResult(row, 'error', '파일이 너무 커요. 60 MB 이하의 음원을 선택하세요.');
    if (row.outcome === 'error') retry.hidden = true;
    rows.push(row);
    el('send-rows').append(element);
  }
  el('send-queue').hidden = rows.length === 0;
  el('queue-count').textContent = `${rows.length}곡`;
  void runQueue();
}

async function processRow(row: Row, signal: AbortSignal) {
  const file = row.file;
  if (!file) throw Error('음원 파일을 읽지 못했어요. 파일을 다시 넣어 주세요.');
  showStage(row, 1);
  const bytes = await file.arrayBuffer().catch(() => { throw Error('음원 파일을 읽지 못했어요. 파일을 다시 넣어 주세요.'); });
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  const hash = Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('');
  const check = () => request<{ songs: RemoteSong[] }>('/send/check', 'GET', undefined, signal);
  const findDuplicate = ({ songs }: Awaited<ReturnType<typeof check>>) => songs.find((song) => song.size === file.size && song.sha256 === hash);
  function finishLibrary(id: string, state: 'sent' | 'duplicate') {
    if (!row.libraryUpdate) return;
    row.libraryUpdate({ kind: 'complete', result: { id, state, sha256: hash, nas: nasUrl } });
    row.file = undefined;
  }
  let index = await check();
  let duplicate = findDuplicate(index);
  if (duplicate) {
    showResult(row, 'skipped');
    finishLibrary(duplicate.id, 'duplicate');
    return;
  }
  const buffer = await decodeStudioAudio(bytes).catch(() => {
    throw Error('음원을 읽지 못했어요. 재생되는 음원 파일로 다시 시도해 주세요.');
  });
  if (buffer.duration < 2) throw Error('곡이 너무 짧아요. 2초 이상인 음원을 선택하세요.');
  if (buffer.duration > 900) throw Error('곡이 너무 길어요. 15분 이하로 줄인 음원을 선택하세요.');
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i).slice());
  showStage(row, 2);
  const stems = await separateStems(file, signal, (busy) => {
    const estimate = helperDevice === 'gpu' ? '곡마다 15초 안팎 걸려요' : '곡마다 1~2분 걸려요';
    if (row.estimate.textContent !== estimate) row.estimate.textContent = estimate;
    row.estimate.hidden = busy || !helperDevice;
  }, '').catch((error: Error) => {
    signal.throwIfAborted();
    throw Error(`악기 분리에 실패했어요: ${error.message} 도우미를 확인하고 다시 시도해 주세요.`);
  });
  showStage(row, 3);
  const ext = file.name.slice(file.name.lastIndexOf('.'));
  const title = newSongTitle(file.name);
  const id = newSongId(file.name, index.songs.map((song) => song.id));
  const draft = await makeRuleDraft(channels, stems, { id, title, audio: 'audio' + ext.toLowerCase() },
    () => showStage(row, 4), signal);
  showStage(row, 5);
  if (row.uploaded?.url !== nasUrl) {
    const putAudio = (name: string) => request('/send/audio/' + encodeURIComponent(name), 'PUT', file, signal);
    let source = file.name;
    try {
      await putAudio(source);
    } catch (error) {
      if (!(error instanceof SendError) || ![400, 409].includes(error.status)) throw error;
      source = 'send-' + crypto.randomUUID() + ext;
      await putAudio(source);
    }
    row.uploaded = { url: nasUrl, source };
  }
  const send = () => request('/send/songs/' + encodeURIComponent(draft.settings.id), 'PUT', draftBody(draft, row.uploaded!.source), signal);
  try {
    await send();
  } catch (error) {
    if (error instanceof SendError && error.status === 404) row.uploaded = undefined;
    if (!(error instanceof SendError) || error.status !== 409) throw error;
    index = await check();
    duplicate = findDuplicate(index);
    if (duplicate) {
      showResult(row, 'skipped');
      finishLibrary(duplicate.id, 'duplicate');
      return;
    }
    // A concurrent studio save took the ID. Regenerate with the new ID as the studio's seed uses it.
    throw Error('같은 ID로 다른 곡을 올렸어요. 다시 시도를 눌러 새 ID로 보내 주세요.');
  }
  showStage(row, 6);
  showResult(row, 'done', 'NAS에 비공개 초안으로 올렸어요', `${nasUrl}/note?song=${encodeURIComponent(draft.settings.id)}`);
  finishLibrary(draft.settings.id, 'sent');
}

async function runQueue() {
  showQueueNotices();
  if (!helperDevice || connection !== 'ready' || active || configuring) return;
  let row = rows.find((item) => item.outcome === 'waiting');
  while (row && connection === 'ready' && helperDevice) {
    active = new AbortController();
    manageForm();
    row.started = performance.now();
    showResult(row, 'running');
    const current = row;
    const timer = setInterval(() => tick(current), 250);
    try {
      await processRow(current, active.signal);
    } catch (error) {
      if (!active.signal.aborted) {
        if (error instanceof SendError) connectionFailure(error);
        showResult(current, 'error', error instanceof Error && /[가-힣]/.test(error.message)
          ? error.message : '곡을 보내지 못했어요. 파일과 NAS 연결을 확인하고 다시 시도해 주세요.');
      } else showResult(current, 'error', '작업이 멈췄어요. 다시 시도를 눌러 계속해 주세요.');
    } finally {
      clearInterval(timer);
      tick(current);
      const stopped = active.signal.aborted;
      active = undefined;
      manageForm();
      if (stopped) return;
    }
    row = rows.find((item) => item.outcome === 'waiting');
  }
}

function entryFiles(entry: FileSystemEntry): Promise<File[]> {
  if (entry.isFile) return new Promise((resolve, reject) => (entry as FileSystemFileEntry).file((file) => resolve([file]), reject));
  const reader = (entry as FileSystemDirectoryEntry).createReader();
  return new Promise((resolve, reject) => {
    const children: FileSystemEntry[] = [];
    const next = () => reader.readEntries((entries) => {
      if (entries.length) {
        children.push(...entries);
        next();
      } else Promise.all(children.map(entryFiles)).then((files) => resolve(files.flat()), reject);
    }, reject);
    next();
  });
}
drop.querySelector('[data-icon]')!.innerHTML = icon('upload');
drop.onclick = () => filePicker.click();
filePicker.onchange = () => {
  enqueue(Array.from(filePicker.files ?? []));
  filePicker.value = '';
};
window.addEventListener('dragover', (event) => { if (event.dataTransfer?.types.includes('Files')) event.preventDefault(); });
window.addEventListener('drop', (event) => { if (event.dataTransfer?.types.includes('Files')) event.preventDefault(); });
drop.ondragover = (event) => {
  event.preventDefault();
  drop.classList.add('drag');
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
};
drop.ondragleave = (event) => {
  if (!drop.contains(event.relatedTarget as Node | null)) drop.classList.remove('drag');
};
drop.ondrop = async (event) => {
  event.preventDefault();
  drop.classList.remove('drag');
  const transfer = event.dataTransfer;
  if (!transfer) return;
  const files = Array.from(transfer.files);
  const dirs = Array.from(transfer.items).map((item) => item.webkitGetAsEntry?.()).filter((item) => item?.isDirectory);
  try {
    const nested = (await Promise.all(dirs.map((entry) => entryFiles(entry!)))).flat().filter((file) => audioName.test(file.name));
    if (dirs.length && !nested.length) notice('drop-message', '폴더에서 음원을 찾지 못했어요. 지원하는 음원이 담긴 폴더를 넣어 주세요.');
    else notice('drop-message', '');
    const names = new Set(dirs.map((entry) => entry!.name));
    enqueue([...files.filter((file) => !names.has(file.name)), ...nested]);
  } catch {
    notice('drop-message', '폴더를 읽지 못했어요. 폴더를 열고 음원 파일을 직접 넣어 주세요.');
  }
};
address.oninput = syncKeyLink;
form.onsubmit = (event) => { event.preventDefault(); void connect(true); };
window.addEventListener('pagehide', () => { active?.abort(); reconnecting?.abort(); });
window.addEventListener('pageshow', (event) => { if (event.persisted) void checkHelper(); });
void checkHelper();
setInterval(() => void checkHelper(), 5000);
void connect();
mountLibrary(request, (file, update) => enqueue([file], update));
