import {
  applyArrangement, buildArrangementRequest, clockTime, difficultyNames, stemNames, wishTime,
  type ArrangementInput, type ArrangementResult, type WishInterpretation,
} from '../chartgen/ai';
import { levels, type Directive, type GeneratedCharts } from '../chartgen/generate';
import type { Analysis } from '../chartgen/analysis';
import type { Difficulty } from '../songs/library';
import { ask } from './chartMakerLibrary';
import { api, NoteRequestError } from './chartMakerNas';
import { stamp } from './chartMakerTimeline';
import { mountAiPreferences } from './chartMakerAiPreferences';

interface Model {
  id: string;
  name: string;
  efforts: string[];
  defaultEffort: string;
}
interface Settings {
  effectiveModel: string | null;
  effectiveEffort: string | null;
}
type Operation = 'update' | 'refresh' | 'logout' | 'unblock';
interface Status {
  install: {
    state: 'missing' | 'installing' | 'ready' | 'error';
    version: string | null;
    reviewed: boolean;
    latestVersion: string | null;
    latestReviewed: boolean | null;
    managed: boolean;
  };
  auth: { loggedIn: boolean; mode: string | null };
  models: { list: Model[]; refreshedAt: string | null };
  execution: { state: 'ready' | 'blocked' | 'unavailable' | 'checking'; isolation?: 'sandbox' | 'no-exec'; message?: string };
  operation: Operation | 'startup' | null;
  lastError: string | null;
  logTail: string[];
}
interface Login {
  state: 'idle' | 'starting' | 'pending' | 'canceling' | 'succeeded' | 'canceled' | 'expired' | 'error';
  verificationUrl?: string;
  userCode?: string;
  expiresAt?: string;
  message?: string;
}
interface Job {
  id: string;
  state: 'queued' | 'running' | 'succeeded' | 'failed' | 'canceled' | 'timed_out';
  text: string | null;
  error: string | null;
}
interface JobProgress {
  elapsed: number;
  state: 'sending' | 'queued' | 'running' | 'canceling' | 'reconnecting';
  message?: string;
}
interface ActiveJob {
  id?: string;
  canceled: boolean;
  cancelError?: string;
  leave?: boolean;
}
const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const btn = (id: string) => el<HTMLButtonElement>(id);
const time = () => Date.now();
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const loginActive = (state?: Login['state']) => state === 'starting' || state === 'pending' || state === 'canceling';
const operationText = {
  startup: 'Codex CLI 상태를 확인하는 중…', update: 'Codex CLI 업데이트 중…',
  refresh: '모델 목록 새로고침 중…', logout: 'Codex에서 로그아웃하는 중…',
  unblock: '서버 실행 환경을 다시 확인하는 중…',
};
const toolBlock = '허용되지 않은 도구 출력이 감지되어 AI 채보를 중단했어요.';
const authNames: Record<string, string> = { chatgpt: 'ChatGPT', 'api-key': 'API 키' };
const reviewLabel = (reviewed: boolean | null) => reviewed ? '검증됨' : '검증 전';
const request = async <T>(path: string, method = 'GET', body?: unknown) =>
  await (await api('ai/' + path, method, body)).json() as T;

export function aiError(error: unknown, fallback: string) {
  return error instanceof NoteRequestError ? error.message : fallback;
}

export function hasStemAnalysis(analysis?: Analysis) {
  return analysis?.source === 'stems' && !!analysis.stems;
}

export function renderAiJob(prefix: 'ai-whole' | 'ai-range', progress: JobProgress) {
  el(prefix + '-job').hidden = false;
  el(prefix + '-time').textContent = (prefix === 'ai-whole' ? '경과 ' : '') + stamp(progress.elapsed);
  const text = progress.message ?? ({
    sending: 'AI 채보를 요청하는 중…',
    queued: 'AI 채보 대기 중…',
    running: prefix === 'ai-whole' ? '' : '선택한 구간의 AI 채보를 만드는 중…',
    canceling: 'AI 채보를 취소하는 중…',
    reconnecting: '서버에 다시 연결하는 중…',
  })[progress.state];
  const status = el(prefix + '-job-status');
  status.hidden = !text;
  if (status.textContent !== text) status.textContent = text;
  btn(prefix + '-cancel').disabled = progress.state === 'canceling';
}

