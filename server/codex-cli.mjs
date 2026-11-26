import { spawn } from 'node:child_process';
import { constants } from 'node:fs';
import { access, chmod, lstat, mkdir, realpath } from 'node:fs/promises';
import { dirname, join, resolve, delimiter } from 'node:path';
import { checked } from './files.mjs';

const windows = process.platform === 'win32';
const packageName = '@openai/codex';
const registry = 'https://registry.npmjs.org';
const authConfig = ['-c', 'cli_auth_credentials_store="file"'];
const disabledFeatures = [
  'shell_tool', 'unified_exec', 'shell_snapshot', 'shell_snapshot_v2', 'view_image',
  'code_mode', 'code_mode_only', 'code_mode_host', 'multi_agent', 'multi_agent_v2',
  'apps', 'plugins', 'remote_plugin', 'browser_use', 'browser_use_external', 'in_app_browser',
  'computer_use', 'image_generation', 'hooks', 'memories', 'chronicle', 'multi_env_copy_file',
  'skill_search', 'skill_mcp_dependency_install', 'tool_suggest', 'request_permissions_tool',
  'standalone_web_search', 'deferred_executor', 'daemon_auto_start', 'workspace_dependencies', 'goals',
];
const config = [
  ...authConfig,
  '-c', 'approval_policy="never"',
  '-c', 'web_search="disabled"',
  '-c', 'mcp_servers={}',
  '-c', 'tools.experimental_request_user_input.enabled=false',
  '-c', 'tools.update_plan.enabled=false',
  '-c', 'project_doc_max_bytes=0',
  '-c', 'allow_login_shell=false',
  '-c', 'shell_environment_policy.inherit="none"',
  '-c', 'check_for_update_on_startup=false',
  '-c', 'analytics.enabled=false',
  ...disabledFeatures.flatMap((name) => ['--disable', name]),
];
const profile = 'note_readonly';
const probeRan = 'note-sandbox-ran';
const probePassed = 'note-sandbox-ok';
const probeFile = '.sandbox-write-probe';
function linuxConfig(binary) {
  return [
    '-c', 'default_permissions="note_readonly"',
    '-c', 'permissions.note_readonly.filesystem={":minimal"="read",":workspace_roots"={"."="read"},' +
      JSON.stringify(binary) + '="read"}',
    '-c', 'permissions.note_readonly.network.enabled=false',
  ];
}
const modelId = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,95}$/;
const effortValues = new Set(['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra']);
// Review tool registration and test the wire format again before adding a release here.
const reviewedVersions = new Set(['0.169.0', '0.172.0']);

export async function privateDirectory(parent, name) {
  const path = join(await checked(parent), name);
  await mkdir(path, { mode: 0o700 }).catch((error) => {
    if (error.code !== 'EEXIST') throw error;
  });
  await chmod(await checked(parent, name), 0o700);
  return path;
}

export function privateEnv(home, cache) {
  const env = {
    PATH: windows ? process.env.PATH : '/usr/local/bin:/usr/bin:/bin',
    HOME: home,
    CODEX_HOME: home,
    TMPDIR: cache,
    XDG_CACHE_HOME: cache,
    XDG_CONFIG_HOME: home,
    RUST_LOG: 'off',
    NO_COLOR: '1',
    TERM: 'dumb',
  };
  if (windows) Object.assign(env, {
    SystemRoot: process.env.SystemRoot,
    SystemDrive: process.env.SystemDrive,
    USERPROFILE: home,
    APPDATA: home,
    LOCALAPPDATA: home,
    TEMP: cache,
    TMP: cache,
  });
  return env;
}

export function execArguments({ cwd, catalog, model, effort, binary }, platform = process.platform) {
  return [
    'exec', '--strict-config', '--ignore-user-config', '--ignore-rules', '--ephemeral',
    '--skip-git-repo-check', '--json', '--color', 'never', '--cd', cwd,
    ...(platform === 'linux' ? linuxConfig(binary) : ['--sandbox', 'read-only']),
    ...config,
    '-c', 'model_catalog_json=' + JSON.stringify(catalog),
    '--model', model, '-c', 'model_reasoning_effort=' + JSON.stringify(effort), '-',
  ];
}

export function installArguments(prefix, cache) {
  return [
    'install', packageName + '@latest', '--prefix', prefix, '--cache', cache,
    '--registry', registry, '--userconfig', join(cache, 'user.npmrc'),
    '--globalconfig', join(cache, 'global.npmrc'),
    '--ignore-scripts', '--no-audit', '--no-fund', '--no-progress', '--include=optional',
    '--fetch-retries=1', '--fetch-timeout=60000',
  ];
}

