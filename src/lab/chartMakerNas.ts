import { ask, download } from './chartMakerLibrary';
import type { Difficulty } from '../songs/library';
import { readChart } from '../game/chart';
import { type SongPackage, type SongMeta, type SongSource } from '../songs/format';
import type { Analysis } from '../chartgen/analysis';
import { levels, type Settings, type GeneratedChart } from '../chartgen/generate';
import type { RangeDocument } from './chartMakerRange';
import { checkboxMark, icon, setChoice } from './chartMakerControls';
import { stamp } from './chartMakerTimeline';
import { analysisLabel, StemHelperError, type AnalysisMode, type ProgressStage, type mountStemControls } from './chartMakerStems';
import type { mountAi } from './chartMakerAi';
import { normalizeWish, type SavedArrangementReport } from '../chartgen/ai';
import { mountUploadKey } from './chartMakerUploadKey';
import { newSongId } from './chartMakerSong';
import {
  abortableDelay,
  collectExistingMapKeys,
  findExistingMapSong,
  formatMapBatchResult,
  formatQueueProgress,
  isAbortError,
} from './chartMakerMapBatch';

export interface PreparedMapImport {
  id: string;
  title: string;
  audio: File;
  activate: () => void;
}
export type MapImportPreparer = (
  key: string,
  signal: AbortSignal,
  onStage: (label: string, percent: number, title?: string) => void,
) => Promise<PreparedMapImport>;

