import http from 'node:http';
import { watch } from 'node:fs';
import { readFile, readlink } from 'node:fs/promises';
import { resolve, dirname, join, extname, relative, isAbsolute, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { checked, component, fail, payload, readHandle, send } from './files.mjs';
import { authentication, authPage } from './auth.mjs';
import { storage, audioFile } from './store.mjs';
import { createCodex } from './codex-service.mjs';
import { uploadKey } from './upload-key.mjs';

const types = {
  html: 'text/html; charset=utf-8',
  js: 'text/javascript',
  css: 'text/css',
  json: 'application/json',
  webp: 'image/webp',
  png: 'image/png',
  jpg: 'image/jpeg',
  svg: 'image/svg+xml',
  woff2: 'font/woff2',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  ogg: 'audio/ogg',
  opus: 'audio/ogg',
  wav: 'audio/wav',
  flac: 'audio/flac',
  glb: 'model/gltf-binary',
};
async function serve(req, res, file, name, cache = 'no-cache') {
  try {
    const { size } = await file.stat();
    const headers = {
      'Content-Type': types[extname(name).slice(1).toLowerCase()] ?? 'application/octet-stream',
      'Cache-Control': cache,
      'Accept-Ranges': 'bytes',
    };
    const range = req.headers.range;
    let start = 0,
      end = size - 1;
    if (range) {
      const m = /^bytes=(\d*)-(\d*)$/.exec(range);
      if (m?.[1]) {
        start = Number(m[1]);
        if (m[2]) end = Math.min(end, Number(m[2]));
      } else if (m?.[2]) start = Math.max(0, size - Number(m[2]));
      if (
        !m ||
        !(m[1] || m[2]) ||
        start > end ||
        !Number.isSafeInteger(start) ||
        !Number.isSafeInteger(end)
      ) {
        res.setHeader('Content-Range', 'bytes */' + size);
        fail(416, '요청한 구간을 읽을 수 없어요.');
      }
      headers['Content-Range'] = `bytes ${start}-${end}/${size}`;
    }
    headers['Content-Length'] = end - start + 1;
    res.writeHead(range ? 206 : 200, headers);
    if (req.method === 'HEAD' || !size) {
      res.end();
      await file.close();
      return;
    }
    const stream = file.createReadStream({ start, end });
    res.on('close', () => stream.destroy());
    stream.on('error', () => res.destroy());
    stream.pipe(res);
  } catch (e) {
    await file.close();
    throw e;
  }
}
export async function createServer({
  root = process.env.NAS_ROOT ?? '/srv',
  dist = process.env.NAS_DIST,
  start = Date.now(),
  codex,
} = {}) {
  root = resolve(root);
  const privatePath = join(root, 'data').toLowerCase();
  function publicPath(file) {
    const rel = relative(privatePath, file.toLowerCase());
    if (!rel || (!isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + sep)))
      fail(404, '파일을 찾을 수 없어요.');
    return file;
  }
  async function current() {
    if (dist) return checked(publicPath(resolve(dist)));
    const target = await readlink(join(root, 'current'));
    if (!/^releases\/[\w-]+$/.test(target)) fail(503, '현재 릴리스를 확인해 주세요.');
    return checked(root, ...target.split('/'));
  }
  const store = await storage(root, current),
    auth = await authentication(store.data, start),
    key = await uploadKey(store.data),
    ai = await createCodex(store.data, codex);
  const app = http.createServer({ requestTimeout: 120000, headersTimeout: 15000 }, async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('X-Frame-Options', 'DENY');
    try {
      let paths;
      try {
        const raw = req.url.split('?')[0];
        if (!raw.startsWith('/') || raw.includes('//')) fail(400, '주소를 확인해 주세요.');
        paths = raw
          .slice(1)
          .replace(/\/$/, '')
          .split('/')
          .filter(Boolean)
          .map((p) => component(decodeURIComponent(p)));
      } catch {
        fail(400, '허용되지 않은 주소예요.');
      }
      const [first, second, op, id, last] = paths,
        len = paths.length,
        method = req.method;
      const read = method === 'GET' || method === 'HEAD';
      if (first === 'favicon.ico' && len === 1 && read) {
        res.writeHead(204, { 'Cache-Control': 'public, max-age=86400' });
        return res.end();
      }
      if (first === 'api' && second === 'health' && len === 2 && read)
        return send(res, {
          version: 'nas-1',
          songs: (await store.rows()).length,
          inbox: (await store.pending()).length,
        });
      if (first === 'api' && second === 'upload') {
        const check = len === 3 && op === 'check' && method === 'GET';
        const sendAudio = len === 4 && op === 'audio' && method === 'PUT';
        const sendSong = len === 4 && op === 'songs' && method === 'PUT';
        if (!(check || sendAudio || sendSong)) fail(404, '요청한 기능이 없어요.');
        await key.authorize(req);
        if (check) return send(res, { ok: true, songs: await store.uploadIndex() });
        if (sendAudio) {
          await store.upload(req, id);
          return send(res, { ok: true }, 201);
        }
        return send(res, await store.save(id, await payload(req, 24_000_000), { createDraft: true }));
      }
      if (first === 'api' && second === 'note') {
        if (!read && req.headers['x-note'] !== '1') fail(403, '스튜디오에서 다시 시도해 주세요.');
        if (len === 3 && method === 'POST' && ['login', 'setup', 'password', 'logout'].includes(op))
          return await auth.action(req, res, op);
        if (!auth.session(req)) fail(401, '먼저 로그인해 주세요.');
        if (len === 3 && op === 'upload-key') {
          if (req.headers['x-note'] !== '1') fail(403, '스튜디오에서 다시 시도해 주세요.');
          if (method === 'GET') return send(res, key.info());
          if (method === 'POST') return send(res, await key.replace(), 201);
          if (method === 'DELETE') return send(res, await key.remove());
        }
        if (op === 'ai') return await ai.handle(req, res, paths.slice(3));
        if (op === 'session' && len === 3 && read) {
          const config = await readFile(join(store.data, 'studio-config.json'), 'utf8')
            .then(JSON.parse, (error) => { if (error.code === 'ENOENT') return {}; throw error; });
          return send(res, { authenticated: true, inboxPath: process.env.NAS_INBOX_PATH ?? config.inboxPath ?? '' });
        }
        if (op === 'inbox') {
          if (len === 3 && read) return send(res, await store.pending());
          if (len === 4) {
            audioFile(id);
            if (read) return await serve(req, res, await readHandle(store.inbox, id), id, 'no-store');
            if (method === 'PUT') {
              await store.upload(req, id);
              return send(res, { ok: true }, 201);
            }
            if (method === 'DELETE') {
              await store.removeInbox(id);
              return send(res, { ok: true });
            }
          }
        }
        if (op === 'songs') {
          if (len === 3 && read) return send(res, await store.rows(true));
          if (len === 5 && read)
            return await serve(req, res, await store.songFile(id, last, true), last, 'no-store');
          if (len === 4 && method === 'PUT')
            return send(res, await store.save(id, await payload(req, 24_000_000)));
          if (len === 4 && ['PATCH', 'DELETE'].includes(method))
            return send(res, await store.modify(id, await payload(req), method === 'DELETE'));
        }
        fail(404, '요청한 기능이 없어요.');
      }
      if (!read) fail(405, '허용되지 않은 요청이에요.');
      if (first === 'songs') {
        if (len === 2 && second === 'index.json') {
          res.setHeader('Content-Type', 'application/json');
          res.setHeader('Cache-Control', 'no-cache');
          return res.end(JSON.stringify(await store.rows()));
        }
        if (len === 3) return await serve(req, res, await store.songFile(second, op, false), op);
        fail(404, '곡이 없어요.');
      }
      const note = first?.toLowerCase() === 'note';
      if (note) {
        if (!auth.session(req)) return authPage(res, await auth.mode(req));
        if (len === 2 && second === 'password') return authPage(res, 'password');
        if (len === 1) paths.push('index.html');
      }
      if (!len) paths = ['index.html'];
      if (first === 'hiit' && len === 1) paths.push('index.html');
      if (first && ['songs', 'api'].includes(first.toLowerCase())) fail(404, '주소를 확인해 주세요.');
      const name = paths.at(-1);
      const site = await current();
      publicPath(resolve(site, ...paths));
      await serve(
        req,
        res,
        await readHandle(site, ...paths),
        name,
        note
          ? 'no-store'
          : first === 'assets' && /-[A-Za-z0-9_-]{8}\.[a-z0-9]+$/.test(name)
            ? 'public, max-age=31536000, immutable'
            : 'no-cache',
      );
    } catch (e) {
      if (res.headersSent) {
        res.destroy();
        return;
      }
      const code = e.status ?? (['ENOENT', 'ENOTDIR'].includes(e.code) ? 404 : 500);
      if (code === 500) console.error(e);
      send(
        res,
        {
          message: e.status
            ? e.message
            : code === 404
              ? '파일을 찾을 수 없어요.'
              : '서버에서 처리하지 못했어요.',
        },
        code,
      );
    }
  });
  app.once('close', () => { app.codexClosed = ai.close(); });
  return app;
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const app = await createServer();
  app.listen(Number(process.env.PORT ?? 8080), process.env.HOST ?? '0.0.0.0', () =>
    console.log('VR GYM', app.address().port),
  );
  const directory = dirname(fileURLToPath(import.meta.url));
  let timer;
  const stop = () => {
    watcher.close();
    clearTimeout(timer);
    app.close();
    setTimeout(() => process.exit(0), 5000).unref();
  };
  process.once('SIGTERM', stop);
  process.once('SIGINT', stop);
  const watcher = watch(directory, (_event, name) => {
    if (!name?.endsWith('.mjs')) return;
    clearTimeout(timer);
    timer = setTimeout(stop, 750);
  });
}