export function publicModel(row) {
  const { id, name, efforts, defaultEffort } = row ?? {};
  if (typeof id !== 'string' || !modelId.test(id) || !Array.isArray(efforts)) return null;
  const options = [...new Set(efforts.filter((effort) => effortValues.has(effort)))];
  if (!options.length) return null;
  return {
    id, name: typeof name === 'string' && name.length <= 120 ? name : id, efforts: options,
    defaultEffort: options.includes(defaultEffort) ? defaultEffort : options[0],
  };
}

export function catalogModels(catalog) {
  const models = new Map();
  for (const row of catalog) {
    if (row?.visibility !== 'list') continue;
    const model = publicModel({
      id: row.slug, name: row.display_name, defaultEffort: row.default_reasoning_level,
      efforts: Array.isArray(row.supported_reasoning_levels)
        ? row.supported_reasoning_levels.map((level) => level?.effort) : [],
    });
    if (model) models.set(model.id, model);
  }
  return [...models.values()].slice(0, 100);
}

export function lockedCatalog(raw, model) {
  const source = raw.find((row) => row?.slug === model.id) ?? raw.find((row) => row?.visibility === 'list');
  if (!source) throw Error('Missing CLI catalog template');
  return {
    models: [{
      ...source,
      slug: model.id,
      display_name: model.name,
      default_reasoning_level: model.defaultEffort,
      supported_reasoning_levels: model.efforts.map((effort) => ({ effort, description: effort })),
      base_instructions: 'Answer the supplied chart-studio request using the information in the prompt.',
      model_messages: null,
      shell_type: 'disabled',
      tool_mode: 'direct',
      apply_patch_tool_type: null,
      experimental_supported_tools: [],
      multi_agent_version: null,
      multi_agent_reasoning_effort: null,
      supports_search_tool: false,
      use_responses_lite: false,
      supports_experimental_context: false,
      include_skills_usage_instructions: false,
      include_plugin_usage_instructions: false,
      include_apps_usage_instructions: false,
    }],
  };
}

export function startProcess(file, args, { cwd, env, input, timeout = 30000, maxBytes = 4_000_000, onStdout }) {
  const argv = process.platform === 'linux' ? ['-c', 'umask 077; exec "$@"', 'note-cli', file, ...args] : args;
  const child = spawn(process.platform === 'linux' ? '/bin/sh' : file, argv, {
    cwd, env, windowsHide: true, detached: !windows, stdio: ['pipe', 'pipe', 'pipe'],
  });
  let stopped = null, size = 0, stdout = [], stderr = [];
  const stop = (reason = 'canceled') => {
    stopped ??= reason;
    if (!child.pid) return;
    try {
      if (windows) child.kill('SIGKILL');
      else process.kill(-child.pid, 'SIGKILL');
    } catch (error) {
      if (error.code !== 'ESRCH') child.kill('SIGKILL');
    }
  };
  const data = (chunk, stream, handler) => {
    size += chunk.length;
    if (size > maxBytes) return stop('output-limit');
    if (handler) handler(chunk, stop);
    else stream.push(chunk);
  };
  const timer = setTimeout(() => stop('timeout'), timeout);
  const done = new Promise((done) => {
    child.once('error', () => { stopped ??= 'spawn'; });
    child.once('close', (code) => {
      clearTimeout(timer);
      done({
        code, stopped,
        stdout: Buffer.concat(stdout).toString('utf8'),
        stderr: Buffer.concat(stderr).toString('utf8'),
      });
      stdout = stderr = [];
    });
  });
  child.stdout.on('data', (chunk) => data(chunk, stdout, onStdout));
  child.stderr.on('data', (chunk) => data(chunk, stderr));
  child.stdin.on('error', () => {});
  child.stdin.end(input);
  return { done, stop };
}

function semver(value) {
  return typeof value === 'string' && /^\d+\.\d+\.\d+(?:-[a-zA-Z0-9.-]+)?$/.test(value) ? value : null;
}

