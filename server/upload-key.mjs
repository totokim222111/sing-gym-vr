import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { attemptLimiter } from './auth.mjs';
import { atomicJson, fail, jsonFile, serial } from './files.mjs';

export const uploadKeyFile = 'upload-key.json';
const digest = (key) => createHash('sha256').update(key).digest();
const invalid = Buffer.alloc(32);

export async function uploadKey(data) {
  const attempt = attemptLimiter();
  const locked = (action) => serial(join(data, uploadKeyFile), action);
  let state = await jsonFile(data, uploadKeyFile).catch((e) => {
    if (e.code !== 'ENOENT') throw e;
    return null;
  });
  if (state && !/^[a-f0-9]{64}$/.test(state.sha256)) throw Error('업로드 키 파일을 확인해 주세요.');
  const info = () => ({ exists: !!state, createdAt: state?.createdAt ?? null, lastUsedAt: state?.lastUsedAt ?? null });
  async function write(next) {
    await atomicJson(data, uploadKeyFile, next);
    state = next;
  }
  return {
    info,
    replace: () => locked(async () => {
      const key = 'vgu_' + randomBytes(32).toString('base64url');
      await write({ sha256: digest(key).toString('hex'), createdAt: new Date().toISOString(), lastUsedAt: null });
      return { ...info(), key };
    }),
    remove: () => locked(async () => {
      await rm(join(data, uploadKeyFile), { force: true });
      state = null;
      return info();
    }),
    authorize: (req) => locked(async () => {
      const record = attempt(req);
      const key = /^Bearer (vgu_[A-Za-z0-9_-]{43})$/i.exec(req.headers.authorization ?? '')?.[1];
      const match = timingSafeEqual(digest(key ?? ''), state ? Buffer.from(state.sha256, 'hex') : invalid);
      const ok = !!(match && state && key);
      record(ok);
      if (!ok) fail(401, '키가 맞지 않아요. /note에서 새 키를 만들어 붙여 넣으세요.');
      await write({ ...state, lastUsedAt: new Date().toISOString() });
    }),
  };
}
