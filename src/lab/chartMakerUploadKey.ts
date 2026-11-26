import { ask } from './chartMakerLibrary';
import type { api } from './chartMakerNas';

interface KeyInfo { exists: boolean; createdAt: string | null; lastUsedAt: string | null }
const date = new Intl.DateTimeFormat('ko-KR', { month: 'long', day: 'numeric' });
const relative = new Intl.RelativeTimeFormat('ko-KR', { numeric: 'always' });
function lastUsed(value: string | null) {
  if (!value) return '아직 없음';
  const minutes = Math.max(0, Math.floor((Date.now() - Date.parse(value)) / 60000));
  if (!minutes) return '방금';
  if (minutes < 60) return relative.format(-minutes, 'minute');
  if (minutes < 1440) return relative.format(-Math.floor(minutes / 60), 'hour');
  return date.format(new Date(value));
}

export function mountUploadKey(request: typeof api) {
  const el = <T extends HTMLElement = HTMLElement>(name: string) => document.getElementById('upload-key' + name) as T;
  const button = (name: string) => el<HTMLButtonElement>(name);
  const panel = el(''), chip = button('-chip'), once = el('-once'), value = el('-value');
  const manage = el('-manage');
  const create = button('-create'), replace = button('-replace'), disable = button('-disable');
  const copy = button('-copy'), retry = button('-retry'), message = el('-message');
  let info: KeyInfo | undefined;
  let busy = false;
  let panelVersion = 0;

  function clearKey() {
    value.textContent = '';
    once.hidden = true;
    message.textContent = '';
  }
  function render() {
    const exists = info?.exists;
    chip.textContent = 'PC에서 보내기 · ' + (exists === undefined ? (busy ? '확인 중' : '확인 필요') : exists ? '키 있음' : '키 없음');
    chip.dataset.state = exists ? 'ready' : 'warning';
    el('-state').textContent = exists && info?.createdAt
      ? `키 있음 · 만든 날 ${date.format(new Date(info.createdAt))} · 마지막 사용 ${lastUsed(info.lastUsedAt)}`
      : exists === false ? '키 없음' : '';
    create.hidden = exists !== false;
    manage.hidden = !exists || !once.hidden;
    retry.hidden = !!info || busy;
    for (const control of [create, replace, disable, copy, retry]) control.disabled = busy;
  }
  async function update(method = 'GET') {
    if (busy) return;
    busy = true;
    message.textContent = '';
    const version = panelVersion;
    render();
    try {
      const { key, ...next } = await (await request('upload-key', method)).json() as KeyInfo & { key?: string };
      info = next;
      if (key && !panel.hidden && version === panelVersion) {
        value.textContent = key;
        once.hidden = false;
      }
    } catch {
      message.textContent = '키 상태를 확인하지 못했어요. 연결을 확인하고 다시 시도해 주세요.';
    } finally {
      busy = false;
      render();
    }
  }
  function show(open: boolean) {
    if (panel.hidden === !open) return;
    panel.hidden = !open;
    chip.setAttribute('aria-expanded', String(open));
    panelVersion++;
    if (open) {
      void update();
      return;
    }
    clearKey();
    if (location.hash === '#upload-key') history.replaceState(null, '', location.pathname + location.search);
    render();
  }
  chip.hidden = false;
  chip.onclick = () => show(!!panel.hidden);
  button('-close').onclick = () => { show(false); chip.focus(); };
  create.onclick = () => void update('POST');
  replace.onclick = async () => {
    if (await ask('새 키로 바꿀까요?', '지금 키는 바로 못 쓰게 돼요.', '새 키로 바꾸기')) await update('POST');
  };
  disable.onclick = async () => {
    if (await ask('키를 끌까요?', '지금 키는 바로 못 쓰게 돼요.', '키 끄기')) await update('DELETE');
  };
  retry.onclick = () => void update();
  copy.onclick = async () => {
    try {
      await navigator.clipboard.writeText(value.textContent!);
      if (!once.hidden) message.textContent = '키를 복사했어요.';
    } catch {
      if (!once.hidden) message.textContent = '키를 복사하지 못했어요. 키를 선택해 직접 복사해 주세요.';
    }
  };
  window.addEventListener('hashchange', () => { if (location.hash === '#upload-key') show(true); });
  window.addEventListener('pagehide', () => {
    panelVersion++;
    clearKey();
    render();
  });
  if (location.hash === '#upload-key') show(true);
  else void update();
}
