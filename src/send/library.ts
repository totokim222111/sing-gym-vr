import { audioUrl, mountLibraryPlayer } from './libraryPlayer';

type HistoryResult = { sha256: string; id: string; state: 'sent' | 'duplicate'; nas: string };
export type LibraryQueueUpdate =
  | { kind: 'pending'; label: string }
  | { kind: 'error'; message: string }
  | { kind: 'complete'; result: HistoryResult };

interface LibraryFile {
  path: string;
  folder: string;
  title: string;
  size: number;
  mtime: string;
  history?: HistoryResult;
}
export interface LibraryTrack extends LibraryFile { root: string; key: string }
interface Listing {
  root: string;
  folders: { path: string; count: number }[];
  files: LibraryFile[];
}
type Request = <T>(path: string, method?: string, body?: string) => Promise<T>;
type Filters = { folder: string | null; status: string; query: string };
type CheckProgress =
  | { state: 'idle' }
  | { state: 'running' | 'done' | 'error'; root: string; processed: number; total: number; found: number; failed: number; error?: string };
interface SongRow {
  element: HTMLLIElement;
  choose: HTMLInputElement;
  play: HTMLButtonElement;
  send: HTMLButtonElement;
  status: HTMLElement;
  detail: HTMLElement;
  link: HTMLAnchorElement;
}

const filterKey = 'vrgym-send-library-filters';
const statuses = [['all', '전체'], ['unsent', '안 보낸 곡'], ['sent', '보낸 곡']] as const;
const number = new Intl.NumberFormat('ko-KR');
const folderName = (path: string) => path ? path.replaceAll('/', ' / ') : '최상위';
const searchText = (text: string) => text.normalize().toLocaleLowerCase('ko-KR');
const errorText = (error: unknown, fallback: string) =>
  error instanceof Error && /[가-힣]/.test(error.message) ? error.message : fallback;

function loadFilters(): Filters {
  const defaults: Filters = { folder: null, status: 'all', query: '' };
  try {
    const value = JSON.parse(localStorage.getItem(filterKey) ?? '{}');
    return {
      folder: typeof value.folder === 'string' ? value.folder : null,
      status: statuses.some(([id]) => id === value.status) ? value.status : defaults.status,
      query: typeof value.query === 'string' ? value.query : '',
    };
  } catch {
    return defaults;
  }
}

function button(text: string, style?: string) {
  const control = document.createElement('button');
  control.type = 'button';
  control.textContent = text;
  if (style) control.className = style;
  return control;
}

