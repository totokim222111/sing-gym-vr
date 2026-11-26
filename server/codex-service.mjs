import { randomUUID } from 'node:crypto';
import { chmod, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { StringDecoder } from 'node:string_decoder';
import { atomicJson, body, checked, fail, jsonFile, payload, readHandle, send, serial } from './files.mjs';
import { catalogModels, codexCli, lockedCatalog, privateDirectory, publicModel } from './codex-cli.mjs';

const errors = {
  install: 'Codex CLI를 설치하지 못했어요. 설치 로그를 확인해 주세요.',
  models: 'CLI 모델 목록을 읽지 못해 설정 파일의 목록을 사용해요.',
  login: 'Codex 로그인 상태를 확인하지 못했어요. 다시 시도해 주세요.',
  device: '기기 로그인을 완료하지 못했어요. ChatGPT의 기기 코드 로그인 설정을 확인해 주세요.',
  logout: 'Codex에서 로그아웃하지 못했어요.',
  disk: 'Codex 상태를 저장하지 못했어요. 데이터 폴더 권한을 확인해 주세요.',
  blockedVersion: '이 Codex CLI 버전의 검증이 끝날 때까지 AI 채보를 실행할 수 없어요.',
  blockedSandbox: '이 서버의 작업 샌드박스를 확인하지 못해 AI 채보를 실행할 수 없어요.',
  blockedTool: '허용되지 않은 도구 출력이 감지되어 AI 채보를 중단했어요.',
  timeout: 'AI 채보 실행 시간이 초과됐어요.',
  canceled: 'AI 채보를 취소했어요.',
  restart: '서버가 다시 시작되어 AI 채보가 중단됐어요.',
  exec: 'AI 응답을 받지 못했어요. Codex 로그인과 모델 설정을 확인해 주세요.',
  response: 'AI가 응답하지 못했어요',
};
const jobId = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const active = (job) => ['queued', 'running'].includes(job.state);
const stamp = () => new Date().toISOString();
const maxPrompt = 400_000;
const maxResult = 500_000;
const noExecMessage = '이 서버는 격리 실행을 지원하지 않아요. 모델에는 도구를 주지 않고, 명령 실행은 서버에서 거부됩니다.';
const timestamp = (value) => typeof value === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value);
const defaultSettings = () => ({ model: null, effort: null, fallbackModels: [] });

async function optionalJson(dir, name) {
  try {
    return await jsonFile(dir, name);
  } catch (error) {
    if (error.code !== 'ENOENT' && !(error instanceof SyntaxError)) throw error;
    return null;
  }
}

function readFallback(rows) {
  if (!Array.isArray(rows) || rows.length > 100) fail(400, '대체 모델 목록을 확인해 주세요.');
  const models = rows.map(publicModel);
  if (
    models.some((model, index) => !model || model.efforts.length !== rows[index].efforts.length ||
      (rows[index].defaultEffort !== undefined && !model.efforts.includes(rows[index].defaultEffort))) ||
    new Set(models.map((model) => model.id)).size !== models.length
  )
    fail(400, '대체 모델 이름과 추론 강도를 확인해 주세요.');
  return models;
}

function choose({ model, effort }, models) {
  const entry = models.find((row) => row.id === model);
  if (!entry) fail(400, '목록에서 사용할 모델을 선택해 주세요.');
  if (!entry.efforts.includes(effort)) fail(400, '이 모델에서 지원하는 추론 강도를 선택해 주세요.');
  return entry;
}

const answerItems = new Set(['agent_message', 'reasoning', 'todo_list']);
const diagnosticItems = new Set(['error', 'warning', 'notice', 'config_warning', 'deprecation_notice']);
const toolItems = new Set([
  'command_execution', 'shell_command', 'file_change', 'web_search',
  'patch', 'apply', 'apply_patch', 'patch_apply', 'patch_applied',
  'tool_use', 'tool_request', 'tool_result', 'computer_use', 'browser_use', 'image_generation',
]);

