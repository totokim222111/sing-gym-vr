import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { stemsPython } from './python.mjs';

const output = '.local/send-web/send.html';
const sources = ['send.html', 'vite.config.ts', 'package.json', 'package-lock.json', 'src', 'public/fonts'];
function changed(path, since) {
  const info = statSync(path);
  if (info.isDirectory()) return readdirSync(path).some((name) => changed(join(path, name), since));
  return info.mtimeMs > since;
}
const python = stemsPython();
if (!python) {
  console.error('악기 분리 도우미를 설치하려면 이 PC에서 npm run stems:setup을 실행해 주세요.');
  process.exit(1);
}
if (!existsSync(output) || sources.some((path) => changed(path, statSync(output).mtimeMs))) {
  const build = spawnSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--mode', 'send'], { stdio: 'inherit' });
  if (build.status !== 0) process.exit(build.status ?? 1);
}
const helper = spawn(python, ['-B', '-X', 'utf8', 'tools/stems/server.py', '--open-send', ...process.argv.slice(2)], { stdio: 'inherit' });
helper.on('error', () => {
  console.error('악기 분리 도우미를 시작하지 못했어요. npm run stems:setup으로 설치 상태를 확인해 주세요.');
  process.exitCode = 1;
});
helper.on('exit', (code) => { process.exitCode = code ?? 1; });
