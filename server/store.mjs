import { mkdir, readdir, lstat, rename, rm, link, open } from 'node:fs/promises';
import { renameSync } from 'node:fs';
import { join, extname } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { audioName, validId, noteStats, chartFile, readChart, readSongSource, importedSong, readPreview } from './song-format.mjs';
import {
  atomicJson,
  checked,
  component,
  copyFrom,
  directory,
  fail,
  jsonFile,
  readHandle,
  serial,
} from './files.mjs';

const levels = ['easy', 'normal', 'hard'];
const maxAudio = 60_000_000;
const missing = (e) => {
  if (e.code !== 'ENOENT') throw e;
  return null;
};
export function audioFile(name) {
  component(name);
  if (!audioName.test(name)) fail(400, 'MP3, OGG, M4A, WAV, FLAC 음원을 선택해 주세요.');
  return name;
}
function idCheck(id) {
  if (!validId(component(id))) fail(400, '곡 ID를 확인해 주세요.');
}
function verify(data, id, name, mode) {
  const { meta, charts, analysis, published } = data;
  if (
    !meta ||
    !charts ||
    !analysis ||
    typeof published !== 'boolean' ||
    typeof meta.title !== 'string' ||
    !meta.title.trim() ||
    meta.title.length > 100 ||
    typeof meta.artist !== 'string' ||
    meta.artist.length > 100 ||
    !(meta.duration >= 2 && meta.duration <= 900) ||
    !(meta.bpm >= 40 && meta.bpm <= 300) ||
    !Number.isFinite(meta.offset) ||
    Math.abs(meta.offset) > 5 ||
    !Object.keys(charts).length ||
    Object.keys(charts).some((key) => !levels.includes(key))
  )
    fail(400, '곡 정보와 난이도를 확인해 주세요.');
  const stats = {};
  for (const [level, c] of Object.entries(charts)) {
    if (
      !c || (c.mode ?? 'boxing') !== mode ||
      c.songId !== id ||
      c.audio !== name ||
      c.difficulty?.id !== level ||
      c.bpm !== meta.bpm ||
      c.offset !== meta.offset ||
      c.duration !== meta.duration ||
      !Array.isArray(c.notes) ||
      !c.notes.length ||
      c.notes.length > 20000 ||
      c.notes.at(-1)?.t > meta.duration
    )
      fail(400, '채보와 곡 정보가 일치하지 않아요.');
    try {
      charts[level] = readChart(c);
      stats[level] = noteStats(charts[level]);
    } catch {
      fail(400, '채보의 동작과 시간을 확인해 주세요.');
    }
  }
  return stats;
}