export function mountLibrary(request: Request, enqueue: (file: File, update: (state: LibraryQueueUpdate) => void) => void) {
  const get = <T extends HTMLElement>(id: string) => document.getElementById('music-library-' + id) as T;
  const rootLabel = get('root'), total = get('count'), list = get<HTMLUListElement>('rows');
  const settings = get<HTMLDetailsElement>('settings'), form = get<HTMLFormElement>('form');
  const pathInput = get<HTMLInputElement>('path'), search = get<HTMLInputElement>('search');
  const batch = get<HTMLButtonElement>('batch'), check = get<HTMLButtonElement>('check');
  const reload = get<HTMLButtonElement>('reload'), selectedCount = get('selected');
  const message = get('message'), checkStatus = get('check-status'), empty = get('empty');
  const filters = loadFilters();
  const selected = new Set<string>();
  const rowViews = new Map<string, SongRow>();
  const active = new Map<string, Exclude<LibraryQueueUpdate, { kind: 'complete' }>>();
  const completed = new Map<string, HistoryResult>();
  let listing: Listing | undefined;
  let tracks: LibraryTrack[] = [];
  let filtered: LibraryTrack[] = [];
  let loading = false;
  let checking = false;
  let batchRunning = false;
  search.value = filters.query;

  function notice(element: HTMLElement, text: string) {
    if (element.textContent !== text) element.textContent = text;
    element.hidden = !text;
  }

  const isBusy = (track: LibraryTrack) => active.get(track.key)?.kind === 'pending';
  const history = (track: LibraryTrack) => completed.get(track.key) ?? track.history;
  const player = mountLibraryPlayer({
    tracks: () => filtered, isBusy,
    send: (track) => { void sendTrack(track); },
    changed(previous, current) {
      if (previous) updateRow(previous);
      if (current) updateRow(current);
    },
  });

  function remember() {
    try { localStorage.setItem(filterKey, JSON.stringify(filters)); } catch { /* 저장소 사용이 제한된 경우 */ }
  }

  function filterChips() {
    const folders = get('folders'), states = get('statuses');
    const folderOptions = [{ path: null, label: '전체' }, ...(listing?.folders ?? []).map(({ path, count }) => ({
      path, label: `${folderName(path)} (${number.format(count)})`,
    }))];
    folders.replaceChildren(...folderOptions.map(({ path, label }) => {
      const chip = button(label);
      chip.setAttribute('aria-pressed', String(path === filters.folder));
      chip.onclick = () => {
        filters.folder = path;
        useFilter(folders, chip);
      };
      return chip;
    }));
    states.replaceChildren(...statuses.map(([value, label]) => {
      const chip = button(label);
      chip.setAttribute('aria-pressed', String(value === filters.status));
      chip.onclick = () => {
        filters.status = value;
        useFilter(states, chip);
      };
      return chip;
    }));
  }

  function useFilter(group: HTMLElement, current: HTMLButtonElement) {
    for (const chip of group.children) chip.setAttribute('aria-pressed', String(chip === current));
    remember();
    renderRows(true);
  }

  function updateControls() {
    const count = selected.size;
    selectedCount.textContent = count ? `${number.format(count)}곡 선택` : '';
    batch.disabled = !count || batchRunning;
    check.disabled = loading || checking || !tracks.length;
    player.update();
  }

  function updateRow(track: LibraryTrack) {
    const view = rowViews.get(track.key);
    if (!view) return;
    const state = active.get(track.key), sent = history(track);
    const busy = state?.kind === 'pending';
    view.element.classList.toggle('current-track', player.isCurrent(track));
    view.choose.checked = selected.has(track.key);
    view.choose.disabled = view.send.disabled = busy;
    player.updatePlayButton(view.play, track);
    view.status.className = 'state-badge';
    if (state?.kind === 'error') view.status.classList.add('library-failed');
    else if (busy && state.label !== '대기 중') view.status.classList.add('library-working');
    else if (!busy && sent) view.status.classList.add('live');
    view.status.textContent = state?.kind === 'error' ? '실패' : busy ? state.label : sent ? '보냄' : '';
    view.status.hidden = !view.status.textContent;
    notice(view.detail, state?.kind === 'error' ? state.message : '');
    view.link.hidden = !sent?.id;
    if (sent?.id) view.link.href = `${sent.nas}/note?song=${encodeURIComponent(sent.id)}`;
  }

  function makeRow(track: LibraryTrack) {
    const element = document.createElement('li');
    element.className = 'music-library-row';
    const choose = document.createElement('input');
    choose.type = 'checkbox';
    choose.setAttribute('aria-label', track.title + ' 선택');
    choose.onchange = () => {
      if (choose.checked) selected.add(track.key);
      else selected.delete(track.key);
      updateControls();
    };
    const play = button('', 'music-library-play');
    play.onclick = () => player.toggleTrack(track);
    const name = document.createElement('div'), title = document.createElement('strong'), folder = document.createElement('small');
    name.className = 'music-library-track';
    title.textContent = track.title;
    folder.textContent = folderName(track.folder);
    name.append(title, folder);
    const state = document.createElement('div'), status = document.createElement('span');
    const link = document.createElement('a'), detail = document.createElement('small');
    state.className = 'music-library-row-state';
    detail.className = 'music-library-row-error';
    link.textContent = '/note에서 열기';
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.setAttribute('aria-label', track.title + ' /note에서 열기');
    state.append(status, link, detail);
    const send = button('보내기', 'music-library-send');
    send.setAttribute('aria-label', track.title + ' 보내기');
    send.onclick = () => { void sendTrack(track); };
    element.append(choose, play, name, state, send);
    const view = { element, choose, play, send, status, detail, link };
    rowViews.set(track.key, view);
    return view;
  }

  function renderRows(resetScroll = false) {
    const query = searchText(filters.query.trim());
    const next = tracks.filter((track) =>
      (filters.folder === null || track.folder === filters.folder) && searchText(track.title).includes(query) &&
      (filters.status === 'all' || (filters.status === 'sent') === Boolean(history(track))));
    const keys = new Set(next.map((track) => track.key));
    for (const [key, view] of rowViews) {
      if (!keys.has(key)) {
        view.element.remove();
        rowViews.delete(key);
      }
    }
    for (const [index, track] of next.entries()) {
      const view = rowViews.get(track.key) ?? makeRow(track);
      const position = list.children[index] ?? null;
      if (position !== view.element) list.insertBefore(view.element, position);
      updateRow(track);
    }
    filtered = next;
    if (resetScroll) list.scrollTop = 0;
    notice(empty, !listing || filtered.length ? '' : tracks.length
      ? '조건에 맞는 곡이 없어요.' : '이 폴더에서 음원을 찾지 못했어요.');
    updateControls();
  }

  function updateTrack(track: LibraryTrack, state: LibraryQueueUpdate) {
    if (state.kind === 'complete') {
      active.delete(track.key);
      completed.set(track.key, state.result);
      void request('/library/history', 'POST', JSON.stringify({
        root: track.root, path: track.path, size: track.size, mtime: track.mtime, ...state.result,
      })).catch((error: unknown) => notice(message, errorText(error, '곡의 전송 기록을 저장하지 못했어요.')));
      if (filters.status !== 'all') renderRows();
    } else active.set(track.key, state);
    updateRow(track);
    updateControls();
  }

  async function sendTrack(track: LibraryTrack, reserved = false) {
    if (!reserved && isBusy(track)) return;
    try {
      selected.delete(track.key);
      if (!track.size) throw Error('빈 파일이에요. 소리가 담긴 음원을 선택하세요.');
      if (track.size > 60_000_000) throw Error('파일이 너무 커요. 60 MB 이하의 음원을 선택하세요.');
      updateTrack(track, { kind: 'pending', label: '음원 가져오는 중' });
      const response = await fetch(audioUrl(track), { credentials: 'omit', signal: AbortSignal.timeout(90_000) });
      if (!response.ok) {
        const data = await response.json().catch(() => undefined);
        throw Error(data?.error ?? '곡을 읽지 못했어요. 음악 폴더 연결을 확인해 주세요.');
      }
      const blob = await response.blob();
      if (blob.size !== track.size) throw Error('음원 파일이 바뀌었어요. 목록을 다시 불러와 주세요.');
      enqueue(new File([blob], track.path.split('/').at(-1)!, { type: blob.type }), (state) => updateTrack(track, state));
    } catch (error) {
      updateTrack(track, { kind: 'error', message: errorText(error, '곡을 읽지 못했어요. 음악 폴더 연결을 확인해 주세요.') });
    }
  }

  function applyListing(data: Listing) {
    const rootChanged = listing?.root !== data.root;
    if (rootChanged) {
      selected.clear();
      player.stop();
      if (!checking) notice(checkStatus, '');
    }
    const oldCurrent = tracks.find(player.isCurrent);
    listing = data;
    tracks = data.files.map((file) => ({
      ...file, root: data.root, key: JSON.stringify([data.root, file.path, file.size, file.mtime]),
    }));
    const keys = new Set(tracks.map((track) => track.key));
    for (const key of selected) if (!keys.has(key)) selected.delete(key);
    if (oldCurrent && !keys.has(oldCurrent.key)) player.stop();
    if (filters.folder !== null && !data.folders.some((folder) => folder.path === filters.folder)) {
      filters.folder = null;
      remember();
    }
    rootLabel.textContent = data.root;
    if (rootChanged || !settings.open) pathInput.value = data.root;
    total.textContent = `${number.format(tracks.length)}곡 · 폴더 ${number.format(data.folders.length)}개`;
    get('filters').hidden = false;
    reload.hidden = true;
    filterChips();
    renderRows();
  }

  async function load(root?: string) {
    if (loading) return;
    loading = true;
    const save = form.querySelector('button')!;
    save.disabled = reload.disabled = true;
    updateControls();
    notice(message, '음악 폴더를 불러오는 중이에요.');
    try {
      const data = root === undefined ? await request<Listing>('/library')
        : await request<Listing>('/library', 'PUT', JSON.stringify({ root }));
      applyListing(data);
      if (root !== undefined) settings.open = false;
      notice(message, '');
    } catch (error) {
      if (!listing && error instanceof Error && 'root' in error && typeof error.root === 'string') {
        rootLabel.textContent = pathInput.value = error.root;
      }
      notice(message, errorText(error, '음악 폴더를 불러오지 못했어요. 연결을 확인하고 다시 시도해 주세요.'));
      reload.hidden = false;
    } finally {
      loading = false;
      save.disabled = reload.disabled = false;
      updateControls();
    }
  }

  async function followCheck(start = false) {
    if (checking) return;
    checking = true;
    updateControls();
    if (start) notice(checkStatus, 'NAS에서 중복 곡을 확인하는 중이에요.');
    try {
      let job = await request<CheckProgress>('/library/check', start ? 'POST' : 'GET');
      while (job.state === 'running') {
        const progress = job.total ? ` ${number.format(job.processed)} / ${number.format(job.total)}곡` : '';
        notice(checkStatus, job.root === listing?.root ? `NAS에서 중복 곡을 확인하는 중이에요.${progress}`
          : '다른 음악 폴더에서 중복을 확인하는 중이에요.');
        await new Promise((resolve) => setTimeout(resolve, 1000));
        job = await request<CheckProgress>('/library/check');
      }
      if (job.state === 'idle' || job.root !== listing?.root) notice(checkStatus, '');
      else if (job.state === 'done') {
        const failed = job.failed ? ` · 읽지 못한 곡 ${number.format(job.failed)}곡` : '';
        notice(checkStatus, `중복 확인 완료 · NAS에 있는 곡 ${number.format(job.found)}곡${failed}`);
        await load();
      } else if (job.state === 'error') {
        notice(checkStatus, job.error ?? 'NAS 중복 확인을 완료하지 못했어요. 다시 시도해 주세요.');
      }
    } catch (error) {
      if (start) notice(checkStatus, errorText(error, 'NAS 중복 확인을 완료하지 못했어요. 다시 시도해 주세요.'));
    } finally {
      checking = false;
      updateControls();
    }
  }

  form.onsubmit = (event) => {
    event.preventDefault();
    void load(pathInput.value);
  };
  reload.onclick = () => { void load(); };
  check.onclick = () => { void followCheck(true); };
  batch.onclick = async () => {
    const chosen = tracks.filter((track) => selected.has(track.key) && !isBusy(track));
    batchRunning = true;
    for (const track of chosen) {
      selected.delete(track.key);
      updateTrack(track, { kind: 'pending', label: '대기 중' });
    }
    for (const track of chosen) await sendTrack(track, true);
    batchRunning = false;
    updateControls();
  };
  search.oninput = () => {
    filters.query = search.value;
    remember();
    renderRows(true);
  };
  void load().then(() => followCheck());
}
