import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const root = fileURLToPath(new URL('../../', import.meta.url));
const venv = resolve(root, '.local/vector-venv');
const windows = process.platform === 'win32';
const python = resolve(venv, windows ? 'Scripts/python.exe' : 'bin/python');
const requirements = resolve(root, 'tools/vectorize/requirements.txt');
const stamp = resolve(venv, 'installed-requirements.txt');

function run(command, args) {
  const result = spawnSync(command, args, { cwd: root, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}

if (!existsSync(python)) {
  run(process.env.VECTOR_PYTHON || (windows ? 'python' : 'python3'), ['-m', 'venv', venv]);
}
const manifest = readFileSync(requirements, 'utf8');
if (!existsSync(stamp) || readFileSync(stamp, 'utf8') !== manifest) {
  run(python, ['-m', 'pip', 'install', '--disable-pip-version-check', '-r', requirements]);
  writeFileSync(stamp, manifest);
}
run(python, ['-E', '-s', '-X', 'utf8', resolve(root, 'tools/vectorize/main.py'), ...process.argv.slice(2)]);
