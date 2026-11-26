import { afterEach, expect, it } from 'vitest';
import { mkdir, mkdtemp, readFile, readdir, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { createServer } from './server.mjs';
import { execArguments, installArguments, startProcess } from './codex-cli.mjs';

const prefix = '/api/note/ai';
const testId = '00000000-0000-0000-0000-000000000000';
const toolBlock = { state: 'blocked', message: '허용되지 않은 도구 출력이 감지되어 AI 채보를 중단했어요.' };
const roots = [];
const serverInstances = [];
const fake = String.raw`
import { existsSync, readFileSync, writeFileSync, appendFileSync, readdirSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
const args = process.argv.slice(2);
const home = process.env.CODEX_HOME;
const root = dirname(home);
const exists = (name) => existsSync(join(root, name));
const version = () => exists('unknown-version') ? '99.0.0' : '0.169.0';
const auth = join(home, 'auth.json');
const event = (type, details = {}) => console.log(JSON.stringify({ type, ...details }));
switch (args[0]) {
  case 'install':
    appendFileSync(join(root, 'install-args.jsonl'), JSON.stringify(args) + '\n');
    writeFileSync(join(root, 'installed'), '', { mode: 0o600 });
    console.error('npm stderr INTERNAL_TEST_SECRET');
    break;
  case '--version':
    if (!exists('installed')) process.exit(1);
    console.log('codex-cli ' + version());
    break;
  case 'login':
    if (args[1] === 'status') {
      if (existsSync(auth)) console.error('Logged in using ChatGPT INTERNAL_TEST_SECRET');
      else {
        console.error('Not logged in');
        process.exit(1);
      }
    } else if (args[1] === '--device-auth') {
      process.stdout.write('   https://auth.openai.com/codex/device\n\n2. Enter this one-time code (expires in 15 minutes)\n   ABCD-');
      setTimeout(() => process.stdout.write('EFGHI\n\nINTERNAL_TEST_SECRET\n'), 45);
      const timer = setInterval(() => {
        if (exists('approve')) {
          clearInterval(timer);
          writeFileSync(auth, '{"token":"INTERNAL_TEST_SECRET"}', { mode: 0o600 });
        }
      }, 30);
    } else process.exitCode = 1;
    break;
  case 'logout':
    rmSync(auth, { force: true });
    break;
  case 'debug':
    if (exists('broken-models') && !args.includes('--bundled')) process.exit(1);
    console.log(JSON.stringify({models: [
      { slug: 'chart-model', display_name: 'Chart model', visibility: 'list',
        default_reasoning_level: 'medium', supported_reasoning_levels: [{effort:'low'},{effort:'medium'}],
        shell_type: 'unified_exec', tool_mode: 'code_mode_only', apply_patch_tool_type: 'freeform',
        experimental_supported_tools: ['test_sync_tool'] },
      { slug: 'hidden', visibility: 'hide' },
    ]}));
    break;
  case 'sandbox': {
    appendFileSync(join(root, 'sandbox-args.jsonl'), JSON.stringify(args) + '\n');
    const mode = exists('sandbox-mode') ? readFileSync(join(root, 'sandbox-mode'), 'utf8') : 'sandboxed';
    while (exists('hold-probe')) await new Promise((done) => setTimeout(done, 25));
    if (mode === 'timeout') await new Promise((done) => setTimeout(done, 30000));
    if (mode === 'refused') {
      console.error('bwrap: Creating new namespace failed, likely because the kernel does not support user namespaces.  bwrap must be installed setuid on such systems.');
      process.exit(1);
    }
    if (mode === 'unmarked-write') {
      writeFileSync('.sandbox-write-probe', '');
      process.exit(1);
    }
    if (mode === 'unmarked-zero') break;
    if (mode === 'unclear') {
      console.log('unexpected probe output');
      process.exitCode = 1;
      break;
    }
    console.log('note-sandbox-ran');
    if (mode === 'writable') writeFileSync('.sandbox-write-probe', '');
    if (mode === 'readable' || mode === 'writable') {
      process.exitCode = 1;
      break;
    }
    console.log('note-sandbox-ok');
    break;
  }
  case 'exec': {
    const modelPath = JSON.parse(args.find((arg) => arg.startsWith('model_catalog_json=')).slice(19));
    const model = JSON.parse(readFileSync(modelPath, 'utf8')).models[0];
    if (model.shell_type !== 'disabled' || model.tool_mode !== 'direct' ||
        model.apply_patch_tool_type !== null || model.experimental_supported_tools.length ||
        readdirSync(process.cwd()).length || process.env.TEST_PARENT_SECRET ||
        !args.includes('approval_policy="never"') || !args.includes('web_search="disabled"') ||
        !args.includes('mcp_servers={}') || args.at(-1) !== '-') process.exit(1);
    const chunks = [];
    for await (const chunk of process.stdin) chunks.push(chunk);
    const prompt = Buffer.concat(chunks).toString('utf8');
    appendFileSync(join(root, 'executed.txt'), prompt + '\n');
    if (prompt === 'hang') await new Promise((done) => setTimeout(done, 30000));
    if (prompt === 'tool') event('item.started', {item: {type: 'command_execution'}});
    if (prompt === 'error-item') event('item.completed', {
      item: {type: 'error', message: '\x60[features].use_legacy_landlock\x60 is deprecated and will be removed soon. (Remove this setting to stop opting into the legacy Linux sandbox behavior.)'},
    });
    if (prompt === 'warning-item') event('item.completed', {
      item: {type: 'warning', message: 'secret=INTERNAL_TEST_SECRET'},
    });
    if (prompt === 'account-model') {
      event('error', { message: "The 'chart-model' model is not supported when using Codex with a ChatGPT account." });
      event('turn.failed', {error: {message: 'token=INTERNAL_TEST_SECRET'}});
      process.exitCode = 1;
      break;
    }
    if (prompt === 'account-effort') {
      console.error("Unsupported value: 'medium' is not supported with the 'chart-model' model. token=INTERNAL_TEST_SECRET");
      process.exitCode = 1;
      break;
    }
    if (prompt === 'unknown-item' || prompt.startsWith('tool-item:')) {
      // A final event may arrive without a newline when the process exits or is killed.
      const type = prompt === 'unknown-item' ? 'new_protocol_item' : prompt.slice(10);
      process.stdout.write(JSON.stringify({type: 'item.completed', item: {type}}));
      break;
    }
    console.error('exec stderr INTERNAL_TEST_SECRET');
    event('item.completed', {item: {type: 'agent_message', text: '{"ok":true}'}});
    event('turn.completed', {usage: {input_tokens: 10, output_tokens: 3, token: 'INTERNAL_TEST_SECRET'}});
    break;
  }
  default: process.exitCode = 1;
}
`;

async function fixture({ installed = true, loggedIn = true, files = {}, dist, probeTimeout, ...options } = {}) {
  const root = await mkdtemp(join(tmpdir(), 'gym-codex-test-'));
  roots.push(root);
  if (dist === 'root') {
    await mkdir(join(root, 'songs'));
    await writeFile(join(root, 'songs', 'index.json'), '[]');
  }
  const dir = join(root, 'data', 'codex');
  const home = join(dir, 'home');
  await mkdir(home, { recursive: true });
  if (installed) await writeFile(join(dir, 'installed'), '');
  for (const [name, value] of Object.entries(files)) {
    await writeFile(join(dir, name), value);
  }
  if (loggedIn) await writeFile(join(home, 'auth.json'), '{"token":"INTERNAL_TEST_SECRET"}');
  if (dist === 'root') await symlink(home, join(root, 'private-link'), 'junction');
  const binary = join(root, 'fake.mjs');
  await writeFile(binary, fake);
  const app = await createServer({
    root, dist: dist === 'root' ? root : 'public',
    codex: {
      bin: null,
      platform: 'win32',
      request: async () => ({ ok: true, json: async () => ({ version: '0.172.0' }) }),
      spawnProcess: (_file, args, processOptions) => {
        const first = /(?:npm-cli|codex)\.js$/.test(args[0]) ? 1 : 0;
        const argv = args.slice(first);
        const settings = argv[0] === 'sandbox' && probeTimeout
          ? { ...processOptions, timeout: probeTimeout } : processOptions;
        return startProcess(process.execPath, [binary, ...argv], settings);
      },
      ...options,
    },
  });
  serverInstances.push(app);
  await new Promise((done) => app.listen(0, '127.0.0.1', done));
  const url = 'http://127.0.0.1:' + app.address().port;
  const setup = await fetch(url + '/api/note/setup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Note': '1' },
    body: JSON.stringify({ password: 'codex-test-password' }),
  });
  expect(setup.status).toBe(200);
  const cookie = setup.headers.get('set-cookie').split(';')[0];
  const call = (path, method = 'GET', value, { session = true, header = true, base = prefix } = {}) =>
    fetch(url + base + path, {
      method, body: value === undefined ? undefined : JSON.stringify(value),
      headers: {
        'Content-Type': 'application/json',
        ...(header ? { 'X-Note': '1' } : {}),
        ...(session ? { Cookie: cookie } : {}),
      },
    });
  const json = async (...args) => (await call(...args)).json();
  const status = () => json('/status');
  const ready = () => waitFor(status, (state) => state.operation === null);
  const submit = (prompt, overrides = {}) => call('/jobs', 'POST', { kind: 'review', prompt, ...overrides });
  return {
    dir, call, json, ready, submit, status,
    job: (id) => json('/jobs/' + id),
    disk: (name) => readFile(join(dir, name), 'utf8'),
    write: (name, value = '') => writeFile(join(dir, name), value),
  };
}

