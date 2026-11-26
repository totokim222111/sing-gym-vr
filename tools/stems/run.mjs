import { spawnSync } from 'node:child_process';
import { stemsPython } from './python.mjs';

const python = stemsPython();
if (!python) throw Error('악기 분리 도우미를 설치하려면 npm run stems:setup을 실행해 주세요.');
const [mode, ...args] = process.argv.slice(2);
const script = mode === 'file' ? 'separate.py' : 'server.py';
const result = spawnSync(python, ['-B', '-X', 'utf8', `tools/stems/${script}`, ...args], { stdio: 'inherit' });
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
