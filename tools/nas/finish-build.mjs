import { readFile, readdir, rename, mkdir, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { rolldown } from 'rolldown';
import { importedRow } from '../songs/imported.mjs';

const nas = process.argv[2] === 'nas';
const root = nas ? '.local/dist-nas' : '.local/dist-public';
if (!nas) {
  const index = await readFile(join(root, 'songs/index.json'), 'utf8').catch((error) => {
    if (error.code !== 'ENOENT') throw error;
    return '[]';
  });
  const imported = JSON.parse(index).filter(importedRow);
  if (imported.length) {
    const songs = imported.map(({ id, title }) => title ? `${title} (${id})` : id);
    throw Error('가져온 BeatSaver/osu! 채보는 개발 서버 또는 자체 호스팅 서버에서만 사용할 수 있어요.\n' +
      songs.join('\n'));
  }
}
// Both editions ship the same workout. The chart studio stays on the private server.
for (const path of ['assets/coach-vector', 'environments-vector'])
  await rm(join(root, path), { recursive: true, force: true });
// The sample portrait viewer owns the illustration and expression sheets. The HUD reads eight tiles.
const coachRoot = join(root, 'assets/coach');
await rm(join(coachRoot, 'manifest.json'), { force: true });
const hudTile =
  /^chatjip\/chibi\/(expr\/(deadpan|smug|delight|shock|apology)|pose\/(cheer|praise|finish))\.png$/;
for (const file of await readdir(coachRoot, { recursive: true, withFileTypes: true })) {
  if (!file.isFile()) continue;
  const path = join(file.parentPath, file.name);
  const relative = path.slice(coachRoot.length + 1).replaceAll('\\', '/');
  // The previous rig is a build input for the gloves. Ship only the active atlas.
  if (/^[^/]+\/(chibi|illustration|rig)\//.test(relative) && !hudTile.test(relative)) await rm(path);
}
if (nas) {
  await mkdir(join(root, 'note'), { recursive: true });
  await rename(join(root, 'chart-maker.html'), join(root, 'note/index.html'));
  // Ship the same format validator and statistics as the game. Node needs no packages at runtime.
  const build = await rolldown({ input: 'tools/nas/song-format.ts', platform: 'node' });
  try {
    await build.write({ file: 'server/song-format.mjs', format: 'esm' });
  } finally {
    await build.close();
  }
}
const files = (await readdir(root, { recursive: true, withFileTypes: true })).filter((f) => f.isFile());
const pages = files
  .filter((f) => f.name.endsWith('.html'))
  .map((f) =>
    join(f.parentPath, f.name)
      .replaceAll('\\', '/')
      .slice(root.length + 1),
  )
  .sort();
const studio = files.filter((f) => /chartmaker/i.test(f.name) && f.name.endsWith('.js'));
if (pages.join(',') !== (nas ? 'hiit/index.html,index.html,note/index.html' : 'hiit/index.html,index.html') || (!nas && studio.length))
  throw Error('배포 페이지 또는 채보 청크 검사 실패');
const sizes = await Promise.all(files.map((f) => stat(join(f.parentPath, f.name))));
if (!nas) {
  const errors = [];
  if (files.length > 20_000) errors.push(`파일 ${files.length}개 (최대 20,000개)`);
  for (const [i, file] of files.entries()) {
    if (sizes[i].size > 25 * 1024 * 1024) {
      const path = join(file.parentPath, file.name).slice(root.length + 1);
      errors.push(`${path} · ${sizes[i].size.toLocaleString('ko-KR')}바이트 (최대 25 MiB)`);
    }
  }
  if (errors.length) throw Error('Cloudflare Pages 용량 한도를 초과했어요.\n' + errors.join('\n'));
}
console.log(
  root,
  pages.join(', '),
  '· chartMaker JS',
  studio.length,
  '·',
  files.length,
  'files ·',
  sizes.reduce((sum, f) => sum + f.size, 0),
  'bytes',
);
