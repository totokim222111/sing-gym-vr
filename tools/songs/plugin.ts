import type { Plugin } from 'vite';
import type { IncomingMessage } from 'node:http';
import { resolve, relative, isAbsolute } from 'node:path';
import { rebuild, oneLine } from './manifest';
import { ExistingSong, maxRequest, saveFolder } from './save';

const loopback = (host: string) =>
  ['localhost', '127.0.0.1', '[::1]', '::1', '::ffff:127.0.0.1'].includes(host);
function localRequest(req: IncomingMessage) {
  try {
    const origin = new URL(req.headers.origin ?? '');
    return (
      loopback(req.socket.remoteAddress ?? '') &&
      loopback(origin.hostname) &&
      ['http:', 'https:'].includes(origin.protocol) &&
      origin.host === req.headers.host &&
      req.headers['x-song-maker'] === '1'
    );
  } catch {
    return false;
  }
}
export function songFolders(): Plugin {
  let root: string;
  const inside = (p: string) => {
    const r = relative(root, p);
    return !!r && !r.startsWith('..') && !isAbsolute(r);
  };
  return {
    name: 'song-folders',
    configResolved(config) {
      root = resolve(config.publicDir, 'songs');
    },
    buildStart() {
      rebuild(root);
    },
    configureServer(server) {
      rebuild(root);
      let timer: ReturnType<typeof setTimeout>;
      const refresh = () => {
        rebuild(root);
        server.ws.send({ type: 'custom', event: 'songs:changed' });
      };
      server.watcher.add(root);
      server.watcher.on('all', (_event, file) => {
        if (!inside(file) || /^index\.json(?:\.|$)/.test(relative(root, file))) return;
        clearTimeout(timer);
        timer = setTimeout(refresh, 160);
      });
      server.httpServer?.once('close', () => clearTimeout(timer));
      server.middlewares.use('/__songs/save', async (req, res) => {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        const reply = (code: number, msg: string) => {
          res.statusCode = code;
          res.end(JSON.stringify({ message: msg }));
        };
        if (req.method !== 'POST' || !localRequest(req))
          return reply(403, '로컬 개발 서버에서만 저장할 수 있습니다.');
        const type = req.headers['content-type'] ?? '';
        if (!type.startsWith('multipart/form-data;'))
          return reply(415, 'multipart/form-data가 필요합니다.');
        if (Number(req.headers['content-length']) > maxRequest)
          return reply(413, '전체 크기는 40 MiB 이하입니다.');
        try {
          const chunks: Buffer[] = [];
          let size = 0;
          for await (const chunk of req) {
            size += chunk.length;
            if (size > maxRequest) return reply(413, '전체 크기는 40 MiB 이하입니다.');
            chunks.push(chunk);
          }
          const data = await new Response(Buffer.concat(chunks), {
            headers: { 'Content-Type': type },
          }).formData();
          const id = data.get('id'),
            files: Record<string, Blob> = Object.create(null);
          if (typeof id !== 'string' || data.getAll('id').length !== 1) throw Error('곡 id가 필요합니다.');
          for (const [name, value] of data) {
            if (name === 'id' || name === 'replace') continue;
            if (typeof value === 'string' || name !== value.name || Object.hasOwn(files, name))
              throw Error('잘못된 파일 이름입니다.');
            files[name] = value;
          }
          await saveFolder(root, id, files, data.get('replace') === 'yes');
          clearTimeout(timer);
          refresh();
          reply(201, id);
        } catch (e) {
          if (e instanceof ExistingSong) {
            res.statusCode = 200;
            res.end(JSON.stringify({ exists: true }));
            return;
          }
          reply(400, oneLine(e));
        }
      });
    },
    hotUpdate({ file }) {
      if (inside(file)) return [];
    },
  };
}