export function renderWish(node: HTMLElement, wish: WishInterpretation | undefined, seek: (time: number) => void,
  ruleLimits: readonly string[] = []) {
  node.replaceChildren();
  node.hidden = !wish?.understood && !wish?.applied.length && !wish?.skipped.length && !ruleLimits.length;
  const line = (label: string, text?: string) => {
    const p = document.createElement('p'), heading = document.createElement('strong');
    heading.textContent = label;
    p.append(heading);
    if (text) p.append(' ' + text);
    return p;
  };
  if (wish?.understood) node.append(line('요청 해석', wish.understood));
  if (wish?.applied.length) {
    const items = document.createElement('ul');
    for (const { at, how } of wish.applied) {
      const li = document.createElement('li');
      const t = wishTime(at);
      if (t === undefined) li.append(at + ' ');
      else {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'quiet';
        b.textContent = clockTime(t);
        b.onclick = () => seek(t);
        li.append(b, ' ');
      }
      li.append(how);
      items.append(li);
    }
    node.append(line('적용'), items);
  }
  const block = (label: string, sentences: readonly string[]) => {
    if (!sentences.length) return;
    const section = document.createElement('div');
    const items = document.createElement('ul');
    for (const sentence of sentences) {
      const li = document.createElement('li');
      li.textContent = sentence;
      items.append(li);
    }
    section.append(line(label), items);
    node.append(section);
  };
  block('반영 못 한 요청', wish?.skipped.map(({ what, why }) => `${what} (${why})`) ?? []);
  block('규칙상 줄인 것 (정상)', ruleLimits);
}

export class ArrangementError extends Error {
  constructor(message: string, readonly wish?: WishInterpretation) { super(message); }
}

const styleNames = { auto: '자동 구성', stream: '연타', accent: '강세 위주', 'squat-run': '스쿼트 중 연타',
  'weave-rest': '위빙으로 쉬기', rest: '휴식' };
const bodyNames = { squat: '스쿼트', weave: '위빙', step: '스텝', guard: '가드' };
const moveNames = { straight: '스트레이트', hook: '훅', upper: '올려치기', down: '내려치기' };
export function directiveLabel(d: Directive) {
  const weighted = (weights: Record<string, number> | undefined, labels: Record<string, string>) =>
    Object.entries(weights ?? {}).filter(([, n]) => n > 0).sort(([, a], [, b]) => b - a).map(([k]) => labels[k]).join('·');
  const kinds = weighted(d.body?.kinds, bodyNames);
  const body = d.body?.perMinute === undefined ? kinds :
    `몸 동작 분당 ${d.body.perMinute}회` + (kinds ? `(${kinds})` : '');
  const difficulties = d.difficulties;
  return [
    d.range === 'all' ? '곡 전체(기본)' : clockTime(d.range[0]) + '–' + clockTime(d.range[1]),
    difficulties && !levels.every((level) => difficulties.includes(level)) ?
      difficulties.map((key) => difficultyNames[key]).join('·') : '',
    d.lead && (d.lead === 'auto' ? '자동 리드' : stemNames[d.lead] + ' 따라'),
    d.support && (d.support === 'auto' ? '자동 보조' : d.support === 'none' ? '다른 악기는 안 따름' : stemNames[d.support] + ' 보조'),
    d.style && styleNames[d.style],
    typeof d.density === 'number' ? `초당 ${d.density}타` : d.density ? `노트 ${d.density.multiplier}배` : '',
    weighted(d.moves, moveNames), body,
    d.runs && { all: '연타 유지', thin: '연타 줄이기', ends: '연타 처음·끝' }[d.runs],
    d.gridFill === undefined ? '' : d.gridFill ? '빈 박자도 채움' : '악기 소리에만 맞춤',
  ].filter(Boolean).join(' · ');
}

