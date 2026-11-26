import { spawnSync } from 'node:child_process';
const run = spawnSync('python', ['-I', 'tools/pack.py'], {
  env: { ...process.env, SONGS_OUT_DIR: '.local/dist-public' },
  stdio: 'inherit',
});
process.exitCode = run.status ?? 1;
