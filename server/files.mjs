import { constants as C } from 'node:fs';
import { lstat, mkdir, open, rename, rm } from 'node:fs/promises';
import { resolve, join, relative, isAbsolute, sep, parse } from 'node:path';
import { randomUUID } from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import { setTimeout as delay } from 'node:timers/promises';

export function fail(status, message) {
  throw Object.assign(Error(message), { status });
}
export function component(name) {
  if (
    typeof name !== 'string' ||
    !name ||
    name.startsWith('.') ||
    /[<>:"/\\|?*\x00-\x1f\x7f]/.test(name) ||
    /[. ]$/.test(name) ||
    Buffer.byteLength(name) > 240 ||
    /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name)
  )
    fail(400, '파일 이름을 확인해 주세요.');
  return name;
}
export async function checked(root, ...parts) {
  const path = resolve(root, ...parts),
    rel = relative(root, path);
  if (rel === '..' || rel.startsWith('..' + sep) || isAbsolute(rel))
    fail(403, '허용되지 않은 경로예요.');
  let current = parse(path).root;
  for (const name of path.slice(current.length).split(sep).filter(Boolean)) {
    current = join(current, name);
    if ((await lstat(current)).isSymbolicLink()) fail(403, '심볼릭 링크는 열 수 없어요.');
  }
  return path;
}
export async function directory(root, name) {
  const path = join(await checked(root), name);
  await mkdir(path).catch((e) => {
    if (e.code !== 'EEXIST') throw e;
  });
  return checked(root, name);
}
export async function readHandle(root, ...parts) {
  const file = await open(
    await checked(root, ...parts),
    C.O_RDONLY | (C.O_NOFOLLOW ?? 0) | (C.O_NONBLOCK ?? 0),
  );
  if ((await file.stat()).isFile()) return file;
  await file.close();
  fail(404, '파일이 없어요.');
}
export async function jsonFile(root, ...parts) {
  const f = await readHandle(root, ...parts);
  try {
    return JSON.parse(await f.readFile('utf8'));
  } finally {
    await f.close();
  }
}
export async function atomicJson(root, name, value) {
  const tmp = join(await checked(root), '.tmp-' + randomUUID());
  const f = await open(tmp, 'wx', 0o600);
  try {
    try {
      await f.writeFile(JSON.stringify(value));
      await f.sync();
    } finally {
      await f.close();
    }
    const target = join(root, name);
    for (let attempt = 0; ; attempt++) {
      try {
        await rename(tmp, target);
        break;
      } catch (error) {
        // On Windows a concurrent reader can briefly block atomic replacement.
        if (process.platform !== 'win32' || attempt >= 5 || !['EPERM', 'EACCES', 'EBUSY'].includes(error.code)) throw error;
        await delay(10 * 2 ** attempt);
      }
    }
  } finally {
    await rm(tmp, { force: true });
  }
}
export async function copyFrom(root, parts, target) {
  const f = await readHandle(root, ...parts);
  const dest = await open(target, 'wx').catch(async (e) => {
    await f.close();
    throw e;
  });
  try {
    await pipeline(f.createReadStream(), dest.createWriteStream());
  } finally {
    await Promise.all([f.close(), dest.close()]);
  }
}

const jobs = new Map();
export function serial(key, fn) {
  const job = (jobs.get(key) ?? Promise.resolve()).catch(() => {}).then(fn);
  jobs.set(key, job);
  return job.finally(() => {
    if (jobs.get(key) === job) jobs.delete(key);
  });
}

export async function body(req, max) {
  if (Number(req.headers['content-length']) > max) fail(413, '요청 용량이 너무 커요.');
  const chunks = [];
  let size = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > max) fail(413, '요청 용량이 너무 커요.');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
export async function payload(req, max = 16384) {
  if (!/^application\/json\b/i.test(req.headers['content-type'] ?? ''))
    fail(415, 'JSON 형식으로 보내 주세요.');
  let value;
  const bytes = await body(req, max);
  try {
    value = JSON.parse(bytes);
  } catch {
    fail(400, 'JSON을 읽을 수 없어요.');
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(400, '입력값을 확인해 주세요.');
  return value;
}
export function send(res, value, status = 200) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(value));
}
