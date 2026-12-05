import {
  cpSync,
  readFileSync,
  readdirSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  renameSync,
  rmdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { validId } from '../../src/songs/format';
import { inspectFolder } from './manifest';

export const maxAudio = 25 * 1024 * 1024,
  maxRequest = 40 * 1024 * 1024;
const permitted =
  /^(?:audio\.(?:mp3|ogg|m4a|wav|flac)|song\.json|analysis\.json|chart\.(?:sword\.)?(?:easy|normal|hard)\.json)$/;
function audioSignature(name: string, b: Buffer) {
  if (name.endsWith('.mp3'))
    return b.toString('ascii', 0, 3) === 'ID3' || (b[0] === 255 && (b[1] & 224) === 224);
  if (name.endsWith('.ogg')) return b.toString('ascii', 0, 4) === 'OggS';
  if (name.endsWith('.m4a')) return b.toString('ascii', 4, 8) === 'ftyp';
  if (name.endsWith('.flac')) return b.toString('ascii', 0, 4) === 'fLaC';
  return b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WAVE';
}
export class ExistingSong extends Error {}
export async function saveFolder(root: string, id: string, files: Record<string, Blob>, replace = false) {
  if (!validId(id)) throw Error('유효한 곡 id가 필요합니다.');
  const folder = join(root, id);
  if (realpathSync(root) !== resolve(root) || lstatSync(root).isSymbolicLink())
    throw Error('곡 루트 링크는 허용되지 않습니다.');
  if (existsSync(folder) && !replace) throw new ExistingSong('같은 이름의 곡이 있습니다.');
  const entries = Object.entries(files);
  if (
    !entries.some(([n]) => n === 'song.json') ||
    entries.filter(([n]) => n.startsWith('audio.')).length !== 1 ||
    entries.reduce((n, [, blob]) => n + blob.size, 0) > maxRequest
  )
    throw Error('곡 구성 또는 전체 크기가 올바르지 않습니다.');
  const container = dirname(root);
  const parent =
    basename(container) === 'public'
      ? join(dirname(container), '.local', 'song-staging')
      : join(container, '.song-staging');
  mkdirSync(parent, { recursive: true });
  if (realpathSync(parent) !== resolve(parent)) throw Error('임시 폴더 경로가 올바르지 않습니다.');
  const temp = mkdtempSync(join(parent, 'song-'));
  try {
    for (const [name, blob] of entries) {
      const isAudio = name.startsWith('audio.');
      if (!permitted.test(name) || !blob.size || blob.size > (isAudio ? maxAudio : 8 * 1024 * 1024))
        throw Error('허용되지 않는 파일 또는 크기 · ' + name);
      const bytes = Buffer.from(await blob.arrayBuffer());
      if (isAudio && !audioSignature(name, bytes)) throw Error('오디오 형식이 확장자와 다릅니다.');
      if (!isAudio) JSON.parse(bytes.toString('utf8'));
      writeFileSync(join(temp, name), bytes, { flag: 'wx' });
    }
    const incoming=inspectFolder(temp, id);
    const lock = join(parent, id + '.lock'),
      backup = temp + '-previous';
    try {
      mkdirSync(lock);
    } catch {
      throw Error('이 곡을 저장하고 있습니다. 잠시 후 다시 시도하세요.');
    }
    try {
      const existing = existsSync(folder);
      if (existing) {
        if (!replace) throw new ExistingSong('같은 이름의 곡이 있습니다.');
        if (lstatSync(folder).isSymbolicLink() || realpathSync(folder) !== resolve(folder))
          throw Error('이 곡 폴더에는 저장할 수 없습니다.');
        const previous = inspectFolder(folder, id);
        const oldAudio = decodeURIComponent(previous.audio.slice(id.length + 1));
        for (const name of readdirSync(folder)) {
          const sibling=name.startsWith('chart.sword.')?!incoming.sword:
            name.startsWith('chart.')&&!Object.keys(incoming.charts).length;
          if (name === oldAudio || (permitted.test(name)&&!sibling)) continue;
          cpSync(join(folder, name), join(temp, name), { recursive: true, verbatimSymlinks: true });
        }
        if (previous.cover) {
          const path = join(temp, 'song.json');
          const meta = JSON.parse(readFileSync(path, 'utf8'));
          meta.cover ??= decodeURIComponent(previous.cover.slice(id.length + 1));
          writeFileSync(path, JSON.stringify(meta));
        }
        inspectFolder(temp, id);
      }
      for (let attempt = 0; ; attempt++) {
        try {
          if (existing) renameSync(folder, backup);
          try {
            renameSync(temp, folder);
          } catch (error) {
            if (existing) renameSync(backup, folder);
            throw error;
          }
          break;
        } catch (e) {
          if (
            attempt >= 8 ||
            !['EBUSY', 'EPERM', 'EACCES'].includes((e as NodeJS.ErrnoException).code ?? '')
          )
            throw e;
          // Windows readers can briefly hold directory handles while indexing new files.
          await delay(40 * (attempt + 1));
        }
      }
      if (existing) rmSync(backup, { recursive: true, maxRetries: 3 });
    } finally {
      rmdirSync(lock);
    }
  } finally {
    rmSync(temp, { recursive: true, force: true, maxRetries: 3 });
    try {
      rmdirSync(parent);
    } catch {
      /* Another save is staging. */
    }
  }
}