export async function arrange(
  ai: ReturnType<typeof mountAi>,
  input: ArrangementInput,
  levels: Difficulty[],
  progress: (state: JobProgress) => void,
  validating?: () => Promise<void>,
  current?: GeneratedCharts,
): Promise<ArrangementResult> {
  input = { ...input, difficulties: levels };
  let prompt: string;
  try {
    const { instructions, payload } = buildArrangementRequest(input);
    prompt = instructions + '\n\n' + payload;
  } catch {
    throw new ArrangementError('악기별 분석에서 AI 채보에 필요한 자료를 만들지 못했어요.');
  }
  const job = await ai.job(prompt, progress);
  await validating?.();
  return applyArrangement(input, job.text, current);
}

export function mountAi() {
  const chip = btn('ai-chip'), panel = el('ai-settings');
  const preferences = mountAiPreferences();
  let status: Status | undefined, settings: Settings | undefined, login: Login | undefined;
  let lastReadFailed = false, reading: Promise<void> | undefined, writing = false;
  let readingDevice = false;
  let timer: number | undefined;
  let active: ActiveJob | undefined;
  const ready = () => !lastReadFailed && status?.install.state === 'ready' && status.auth.loggedIn &&
    status.execution.state === 'ready' && !!settings?.effectiveModel && !!settings.effectiveEffort &&
    !status.operation && !loginActive(login?.state);
  const busy = () => !!active;
  const changed = new EventTarget();
  const model = () => status?.models.list.find((m) => m.id === settings?.effectiveModel);
  const wholeSongEstimate = () => settings?.effectiveModel === 'gpt-6.2-sol' && settings.effectiveEffort === 'low'
    ? '보통 20초 안팎 걸려요' : '';
  function message(text: string, error = false) {
    const node = el('ai-settings-status');
    node.textContent = text;
    node.classList.toggle('error', error);
  }
  function choices(id: string, values: { id: string; title?: string }[], selected: string | null | undefined,
    disabled: boolean, pick: (value: string) => void) {
    const group = el(id);
    const existing = Array.from(group.querySelectorAll('button'));
    if (existing.length !== values.length ||
      existing.some((b, index) => b.value !== values[index].id || b.title !== (values[index].title ?? ''))) {
      group.replaceChildren(...values.map((value) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.value = value.id;
        b.textContent = value.id;
        if (value.title) b.title = value.title;
        b.onclick = () => pick(value.id);
        return b;
      }));
    }
    for (const b of group.querySelectorAll('button')) {
      b.disabled = disabled;
      b.setAttribute('aria-pressed', String(b.value === selected));
    }
  }
  function render() {
    const installing = status?.install.state === 'installing' || status?.operation === 'update';
    const blocked = status?.execution.state === 'blocked';
    const loggedIn = status?.auth.loggedIn;
    const device = loginActive(login?.state);
    const usable = ready();
    const label = lastReadFailed ? '오류' : !status ? '확인 중' : installing ? '설치 중' :
      status.install.state !== 'ready' ? '오류' : !loggedIn ? '로그인 필요' :
      blocked ? '잠김' :
      usable ? `준비됨 · ${settings?.effectiveModel} / ${settings?.effectiveEffort}` :
      status.operation || status.execution.state === 'checking' ? '확인 중' : '오류';
    chip.textContent = 'AI 채보 · ' + label;
    chip.dataset.state = usable ? 'ready' : lastReadFailed || blocked ? 'warning' : '';
    const disabled = writing || !status || lastReadFailed || !!status.operation || !!active || device || installing;
    btn('ai-update').disabled = disabled || !status?.install.managed;
    btn('ai-update').hidden = !status?.install.managed;
    btn('ai-refresh').disabled = disabled || status?.install.state !== 'ready';
    btn('ai-login').disabled = disabled || status?.install.state !== 'ready';
    btn('ai-logout').disabled = disabled;
    btn('ai-login').hidden = !!loggedIn || device;
    btn('ai-logout').hidden = !loggedIn || device;
    btn('ai-status-retry').hidden = !lastReadFailed;
    const install = status?.install;
    const version = [
      install?.version && `${install.version} (${reviewLabel(install.reviewed)})`,
      install?.latestVersion && install.latestVersion !== install.version &&
        `최신 ${install.latestVersion} (${reviewLabel(install.latestReviewed)})`,
    ].filter(Boolean).join(' · ');
    el('ai-external-install').hidden = install?.managed !== false;
    el('ai-install').textContent = installing ? [version, status?.operation === 'update' ? operationText.update : 'Codex CLI 설치 중…'].filter(Boolean).join(' · ')
      : install?.state === 'ready' ? version
      : install?.state === 'error' ? '설치 오류 · 업데이트를 다시 시도해 주세요.'
      : install?.state === 'missing' ? '설치 필요' : '확인 중…';
    const log = status?.logTail ?? [];
    el('ai-log-details').hidden = !log.length;
    if (installing) el<HTMLDetailsElement>('ai-log-details').open = true;
    const tail = el('ai-log');
    const logText = log.join('\n');
    if (tail.textContent !== logText) {
      tail.textContent = logText;
      tail.scrollTop = tail.scrollHeight;
    }
    el('ai-auth').textContent = device ? '로그인 기다리는 중' : status ? loggedIn
      ? (status.auth.mode && authNames[status.auth.mode] ? `로그인됨 (${authNames[status.auth.mode]})` : '로그인됨')
      : '로그인 안 됨' : '확인 중…';
    const execution = status?.execution;
    const noExec = loggedIn && execution?.state === 'ready' && execution.isolation === 'no-exec';
    el('ai-execution').textContent = blocked ? execution?.message ?? '모델 목록을 새로고침해 주세요.' :
      status && !loggedIn ? '로그인하면 실행할 수 있어요' :
      execution?.state === 'ready' ? (noExec ? '실행 준비됨 · 도구 없이 실행' : '실행 준비됨 · 격리 실행') :
      installing || execution?.state === 'checking' || !status ? '실행 환경 확인 중…' : 'CLI 상태를 확인해 주세요.';
    el('ai-execution').classList.toggle('error', blocked);
    btn('ai-unblock').hidden = !blocked || execution?.message !== toolBlock;
    btn('ai-unblock').disabled = disabled;
    const executionHint = noExec ? execution?.message : undefined;
    el('ai-execution-hint').textContent = executionHint ?? '';
    el('ai-execution-hint').hidden = !executionHint;
    const minutes = Math.max(0, Math.floor((time() - Date.parse(status?.models.refreshedAt ?? '')) / 60000));
    el('ai-model-age').textContent = !Number.isFinite(minutes) ? '목록 갱신 기록 없음' :
      minutes === 0 ? '방금 갱신' : minutes < 60 ? `${minutes}분 전 갱신` : `${Math.floor(minutes / 60)}시간 전 갱신`;
    choices('ai-models', (status?.models.list ?? []).map(({ id, name }) => ({ id, title: name })), settings?.effectiveModel, disabled, (id) => {
      const entry = status!.models.list.find((m) => m.id === id)!;
      if (id !== settings?.effectiveModel) void saveSettings(id,
        entry.efforts.includes(settings?.effectiveEffort ?? '') ? settings!.effectiveEffort! : entry.defaultEffort);
    });
    choices('ai-efforts', (model()?.efforts ?? []).map((id) => ({ id })),
      settings?.effectiveEffort, disabled, (effort) => {
        if (model() && effort !== settings?.effectiveEffort) void saveSettings(model()!.id, effort);
      });
    renderLogin();
    changed.dispatchEvent(new Event('change'));
  }
  function renderLogin() {
    const state = login?.state ?? 'idle';
    el('ai-device').hidden = state === 'idle' || state === 'succeeded';
    const remaining = Math.max(0, (Date.parse(login?.expiresAt ?? '') - time()) / 1000);
    const link = el<HTMLAnchorElement>('ai-device-link'), code = el('ai-device-code');
    const pending = state === 'pending' && remaining > 0 && !!login?.userCode &&
      login.verificationUrl === 'https://auth.openai.com/codex/device';
    link.hidden = code.hidden = btn('ai-device-copy').hidden = !pending;
    link.textContent = pending ? login!.verificationUrl! : '';
    if (pending) link.href = login!.verificationUrl!;
    else link.removeAttribute('href');
    code.textContent = pending ? login!.userCode! : '';
    el('ai-device-time').textContent = pending ? '남은 시간 ' + stamp(Math.ceil(remaining)) : '';
    btn('ai-device-cancel').hidden = !loginActive(state);
    btn('ai-device-cancel').disabled = writing || state === 'canceling';
    const messages = {
      idle: '', starting: '인증 코드를 요청하는 중…', pending: pending
        ? '인증 주소를 열어 아래 코드를 입력해 주세요.' : '인증 코드 만료를 확인하는 중…',
      canceling: '로그인을 취소하는 중…', succeeded: '', canceled: '로그인을 취소했어요. 다시 시작할 수 있어요.',
      expired: '인증 코드가 만료됐어요. 로그인 버튼을 눌러 새 코드를 받아 주세요.',
      error: '로그인을 완료하지 못했어요. 다시 시도해 주세요.',
    };
    const node = el('ai-device-status');
    const text = login?.message ? login.message + ' 로그인 버튼으로 다시 시도해 주세요.' : messages[state];
    if (node.textContent !== text) node.textContent = text;
  }
  function schedule() {
    window.clearTimeout(timer);
    const activeState = status?.operation || status?.install.state === 'installing' ||
      status?.execution.state === 'checking' || loginActive(login?.state);
    if (activeState) timer = window.setTimeout(() => void read(), lastReadFailed ? 4000 : 1000);
    else if (!panel.hidden) timer = window.setTimeout(() => void read(), 60000);
  }
  function read(device = !panel.hidden || loginActive(login?.state)): Promise<void> {
    if (reading) return device && !readingDevice ? reading.then(() => read(true)) : reading;
    readingDevice = device;
    reading = (async () => {
      try {
        const [next, defaults, flow] = await Promise.all([
          request<Status>('status'), request<Settings>('settings'), device ? request<Login>('login') : undefined,
        ]);
        status = next;
        settings = defaults;
        if (flow) login = flow;
        lastReadFailed = false;
        if (!writing) message(next.operation ? operationText[next.operation] :
          flow?.state === 'succeeded' ? 'Codex에 로그인했어요.' : next.lastError ?? '', !!next.lastError);
      } catch {
        lastReadFailed = true;
        message('AI 상태를 읽지 못했어요. 연결을 확인한 뒤 다시 확인해 주세요.', true);
      }
    })().finally(() => {
      reading = undefined;
      render();
      schedule();
    });
    return reading;
  }
  async function mutate(work: () => Promise<void>, error: string) {
    if (writing) return;
    writing = true;
    window.clearTimeout(timer);
    render();
    await reading;
    let failure = '';
    try {
      await work();
    } catch (e) {
      failure = aiError(e, error);
    } finally {
      writing = false;
      await read(true);
      if (failure) message(failure, true);
    }
  }
  function saveSettings(model: string, effort: string) {
    return mutate(async () => {
      settings = await request<Settings>('settings', 'PUT', { model, effort });
    }, 'AI 설정을 저장하지 못했어요. 모델과 강도를 확인한 뒤 다시 시도해 주세요.');
  }
  const operation = (name: Operation) => mutate(async () => {
    await request(name, 'POST');
    if (status) status = { ...status, operation: name };
    message(operationText[name]);
  }, 'Codex 작업을 시작하지 못했어요. 다시 시도해 주세요.');
  function show(open: boolean) {
    panel.hidden = !open;
    chip.setAttribute('aria-expanded', String(open));
    if (open) {
      panel.scrollIntoView({ block: 'nearest' });
      void read(true);
    } else chip.focus();
  }
  chip.onclick = () => show(!!panel.hidden);
  btn('ai-close').onclick = () => show(false);
  panel.onkeydown = (event) => { if (event.key === 'Escape') show(false); };
  btn('ai-status-retry').onclick = () => void read(true);
  btn('ai-update').onclick = async () => {
    if (status?.install.latestReviewed === false && !await ask(
      'Codex CLI를 업데이트할까요?',
      '검증 전 버전이에요. 업데이트하면 검증이 끝날 때까지 AI 채보를 실행할 수 없어요. 로그인과 모델 관리는 그대로 쓸 수 있어요.',
      '업데이트', '그대로 두기',
    )) return;
    if (!btn('ai-update').disabled) await operation('update');
  };
  btn('ai-refresh').onclick = () => void operation('refresh');
  btn('ai-unblock').onclick = async () => {
    const button = btn('ai-unblock');
    if (button.disabled || button.hidden || !await ask('검토하고 다시 허용',
      'AI가 도구를 쓰려고 해서 막았던 상태예요. 서버 점검을 다시 한 뒤 허용해요.', '검토하고 다시 허용')) return;
    if (!button.disabled && !button.hidden) await operation('unblock');
  };
  btn('ai-login').onclick = () => void mutate(async () => {
    login = await request<Login>('login', 'POST');
  }, '로그인을 시작하지 못했어요. 다시 시도해 주세요.');
  btn('ai-logout').onclick = async () => {
    if (await ask('Codex에서 로그아웃할까요?', 'AI 채보를 다시 쓰려면 Codex에 로그인해야 해요.', '로그아웃'))
      await operation('logout');
  };
  btn('ai-device-cancel').onclick = () => void mutate(async () => {
    login = await request<Login>('login', 'DELETE');
  }, '로그인을 취소하지 못했어요. 잠시 뒤 다시 시도해 주세요.');
  btn('ai-device-copy').onclick = async () => {
    const code = el('ai-device-code');
    if (code.hidden || !code.textContent) return;
    try {
      await navigator.clipboard.writeText(code.textContent);
      message('인증 코드를 복사했어요.');
    } catch {
      const range = document.createRange();
      range.selectNodeContents(code);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      message('인증 코드를 선택했어요. 복사해 주세요.');
    }
  };
  chip.hidden = false;
  window.addEventListener('focus', () => void read());
  window.addEventListener('pagehide', (event) => {
    if (event.persisted || !active) return;
    active.leave = true;
    if (active.id) void fetch('/api/note/ai/jobs/' + active.id, {
      method: 'DELETE', headers: { 'X-Note': '1' }, keepalive: true,
    }).catch(() => {});
  });
  void read();

  async function cancel() {
    const task = active;
    if (!task || task.canceled) return;
    task.canceled = true;
    task.cancelError = undefined;
    if (task.id) await sendCancel(task);
  }
  async function sendCancel(task: ActiveJob) {
    try {
      await request<Job>('jobs/' + task.id, 'DELETE');
    } catch {
      task.canceled = false;
      task.cancelError = '취소 요청을 보내지 못했어요. 다시 취소할 수 있어요.';
    }
  }
  async function job(prompt: string, progress: (state: JobProgress) => void) {
    if (active) throw new ArrangementError('다른 AI 채보를 만드는 중이에요.');
    if (writing) throw new ArrangementError('AI 설정을 저장하는 중이에요.');
    if (!ready()) throw new ArrangementError(status?.execution.message ?? 'AI 설정에서 실행 상태와 로그인을 확인해 주세요.');
    const task: ActiveJob = { canceled: false };
    active = task;
    render();
    const start = time();
    const update = (state: JobProgress['state']) => progress({
      elapsed: (time() - start) / 1000,
      state: task.canceled ? 'canceling' : state,
      message: task.cancelError,
    });
    let pollErrors = 0;
    try {
      update('sending');
      let current = await request<Job>('jobs', 'POST', { kind: 'arrange', prompt });
      task.id = current.id;
      if (task.canceled || task.leave) await sendCancel(task);
      while (current.state === 'queued' || current.state === 'running') {
        update(pollErrors ? 'reconnecting' : current.state);
        await sleep(pollErrors ? 2500 : 1000);
        try {
          current = await request<Job>('jobs/' + task.id);
          pollErrors = 0;
        } catch (e) {
          if (e instanceof NoteRequestError || ++pollErrors >= 12) {
            if (!task.canceled && !(e instanceof NoteRequestError && e.status === 404)) await sendCancel(task);
            throw e;
          }
        }
      }
      if (task.canceled || current.state === 'canceled') throw new ArrangementError('AI 채보를 취소했어요.');
      if (current.state !== 'succeeded') throw new ArrangementError(current.error ??
        (current.state === 'timed_out' ? 'AI 채보 실행 시간이 초과됐어요.' : 'AI 채보를 만들지 못했어요.'));
      return current;
    } finally {
      active = undefined;
      render();
      void read();
    }
  }
  return { ready, busy, job, cancel, changed, preferences, wholeSongEstimate, showSettings: () => show(true) };
}