function cliDetail(value, { model, effort }) {
  const message = typeof value === 'string' ? value : value?.message;
  if (typeof message !== 'string') return null;

  // Provider diagnostics can echo request data. Copy only known text, with the validated job's model and effort.
  const availability = [
    `The '${model}' model is not supported when using Codex with a ChatGPT account.`,
    `The model ${model} does not exist or you do not have access to it.`,
    `Unsupported value: '${effort}' is not supported with the '${model}' model.`,
  ].find((detail) => message.includes(detail))
    ?? /\b(?:model_not_found|unsupported_model|unsupported_reasoning_effort)\b/i.exec(message)?.[0]
    ?? /\bmodel (?:is )?(?:unavailable|not available|not found|not supported)\b/i.exec(message)?.[0]
    ?? /\b(?:(?:unsupported|invalid) reasoning effort|reasoning effort (?:is )?not supported)\b/i.exec(message)?.[0];
  if (availability) return `현재 로그인한 계정에서 ${model} 모델의 ${effort} 추론 강도를 사용할 수 없어요. (${availability})`;

  return /`\[features\]\.use_legacy_landlock` is deprecated and will be removed soon\./.exec(message)?.[0]
    ?? /\b(?:invalid request|rate limit exceeded|you've hit your usage limit|service unavailable|request timed out)\b[.!]?/i
      .exec(message)?.[0] ?? null;
}

function execEvents(job) {
  const decoder = new StringDecoder('utf8');
  let pending = '', text, usage = null, completed = false, failed = false;
  let tool = false, unknown = null, itemDetail = null, turnDetail = null;
  const detail = (event) => cliDetail(event, job) ?? cliDetail(event.error, job);
  function line(raw, stop) {
    let event;
    try {
      event = JSON.parse(raw);
    } catch {
      if (raw.trim()) stop('unexpected');
      return;
    }
    if (typeof event?.type !== 'string') return;
    if (event.type.startsWith('item.')) {
      const type = event.item?.type;
      if (typeof type === 'string' && (toolItems.has(type) || type.endsWith('_call'))) {
        tool = true;
        return stop('tool');
      }
      // CLI warnings arrive as error items even when the turn then succeeds (e.g. a deprecated
      // config notice). Keep the text for the failure message; the turn result decides.
      if (diagnosticItems.has(type)) {
        itemDetail ??= detail(event.item);
      } else if (!answerItems.has(type)) {
        unknown ??= typeof type === 'string' && /^[a-z][a-z0-9_.-]{0,63}$/i.test(type) ? type : '유형 없음';
        return stop('unknown-item');
      }
      if (event.type === 'item.completed' && type === 'agent_message') {
        if (typeof event.item.text !== 'string' || Buffer.byteLength(event.item.text) > maxResult)
          return stop('output-limit');
        text = event.item.text;
      }
    }
    if (event.type === 'turn.failed' || diagnosticItems.has(event.type)) {
      failed = true;
      turnDetail = detail(event) ?? turnDetail;
    }
    if (event.type === 'turn.completed') {
      completed = true;
      usage = {};
      for (const key of [
        'input_tokens', 'cached_input_tokens', 'cache_write_input_tokens', 'output_tokens', 'reasoning_output_tokens',
      ]) {
        if (Number.isSafeInteger(event.usage?.[key]) && event.usage[key] >= 0) usage[key] = event.usage[key];
      }
      if (!Object.keys(usage).length) usage = null;
    }
  }
  return {
    push(chunk, stop) {
      const lines = (pending + decoder.write(chunk)).split('\n');
      pending = lines.pop();
      for (const raw of lines) line(raw, stop);
      if (Buffer.byteLength(pending) > 2_000_000) stop('output-limit');
    },
    result() {
      let valid = true;
      line(pending + decoder.end(), () => { valid = false; });
      const answer = valid && completed && !failed && text ? { text, usage } : null;
      return { tool, unknown, failed, turnDetail, itemDetail, answer };
    },
  };
}

export async function createCodex(data, {
  bin = process.env.CODEX_BIN, autoInstall = true, jobTimeout = 20 * 60000,
  spawnProcess, platform, request,
} = {}) {
  const root = await privateDirectory(data, 'codex');
  const [home, cache, prefix, work, results] = await Promise.all(
    ['home', 'npm-cache', 'cli', 'work', 'jobs'].map((name) => privateDirectory(root, name)),
  );
  const cli = codexCli({ home, prefix, cache, work, bin, spawnProcess, platform, request });
  const statusKey = join(root, 'status.json');
  const settingsKey = join(root, 'settings.json');
  const canary = join(work, '.sandbox-canary');
  // The canary is outside every job cwd and contains no user data.
  await writeFile(canary, 'note-sandbox-canary\n', { flag: 'wx', mode: 0o600 }).catch(async (error) => {
    if (error.code !== 'EEXIST') throw error;
    await chmod(await checked(work, '.sandbox-canary'), 0o600);
  });
  async function loadSettings() {
    const disk = await optionalJson(root, 'settings.json');
    try {
      return {
        model: typeof disk?.model === 'string' ? disk.model : null,
        effort: typeof disk?.effort === 'string' ? disk.effort : null,
        fallbackModels: readFallback(disk?.fallbackModels ?? []),
      };
    } catch {
      return defaultSettings();
    }
  }
  let settings = await loadSettings();
  if (!(await optionalJson(root, 'settings.json'))) await atomicJson(root, 'settings.json', settings);
  else await chmod(await checked(root, 'settings.json'), 0o600);
  const cached = await optionalJson(root, 'status.json');
  const jobs = new Map();
  const queue = [];
  const cooldowns = new Map();
  let running, maintenance, device, lastJobId, closed = false;
  let rawCatalog = [], log = [], lastError = null;
  let latestVersion = typeof cached?.install?.latestVersion === 'string' &&
    /^\d+\.\d+\.\d+(?:-[a-zA-Z0-9.-]+)?$/.test(cached.install.latestVersion) ? cached.install.latestVersion : null;
  let registryCheckedAt = latestVersion && timestamp(cached.install.registryCheckedAt) ? cached.install.registryCheckedAt : null;
  let install = { state: 'missing', version: null };
  let auth = { loggedIn: false, mode: null, checkedAt: null };
  let login = { state: 'idle' };
  const blockMessages = [errors.blockedVersion, errors.blockedSandbox, errors.blockedTool];
  let execution = cached?.execution?.state === 'blocked'
    ? {
        state: 'blocked',
        message: blockMessages.includes(cached.execution.message) ? cached.execution.message : errors.blockedSandbox,
      }
    : { state: 'unavailable' };
  const cachedModels = cached?.models?.source === 'cli' && Array.isArray(cached.models.list)
    ? cached.models.list.map(publicModel).filter(Boolean).slice(0, 100) : [];
  let models = {
    source: cachedModels.length ? 'cli' : 'fallback',
    list: cachedModels.length ? cachedModels : settings.fallbackModels,
    refreshedAt: timestamp(cached?.models?.refreshedAt) ? cached.models.refreshedAt : null,
  };
  try {
    const handle = await readHandle(root, 'install.log');
    try {
      const size = (await handle.stat()).size;
      const buffer = Buffer.alloc(Math.min(size, 4096));
      await handle.read(buffer, 0, buffer.length, size - buffer.length);
      log = buffer.toString('utf8').trim().split('\n').filter((line) => timestamp(line.split(' ')[0]) &&
        / Codex CLI (?:설치를 시작했어요\.|설치 실패 \([a-zA-Z0-9 -]+\)|\d+\.\d+\.\d+(?:-[a-zA-Z0-9.-]+)? 설치 완료)$/.test(line))
        .slice(-12);
    } finally {
      await handle.close();
    }
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  const logPath = join(root, 'install.log');
  await writeFile(logPath, '', { flag: 'wx', mode: 0o600 }).catch((error) => {
    if (error.code !== 'EEXIST') throw error;
  });
  await chmod(await checked(root, 'install.log'), 0o600);

  const completedJobs = () => [...jobs.values()]
    .filter((job) => !active(job)).sort((a, b) =>
      b.finishedAt.localeCompare(a.finishedAt) || b.createdAt.localeCompare(a.createdAt));
  for (const file of await readdir(results)) {
    const id = file.slice(0, -5);
    if (!file.endsWith('.json') || !jobId.test(id)) continue;
    const job = await optionalJson(results, file);
    if (job?.id !== id || typeof job.createdAt !== 'string') continue;
    if (active(job)) {
      Object.assign(job, { state: 'failed', finishedAt: stamp(), error: errors.restart });
      await atomicJson(results, file, job);
    }
    if (typeof job.finishedAt === 'string') jobs.set(id, job);
  }
  // A container restart may leave per-job scratch space behind.
  for (const item of await readdir(work)) {
    if (!jobId.test(item) && !(item.endsWith('.catalog.json') && jobId.test(item.slice(0, -13)))) continue;
    await rm(join(work, item), { recursive: true, force: true });
  }
  lastJobId = completedJobs()[0]?.id;

  function status() {
    const last = jobs.get(lastJobId);
    return {
      install: {
        ...install,
        managed: !cli.external,
        reviewed: cli.reviewed(install.version),
        latestVersion,
        latestReviewed: latestVersion === null ? null : cli.reviewed(latestVersion),
        registryCheckedAt,
      },
      auth, models, execution, operation: maintenance?.name ?? null, lastError,
      lastJob: last ? { id: last.id, state: last.state, finishedAt: last.finishedAt } : null,
    };
  }
  const persistStatus = () => serial(statusKey, () => atomicJson(root, 'status.json', status()));
  function persistJob(job) {
    lastJobId = job.id;
    return serial(results, () => atomicJson(results, job.id + '.json', job));
  }
  async function pruneJobs() {
    for (const job of completedJobs().slice(20)) {
      jobs.delete(job.id);
      await rm(join(results, job.id + '.json'), { force: true });
    }
  }
  async function addLog(message) {
    log = [...log.slice(-11), stamp() + ' Codex CLI ' + message];
    await writeFile(await checked(root, 'install.log'), log.join('\n') + '\n', { mode: 0o600 });
  }
  async function checkLatest() {
    const version = await cli.latest().catch(() => null);
    if (version) {
      latestVersion = version;
      registryCheckedAt = stamp();
    }
  }
  async function checkAuth() {
    try {
      await chmod(await checked(home, 'auth.json'), 0o600);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    const { loggedIn, mode, error } = await cli.loginStatus();
    auth = { loggedIn, mode, checkedAt: stamp() };
    if (error) lastError = errors.login;
  }
  async function refreshModels() {
    settings = await serial(settingsKey, loadSettings);
    rawCatalog = install.state === 'ready' ? await cli.models() : [];
    const list = catalogModels(rawCatalog);
    models = {
      source: list.length ? 'cli' : 'fallback',
      list: list.length ? list : settings.fallbackModels,
      refreshedAt: stamp(),
    };
    if (!list.length) lastError = errors.models;
  }
  function blockExecution(message) {
    execution = { state: 'blocked', message };
    lastError = message;
  }
  function setIsolation(probe) {
    if (probe === 'sandboxed') execution = { state: 'ready', isolation: 'sandbox' };
    else if (probe === 'refused') execution = { state: 'ready', isolation: 'no-exec', message: noExecMessage };
    else blockExecution(errors.blockedSandbox);
  }
  async function checkExecution(version = install.version) {
    if (version !== install.version || !cli.reviewed(version)) {
      blockExecution(errors.blockedVersion);
      return;
    }
    if (execution.state !== 'blocked') {
      execution = { state: 'checking' };
      await persistStatus();
    }
    const cwd = await privateDirectory(work, randomUUID());
    try {
      setIsolation(await cli.sandbox(cwd, canary));
    } finally {
      await rm(cwd, { recursive: true, force: true });
    }
  }
  async function ready(version) {
    install = { state: 'ready', version };
    await persistStatus();
    await checkAuth();
    await refreshModels();
    await checkExecution();
  }
  async function installLatest(op) {
    install = { ...install, state: 'installing' };
    if (execution.state !== 'blocked') execution = { state: 'unavailable' };
    await addLog('설치를 시작했어요.');
    await persistStatus();
    const process = cli.install();
    op.stop = process.stop;
    const result = await process.done;
    if (closed) return;
    const version = await cli.version();
    if (result.code !== 0 || result.stopped || !version) {
      const npmError = /\b(ENOTFOUND|EAI_AGAIN|ETIMEDOUT|ECONNREFUSED|EACCES|ENOSPC|EINTEGRITY|EBADPLATFORM)\b/
        .exec(result.stderr)?.[1];
      const detail = result.stopped ?? npmError ?? (Number.isInteger(result.code) ? 'exit ' + result.code : 'version missing');
      lastError = errors.install;
      install = { state: 'error', version };
      await addLog('설치 실패 (' + detail + ')');
      return;
    }
    await addLog(version + ' 설치 완료');
    await ready(version);
  }
  function begin(name, work) {
    const op = { name };
    maintenance = op;
    op.done = (async () => {
      try {
        lastError = null;
        await work(op);
      } catch {
        lastError = errors.disk;
        if (install.state === 'installing') install = { ...install, state: 'error' };
        if (execution.state === 'checking') blockExecution(errors.blockedSandbox);
      } finally {
        maintenance = null;
        await persistStatus().catch(() => { lastError = errors.disk; });
      }
    })();
    return op.done;
  }

  function newDeviceLogin() {
    const flow = {};
    device = flow;
    login = { state: 'starting' };
    lastError = null;
    const decoder = new StringDecoder('utf8');
    let output = '';
    const process = cli.login((chunk) => {
      if (login.state !== 'starting') return;
      output = (output + decoder.write(chunk)).slice(-4096);
      const plain = output.replace(/\x1b\[[0-9;]*m/g, '');
      if (!/^\s*https:\/\/auth\.openai\.com\/codex\/device\s*$/m.test(plain)) return;
      const match = /^\s*2\. Enter this one-time code[^\r\n]*\r?\n\s*([A-Z0-9]{4}-[A-Z0-9]{4,5})\s*$/m.exec(plain);
      if (!match) return;
      login = {
        state: 'pending', verificationUrl: 'https://auth.openai.com/codex/device', userCode: match[1],
        expiresAt: new Date(Date.now() + 15 * 60000).toISOString(),
      };
      output = '';
    });
    flow.stop = process.stop;
    flow.done = (async () => {
      try {
        const result = await process.done;
        if (closed) return;
        await checkAuth();
        if (result.stopped === 'canceled') login = { state: 'canceled' };
        else if (result.stopped === 'timeout' || /timed out after 15 minutes/i.test(result.stderr))
          login = { state: 'expired' };
        else if (result.code === 0 && auth.loggedIn) {
          login = { state: 'succeeded' };
          await refreshModels();
        } else {
          lastError = errors.device;
          login = { state: 'error', message: errors.device };
        }
      } catch {
        lastError = errors.device;
        login = { state: 'error', message: errors.device };
      } finally {
        device = null;
        await persistStatus().catch(() => { lastError = errors.disk; });
      }
    })();
    return login;
  }

  const jobView = (job) => ({
    ...job,
    elapsedMs: job.startedAt ? Math.max(0, Date.parse(job.finishedAt ?? stamp()) - Date.parse(job.startedAt)) : 0,
  });
  async function finish(job, state, error = null) {
    Object.assign(job, { state, error, finishedAt: stamp() });
    if (state === 'failed' || state === 'timed_out') lastError = error;
    await persistJob(job);
    await pruneJobs();
    await persistStatus();
  }
  async function runJob(task) {
    const { job, prompt, model } = task;
    const abort = new AbortController();
    task.stop = () => abort.abort();
    const catalog = join(work, job.id + '.catalog.json');
    const started = performance.now();
    let cwd;
    try {
      job.state = 'running';
      job.startedAt = stamp();
      await persistJob(job);
      await persistStatus();
      cwd = await privateDirectory(work, job.id);
      if (task.canceled || closed) return await finish(job, 'canceled', errors.canceled);
      const version = await cli.version(abort.signal);
      if (task.canceled || closed) return await finish(job, 'canceled', errors.canceled);
      if (version !== install.version) {
        install = { state: version ? 'ready' : 'missing', version };
        blockExecution(errors.blockedVersion);
        return await finish(job, 'failed', errors.blockedVersion);
      }
      const probe = await cli.sandbox(cwd, canary, abort.signal);
      if (task.canceled || closed) return await finish(job, 'canceled', errors.canceled);
      const previousIsolation = execution.isolation;
      setIsolation(probe);
      if (execution.state === 'blocked') return await finish(job, 'failed', errors.blockedSandbox);
      if (execution.isolation !== previousIsolation) await persistStatus();
      if (task.canceled || closed) return await finish(job, 'canceled', errors.canceled);
      const raw = rawCatalog.length ? rawCatalog : await cli.models(true, abort.signal);
      if (task.canceled || closed) return await finish(job, 'canceled', errors.canceled);
      await writeFile(catalog, JSON.stringify(lockedCatalog(raw, model)), { flag: 'wx', mode: 0o600 });
      if (task.canceled || closed) return await finish(job, 'canceled', errors.canceled);
      const timeout = jobTimeout - Math.floor(performance.now() - started);
      if (timeout <= 0) return await finish(job, 'timed_out', errors.timeout);
      const events = execEvents(job);
      const process = cli.exec({
        cwd, catalog, model: model.id, effort: job.effort, input: prompt,
        timeout, onStdout: events.push, signal: abort.signal,
      });
      const response = await process.done;
      const { tool, unknown, failed, turnDetail, itemDetail, answer } = events.result();
      if (tool) {
        blockExecution(errors.blockedTool);
        return await finish(job, 'failed', errors.blockedTool);
      }
      if (task.canceled || response.stopped === 'canceled') return await finish(job, 'canceled', errors.canceled);
      if (unknown) return await finish(job, 'failed', `알 수 없는 응답(${unknown})이 와서 중단했어요.`);
      if (response.stopped === 'timeout' && !failed) return await finish(job, 'timed_out', errors.timeout);
      if (response.code !== 0 || response.stopped || !answer) {
        const detail = turnDetail ?? cliDetail(response.stderr, job) ?? itemDetail;
        const error = detail ? `${errors.response}: ${detail}` : failed ? `${errors.response}.` : errors.exec;
        return await finish(job, 'failed', error);
      }
      Object.assign(job, answer);
      await finish(job, 'succeeded');
    } finally {
      await rm(catalog, { force: true });
      if (cwd) await rm(cwd, { recursive: true, force: true });
    }
  }
  function pump() {
    if (closed || running || !queue.length) return;
    const task = queue.shift();
    running = task;
    task.done = (async () => {
      try {
        if (execution.state !== 'ready') await finish(task.job, 'failed', execution.message ?? errors.exec);
        else await runJob(task);
      } catch {
        if (active(task.job)) await finish(task.job, 'failed', errors.exec).catch(() => {});
        lastError = errors.disk;
      } finally {
        running = null;
        pump();
      }
    })();
  }
  function idle() {
    if (maintenance || device || running || queue.length) fail(409, '진행 중인 Codex 작업이 있어요.');
  }
  function available() {
    if (install.state !== 'ready') fail(503, 'Codex CLI 설치 상태를 확인해 주세요.');
  }
  function limit(name, interval, max = 1) {
    const now = Date.now(), recent = (cooldowns.get(name) ?? []).filter((time) => now - time < interval);
    if (recent.length >= max) fail(429, '잠시 후 다시 시도해 주세요.');
    cooldowns.set(name, [...recent, now]);
  }
  function settingsView() {
    const entry = models.list.find((row) => row.id === settings.model);
    const effective = entry ?? models.list[0];
    return {
      ...settings,
      effectiveModel: effective?.id ?? null,
      effectiveEffort: effective?.efforts.includes(settings.effort) && entry
        ? settings.effort : effective?.defaultEffort ?? null,
    };
  }
  async function handle(req, res, paths) {
    const [route, id] = paths;
    const read = req.method === 'GET' || req.method === 'HEAD';
    if (paths.length === 1) {
      if (read && route === 'status') return send(res, { ...status(), logTail: log });
      if (read && route === 'login') return send(res, { ...login, auth });
      if (read && route === 'settings') return send(res, settingsView());
      if (read && route === 'jobs') {
        const list = [...jobs.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        return send(res, { jobs: list.map((job) => {
          const { text, ...summary } = jobView(job);
          return summary;
        }) });
      }
      if (req.method === 'PUT' && route === 'settings') {
        const input = await payload(req, 65536);
        return await serial(settingsKey, async () => {
          if (maintenance || device) fail(409, 'Codex 설정을 갱신하는 중이에요.');
          const fallbackModels = Object.hasOwn(input, 'fallbackModels')
            ? readFallback(input.fallbackModels) : settings.fallbackModels;
          const next = {
            model: Object.hasOwn(input, 'model') ? input.model : settings.model,
            effort: Object.hasOwn(input, 'effort') ? input.effort : settings.effort,
            fallbackModels,
          };
          const list = models.source === 'fallback' ? fallbackModels : models.list;
          if (next.model !== null || next.effort !== null) choose(next, list);
          await atomicJson(root, 'settings.json', next);
          settings = next;
          if (models.source === 'fallback') models = { ...models, list };
          await persistStatus();
          return send(res, settingsView());
        });
      }
      if (req.method === 'POST' && route === 'jobs') {
        const input = await payload(req, 6 * maxPrompt + 4096);
        if (
          !['arrange', 'review'].includes(input.kind) || typeof input.prompt !== 'string' ||
          !input.prompt.trim() || Buffer.byteLength(input.prompt) > maxPrompt
        ) fail(400, '작업 종류와 요청 내용(최대 400 KB)을 확인해 주세요.');
        if (maintenance || device) fail(409, '진행 중인 Codex 관리 작업이 있어요.');
        available();
        if (execution.state !== 'ready') fail(503, execution.message ?? errors.blockedSandbox);
        if (!auth.loggedIn) fail(409, 'Codex에 먼저 로그인해 주세요.');
        if (queue.length >= 3) fail(429, 'AI 대기열이 가득 찼어요.');
        const defaults = settingsView();
        const model = Object.hasOwn(input, 'model') ? input.model : defaults.effectiveModel;
        const effort = Object.hasOwn(input, 'effort') ? input.effort
          : model === defaults.effectiveModel ? defaults.effectiveEffort
            : models.list.find((row) => row.id === model)?.defaultEffort;
        const entry = choose({ model, effort }, models.list);
        limit('jobs', 60000, 20);
        const job = {
          id: randomUUID(), kind: input.kind, model, effort, state: 'queued', createdAt: stamp(),
          startedAt: null, finishedAt: null, error: null, usage: null, text: null,
        };
        const task = { id: job.id, job, prompt: input.prompt, model: entry };
        jobs.set(job.id, job);
        queue.push(task);
        const writing = persistJob(job);
        pump();
        await writing;
        return send(res, jobView(job), 202);
      }
      if (req.method === 'POST' && route === 'unblock') {
        await body(req, 1024);
        idle();
        available();
        if (execution.message !== errors.blockedTool) fail(409, '해제할 도구 차단이 없어요.');
        begin(route, async () => { await checkExecution(await cli.version()); });
        return send(res, { operation: route }, 202);
      }
      if (req.method === 'POST' && ['update', 'refresh', 'login', 'logout'].includes(route)) {
        await body(req, 1024);
        idle();
        if (route === 'update') {
          if (cli.external) fail(409, 'CODEX_BIN으로 지정된 CLI는 해당 설치 방식으로 업데이트해 주세요.');
          limit(route, 30000);
          begin(route, async (op) => {
            await Promise.all([installLatest(op), checkLatest()]);
          });
        } else {
          available();
          limit(route, 5000);
          if (route === 'login') return send(res, newDeviceLogin(), 202);
          if (route === 'logout') begin(route, async () => {
            const result = await cli.logout().done;
            await checkAuth();
            login = { state: 'idle' };
            await refreshModels();
            if (result.code !== 0 || result.stopped || auth.loggedIn) lastError = errors.logout;
          });
          if (route === 'refresh') begin(route, async () => {
            await checkAuth();
            await Promise.all([refreshModels(), checkLatest()]);
            if ([errors.blockedVersion, errors.blockedSandbox].includes(execution.message))
              await checkExecution();
          });
        }
        return send(res, { operation: route }, 202);
      }
      if (req.method === 'DELETE' && route === 'login') {
        await body(req, 1024);
        if (!device) fail(409, '진행 중인 기기 로그인이 없어요.');
        login = { state: 'canceling' };
        device.stop();
        return send(res, login, 202);
      }
    }
    if (route === 'jobs' && paths.length === 2 && jobId.test(id)) {
      const job = jobs.get(id);
      if (!job) fail(404, 'AI 채보 작업을 찾을 수 없어요.');
      if (read) return send(res, jobView(job));
      if (req.method === 'DELETE') {
        await body(req, 1024);
        if (running?.job === job && active(job)) {
          running.canceled = true;
          running.stop?.();
          return send(res, jobView(job), 202);
        }
        const index = queue.findIndex((task) => task.job === job);
        if (index !== -1) {
          queue.splice(index, 1);
          await finish(job, 'canceled', errors.canceled);
        }
        return send(res, jobView(job));
      }
    }
    fail(404, '요청한 Codex 기능이 없어요.');
  }

  await pruneJobs();
  await persistStatus();
  begin('startup', async (op) => {
    await Promise.all([checkLatest(), (async () => {
      const version = await cli.version();
      if (closed) return;
      if (version) await ready(version);
      else if (autoInstall && !cli.external) await installLatest(op);
      else if (cli.external) lastError = '지정한 Codex CLI를 실행하지 못했어요.';
    })()]);
  });
  return {
    handle,
    close() {
      closed = true;
      cli.close();
      maintenance?.stop?.();
      device?.stop?.();
      if (running) {
        running.canceled = true;
        running.stop?.();
      }
      return Promise.all([maintenance?.done, device?.done, running?.done]);
    },
  };
}
