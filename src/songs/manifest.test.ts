import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { rebuild } from '../../tools/songs/manifest';
import { saveFolder } from '../../tools/songs/save';

let parent: string, root: string, dir: string;
const chart = {
  format: 2,
  songId: 'studio',
  audio: 'Kick Drum.ogg',
  duration: 30,
  bpm: 120,
  offset: 0,
  difficulty: { id: 'easy' },
  notes: [
    { k: 'punch', b: 0, t: 0, dir: 'F', hand: 'R', col: 1, row: 'mid' },
    { k: 'guard', b: 20, t: 10, count: 4, interval: 0.25 },
  ],
};
const write = (name: string, obj: unknown) => writeFileSync(join(dir, name), JSON.stringify(obj));
beforeEach(() => {
  parent = mkdtempSync(join(tmpdir(), 'gym-songs-'));
  root = join(parent, 'songs');
  dir = join(root, 'studio');
  mkdirSync(dir, { recursive: true });
});
afterEach(() => rmSync(parent, { recursive: true, force: true }));
describe('song folder manifest', () => {
  it('discovers metadata-free audio, relative URLs and guard hit counts, then removes stale rows', () => {
    writeFileSync(join(dir, chart.audio), 'OggS');
    write('chart.easy.json', chart);
    const warnings: string[] = [];
    const [entry] = rebuild(root, (msg) => warnings.push(msg));
    expect(warnings.length).toBe(1);
    expect(entry.title).toBe('Kick Drum');
    expect(entry.audio).toBe('studio/Kick%20Drum.ogg');
    expect(entry.stats.easy).toEqual({ notes: 2, hpm: 10, bodyMoves: 1, peakHPM: 24, kcalPerKg: expect.closeTo(0.0239067, 6) });
    expect(entry.charts).toEqual({ easy: 'studio/chart.easy.json' });
    expect(JSON.parse(readFileSync(join(root, 'index.json'), 'utf8'))).toEqual([
      JSON.parse(JSON.stringify(entry)),
    ]);
    rmSync(join(dir, 'chart.easy.json'));
    expect(rebuild(root, (m) => warnings.push(m))).toEqual([]);
    expect(warnings.at(-1)).toContain('채보');
  });
  it('isolates invalid metadata, JSON, notes and unsafe paths', () => {
    writeFileSync(join(dir, chart.audio), 'OggS');
    write('chart.easy.json', chart);
    const warnings: string[] = [];
    for (const bad of [{ audio: '../studio/Kick Drum.ogg' }, null, { duration: -1 }]) {
      write('song.json', bad);
      expect(rebuild(root, (m) => warnings.push(m))).toEqual([]);
    }
    rmSync(join(dir, 'song.json'));
    write('chart.easy.json', { ...chart, notes: [{ k: 'fake', b: 0, t: 0 }] });
    expect(rebuild(root, (m) => warnings.push(m))).toEqual([]);
    writeFileSync(join(dir, 'chart.easy.json'), '{');
    expect(rebuild(root, (m) => warnings.push(m))).toEqual([]);
    expect(warnings.every((w) => w.startsWith('[songs] studio') && !w.includes('\n'))).toBe(true);
  });
  it('rejects traversal, duplicate destinations and invalid bytes without publishing files', async () => {
    const files = { 'audio.mp3': new Blob(['garbage']), 'song.json': new Blob(['{}']) };
    for (const id of ['../new', 'con', 'studio', 'new'])
      await expect(saveFolder(root, id, files)).rejects.toThrow();
    expect(rebuild(root, () => {})).toEqual([]);
  });
  it('replaces a confirmed song only after validation and keeps its cover and other assets', async () => {
    const id = 'replace-test',
      target = join(root, id);
    const meta = { title: '테스트', artist: '원본', bpm: 120, duration: 30, offset: 0, audio: 'audio.ogg' };
    const files = {
      'audio.ogg': new Blob(['OggS-original']),
      'song.json': new Blob([JSON.stringify(meta)]),
      'chart.easy.json': new Blob([JSON.stringify({ ...chart, songId: id, audio: 'audio.ogg' })]),
    };
    await saveFolder(root, id, files);
    writeFileSync(join(target, 'cover.webp'), 'original cover');
    writeFileSync(join(target, 'credits.txt'), 'credits');
    await expect(
      saveFolder(root, id, { ...files, 'audio.ogg': new Blob(['bad']) }, true),
    ).rejects.toThrow();
    expect(readFileSync(join(target, 'audio.ogg'), 'utf8')).toBe('OggS-original');
    await saveFolder(root, id, { ...files, 'audio.ogg': new Blob(['OggS-new']) }, true);
    expect(readFileSync(join(target, 'audio.ogg'), 'utf8')).toBe('OggS-new');
    expect(readFileSync(join(target, 'credits.txt'), 'utf8')).toBe('credits');
    expect(JSON.parse(readFileSync(join(target, 'song.json'), 'utf8')).cover).toBe('cover.webp');
  });
});