export async function storage(root, current) {
  const data = await directory(root, 'data'),
    songs = await directory(data, 'songs');
  const inbox = await directory(root, 'inbox');
  await directory(data, '.trash');
  await directory(inbox, '.trash');
  async function recover() {
    for (const entry of await readdir(songs, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      if (/^\.(save|seed)-[0-9a-f-]{36}$/.test(entry.name)) {
        await rm(await checked(songs, entry.name), { recursive: true });
        continue;
      }
      if (!entry.name.startsWith('.old-')) continue;
      const id = entry.name.slice(5);
      idCheck(id);
      const old = await checked(songs, entry.name);
      if (await lstat(join(songs, id)).catch(missing)) await rm(old, { recursive: true });
      else await rename(old, join(songs, id));
    }
  }
  await recover();
  if (!(await lstat(join(data, '.initialized')).catch(missing))) {
    const empty = !(await readdir(songs)).some(validId);
    if (empty || (await lstat(join(data, '.seeding')).catch(missing))) {
      await atomicJson(data, '.seeding', true);
      const release = await current();
      for (const row of await jsonFile(release, 'songs', 'index.json')) {
        idCheck(row.id);
        if (await lstat(join(songs, row.id)).catch(missing)) continue;
        const stage = await directory(songs, '.seed-' + randomUUID());
        try {
          for (const name of await readdir(await checked(release, 'songs', row.id))) {
            component(name);
            await copyFrom(release, ['songs', row.id, name], join(stage, name));
          }
          const meta = await jsonFile(stage, 'song.json');
          await atomicJson(stage, 'song.json', {
            ...meta,
            stats: row.stats,
            sword: row.sword && {stats:row.sword.stats},
            revision: 1,
            published: true,
          });
          await rename(stage, join(songs, row.id));
        } finally {
          await rm(stage, { recursive: true, force: true });
        }
      }
    }
    await atomicJson(data, '.initialized', true);
    await rm(join(data, '.seeding'), { force: true });
  }
  const metaFor = (id) => jsonFile(songs, id, 'song.json');
  const audioHashes = new Map();
  async function uploadIndex() {
    const entries = await readdir(await checked(data, 'songs'), { withFileTypes: true });
    const ids = new Set(entries.filter((d) => d.isDirectory() && validId(d.name)).map((d) => d.name).sort());
    for (const id of audioHashes.keys()) if (!ids.has(id)) audioHashes.delete(id);
    const index = [];
    for (const id of ids) {
      const row = await serial('song/' + id, async () => {
        const meta = await metaFor(id).catch(missing);
        if (!meta) return null;
        const name = audioFile(meta.audio);
        const file = await readHandle(songs, id, name);
        try {
          const { size, mtimeMs } = await file.stat();
          const cached = audioHashes.get(id);
          let sha256 = cached?.sha256;
          if (!cached || cached.name !== name || cached.size !== size || cached.mtimeMs !== mtimeMs) {
            const hash = createHash('sha256');
            for await (const chunk of file.createReadStream({ autoClose: false })) hash.update(chunk);
            sha256 = hash.digest('hex');
            audioHashes.set(id, { name, size, mtimeMs, sha256 });
          }
          return { id, title: meta.title, size, sha256 };
        } finally {
          await file.close();
        }
      });
      if (row) index.push(row);
    }
    return index;
  }
  async function rows(privateList = false) {
    const dirs = (await readdir(await checked(data, 'songs'), { withFileTypes: true })).filter(
      (d) => d.isDirectory() && validId(d.name),
    );
    const all = await Promise.all(
      dirs.map(({ name: id }) =>
        serial('song/' + id, async () => {
          const meta = await metaFor(id).catch(missing);
          if (!meta || (!privateList && meta.published === false)) return null;
          const names = (await readdir(await checked(songs, id), { withFileTypes: true }))
            .filter((e) => e.isFile())
            .map((e) => e.name);
          const path = (name) => id + '/' + encodeURIComponent(name);
          const charts = {},
            stats = {};
          const sword={charts:{},stats:{}};
          for (const d of levels) {
            const name=chartFile('sword',d);
            if(names.includes(name)){
              sword.charts[d]=path(name);
              sword.stats[d]=meta.sword?.stats?.[d] ?? noteStats(await jsonFile(songs,id,name));
            }
          }
          for (const d of levels)
            if (names.includes('chart.' + d + '.json')) {
              charts[d] = path('chart.' + d + '.json');
              stats[d] = meta.stats?.[d] ?? noteStats(await jsonFile(songs, id, 'chart.' + d + '.json'));
            }
          const { title, artist, bpm, offset, duration, environment } = meta;
          return {
            id,
            title,
            artist,
            bpm,
            offset,
            duration,
            environment,
            audio: path(audioFile(meta.audio)),
            charts,
            stats,
            ...(Object.keys(sword.charts).length && {sword}),
            cover: meta.cover && path(component(meta.cover)),
            // An imported osu! set's preview start (seconds), when it gave one.
            preview: readPreview(meta.preview),
            analysis: names.includes('analysis.json') ? path('analysis.json') : undefined,
            // Imported maps stay marked so the public Pages build can leave them out.
            ...(!privateList && importedSong(meta) && { source: meta.source }),
            ...(privateList
              ? {
                  published: meta.published !== false,
                  source: meta.source,
                  revision: meta.revision ?? 1,
                }
              : {}),
          };
        }),
      ),
    );
    return all.filter(Boolean).sort((a, b) => (a.id < b.id ? -1 : 1));
  }
  async function pending() {
    const list = await rows(true);
    const entries = (await readdir(await checked(root, 'inbox'), { withFileTypes: true })).filter(
      (e) => e.isFile() && !e.name.startsWith('.') && audioName.test(e.name),
    );
    return Promise.all(
      entries
        .sort((a, b) => a.name.localeCompare(b.name, 'ko'))
        .map(async ({ name }) => {
          const info = await lstat(await checked(inbox, name)),
            song = list.find((s) => s.source === name ||
              (importedSong(s) && name.replace(/\.[^.]+$/, '') === s.id));
          return { name, size: info.size, mtime: info.mtime, id: song?.id, published: song?.published };
        }),
    );
  }
  async function upload(req, name) {
    audioFile(name);
    if (Number(req.headers['content-length']) > maxAudio)
      fail(413, '60 MB 이하의 음원을 선택해 주세요.');
    const tmp = join(await checked(root, 'inbox'), '.upload-' + randomUUID());
    const f = await open(tmp, 'wx');
    try {
      try {
        let size = 0;
        for await (const chunk of req.iterator({ destroyOnReturn: false })) {
          size += chunk.length;
          if (size > maxAudio) fail(413, '60 MB 이하의 음원을 선택해 주세요.');
          await f.writeFile(chunk);
        }
        if (!size) fail(400, '빈 파일이에요.');
        await f.sync();
      } finally {
        await f.close();
      }
      await link(tmp, join(inbox, name)).catch((e) => {
        if (e.code === 'EEXIST') fail(409, '같은 이름의 음원이 이미 있어요.');
        throw e;
      });
    } finally {
      await rm(tmp, { force: true });
    }
  }
  async function save(id, input, { createDraft = false } = {}) {
    idCheck(id);
    return serial('song/' + id, async () => {
      if (createDraft) {
        if (await lstat(join(songs, id)).catch(missing))
          fail(409, '같은 ID의 곡이 이미 있어요. 곡 목록을 확인해 주세요.');
        input = { ...input, revision: 0, published: false };
      }
      const old = await metaFor(id).catch(missing);
      if ((old ? (old.revision ?? 1) : 0) !== input.revision)
        fail(409, '곡이 이미 있거나 바뀌었어요. 목록에서 다시 열어 주세요.');
      // `source` names the inbox audio a song was made from; an imported map keeps
      // its provenance object there instead (validated, never a file name).
      const origin = input.meta?.source !== undefined
        ? (() => { try { return readSongSource(input.meta.source); } catch { fail(400, '가져온 맵 정보를 확인해 주세요.'); } })()
        : importedSong(old) ? old.source : undefined;
      const source = importedSong(old) ? undefined : old?.source ?? input.source;
      if (source !== undefined) audioFile(source);
      const audio = old ? audioFile(old.audio) : 'audio' + extname(audioFile(source)).toLowerCase();
      if(!input.charts && !input.sword?.charts)fail(400,'채보를 확인해 주세요.');
      if(input.sword!==undefined && !input.sword?.charts)fail(400,'소드 채보를 확인해 주세요.');
      const groups={boxing:input.charts,sword:input.sword?.charts}, stats={};
      // A sword-only package may carry the empty legacy boxing map.
      if(groups.sword && groups.boxing && typeof groups.boxing==='object' &&
        !Array.isArray(groups.boxing) && !Object.keys(groups.boxing).length)groups.boxing=undefined;
      for(const mode of ['boxing','sword']){
        if(!groups[mode] && old){
          const saved={};
          for(const d of levels){
            const c=await jsonFile(songs,id,chartFile(mode,d)).catch(missing);
            if(c)saved[d]=c;
          }
          if(Object.keys(saved).length)groups[mode]=saved;
        }
        if(groups[mode])stats[mode]=verify({...input,charts:groups[mode]},id,audio,mode);
      }
      const revision = (old?.revision ?? (old ? 1 : 0)) + 1;
      const stage = await directory(songs, '.save-' + randomUUID());
      const dest = join(songs, id),
        backup = join(songs, '.old-' + id);
      try {
        if (old) await copyFrom(songs, [id, audio], join(stage, audio));
        else {
          if ((await lstat(await checked(inbox, source))).size > maxAudio)
            fail(413, '60 MB 이하의 음원을 선택해 주세요.');
          await copyFrom(inbox, [source], join(stage, audio));
        }
        if (old?.cover) await copyFrom(songs, [id, component(old.cover)], join(stage, old.cover));
        const { title, artist, bpm, duration, offset, environment } = input.meta;
        await atomicJson(stage, 'song.json', {
          title,
          artist,
          bpm,
          duration,
          offset,
          environment,
          audio,
          source: origin ?? source,
          preview: readPreview(input.meta.preview) ?? (input.meta.preview === undefined ? readPreview(old?.preview) : undefined),
          revision,
          cover: old?.cover,
          stats: stats.boxing ?? {},
          sword: stats.sword && {stats:stats.sword},
          published: input.published,
        });
        await atomicJson(stage, 'analysis.json', input.analysis);
        for(const [mode,charts] of Object.entries(groups))
          for(const [d,c] of Object.entries(charts??{}))await atomicJson(stage,chartFile(mode,d),c);
        if (old) renameSync(dest, backup);
        try {
          renameSync(stage, dest);
        } catch (e) {
          if (old) renameSync(backup, dest);
          throw e;
        }
        if (old) await rm(backup, { recursive: true });
      } finally {
        await rm(stage, { recursive: true, force: true });
      }
      return { id, revision };
    });
  }
  async function modify(id, input, remove) {
    idCheck(id);
    return serial('song/' + id, async () => {
      const meta = await metaFor(id);
      if (input.revision !== (meta.revision ?? 1))
        fail(409, '곡이 바뀌었어요. 목록을 새로 열어 주세요.');
      if (remove)
        await rename(
          await checked(songs, id),
          join(await checked(data, '.trash'), randomUUID() + '-' + id),
        );
      else {
        if (typeof input.published !== 'boolean') fail(400, '공개 상태를 확인해 주세요.');
        await atomicJson(await checked(songs, id), 'song.json', {
          ...meta,
          revision: input.revision + 1,
          published: input.published,
        });
      }
      return { ok: true };
    });
  }
  async function songFile(id, name, privateRead) {
    idCheck(id);
    component(name);
    return serial('song/' + id, async () => {
      const meta = await metaFor(id);
      if (!privateRead && meta.published === false) fail(404, '곡이 없어요.');
      if (
        ![
          meta.audio,
          meta.cover,
          'analysis.json',
          ...levels.flatMap(d=>[chartFile('boxing',d),chartFile('sword',d)]),
        ].includes(name) &&
        name !== 'song.json'
      )
        fail(404, '파일이 없어요.');
      return readHandle(songs, id, name);
    });
  }
  return {
    data,
    inbox,
    rows,
    uploadIndex,
    pending,
    upload,
    save,
    modify,
    songFile,
    async removeInbox(name) {
      audioFile(name);
      await rename(
        await checked(inbox, name),
        join(await checked(inbox, '.trash'), randomUUID() + '-' + name.slice(-48)),
      );
    },
  };
}