export function codexCli({
  home, prefix, cache, work, bin, spawnProcess = startProcess, platform = process.platform, request = fetch,
}) {
  const env = privateEnv(home, cache);
  const processes = new Set();
  let closed = false;
  const linux = platform === 'linux';
  const bundledArch = { x64: 'x86_64', arm64: 'aarch64' }[process.arch];
  const npmRoot = join(prefix, 'node_modules', '@openai');
  const managedBinary = linux
    ? join(npmRoot, 'codex-linux-' + process.arch, 'vendor', bundledArch + '-unknown-linux-musl', 'bin', 'codex')
    : join(npmRoot, 'codex', 'bin', 'codex.js');
  const direct = Boolean(bin) || linux;
  let executable = bin && /[\\/]/.test(bin) ? resolve(bin) : bin || managedBinary;
  function launch(file, args, options) {
    const { signal } = options;
    if (closed || signal?.aborted) {
      return { stop() {}, done: Promise.resolve({ code: null, stopped: 'canceled', stdout: '', stderr: '' }) };
    }
    const child = spawnProcess(file, args, options);
    const abort = () => child.stop();
    processes.add(child);
    signal?.addEventListener('abort', abort, { once: true });
    const release = () => {
      processes.delete(child);
      signal?.removeEventListener('abort', abort);
    };
    void child.done.then(release, release);
    return child;
  }
  const cli = (args, options) => launch(direct ? executable : process.execPath,
    direct ? args : [executable, ...args], { cwd: work, env, ...options });
  return {
    close() {
      closed = true;
      for (const child of processes) child.stop();
    },
    external: Boolean(bin),
    reviewed: (version) => reviewedVersions.has(version) && ['linux', 'win32'].includes(platform),
    async version(signal) {
      const result = await cli(['--version'], { signal }).done;
      const version = result.code === 0 && !result.stopped
        ? semver(/^codex-cli (\S+)\s*$/.exec(result.stdout)?.[1])
        : null;
      if (version && linux && bin) {
        const candidates = /[\\/]/.test(executable)
          ? [executable] : env.PATH.split(delimiter).map((dir) => join(dir, executable));
        for (const path of candidates) {
          const resolved = await realpath(path).catch(() => null);
          if (resolved) {
            executable = resolved;
            return version;
          }
        }
        return null;
      }
      return version;
    },
    async latest() {
      const response = await request(registry + '/@openai%2fcodex/latest', {
        signal: AbortSignal.timeout(7000), redirect: 'error',
      });
      if (!response.ok) return null;
      return semver((await response.json()).version);
    },
    install() {
      const args = installArguments(prefix, cache);
      return launch(windows ? process.execPath : 'npm',
        windows ? [join(dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js'), ...args] : args,
        { cwd: work, env, timeout: 300000 });
    },
    async loginStatus() {
      const result = await cli(['login', 'status', ...authConfig]).done;
      const output = result.stdout + '\n' + result.stderr;
      let mode = null;
      if (!result.stopped && result.code === 0) {
        if (/Logged in using ChatGPT/i.test(output)) mode = 'chatgpt';
        else if (/Logged in using (?:an? )?API key/i.test(output)) mode = 'api-key';
        else mode = 'other';
      }
      return {
        loggedIn: mode !== null,
        mode,
        error: !mode && (result.stopped || !/Not logged in/i.test(output)),
      };
    },
    login(onStdout) {
      return cli(['login', '--device-auth', ...authConfig], { onStdout, timeout: 16 * 60000 });
    },
    logout() {
      return cli(['logout', ...authConfig]);
    },
    async models(bundled = false, signal) {
      const result = await cli(
        ['debug', 'models', ...authConfig, ...(bundled ? ['--bundled'] : [])], { signal },
      ).done;
      if (result.code !== 0 || result.stopped) return [];
      try {
        const catalog = JSON.parse(result.stdout).models;
        return Array.isArray(catalog) ? catalog : [];
      } catch {
        return [];
      }
    },
    async sandbox(cwd, canary, signal) {
      if (platform === 'win32') return 'sandboxed';
      if (platform !== 'linux') return 'open';
      if (!(await access(canary, constants.R_OK).then(() => true, () => false))) return 'open';
      const result = await cli([
        // Unlike exec, sandbox can load user config. Pin the backend used by exec's defaults.
        'sandbox', '-c', 'features.use_legacy_landlock=false', ...linuxConfig(executable),
        '--permission-profile', profile, '--cd', cwd, '--',
        '/bin/sh', '-c', `printf "${probeRan}\\n" || exit 1; ` +
          'test -r /bin/sh && ! ( : < "$1" ) 2>/dev/null && ' +
          `! ( set -C; : > ${probeFile} ) 2>/dev/null && printf "${probePassed}\\n"`,
        'note-sandbox', canary,
      ], { cwd, timeout: 15000, signal }).done;
      if (result.stopped || !Number.isInteger(result.code)) return 'open';
      const noWrite = await lstat(join(cwd, probeFile)).then(() => false, (error) => error.code === 'ENOENT');
      if (!noWrite) return 'open';
      const output = result.stdout.replace(/\r\n/g, '\n').trim();
      if (result.code === 0 && output === probeRan + '\n' + probePassed) return 'sandboxed';
      if (result.code !== 0 && output === '') return 'refused';
      return 'open';
    },
    exec({ cwd, catalog, model, effort, input, timeout, onStdout, signal }) {
      return cli(execArguments({ cwd, catalog, model, effort, binary: executable }, platform),
        { cwd, input, timeout, onStdout, signal });
    },
  };
}
