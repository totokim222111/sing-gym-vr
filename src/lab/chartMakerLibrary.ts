import { zip, type AsyncZippable } from 'fflate';
import { loadLibrary, libraryEvent, type SongEntry } from '../songs/library';
import { localUsage, saveLocal, deleteLocal } from '../songs/local';
import { packageFiles, type SongPackage } from '../songs/format';
import { stamp } from './chartMakerTimeline';
import { analysisLabel, type AnalysisMode } from './chartMakerStems';
import type { OpenSong, StudioAnalysis } from './chartMakerNas';

type StudioSong = SongEntry & { analysis?: string; analysisSource?: AnalysisMode; offset?: number; audio?: string };

export async function ask(title: string, message: string, action: string, cancel = '취소') {
  const dialog = document.querySelector<HTMLDialogElement>('#confirm')!;
  dialog.querySelector('h2')!.textContent = title;
  dialog.querySelector('p')!.textContent = message;
  const yes = dialog.querySelector<HTMLButtonElement>('#confirm-yes')!;
  dialog.querySelector<HTMLButtonElement>('#confirm-no')!.textContent = cancel;
  yes.textContent = action;
  yes.className = ['삭제', '지우기'].includes(action) ? 'danger' : 'primary';
  dialog.setAttribute('aria-labelledby', 'confirm-title');
  dialog.setAttribute('aria-describedby', 'confirm-message');
  dialog.returnValue = '';
  return new Promise<boolean>((resolve) => {
    dialog.addEventListener('close', () => resolve(dialog.returnValue === 'yes'), { once: true });
    dialog.showModal();
  });
}
function notice(id: string, text: string, error = false) {
  const el = document.getElementById(id)!;
  el.textContent = text;
  el.classList.toggle('error', error);
}
export async function download(pkg: SongPackage) {
  const parts: AsyncZippable = {};
  for (const [name, blob] of Object.entries(packageFiles(pkg)))
    parts[pkg.id + '/' + name] = [
      new Uint8Array(await blob.arrayBuffer()),
      { level: name === pkg.meta.audio ? 0 : 4 },
    ];
  const data = await new Promise<Uint8Array>((res, rej) => zip(parts, (e, b) => (e ? rej(e) : res(b))));
  const url = URL.createObjectURL(new Blob([new Uint8Array(data)], { type: 'application/zip' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = pkg.id + '.zip';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
async function writeDisk(pkg: SongPackage, replace: boolean) {
  const form = new FormData();
  form.set('id', pkg.id);
  if (replace) form.set('replace', 'yes');
  for (const [name, blob] of Object.entries(packageFiles(pkg))) form.set(name, blob, name);
  const res = await fetch('./__songs/save', {
    method: 'POST',
    headers: { 'X-Song-Maker': '1' },
    body: form,
  });
  if (!res.ok)
    throw Error('게임 폴더에 저장하지 못했어요. 곡 이름과 남은 저장 공간을 확인한 뒤 다시 시도하세요.');
  const result = await res.json();
  return !result.exists;
}
export function mountLibrary(
  getPackage: () => SongPackage,
  remake: (file: File, song: OpenSong) => Promise<void>,
  showSaving: (saving: boolean) => void,
) {
  const btn = (id: string) => document.getElementById(id) as HTMLButtonElement;
  const disk = import.meta.env.DEV && ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  let headset = /OculusBrowser|Quest/i.test(navigator.userAgent);
  let device = false,
    ready = false,
    saving = false,
    listing = 0;
  function buttons() {
    const primary = headset && device ? 'device' : disk ? 'disk' : 'zip';
    for (const id of ['disk', 'zip', 'device']) {
      btn(id).classList.toggle('primary', primary === id);
      btn(id).disabled = !ready || saving || (id === 'disk' && !disk) || (id === 'device' && !device);
    }
    document.getElementById('disk-hint')!.textContent = disk
      ? '이 PC에서 게임을 실행 중일 때'
      : '이 PC에서 게임을 직접 실행하면 사용할 수 있어요.';
    document.getElementById('device-hint')!.textContent = device
      ? '퀘스트에서 만들어 바로 칠 때'
      : '이 브라우저에서는 기기 저장을 사용할 수 없어요.';
  }
  function renderRows(songs: StudioSong[]) {
    const list = document.getElementById('library-list')!;
    list.replaceChildren();
    for (const s of songs) {
      const li = document.createElement('li'),
        name = document.createElement('b'),
        badge = document.createElement('span'),
        info = document.createElement('small'),
        identity = document.createElement('div'),
        actions = document.createElement('div');
      name.textContent = s.title;
      badge.className = 'badge' + (s.source === 'local' ? ' local' : '');
      badge.textContent = s.source === 'local' ? '이 기기' : '게임 폴더';
      const meta = Math.round(s.bpm) + ' BPM · ' + stamp(s.duration);
      info.textContent = meta;
      identity.className = 'song-name';
      identity.append(name, info);
      actions.className = 'song-actions';
      li.append(badge, identity, actions);
      const saved = s.source === 'bundled' && s.analysis
        ? fetch(s.analysis).then(async (response) => {
            if (response.status === 404) return undefined;
            if (!response.ok) throw Error();
            return await response.json() as StudioAnalysis;
          })
        : Promise.resolve(undefined);
      void saved.then((analysis) => {
        if (!li.isConnected) return;
        const mode = analysis?.source === 'stems' || s.analysisSource === 'stems' ? 'stems' : 'mix';
        info.textContent = meta + ' · ' + analysisLabel(mode);
        if (mode === 'stems') return;
        const button = document.createElement('button');
        button.textContent = '악기별로 다시 만들기';
        button.className = 'quiet remake-song';
        button.onclick = async () => {
          button.disabled = true;
          try {
            const [response, chart] = await Promise.all([
              fetch(s.audioUrl),
              s.offset === undefined && s.difficulties.length
                ? fetch(s.chartUrl[s.difficulties[0]]!).then((response) => response.json()) : undefined,
            ]);
            if (!response.ok) throw Error();
            const blob = await response.blob();
            const audio = s.source === 'bundled' ? decodeURIComponent(new URL(s.audioUrl).pathname.split('/').pop()!)
              : s.audio ?? 'audio.mp3';
            await remake(new File([blob], audio, { type: blob.type }), {
              id: s.source === 'local' ? s.id.slice(6) : s.id,
              revision: 0,
              published: false,
              levels: s.difficulties,
              remake: true,
              stored: { meta: { title: s.title, artist: s.artist, bpm: s.bpm, duration: s.duration,
                offset: s.offset ?? chart?.offset ?? 0, audio, environment: s.environment }, analysis, charts: {} },
            });
          } catch {
            notice('library-status', '저장한 곡을 읽지 못했어요. 다시 시도해 주세요.', true);
          } finally {
            button.disabled = false;
          }
        };
        actions.prepend(button);
      }).catch(() => notice('library-status', '일부 곡의 분석 방식을 읽지 못했어요.', true));
      if (s.source === 'local') {
        const remove = document.createElement('button');
        remove.textContent = '삭제';
        remove.className = 'danger';
        remove.setAttribute('aria-label', s.title + ' 기기에서 삭제');
        remove.onclick = async () => {
          if (
            await ask(
              '기기에서 삭제할까요?',
              '이 기기에 저장한 「' + s.title + '」의 음원과 채보를 삭제해요.',
              '삭제',
            )
          ) {
            try {
              await deleteLocal(s.id.slice(6));
            } catch {
              notice('library-status', '곡을 삭제하지 못했어요. 잠시 후 다시 시도하세요.', true);
            }
          }
        };
        actions.append(remove);
      }
      list.append(li);
    }
  }
  async function refresh() {
    const seq = ++listing;
    try {
      const [songs, stored, estimate] = await Promise.all([
        loadLibrary(),
        localUsage().catch(() => null),
        navigator.storage?.estimate().catch(() => undefined),
      ]);
      if (seq !== listing) return;
      device = !!stored && typeof indexedDB !== 'undefined' && typeof crypto.randomUUID === 'function';
      buttons();
      const used = (stored ?? []).reduce((a, s) => a + s.size, 0) / 1e6;
      document.getElementById('usage')!.textContent = device
        ? '기기 곡 ' +
          used.toFixed(1) +
          ' MB' +
          (estimate?.quota
            ? ' · 남은 공간 ' +
              (Math.max(0, estimate.quota - (estimate.usage ?? 0)) / 1e9).toFixed(1) +
              ' GB'
            : '')
        : '';
      renderRows(songs);
      notice('library-status', songs.length ? '' : '아직 등록된 곡이 없어요. 첫 음원을 선택해 보세요.');
    } catch {
      if (seq === listing)
        notice('library-status', '곡 목록을 읽지 못했어요. 연결을 확인한 뒤 다시 열어 주세요.', true);
    }
  }
  async function save(id: string) {
    if (!ready || saving) return;
    saving = true;
    buttons();
    try {
      const pkg = getPackage(),
        title = '「' + pkg.meta.title + '」';
      showSaving(true);
      notice('status', id === 'zip' ? '압축 파일을 만드는 중…' : '곡을 확인하는 중…');
      if (id === 'zip') {
        await download(pkg);
        notice('status', title + ' 압축 파일을 받았어요. 곡 폴더에 풀어 넣으세요.');
        return;
      }
      const source = id === 'disk' ? 'bundled' : 'local',
        place = id === 'disk' ? '게임 폴더' : '이 기기';
      const all = (await loadLibrary()).filter((s) => s.source === source);
      const getId = (s: SongEntry) => (source === 'local' ? s.id.slice(6) : s.id);
      const target =
        all.find((s) => getId(s) === pkg.id) ??
        all.find(
          (s) =>
            s.title.trim().normalize('NFKC').toLowerCase() ===
            pkg.meta.title.trim().normalize('NFKC').toLowerCase(),
        );
      let replace = false;
      const confirmReplace = () =>
        ask(
          '같은 이름의 곡이 있어요',
          place + '에 저장한 「' + (target?.title ?? pkg.meta.title) + '」의 음원과 채보를 교체할까요?',
          '덮어쓰기',
        );
      if (target) {
        replace = await confirmReplace();
        if (!replace) {
          notice('status', '덮어쓰기를 취소했어요.');
          return;
        }
        pkg.id = getId(target);
        if(pkg.sword)pkg.sword={charts:Object.fromEntries(Object.entries(pkg.sword.charts)
          .map(([d,c])=>[d,{...c,songId:pkg.id}]))};
        pkg.charts = Object.fromEntries(
          Object.entries(pkg.charts).map(([d, c]) => [d, { ...c, songId: pkg.id }]),
        );
      }
      async function write(overwrite: boolean) {
        if (id === 'disk') return writeDisk(pkg, overwrite);
        try {
          const analysis = pkg.analysis as StudioAnalysis | undefined;
          const meta = { ...pkg.meta, analysisSource: analysis?.source === 'stems' ? 'stems' : 'mix' };
          await saveLocal({ ...pkg, meta }, overwrite);
          return true;
        } catch (e) {
          if (e instanceof DOMException && e.name === 'ConstraintError') return false;
          throw e;
        }
      }
      if (!(await write(replace))) {
        if (!(await confirmReplace())) {
          notice('status', '덮어쓰기를 취소했어요.');
          return;
        }
        if (!(await write(true))) throw Error('저장 실패');
      }
      await refresh();
      notice(
        'status',
        title +
          (id === 'disk'
            ? ' 곡을 게임에 추가했어요.'
            : ' 곡을 이 기기에 저장했어요. 게임에서 선택해 플레이하세요.'),
      );
      if (id === 'device') {
        const link = document.createElement('a');
        link.href = './';
        link.textContent = '게임 열기 ↗';
        link.className = 'game-link';
        document.getElementById('status')!.append(' ', link);
      }
    } catch (e) {
      notice(
        'status',
        e instanceof DOMException && e.name === 'QuotaExceededError'
          ? '기기 저장 공간이 부족해요. 라이브러리에서 쓰지 않는 곡을 삭제한 뒤 다시 시도하세요.'
          : '곡을 저장하지 못했어요. 연결과 저장 공간을 확인한 뒤 다시 시도하세요.',
        true,
      );
    } finally {
      showSaving(false);
      saving = false;
      buttons();
    }
  }
  for (const id of ['disk', 'zip', 'device']) btn(id).onclick = () => void save(id);
  buttons();
  const touchHeadset =
    navigator.maxTouchPoints > 0 &&
    (matchMedia('(pointer: coarse)').matches || /Android|Mobile|Headset/i.test(navigator.userAgent));
  if (!headset && touchHeadset && navigator.xr) {
    void navigator.xr
      .isSessionSupported('immersive-vr')
      .then((supported) => {
        headset = supported;
        buttons();
      })
      .catch(() => {});
  }
  window.addEventListener(libraryEvent, refresh);
  void refresh();
  return {
    setReady(value: boolean) {
      ready = value;
      buttons();
    },
    clear() {
      notice('status', '');
    },
  };
}