async function waitFor(read, predicate) {
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    const value = await read();
    if (predicate(value)) return value;
    await delay(30);
  }
  throw new Error('Timed out while waiting for the expected Codex state');
}

afterEach(async () => {
  await Promise.all(serverInstances.splice(0).map(async (app) => {
    await new Promise((done) => app.close(done));
    await app.codexClosed;
  }));
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

it('requires /note auth on every AI route, a header on mutations, and keeps private paths out of file routes', async () => {
  const f = await fixture({ dist: 'root' });
  await f.ready();
  const job = '/jobs/' + testId;
  const read = ['/status', '/login', '/settings', '/jobs', job];
  const mutations = [
    ['/update', 'POST'], ['/refresh', 'POST'], ['/unblock', 'POST'], ['/login', 'POST'], ['/login', 'DELETE'],
    ['/logout', 'POST'], ['/settings', 'PUT'], ['/jobs', 'POST'], [job, 'DELETE'],
  ];
  for (const path of read) {
    expect((await f.call(path, 'GET', undefined, { session: false })).status).toBe(401);
    expect((await f.call(path, 'HEAD', undefined, { session: false })).status).toBe(401);
  }
  for (const [path, method] of mutations) {
    expect((await f.call(path, method, undefined, { session: false })).status).toBe(401);
    expect((await f.call(path, method, undefined, { header: false })).status).toBe(403);
  }
  for (const path of [
    '/data/codex/status.json', '/data/codex/home/auth.json', '/data/%63odex/settings.json', '/DATA/CoDeX/home/auth.json',
  ]) {
    for (const session of [false, true]) {
      const response = await f.call(path, 'GET', undefined, { base: '', session });
      expect(response.status).toBe(404);
      expect(await response.text()).not.toContain('INTERNAL_TEST_SECRET');
    }
  }
  for (const path of [
    '/data%2fcodex/home/auth.json', '/songs/codex/auth.json', '/api/note/inbox/auth.json', '/private-link/auth.json',
  ]) {
    expect((await f.call(path, 'GET', undefined, { base: '' })).status).toBeGreaterThanOrEqual(400);
  }
  expect(await f.json('/api/health', 'GET', undefined, { base: '', session: false }))
    .toEqual({ version: 'nas-1', songs: 0, inbox: 0 });
  if (process.platform !== 'win32') {
    expect((await stat(f.dir)).mode & 0o777).toBe(0o700);
    expect((await stat(join(f.dir, 'status.json'))).mode & 0o777).toBe(0o600);
  }
});

it('installs fixed @latest arguments at startup and on update and sanitizes status and logs', async () => {
  const f = await fixture({ installed: false });
  expect(await f.ready()).toMatchObject({
    install: {
      state: 'ready', version: '0.169.0', reviewed: true,
      latestVersion: '0.172.0', latestReviewed: true, managed: true,
    },
    auth: { mode: 'chatgpt', loggedIn: true },
  });
  expect((await f.call('/update', 'POST', { package: 'elsewhere', args: ['--unsafe'] })).status).toBe(202);
  await f.ready();
  const invocations = (await f.disk('install-args.jsonl')).trim().split('\n').map(JSON.parse);
  expect(invocations).toEqual(Array(2).fill(installArguments(join(f.dir, 'cli'), join(f.dir, 'npm-cache'))));
  expect(invocations[0].slice(0, 2)).toEqual(['install', '@openai/codex@latest']);
  expect(JSON.stringify(await f.status())).not.toContain('INTERNAL_TEST_SECRET');
  expect(await f.disk('status.json')).not.toMatch(/INTERNAL_TEST_SECRET|auth\.json|logTail/);
  expect(await f.disk('install.log')).not.toContain('INTERNAL_TEST_SECRET');
});

it('validates model settings and reloads editable fallback models when CLI discovery fails', async () => {
  const f = await fixture();
  expect((await f.ready()).models).toMatchObject({
    source: 'cli', list: [{ id: 'chart-model', name: 'Chart model', efforts: ['low', 'medium'], defaultEffort: 'medium' }],
  });
  for (const value of [{ model: 'hidden', effort: 'low' }, { model: 'chart-model', effort: 'high' }])
    expect((await f.call('/settings', 'PUT', value)).status).toBe(400);
  const fallbackModels = [{ id: 'local-fallback', name: 'Fallback', efforts: ['low'], defaultEffort: 'low' }];
  expect((await f.call('/settings', 'PUT', { model: 'chart-model', effort: 'low', fallbackModels })).status).toBe(200);
  await f.write('broken-models');
  expect((await f.call('/refresh', 'POST')).status).toBe(202);
  expect((await f.ready()).models).toMatchObject({ source: 'fallback', list: fallbackModels });
  expect(await f.json('/settings')).toMatchObject({
    model: 'chart-model', effort: 'low', effectiveModel: 'local-fallback', effectiveEffort: 'low',
  });
  expect((await f.call('/settings', 'PUT', { model: 'local-fallback', effort: 'low' })).status).toBe(200);
  expect(JSON.parse(await f.disk('settings.json'))).toMatchObject({ model: 'local-fallback', effort: 'low' });
  const job = await (await f.submit('return JSON')).json();
  expect(await waitFor(() => f.job(job.id), (value) => value.state === 'succeeded')).toMatchObject({
    model: 'local-fallback', text: '{"ok":true}',
  });
});

it('shows a device code only through the authenticated login route and confirms login and logout', async () => {
  const f = await fixture({ loggedIn: false });
  expect((await f.ready()).auth.loggedIn).toBe(false);
  expect((await f.call('/login', 'POST')).status).toBe(202);
  const readLogin = () => f.json('/login');
  expect(await waitFor(readLogin, (flow) => flow.state === 'pending')).toMatchObject({
    verificationUrl: 'https://auth.openai.com/codex/device', userCode: 'ABCD-EFGHI',
  });
  expect(await f.disk('status.json')).not.toContain('ABCD-EFGHI');
  expect((await f.call('/login', 'DELETE')).status).toBe(202);
  expect(await waitFor(readLogin, (flow) => flow.state === 'canceled')).not.toHaveProperty('userCode');
  expect((await f.call('/login', 'POST')).status).toBe(429);
  expect((await f.status()).auth.loggedIn).toBe(false);
  const second = await fixture({ loggedIn: false });
  await second.ready();
  await second.write('approve');
  await second.call('/login', 'POST');
  const completed = await waitFor(() => second.json('/login'), (flow) => flow.state === 'succeeded');
  expect(completed).toMatchObject({ auth: { loggedIn: true, mode: 'chatgpt' } });
  expect(completed).not.toHaveProperty('userCode');
  await waitFor(() => second.call('/logout', 'POST'), (response) => response.status === 202);
  expect((await second.ready()).auth.loggedIn).toBe(false);
  expect(await second.disk('status.json')).not.toMatch(/ABCD-EFGHI|INTERNAL_TEST_SECRET/);
});

it('serializes jobs, caps the queue, cancels queued and running jobs, times out, and keeps final text and usage', async () => {
  const f = await fixture({ jobTimeout: 4000 });
  await f.ready();
  expect((await f.submit('한'.repeat(133334))).status).toBe(400);
  expect((await f.submit('text', { model: '-bad' })).status).toBe(400);
  async function submit(prompt) {
    const response = await f.submit(prompt);
    expect(response.status).toBe(202);
    return (await response.json()).id;
  }
  const first = await submit('hang');
  const queued = await submit('will be canceled');
  const third = await submit('hang');
  const last = await submit('JSON answer');
  expect((await f.submit('one too many')).status).toBe(429);
  expect((await f.job(third)).state).toBe('queued');
  expect((await f.json('/jobs/' + queued, 'DELETE')).state).toBe('canceled');
  expect((await f.call('/jobs/' + first, 'DELETE')).status).toBe(202);
  await waitFor(() => f.job(first), (job) => job.state === 'canceled');
  const timed = await waitFor(() => f.job(third), (job) => job.state === 'timed_out');
  expect(timed.error).toContain('시간');
  expect(timed.elapsedMs).toBeGreaterThanOrEqual(3900);
  const result = await waitFor(() => f.job(last), (job) => job.state === 'succeeded');
  expect(result).toMatchObject({ usage: { input_tokens: 10, output_tokens: 3 }, text: '{"ok":true}', error: null });
  expect(await f.disk('executed.txt')).not.toContain('will be canceled');
  expect((await f.json('/jobs')).jobs.find((job) => job.id === last)).not.toHaveProperty('text');
  const status = await waitFor(() => f.disk('status.json').then(JSON.parse), (value) => value.lastJob?.state === 'succeeded');
  expect(status.lastJob).toMatchObject({ id: last, state: 'succeeded' });
  expect(JSON.stringify(status)).not.toMatch(/INTERNAL_TEST_SECRET|JSON answer|"text"/);
  const persisted = JSON.parse(await f.disk('jobs/' + last + '.json'));
  expect(persisted).toMatchObject({ text: '{"ok":true}', state: 'succeeded' });
}, 30_000);

it('reports sandbox isolation and repeats the probe before executing a job', async () => {
  const linux = await fixture({ platform: 'linux' });
  const expected = { state: 'ready', isolation: 'sandbox' };
  expect((await linux.ready()).execution).toEqual(expected);
  const disk = await waitFor(() => linux.disk('status.json').then(JSON.parse), (status) => status.operation === null);
  expect(disk.execution).toEqual(expected);
  const sandbox = JSON.parse((await linux.disk('sandbox-args.jsonl')).trim());
  expect(sandbox).toEqual(expect.arrayContaining(['default_permissions="note_readonly"', '--permission-profile']));
  expect(sandbox.at(-3)).toMatch(/^printf "note-sandbox-ran\\n"/);
  const args = execArguments({
    cwd: '/tmp/cwd', catalog: '/tmp/catalog', model: 'chart-model', effort: 'medium', binary: '/tmp/bin/codex',
  }, 'linux');
  expect(args).toEqual(expect.arrayContaining(['approval_policy="never"', 'default_permissions="note_readonly"']));
  expect(args.some((arg) => arg.includes('bypass') || arg.includes('danger'))).toBe(false);
  expect(args).not.toContain('features.use_legacy_landlock=false');
  expect(sandbox).toContain('features.use_legacy_landlock=false');

  await linux.write('sandbox-mode', 'readable');
  const response = await linux.submit('blocked on the second probe');
  expect(response.status).toBe(202);
  const job = await response.json();
  expect(await waitFor(() => linux.job(job.id), (value) => value.state === 'failed')).toMatchObject({
    text: null, error: expect.stringContaining('샌드박스'),
  });
  expect((await linux.status()).execution.state).toBe('blocked');
  await expect(linux.disk('executed.txt')).rejects.toMatchObject({ code: 'ENOENT' });
});

it.each(['readable', 'writable', 'timeout', 'unclear', 'unmarked-write', 'unmarked-zero'])(
  'blocks jobs on a %s probe',
  async (mode) => {
    const linux = await fixture({
      platform: 'linux', files: { 'sandbox-mode': mode },
      probeTimeout: mode === 'timeout' ? 800 : undefined,
    });
    expect((await linux.ready()).execution).toEqual({
      state: 'blocked', message: expect.stringContaining('샌드박스'),
    });
    expect((await linux.submit('blocked')).status).toBe(503);
    expect(await linux.disk('sandbox-args.jsonl')).toContain('note-sandbox-ran');
    await expect(linux.disk('executed.txt')).rejects.toMatchObject({ code: 'ENOENT' });
  },
);

it('blocks an unreviewed CLI before probing', async () => {
  const unknown = await fixture({
    platform: 'linux', files: { 'unknown-version': '' },
    request: async () => ({ ok: true, json: async () => ({ version: '0.173.0' }) }),
  });
  const status = await unknown.ready();
  expect(status.install).toMatchObject({
    version: '99.0.0', reviewed: false, latestVersion: '0.173.0', latestReviewed: false,
  });
  expect(status.execution.message).toContain('검증');
  expect((await unknown.submit('blocked')).status).toBe(503);
  await expect(unknown.disk('sandbox-args.jsonl')).rejects.toMatchObject({ code: 'ENOENT' });
});

it('reports a null review flag when the registry version is unknown', async () => {
  const f = await fixture({ request: async () => ({ ok: false }) });
  expect((await f.ready()).install).toMatchObject({
    reviewed: true, latestVersion: null, latestReviewed: null,
  });
});

it('allows pure jobs when the probe never starts and still blocks on a tool event', async () => {
  const linux = await fixture({ platform: 'linux', files: { 'sandbox-mode': 'refused' } });
  const expected = {
    state: 'ready', isolation: 'no-exec',
    message: '이 서버는 격리 실행을 지원하지 않아요. 모델에는 도구를 주지 않고, 명령 실행은 서버에서 거부됩니다.',
  };
  expect((await linux.ready()).execution).toEqual(expected);
  const disk = await waitFor(() => linux.disk('status.json').then(JSON.parse), (status) => status.operation === null);
  expect(disk.execution).toEqual(expected);
  const answer = await (await linux.submit('JSON answer')).json();
  expect(await waitFor(() => linux.job(answer.id), (value) => value.state === 'succeeded')).toMatchObject({
    text: '{"ok":true}',
  });
  const job = await (await linux.submit('tool')).json();
  expect(await waitFor(() => linux.job(job.id), (value) => value.state === 'failed')).toMatchObject({
    text: null, error: expect.stringContaining('도구'),
  });
  expect((await linux.submit('blocked')).status).toBe(503);
  expect((await linux.disk('sandbox-args.jsonl')).trim().split('\n')).toHaveLength(3);
});

it('fails diagnostic and unknown items locally and accepts the next job', async () => {
  const f = await fixture();
  await f.ready();
  for (const [prompt, error] of [
    ['unknown-item', '알 수 없는 응답(new_protocol_item)이 와서 중단했어요.'],
    ['account-model', "AI가 응답하지 못했어요: 현재 로그인한 계정에서 chart-model 모델의 medium 추론 강도를 사용할 수 없어요. (The 'chart-model' model is not supported when using Codex with a ChatGPT account.)"],
    ['account-effort', "AI가 응답하지 못했어요: 현재 로그인한 계정에서 chart-model 모델의 medium 추론 강도를 사용할 수 없어요. (Unsupported value: 'medium' is not supported with the 'chart-model' model.)"],
  ]) {
    const response = await f.submit(prompt);
    expect(response.status).toBe(202);
    const { id } = await response.json();
    expect(await waitFor(() => f.job(id), (job) => job.state === 'failed')).toMatchObject({ text: null, error });
    expect((await f.status()).execution.state).toBe('ready');
  }
  // A CLI warning item followed by a completed turn is not a failure (the NAS showed this sequence).
  for (const prompt of ['error-item', 'warning-item', 'JSON answer']) {
    const { id } = await (await f.submit(prompt)).json();
    await waitFor(() => f.job(id), (job) => job.state === 'succeeded');
  }
  expect((await f.status()).execution.state).toBe('ready');
  expect(await f.disk('status.json')).not.toContain('INTERNAL_TEST_SECRET');
}, 30_000);

it.each(['file_change', 'web_search', 'apply_patch', 'future_tool_call'])(
  'blocks on a %s item at the end of the stream',
  async (type) => {
    const f = await fixture();
    await f.ready();
    const { id } = await (await f.submit('tool-item:' + type)).json();
    expect(await waitFor(() => f.job(id), (job) => job.state === 'failed')).toMatchObject({ error: toolBlock.message });
    expect((await f.status()).execution).toEqual(toolBlock);
  },
);

it.each(['sandboxed', 'readable'])('re-probes a tool block through /unblock with a %s sandbox', async (mode) => {
  const f = await fixture({ platform: 'linux' });
  await f.ready();
  const { id } = await (await f.submit('tool')).json();
  await waitFor(() => f.job(id), (job) => job.state === 'failed');
  expect((await f.call('/unblock', 'POST', undefined, { session: false })).status).toBe(401);
  expect((await f.call('/unblock', 'POST', undefined, { header: false })).status).toBe(403);
  expect((await f.disk('sandbox-args.jsonl')).trim().split('\n')).toHaveLength(2);
  await f.write('sandbox-mode', mode);
  const response = await waitFor(() => f.call('/unblock', 'POST'), (value) => value.status === 202);
  expect(await response.json()).toEqual({ operation: 'unblock' });
  const { execution } = await f.ready();
  expect(execution.state).toBe(mode === 'sandboxed' ? 'ready' : 'blocked');
  expect((await f.disk('sandbox-args.jsonl')).trim().split('\n')).toHaveLength(3);
  expect(await f.job(id)).toMatchObject({ state: 'failed', error: toolBlock.message });
  expect((await f.submit('JSON answer')).status).toBe(mode === 'sandboxed' ? 202 : 503);
}, 30_000);

it('preserves a persisted block during startup until the sandbox probe finishes', async () => {
  const f = await fixture({
    platform: 'linux', files: { 'status.json': JSON.stringify({ execution: toolBlock }), 'hold-probe': '' },
  });
  await waitFor(() => f.disk('sandbox-args.jsonl').catch(() => ''), Boolean);
  expect((await f.status()).execution).toEqual(toolBlock);
  expect(JSON.parse(await f.disk('status.json')).execution).toEqual(toolBlock);
  await rm(join(f.dir, 'hold-probe'));
  expect((await f.ready()).execution).toEqual({ state: 'ready', isolation: 'sandbox' });
});

it('marks interrupted work failed and prunes persisted history to 20 results', async () => {
  const root = await mkdtemp(join(tmpdir(), 'gym-codex-history-'));
  const results = join(root, 'data', 'codex', 'jobs');
  roots.push(root);
  await mkdir(results, { recursive: true });
  const files = Array.from({ length: 22 }, (_, index) => {
    const id = '00000000-0000-0000-0000-' + String(index).padStart(12, '0');
    const date = new Date(Date.UTC(2025, 0, index + 1)).toISOString();
    const job = {
      id, createdAt: date, startedAt: date, finishedAt: index === 21 ? null : date,
      state: index === 21 ? 'running' : 'succeeded',
    };
    return writeFile(join(results, id + '.json'), JSON.stringify(job));
  });
  await Promise.all(files);
  const app = await createServer({ root, dist: 'public', codex: { autoInstall: false, request: async () => ({ ok: false }) } });
  serverInstances.push(app);
  await new Promise((done) => app.listen(0, '127.0.0.1', done));
  expect(await readdir(results)).toHaveLength(20);
  const recent = JSON.parse(await readFile(join(results, '00000000-0000-0000-0000-000000000021.json'), 'utf8'));
  expect(recent).toMatchObject({ state: 'failed', error: expect.stringContaining('다시 시작') });
});
