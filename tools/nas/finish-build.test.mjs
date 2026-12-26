import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { importedRow } from '../songs/imported.mjs';

const imported = [
  { id: 'mapped-b', title: 'BeatSaver 가져온 곡', source: { kind: 'beatsaver' } },
  { id: 'mapped-o', title: 'osu! 가져온 곡', source: { kind: 'osu' } },
  { id: 'bs-1a0b6' }, { id: 'bs-x0123456789' }, { id: 'osu-332532' }, { id: 'osu-x0123456789' },
];
const originals = [{ id: 'best-song' }, { id: 'osu-lesson' }, { id: 'own', source: 'inbox.mp3' }];

it('출처와 생성 ID로 가져온 곡을 판별한다', () => {
  expect(imported.every(importedRow)).toBe(true);
  expect(originals.some(importedRow)).toBe(false);
});

it('공개 빌드는 가져온 곡의 이름을 알려 주고 실패한다', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'vr-gym-public-'));
  const build = join(cwd, '.local', 'dist-public');
  const songs = join(build, 'songs');
  const script = fileURLToPath(new URL('./finish-build.mjs', import.meta.url));
  const finish = () => spawnSync(process.execPath, [script, 'public'], { cwd, encoding: 'utf8' });
  try {
    mkdirSync(join(build, 'assets', 'coach'), { recursive: true });
    mkdirSync(songs);
    mkdirSync(join(build,'hiit'));
    writeFileSync(join(build,'hiit','index.html'),'<title>HIIT</title>');
    writeFileSync(join(build, 'index.html'), '<title>VR Gym</title>');
    for (const folder of ['models/hiit', 'voice-hiit']) mkdirSync(join(build, folder), { recursive: true });
    expect(finish().status).toBe(0);
    for (const folder of ['models/hiit', 'voice-hiit']) expect(existsSync(join(build, folder))).toBe(true);
    writeFileSync(join(songs, 'index.json'), JSON.stringify(originals));
    expect(finish().status).toBe(0);
    writeFileSync(join(songs, 'index.json'), JSON.stringify([...originals, ...imported]));
    const result = finish();
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('가져온 BeatSaver/osu! 채보는 개발 서버 또는 자체 호스팅 서버에서만 사용할 수 있어요.');
    for (const row of imported) expect(result.stderr).toContain(row.title ? `${row.title} (${row.id})` : row.id);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