export interface SavedArrangement { rules: Record<Difficulty, GeneratedChart>; report: SavedArrangementReport }
export type StudioAnalysis = Analysis & { studio?: { settings: Settings; range?: RangeDocument; ai?: SavedArrangement } };
export interface OpenSong {
  id: string;
  source?: string;
  revision: number;
  published: boolean;
  levels: Difficulty[];
  preset?: string;
  remake?: boolean;
  arrange?: { wish: string };
  stored?: {
    sword?: SongPackage['sword'];
    meta: SongMeta;
    analysis?: StudioAnalysis;
    charts: Partial<Record<Difficulty, GeneratedChart>>;
  };
}
interface Pending {
  name: string;
  size: number;
  mtime: string;
  id?: string;
  published?: boolean;
}
interface Row {
  id: string;
  title: string;
  bpm: number;
  duration: number;
  /** The inbox audio name, or an imported map's provenance. */
  source?: string | SongSource;
  revision: number;
  published: boolean;
  charts: Partial<Record<Difficulty, string>>;
  sword?: {charts:Partial<Record<Difficulty,string>>};
  analysis?: string;
}
const el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const btn = (id: string) => el<HTMLButtonElement>(id);
const hide = (id: string, hidden = true) => {
  el(id).hidden = hidden;
};
const levelNames = { easy: '쉬움', normal: '보통', hard: '어려움' };
const dateFormat = new Intl.DateTimeFormat('ko', { dateStyle: 'medium' });
export class NoteRequestError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}
export async function api(path: string, method = 'GET', body?: unknown) {
  const raw = body instanceof File;
  const response = await fetch('/api/note/' + path, {
    method,
    headers: { 'X-Note': '1', ...(!raw && body ? { 'Content-Type': 'application/json' } : {}) },
    body: raw ? body : body ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) {
    if (response.status === 401) location.replace('/note/');
    const error = await response.json().catch(() => undefined);
    throw new NoteRequestError(response.status, error?.message ?? '요청을 처리하지 못했어요. 다시 시도해 주세요.');
  }
  return response;
}
const json = async <T>(path: string) => (await (await api(path)).json()) as T;
function action(text: string, fn: () => Promise<void>, className = '') {
  const b = document.createElement('button');
  b.textContent = text;
  b.className = className;
  b.onclick = () => void run(fn);
  return b;
}
function trash(text: string, subject: string, fn: () => Promise<void>) {
  const button = action(text, fn, 'quiet trash-button');
  button.title = text;
  button.setAttribute('aria-label', subject + ' ' + text);
  button.innerHTML = icon('trash');
  return button;
}
function message(text: string) {
  el('file-status').textContent = text;
}
async function run(fn: () => Promise<void>) {
  try {
    await fn();
  } catch (e) {
    message((e as Error).message);
  }
}
function cell(row: HTMLTableRowElement, text: string) {
  const c = row.insertCell();
  c.textContent = text;
  return c;
}
function badge(published?: boolean) {
  const b = document.createElement('span');
  b.className = 'state-badge ' + (published === undefined ? 'fresh' : published ? 'live' : 'draft');
  b.textContent = published === undefined ? '새 곡' : published ? '게임에 있음' : '초안';
  return b;
}
export function mountNas(hooks: {
  open: (file: File, options: OpenSong, mode: AnalysisMode) => Promise<string | undefined>;
  retryArrangement: () => Promise<boolean>;
  dirtyChanged: () => void;
  cancel: () => void;
  pack: () => SongPackage;
  ready: () => boolean;
  progress: (stage: ProgressStage, percent: number, detail?: string) => void;
  showStemStep: (mode: AnalysisMode) => void;
  stemControls: ReturnType<typeof mountStemControls>;
  ai: ReturnType<typeof mountAi>;
}) {
  const { stemControls, ai } = hooks;
  const prefs = ai.preferences;
  let pane: 'inbox' | 'songs' | 'edit' | 'batch' | 'hold' = 'inbox',
    inbox: Pending[] = [],
    songs: Row[] = [],
    active: OpenSong | undefined;
  let generation = 0,
    selected = new Set<string>(),
    busy = false,
    dirty = false;
  let mapBatchAbort: AbortController | undefined;
  let retryMaps: (() => Promise<void>) | undefined;
  let filter = 'all';
  const arrangementKey = 'vrgym.note.generation';
  let preferAi = false;
  try { preferAi = localStorage.getItem(arrangementKey) === 'ai'; } catch { /* Use the session choice. */ }
  const generationChoice = el<HTMLInputElement>('ai-generation');
  const batchWish = el<HTMLTextAreaElement>('ai-wish');
  let wishFile: string | undefined, sharedWish = '';
  batchWish.oninput = () => {
    if (wishFile) prefs.setWish('inbox', wishFile, batchWish.value);
    else sharedWish = batchWish.value;
  };
  function showGenerationChoice() {
    const available = ai.ready() && stemControls.mode() === 'stems';
    btn('ai-generation-choice').disabled = !available;
    setChoice(generationChoice, available && preferAi ? 'ai' : 'rules');
    hide('ai-generation-hint', available);
    hide('ai-batch-direction', !available || !preferAi);
  }
  generationChoice.onchange = () => {
    preferAi = generationChoice.value === 'ai';
    try { localStorage.setItem(arrangementKey, generationChoice.value); } catch { /* Use the session choice. */ }
    showGenerationChoice();
  };
  ai.changed.addEventListener('change', showGenerationChoice);
  for (const segment of document.querySelectorAll('.analysis-mode input'))
    segment.addEventListener('change', showGenerationChoice);
  showGenerationChoice();
  hide('ai-batch-options', false);
  function markDirty(value: boolean) {
    const changed = dirty !== value;
    dirty = value;
    hide('unsaved', !value);
    if (value) saveNotice('');
    if (changed) hooks.dirtyChanged();
  }
  function saveNotice(text: string, error = false) {
    const note = el('save-status');
    note.textContent = text;
    note.classList.toggle('error', error);
    note.hidden = !text;
  }
  const upload = document.querySelector<HTMLInputElement>('.pick-upload')!;
  const checkedLevels = () =>
    Array.from(
      document.querySelectorAll<HTMLInputElement>('#batch-levels input:checked'),
      (e) => e.value as Difficulty,
    );
  const enabled = () => {
    btn('make-batch').disabled = busy || !selected.size || !checkedLevels().length;
    btn('beatsaver-batch-open').disabled = busy;
    el('selected-count').textContent = selected.size + '곡 선택';
    const pick = el<HTMLInputElement>('pick-all'),
      available = inbox.filter((f) => !f.id);
    pick.disabled = !available.length;
    pick.checked = !!available.length && selected.size === available.length;
    pick.indeterminate = selected.size > 0 && !pick.checked;
    const single = selected.size === 1 ? selected.values().next().value : undefined;
    if (single !== wishFile) {
      wishFile = single;
      batchWish.value = single ? prefs.wish('inbox', single) : sharedWish;
    }
  };
  function view(next: typeof pane) {
    pane = next;
    document.body.dataset.notePane = next;
    hide('inbox-pane', next !== 'inbox');
    hide('songs-pane', next !== 'songs');
    hide('workspace', next !== 'edit');
    hide('progress-panel', next !== 'batch');
    hide('drop');
    el('inbox-tab').setAttribute('aria-current', String(next === 'inbox'));
    el('songs-tab').setAttribute('aria-current', String(next === 'songs'));
    document.querySelector<HTMLElement>('.file-switch')!.hidden = true;
  }
  function render() {
    el('inbox-count').textContent = inbox.length + '곡';
    hide('inbox-table', !inbox.length);
    hide('inbox-empty', !!inbox.length);
    const body = el('inbox-rows');
    body.replaceChildren();
    for (const f of inbox) {
      const tr = document.createElement('tr'),
        box = document.createElement('input');
      box.type = 'checkbox';
      box.setAttribute('aria-label', f.name + ' 선택');
      box.checked = selected.has(f.name);
      box.disabled = !!f.id;
      box.onchange = () => {
        if (box.checked) selected.add(f.name);
        else selected.delete(f.name);
        enabled();
        tr.classList.toggle('chosen', box.checked);
      };
      tr.classList.toggle('chosen', box.checked);
      const label = document.createElement('label');
      label.className = 'pick-check';
      label.append(box, checkboxMark());
      tr.insertCell().append(label);
      cell(tr, f.name);
      cell(tr, (f.size / 1e6).toFixed(1) + ' MB');
      cell(tr, dateFormat.format(new Date(f.mtime)));
      tr.insertCell().append(badge(f.id ? f.published : undefined));
      const actions = tr.insertCell();
      actions.className = 'inbox-row-actions';
      if (f.id) actions.append(action('열기', () => openExisting(songs.find((s) => s.id === f.id)!)));
      actions.append(
        trash('지우기', f.name, async () => {
          if (
            !(await ask(
              '대기 파일을 지울까요?',
              f.name + ' 파일을 대기 폴더 휴지통으로 옮겨요. 저장한 곡은 계속 재생할 수 있어요.',
              '지우기',
            ))
          )
            return;
          await api('inbox/' + encodeURIComponent(f.name), 'DELETE');
          await refresh();
        }),
      );
      body.append(tr);
    }
    enabled();
    renderSongs();
  }
  function renderSongs() {
    const list = el('nas-songs');
    const visible = songs.filter((song) => filter === 'all' || song.published === (filter === 'live'));
    el('songs-count').textContent = visible.length + '곡';
    list.replaceChildren();
    const sources: Array<() => Promise<void>> = [];
    for (const s of visible.sort(
      (a, b) => Number(a.published) - Number(b.published) || a.title.localeCompare(b.title, 'ko'),
    )) {
      const row = document.createElement('article');
      row.className = 'song-row';
      const title = document.createElement('b');
      const sub = document.createElement('small');
      const name = document.createElement('div');
      const actions = document.createElement('div');
      const difficulty = levels.filter((d) => s.charts[d] || s.sword?.charts[d]).map((d) => levelNames[d]).join(' / ');
      title.textContent = s.title;
      const meta = [
        Math.round(s.bpm) + ' BPM', stamp(s.duration), difficulty,
        typeof s.source === 'string' ? s.source : s.source?.kind === 'osu' ? 'osu! ' + (s.source.id || '비트맵')
          : s.source ? 'BeatSaver ' + s.source.id : undefined,
      ].filter(Boolean).join(' · ');
      sub.textContent = meta;
      name.className = 'song-name';
      name.append(title, sub);
      actions.className = 'song-actions';
      const edit = action('편집', () => openExisting(s), 'edit-song');
      edit.insertAdjacentHTML('afterbegin', icon('edit'));
      row.onclick = (event) => {
        if (!(event.target as Element).closest('button')) edit.click();
      };
      actions.append(
        edit,
        action(s.published ? '게임에서 내리기' : '게임에 공개', async () => {
          await api('songs/' + s.id, 'PATCH', { revision: s.revision, published: !s.published });
          await refresh();
        }, 'quiet'),
        trash('삭제', s.title, async () => {
          if (!(await ask('곡을 삭제할까요?', s.title + '의 음원과 채보를 NAS 휴지통으로 옮겨요.', '삭제')))
            return;
          await api('songs/' + s.id, 'DELETE', { revision: s.revision });
          await refresh();
        }),
      );
      const state = document.createElement('div');
      state.className = 'song-state';
      state.append(badge(s.published));
      function addAnalysis(mode: AnalysisMode, arranged = false) {
        sub.textContent = meta + ' · ' + analysisLabel(mode) + (arranged ? ' · AI 채보' : '');
        if (mode === 'mix')
          actions.insertBefore(action('악기별로 다시 만들기', () => openExisting(s, true), 'quiet remake-song'),
            actions.lastElementChild);
        else actions.insertBefore(action('AI로 다시 만들기', () => remakeWithAi(s),
          'quiet remake-song'), actions.lastElementChild);
      }
      const cached = analysisModes.get(s.id);
      if (!s.analysis) addAnalysis('mix');
      else if (cached?.revision === s.revision) addAnalysis(cached.mode, cached.arranged);
      else if (pane === 'songs') sources.push(async () => {
        if (!row.isConnected || pane !== 'songs') return;
        try {
          const saved = await json<StudioAnalysis>('songs/' + encodeURIComponent(s.id) + '/analysis.json');
          const mode = saved.source === 'stems' && saved.stems ? 'stems' : 'mix';
          const arranged = !!saved.studio?.ai;
          analysisModes.set(s.id, { revision: s.revision, mode, arranged });
          if (row.isConnected) addAnalysis(mode, arranged);
        } catch {
          if (row.isConnected) message('일부 곡의 분석 방식을 읽지 못했어요. 곡 목록을 다시 열어 주세요.');
        }
      });
      row.append(state, name, actions);
      list.append(row);
    }
    if (!visible.length) {
      const empty = document.createElement('p');
      empty.className = 'songs-empty';
      empty.textContent = filter === 'live' ? '게임에 공개한 곡이 없어요.' :
        filter === 'draft' ? '저장한 초안이 없어요.' : '아직 만든 채보가 없어요.';
      list.append(empty);
    }
    for (let i = 0; i < Math.min(sources.length, 3); i++) void (async () => {
      while (sources.length) await sources.shift()!();
    })();
  }
  const analysisModes = new Map<string, {revision: number; mode: AnalysisMode; arranged: boolean}>();
  const filterButtons = el('song-filter').querySelectorAll<HTMLButtonElement>('button');
  for (const button of filterButtons) {
    button.onclick = () => {
      filter = button.dataset.filter!;
      for (const choice of filterButtons) choice.setAttribute('aria-pressed', String(choice === button));
      renderSongs();
    };
  }
  async function refresh() {
    [inbox, songs] = await Promise.all([json<Pending[]>('inbox'), json<Row[]>('songs')]);
    selected = new Set([...selected].filter((name) => inbox.some((f) => f.name === name && !f.id)));
    for (const id of analysisModes.keys()) if (!songs.some((s) => s.id === id)) analysisModes.delete(id);
    render();
  }
  async function leave() {
    if (busy || ai.busy()) return false;
    if (
      dirty &&
      !(await ask('저장하지 않고 나갈까요?', '마지막 저장 이후의 편집은 사라져요.', '나가기'))
    )
      return false;
    markDirty(false);
    stemControls.clear();
    saveNotice('');
    active = undefined;
    hooks.cancel();
    return true;
  }
  async function navigate(next: 'inbox' | 'songs') {
    if (!(await leave())) return;
    view(next);
    window.scrollTo(0, 0);
    message('');
    await refresh();
  }
  for (const [id, v] of [
    ['inbox-tab', 'inbox'],
    ['songs-tab', 'songs'],
  ] as const)
    btn(id).onclick = () => void run(() => navigate(v));
  btn('logout').onclick = () =>
    void run(async () => {
      if (!(await leave())) return;
      await api('logout', 'POST', {});
      location.replace('/note/');
    });
  async function remakeWithAi(song: Row) {
    if (!ai.ready()) {
      ai.showSettings();
      return;
    }
    const dialog = el<HTMLDialogElement>('ai-remake');
    if (busy || dialog.open) return;
    const field = el<HTMLTextAreaElement>('ai-remake-wish');
    el('ai-remake-song').textContent = song.title;
    field.value = prefs.wish('song', song.id);
    field.oninput = () => prefs.setWish('song', song.id, field.value);
    dialog.returnValue = '';
    const approved = await new Promise<boolean>((resolve) => {
      dialog.addEventListener('close', () => resolve(dialog.returnValue === 'make'), { once: true });
      dialog.showModal();
    });
    if (approved) await openExisting(song, false, 'mix', { wish: normalizeWish(field.value) });
  }
  async function openExisting(s: Row, remake = false, mode: AnalysisMode = remake ? 'stems' : 'mix',
    arrange?: OpenSong['arrange']) {
    if (arrange && !ai.ready()) {
      message('AI 설정에서 실행 상태와 로그인을 확인한 뒤 다시 시도해 주세요.');
      ai.showSettings();
      return;
    }
    if (!s || !(await leave())) return;
    busy = true;
    if (mode === 'stems' && !(await stemControls.check())) {
      busy = false;
      view('hold');
      stemControls.recover(s.title, (next) => run(() => openExisting(s, remake, next)));
      return;
    }
    hide('batch-queue');
    hide('progress-file', false);
    hide('cancel', false);
    hooks.showStemStep(mode);
    hooks.progress('read', 0);
    view('batch');
    message('');
    el('progress-file').textContent = s.title;
    const token = ++generation,
      path = 'songs/' + encodeURIComponent(s.id) + '/';
    try {
      const meta = await json<SongMeta>(path + 'song.json');
      const [analysis, blob, entries, swords] = await Promise.all([
        s.analysis ? json<StudioAnalysis>(path + 'analysis.json') : undefined,
        api(path + encodeURIComponent(meta.audio)).then((r) => r.blob()),
        Promise.all(
          Object.keys(s.charts).map(async (d) => [
            d,
            await json<GeneratedChart>(path + 'chart.' + d + '.json'),
          ]),
        ),
        Promise.all(Object.keys(s.sword?.charts??{}).map(async d=>{
          const chart=readChart(await json(path+'chart.sword.'+d+'.json'));
          if(chart.mode!=='sword')throw Error('듀얼 소드 채보를 읽지 못했어요.');
          return [d,chart] as const;
        })),
      ]);
      if (token !== generation) return;
      if (arrange && analysis?.studio?.range?.edits.length) {
        const replace = await ask('AI로 다시 만들까요?', '새 AI 채보를 적용하면 기존 구간 편집 기록을 지워요.', '다시 만들기');
        if (token !== generation) return;
        if (!replace) {
          view('songs');
          return;
        }
      }
      const inboxName = typeof s.source === 'string' ? s.source : undefined;
      active = {
        ...s,
        source: inboxName,
        remake,
        arrange,
        levels: levels.filter((d) => !!s.charts[d] || !!s.sword?.charts[d]),
        stored: { meta, analysis, charts: Object.fromEntries(entries), sword: {charts:Object.fromEntries(swords)} },
      };
      const aiFailure = await hooks.open(new File([blob], inboxName ?? meta.audio, { type: blob.type }), active, mode);
      if (token === generation) {
        if (remake) {
          hide('cancel');
          await save(s.published);
          hooks.progress('done', 100);
          view('songs');
          hooks.cancel();
          active = undefined;
          await refresh();
          message('새 채보를 저장했어요.');
          return;
        }
        view('edit');
        markDirty(!!arrange && !aiFailure);
        window.scrollTo(0, 0);
      }
    } catch (e) {
      if (token === generation) {
        view('songs');
        hooks.cancel();
        active = undefined;
        if (e instanceof StemHelperError) {
          const message = await stemControls.check() ? e.message : undefined;
          if (token !== generation) return;
          view('hold');
          stemControls.recover(s.title, (next) => run(() => openExisting(s, remake, next)), message);
          return;
        }
        throw e;
      }
    } finally {
      if (token === generation) busy = false;
    }
  }
  async function save(published: boolean) {
    if (!active || !hooks.ready()) throw Error('채보를 준비하고 있어요.');
    const target = active,
      pkg = hooks.pack();
    const response = await api('songs/' + encodeURIComponent(active.id), 'PUT', {
      ...pkg,
      audio: undefined,
      charts: pkg.charts,
      source: active.source,
      published,
      revision: active.revision,
    });
    const saved = await response.json();
    if (active === target) {
      target.revision = saved.revision;
      target.published = published;
      const analysis = pkg.analysis as StudioAnalysis | undefined;
      analysisModes.set(target.id, { revision: saved.revision, mode: analysis?.source === 'stems' ? 'stems' : 'mix',
        arranged: !!analysis?.studio?.ai });
      markDirty(false);
    }
  }
  async function saveEditor(published: boolean) {
    if (busy || ai.busy() || !hooks.ready()) return;
    busy = true;
    el('workspace').inert = true;
    saveNotice('');
    try {
      await save(published);
      saveNotice(published ? '게임에 추가했어요.' : '초안으로 저장했어요.');
      await refresh();
    } catch (error) {
      saveNotice((error as Error).message, true);
    } finally {
      busy = false;
      el('workspace').inert = false;
    }
  }
  btn('publish-edit').onclick = () => void run(() => saveEditor(true));
  btn('draft-edit').onclick = () => void run(() => saveEditor(false));
  btn('ai-retry').onclick = () => void run(async () => {
    if (busy || !active || !hooks.ready()) return;
    if (!ai.ready()) { ai.showSettings(); return; }
    busy = true;
    try {
      const analysis = hooks.pack().analysis as StudioAnalysis | undefined;
      if (analysis?.studio?.range?.edits.length &&
        !(await ask('AI로 다시 만들까요?', '새 AI 채보를 적용하면 기존 구간 편집 기록을 지워요.', '다시 만들기'))) return;
      hide('batch-queue');
      hide('progress-file', false);
      hide('cancel');
      el('progress-file').textContent = el('track').textContent;
      view('batch');
      if (await hooks.retryArrangement()) markDirty(true);
    } finally {
      view('edit');
      busy = false;
    }
  });
  btn('nas-zip').onclick = () =>
    void run(async () => {
      if (hooks.ready()) await download(hooks.pack());
    });
  async function uploads(files: File[]) {
    if (busy || pane !== 'inbox') return;
    busy = true;
    enabled();
    try {
      for (const f of files) {
        if (f.size > 60_000_000) throw Error('음원은 60 MB까지 올릴 수 있어요.');
        message(
          f.name + ' 올리는 중…' + (f.size > 25_000_000 ? ' 용량이 커서 로딩이 느려질 수 있어요.' : ''),
        );
        await api('inbox/' + encodeURIComponent(f.name), 'PUT', f);
      }
      message(
        files.length +
          '곡을 올렸어요.' +
          (files.some((f) => f.size > 25_000_000) ? ' 용량이 커서 로딩이 느려질 수 있어요.' : ''),
      );
    } finally {
      busy = false;
      await refresh();
    }
  }
  btn('upload-audio').onclick = () => upload.click();
  const copy = btn('copy-inbox');
  if (location.pathname.startsWith('/note')) {
    void json<{ inboxPath?: string }>('session').then(({ inboxPath }) => {
      el('inbox-path').textContent = inboxPath || 'NAS의 inbox 폴더';
      copy.hidden = !inboxPath;
    }).catch(() => { /* The path is optional. */ });
  }
  copy.onclick = () => void run(async () => {
    const path = el('inbox-path');
    const selection = window.getSelection();
    try {
      await navigator.clipboard.writeText(path.textContent!);
      message('폴더 경로를 복사했어요.');
    } catch {
      const range = document.createRange();
      range.selectNodeContents(path);
      selection?.removeAllRanges();
      selection?.addRange(range);
      message('폴더 경로를 선택했어요. 복사해 주세요.');
    }
  });
  upload.onchange = () => {
    const files = Array.from(upload.files ?? []);
    upload.value = '';
    void run(() => uploads(files));
  };
  for (const type of ['dragover', 'dragleave', 'drop'])
    window.addEventListener(type, (e) => {
      const ev = e as DragEvent;
      if (!ev.dataTransfer?.types.includes('Files')) return;
      ev.preventDefault();
      el('inbox-pane').classList.toggle('drag', type === 'dragover');
      if (type === 'drop') void run(() => uploads(Array.from(ev.dataTransfer!.files)));
    });
  el<HTMLInputElement>('pick-all').onchange = (e) => {
    selected = new Set(
      (e.target as HTMLInputElement).checked ? inbox.filter((f) => !f.id).map((f) => f.name) : [],
    );
    render();
  };
  el('batch-levels').onchange = enabled;
  const queueStatus = {
    waiting: { label: '대기', icon: 'clock' },
    running: { label: '진행 중', icon: 'repeat' },
    done: { label: '완료', icon: 'check' },
    skipped: { label: '건너뜀', icon: 'minus' },
    error: { label: '실패', icon: 'alert' },
  } as const;
  function showQueueRow(row: HTMLLIElement, state: keyof typeof queueStatus, detail = '') {
    row.dataset.state = state;
    const status = queueStatus[state];
    row.querySelector('strong')!.innerHTML = icon(status.icon) + status.label;
    const explanation = row.querySelector('small')!;
    explanation.textContent = detail;
    explanation.hidden = !detail;
  }
  btn('view-batch-songs').onclick = () => void run(() => {
    filter = 'all';
    for (const choice of filterButtons) choice.setAttribute('aria-pressed', String(choice.dataset.filter === filter));
    return navigate('songs');
  });
  btn('retry-batch-maps').onclick = () => {
    if (retryMaps) void run(retryMaps);
  };
  const queueTitles = (names: string[]) => names.map((name) => name.replace(/\.[^.]+$/, '')).join(' · ');
  async function makeBatch(queue: string[], ds: Difficulty[], preset: string, mode: AnalysisMode,
    arrange?: OpenSong['arrange']) {
      if (busy || !queue.length || !ds.length) return;
      busy = true;
      retryMaps = undefined;
      hide('retry-batch-maps');
      enabled();
      stemControls.clear();
      if (mode === 'stems' && !(await stemControls.check())) {
        busy = false;
        enabled();
        view('hold');
        stemControls.recover(queueTitles(queue), (next) => run(() => makeBatch(queue, ds, preset, next,
          next === 'stems' ? arrange : undefined)));
        return;
      }
      const token = ++generation;
      const helperFailures: string[] = [];
      let done = 0;
      let failures = 0;
      let fallback = 0;
      let finished = false;
      const rows = queue.map((name) => {
        const row = document.createElement('li');
        const item = document.createElement('span');
        item.textContent = name;
        row.append(item, document.createElement('strong'), document.createElement('small'));
        showQueueRow(row, 'waiting');
        return row;
      });
      el('queue-rows').replaceChildren(...rows);
      el('queue-count').textContent = queue.length + '곡';
      hide('batch-queue', false);
      hide('queue-footer');
      hide('progress-file');
      hide('cancel', false);
      hooks.showStemStep(mode);
      hooks.progress('read', 0);
      view('batch');
      message('');
      try {
        for (const [index, name] of queue.entries()) {
          if (token !== generation) break;
          const row = rows[index];
          hooks.showStemStep(mode);
          hooks.progress('read', 0);
          showQueueRow(row, 'running', (inbox.find((f) => f.name === name)?.size ?? 0) > 25_000_000
            ? '파일이 커서 로딩이 느려질 수 있어요.' : '');
          try {
            const blob = await (await api('inbox/' + encodeURIComponent(name))).blob();
            if (token !== generation) break;
            const id = newSongId(name, songs.map((song) => song.id));
            const songArrange = arrange && { ...arrange, wish: arrange.wish || normalizeWish(prefs.wish('inbox', name)) };
            if (songArrange) prefs.setWish('song', id, songArrange.wish);
            active = { id, source: name, revision: 0, published: false, levels: ds, preset, arrange: songArrange };
            const aiFailure = await hooks.open(new File([blob], name, { type: blob.type }), active, mode);
            if (token !== generation) break;
            await save(false);
            if (token !== generation) break;
            done++;
            songs.push({ id } as Row);
            if (aiFailure) {
              fallback++;
              showQueueRow(row, 'done', aiFailure + ' 규칙 채보를 저장했어요.');
              row.append(action('다시 시도', () => remakeWithAi(songs.find((s) => s.id === id)!), 'quiet'));
            } else showQueueRow(row, 'done', arrange ? 'AI 채보를 저장했어요.' : '');
          } catch (e) {
            if (token !== generation) break;
            failures++;
            if (e instanceof StemHelperError) helperFailures.push(name);
            showQueueRow(row, 'error', (e as Error).message);
          }
        }
        if (token === generation) {
          active = undefined;
          hooks.cancel();
          view('batch');
          hooks.progress('done', 100);
          el('progress-label').textContent = failures ? '채보 만들기를 마쳤어요' : '채보를 만들었어요';
          el('queue-result').textContent = done + '곡을 초안으로 저장했어요.' +
            (fallback ? ' 규칙 채보로 저장한 곡은 ' + fallback + '곡이에요.' : '') +
            (failures ? ' 실패한 곡은 ' + failures + '곡이에요.' : '');
          hide('cancel');
          finished = true;
          await refresh();
          if (helperFailures.length) {
            const on = await stemControls.check();
            if (token !== generation) return;
            stemControls.recover(queueTitles(helperFailures), (next) => run(() => makeBatch(helperFailures, ds, preset, next,
              next === 'stems' ? arrange : undefined)),
              on ? '악기 분리에 실패한 ' + helperFailures.length + '곡을 다시 만들 수 있어요.' : undefined);
          }
        }
      } finally {
        if (token === generation) {
          busy = false;
          enabled();
          if (finished) hide('queue-footer', false);
        }
      }
  }
  btn('make-batch').onclick = () => void run(() => makeBatch(
    [...selected], checkedLevels(), el<HTMLInputElement>('batch-preset').value, stemControls.mode(),
    generationChoice.value === 'ai' ? { wish: normalizeWish(batchWish.value) } : undefined,
  ));
  btn('cancel').onclick = () =>
    void run(async () => {
      ++generation;
      mapBatchAbort?.abort();
      mapBatchAbort = undefined;
      retryMaps = undefined;
      hide('retry-batch-maps');
      stemControls.clear();
      busy = false;
      active = undefined;
      hooks.cancel();
      view('inbox');
      message('작업을 취소했어요. 이미 저장한 초안은 곡 목록에 있어요.');
      await refresh();
    });
  for (const id of ['publish-edit', 'draft-edit', 'nas-zip']) btn(id).disabled = true;
  let reloading = false;
  window.addEventListener('beforeunload', (e) => {
    if (!reloading && (dirty || busy || ai.busy())) {
      e.preventDefault();
      e.returnValue = '';
    }
  });
  document.body.classList.add('nas-studio');
  mountUploadKey(api);
  el('pick-all').after(checkboxMark());
  hide('nas-nav', false);
  hide('nas-actions', false);
  hide('nas-zip', false);
  hide('beatsaver-batch-open', false);
  el('export-title').textContent = '내보내기';
  document.querySelector<HTMLElement>('.actions')!.hidden = true;
  document.querySelector<HTMLElement>('.library')!.hidden = true;
  const requestedSong = new URLSearchParams(location.search).get('song');
  view(requestedSong ? 'songs' : 'inbox');
  void run(async () => {
    await refresh();
    if (!requestedSong || pane !== 'songs' || generation) return;
    const song = songs.find((s) => s.id === requestedSong);
    if (song) await openExisting(song);
    else message('곡을 찾지 못했어요. 곡 목록에서 확인해 주세요.');
  });
  /** Save a converted BeatSaver map or osu! set as a private draft through the usual inbox → save path. */
  async function importMap(audio: File, id: string, label = 'BeatSaver 맵') {
    if (busy || pane === 'edit' || pane === 'batch') throw Error('지금 작업을 마친 뒤 맵을 가져와 주세요.');
    busy = true;
    retryMaps = undefined;
    hide('retry-batch-maps');
    enabled();
    const token = ++generation;
    try {
      await refresh();
      if (token !== generation) return;
      const existing = songs.find((s) => s.id === id);
      const name = id + '.' + (audio.name.split('.').pop() || 'ogg').toLowerCase();
      const file = new File([audio], name, { type: audio.type || 'audio/ogg' });
      hide('batch-queue');
      hide('progress-file', false);
      hide('cancel', false);
      el('progress-file').textContent = id;
      view('batch');
      active = { id, source: name, revision: existing?.revision ?? 0, published: existing?.published ?? false, levels: [...levels] };
      await hooks.open(file, active, 'mix');
      if (token !== generation) return;
      if (!existing) {
        try {
          await api('inbox/' + encodeURIComponent(name), 'PUT', file);
        } catch (e) {
          if (!(e instanceof NoteRequestError && e.status === 409)) throw e;
        }
      }
      if (token !== generation) return;
      await save(active.published);
      active = undefined;
      hooks.cancel();
      view('songs');
      await refresh();
      message(existing ? `${label}을 다시 가져와 저장했어요.` : `${label}을 초안으로 저장했어요. 곡 목록에서 열어 확인하세요.`);
    } catch (e) {
      if (token === generation) {
        active = undefined;
        hooks.cancel();
        view('inbox');
      }
      throw e;
    } finally {
      if (token === generation) {
        busy = false;
        enabled();
      }
    }
  }
  async function importMapBatch(
    keys: string[],
    options: { skipExisting: boolean },
    prepare: MapImportPreparer,
    retrying = false,
  ) {
    if (busy || pane === 'edit' || (pane === 'batch' && !retrying)) throw Error('지금 작업을 마친 뒤 맵을 가져와 주세요.');
    if (!keys.length) return;
    busy = true;
    retryMaps = undefined;
    hide('retry-batch-maps');
    enabled();
    const token = ++generation;
    const controller = new AbortController();
    mapBatchAbort = controller;
    const { signal } = controller;
    let finished = false;
    try {
      songs = await json<Row[]>('songs');
      if (token !== generation || signal.aborted) return;
      let done = 0;
      let skipped = 0;
      let failures = 0;
      let processed = 0;
      const failedKeys: string[] = [];
      const rows = keys.map((key) => {
        const row = document.createElement('li');
        const item = document.createElement('span');
        const existing = findExistingMapSong(songs, key);
        item.textContent = existing ? `${existing.title} (${key})` : key;
        row.append(item, document.createElement('strong'), document.createElement('small'));
        showQueueRow(row, 'waiting');
        return row;
      });
      const list = el('queue-rows');
      list.replaceChildren(...rows);
      list.scrollTop = 0;
      const updateQueueCount = () => {
        el('queue-count').textContent = formatQueueProgress({
          processed,
          total: keys.length,
          done,
          skipped,
          failures,
        });
      };
      updateQueueCount();
      hide('batch-queue', false);
      hide('queue-footer');
      hide('progress-file', false);
      hide('cancel', false);
      el('progress-file').textContent = '';
      hooks.showStemStep('mix');
      hooks.progress('read', 0, 'BeatSaver 일괄 가져오기 준비 중');
      view('batch');
      message('');
      let fetchedAny = false;
      for (const [index, key] of keys.entries()) {
        if (token !== generation || signal.aborted) break;
        const row = rows[index];
        const titleEl = row.querySelector('span')!;
        const top = row.offsetTop - list.offsetTop;
        if (top < list.scrollTop || top + row.offsetHeight > list.scrollTop + list.clientHeight) {
          list.scrollTop = Math.max(0, top - 32);
        }
        const existingBefore = findExistingMapSong(songs, key);
        if (options.skipExisting && existingBefore) {
          skipped++;
          processed++;
          showQueueRow(row, 'skipped', '이미 곡 목록에 있어요.');
          updateQueueCount();
          continue;
        }
        if (fetchedAny) {
          try {
            await abortableDelay(150, signal);
          } catch (e) {
            if (isAbortError(e) || token !== generation || signal.aborted) break;
          }
        }
        if (token !== generation || signal.aborted) break;
        fetchedAny = true;
        el('progress-file').textContent = titleEl.textContent || key;
        hooks.showStemStep('mix');
        hooks.progress('read', 2, 'BeatSaver에서 맵 정보를 받는 중…');
        showQueueRow(row, 'running', 'BeatSaver에서 맵 정보를 받는 중…');
        try {
          const prepared = await prepare(key, signal, (stageLabel, percent, title) => {
            if (token !== generation || signal.aborted) return;
            if (title) {
              const display = `${title} (${key})`;
              titleEl.textContent = display;
              el('progress-file').textContent = display;
            }
            hooks.progress('read', percent, stageLabel);
            showQueueRow(row, 'running', stageLabel);
          });
          if (token !== generation || signal.aborted) break;
          const display = `${prepared.title} (${key})`;
          titleEl.textContent = display;
          el('progress-file').textContent = display;
          const existing = findExistingMapSong(songs, key, prepared.id);
          if (options.skipExisting && existing) {
            skipped++;
            processed++;
            showQueueRow(row, 'skipped', '이미 곡 목록에 있어요.');
            updateQueueCount();
            continue;
          }
          const ext = (prepared.audio.name.split('.').pop() || 'ogg').toLowerCase();
          const name = prepared.id + '.' + ext;
          const file = new File([prepared.audio], name, { type: prepared.audio.type || 'audio/ogg' });
          prepared.activate();
          active = {
            id: prepared.id,
            source: name,
            revision: existing?.revision ?? 0,
            published: existing?.published ?? false,
            levels: [...levels],
          };
          showQueueRow(row, 'running', '음원 분석과 채보 변환 중…');
          await hooks.open(file, active, 'mix');
          if (token !== generation || signal.aborted) break;
          showQueueRow(row, 'running', 'NAS에 저장하는 중…');
          if (!existing) {
            try {
              await api('inbox/' + encodeURIComponent(name), 'PUT', file);
            } catch (e) {
              if (!(e instanceof NoteRequestError && e.status === 409)) throw e;
            }
          }
          if (token !== generation || signal.aborted) break;
          await save(active.published);
          if (token !== generation || signal.aborted) break;
          if (existing) {
            existing.revision = active.revision;
          } else {
            songs.push({
              id: prepared.id,
              title: prepared.title,
              bpm: 0,
              duration: 0,
              source: {
                kind: 'beatsaver',
                id: key,
                hash: '',
                mapper: '',
                url: '',
                levels: { boxing: {}, sword: {} },
              },
              revision: active.revision,
              published: false,
              charts: {},
            });
          }
          done++;
          processed++;
          showQueueRow(
            row,
            'done',
            existing
              ? (existing.published ? '기존 공개 상태로 다시 저장했어요.' : '초안을 다시 저장했어요.')
              : '초안으로 저장했어요.',
          );
          active = undefined;
          hooks.cancel();
        } catch (e) {
          if (token !== generation || signal.aborted || isAbortError(e)) break;
          active = undefined;
          hooks.cancel();
          failures++;
          processed++;
          failedKeys.push(key);
          const reason = e instanceof Error && e.message
            ? e.message
            : '맵을 가져오지 못했어요.';
          showQueueRow(row, 'error', reason);
        }
        updateQueueCount();
      }
      if (token === generation && !signal.aborted) {
        active = undefined;
        hooks.cancel();
        view('batch');
        hooks.progress('done', 100);
        el('progress-file').textContent = '';
        el('progress-label').textContent = failures ? 'BeatSaver 일괄 가져오기를 마쳤어요' : 'BeatSaver 맵을 모두 가져왔어요';
        el('queue-result').textContent = formatMapBatchResult({ done, skipped, failures });
        hide('cancel');
        if (failedKeys.length) {
          const retryList = [...failedKeys];
          const retryBtn = btn('retry-batch-maps');
          retryBtn.textContent = `실패한 ${retryList.length}곡 다시 시도`;
          retryMaps = () => importMapBatch(retryList, options, prepare, true);
          hide('retry-batch-maps', false);
        } else {
          hide('retry-batch-maps');
        }
        finished = true;
        await refresh();
      }
    } finally {
      if (mapBatchAbort === controller) mapBatchAbort = undefined;
      if (token === generation) {
        busy = false;
        enabled();
        if (finished) hide('queue-footer', false);
      }
    }
  }
  return {
    importMap,
    importMapBatch,
    existingMapKeys: () => collectExistingMapKeys(songs),
    dirty: () => dirty,
    reload: () => { reloading = true; location.reload(); },
    edited: () => {
      if (pane === 'edit') markDirty(true);
    },
  };
}
