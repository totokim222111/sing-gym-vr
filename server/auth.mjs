import { randomBytes, scrypt, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { isIPv4 } from 'node:net';
import { lookup } from 'node:dns/promises';
import { atomicJson, fail, jsonFile, payload, send, serial } from './files.mjs';

const derive = promisify(scrypt);
const lifetime = 30 * 86400;
const digest = (token) => createHash('sha256').update(token).digest('hex');
const ipOf = (req) =>
  String(req.headers['x-real-ip'] || req.headers['x-forwarded-for'] || req.socket.remoteAddress)
    .split(',')[0]
    .trim()
    .replace(/^::ffff:/, '');
export function attemptLimiter() {
  const attempts = new Map();
  return (req) => {
    const ip = ipOf(req), now = Date.now(), window = 600000;
    for (const [key, times] of attempts) if (times.at(-1) <= now - window) attempts.delete(key);
    const times = (attempts.get(ip) ?? []).filter((t) => t > now - window);
    if (times.length >= 5) fail(429, '여러 번 틀렸어요. 10분 후 다시 시도해 주세요.');
    return (ok) => {
      if (ok) attempts.delete(ip);
      else attempts.set(ip, [...times, now]);
    };
  };
}
const privateIp = (ip) => isIPv4(ip) && /^(10\.|127\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip);
// Behind home NAT a LAN visitor reaches the public domain through the router, so the proxy sees the
// home WAN address. The domain itself resolves to that address; DSM overwrites X-Real-IP.
const homeCache = new Map();
async function homeAddresses(host) {
  const name = String(host ?? '').replace(/:d+$/, '').toLowerCase();
  if (!/^[a-z0-9-]+(.[a-z0-9-]+)+$/.test(name) || isIPv4(name)) return [];
  const hit = homeCache.get(name);
  if (hit && hit.at > Date.now() - 600000) return hit.ips;
  const ips = await lookup(name, { all: true, family: 4 }).then((r) => r.map((x) => x.address)).catch(() => []);
  homeCache.set(name, { at: Date.now(), ips });
  return ips;
}
async function atHome(req) {
  const ip = ipOf(req);
  return privateIp(ip) || (await homeAddresses(req.headers.host)).includes(ip);
}
const cookie = (req) =>
  /(?:^|;\s*)note_session=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie ?? '')?.[1];
const flags = '; Path=/; Secure; HttpOnly; SameSite=Strict';
export async function authentication(data, start = Date.now()) {
  let state = await jsonFile(data, 'note-auth.json').catch((e) => {
    if (e.code !== 'ENOENT') throw e;
    return null;
  });
  const attempt = attemptLimiter();
  function session(req) {
    const token = cookie(req);
    return !!token && state?.sessions[digest(token)] > Date.now();
  }
  async function canSetup(req) {
    return Date.now() - start < 1800000 || (await atHome(req));
  }
  async function action(req, res, op) {
    const input = await payload(req);
    await serial('auth', async () => {
      let next = state && structuredClone(state);
      if (op === 'logout' || op === 'password') {
        if (!session(req)) fail(401, '로그인해 주세요.');
      }
      if (op === 'logout') {
        delete next.sessions[digest(cookie(req))];
        await atomicJson(data, 'note-auth.json', next);
        state = next;
        res.setHeader('Set-Cookie', 'note_session=; Max-Age=0' + flags);
        return send(res, { ok: true });
      }
      if (op === 'setup') {
        if (state || !(await canSetup(req))) fail(403, '집 안의 네트워크에서 비밀번호를 정해 주세요.');
      } else {
        if (!state) fail(403, '먼저 비밀번호를 정해 주세요.');
        const record = attempt(req);
        const candidate = op === 'password' ? input.current : input.password;
        if (
          typeof candidate !== 'string' ||
          candidate.length > 256 ||
          !timingSafeEqual(await derive(candidate, state.salt, 64), Buffer.from(state.hash, 'hex'))
        ) {
          record(false);
          fail(401, '비밀번호를 확인해 주세요.');
        }
        record(true);
      }
      if (op !== 'login') {
        if (
          typeof input.password !== 'string' ||
          input.password.length < 8 ||
          input.password.length > 256
        )
          fail(400, '비밀번호는 8~256자로 정해 주세요.');
        const salt = randomBytes(24).toString('hex');
        next = { salt, hash: (await derive(input.password, salt, 64)).toString('hex'), sessions: {} };
      }
      const token = randomBytes(32).toString('hex');
      for (const [key, expires] of Object.entries(next.sessions))
        if (expires <= Date.now()) delete next.sessions[key];
      next.sessions[digest(token)] = Date.now() + lifetime * 1000;
      await atomicJson(data, 'note-auth.json', next);
      state = next;
      res.setHeader('Set-Cookie', 'note_session=' + token + '; Max-Age=' + lifetime + flags);
      send(res, { ok: true });
    });
  }
  return { session, action, mode: async (req) => (state ? 'login' : (await canSetup(req)) ? 'setup' : 'locked') };
}

export function authPage(res, mode) {
  const setup = mode === 'setup',
    change = mode === 'password',
    locked = mode === 'locked';
  const title = setup
    ? '비밀번호 정하기'
    : change
      ? '비밀번호 바꾸기'
      : locked
        ? '집에서 연결해 주세요'
        : '로그인';
  const hint = setup
    ? '이 NAS의 채보 스튜디오에서 쓸 비밀번호를 정해 주세요.'
    : change
      ? '새 비밀번호를 저장하면 다른 기기는 로그아웃돼요.'
      : locked
        ? '처음 비밀번호는 집 안의 네트워크에서 정할 수 있어요.'
        : '비밀번호를 입력하면 대기 폴더가 열려요.';
  const passwordIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z"/><circle cx="12" cy="12" r="2.5"/><path class="eye-slash" d="M4 4l16 16"/></svg>';
  const passwordField = (name, label, autocomplete, min) => `
    <div class="field">
      <label for="${name}">${label}</label>
      <div class="input-wrap">
        <input id="${name}" name="${name}" type="password" autocomplete="${autocomplete}" minlength="${min}" maxlength="256" required>
        <button class="reveal" type="button" aria-label="${label} 보기" aria-controls="${name}" aria-pressed="false">${passwordIcon}</button>
      </div>
      <p class="error" id="${name}-error" role="alert"></p>
    </div>`;
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(`<!doctype html>
<html lang="ko">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="theme-color" content="#08121e">
  <link rel="icon" href="data:,">
  <title>${title} · 채보 스튜디오</title>
  <style>
    @font-face{font-family:Noto;src:url(/fonts/noto-sans-kr.woff2) format('woff2');font-display:swap}
    @font-face{font-family:Oxanium;src:url(/fonts/oxanium.woff2) format('woff2');font-display:swap}
    :root{color-scheme:dark;--ink:#f1f6ff;--dim:#adbed0;--ice:#c9f3ff;--line:#425c71;--yellow:#ffd45a}
    *{box-sizing:border-box}
    body{margin:0;min-height:100vh;color:var(--ink);background:radial-gradient(ellipse at 66% -32%,#234b62,transparent 66%),radial-gradient(ellipse at 50% 32%,#122c41,transparent 53%),#08121e;font:16px Noto,'Malgun Gothic',sans-serif;word-break:keep-all}
    header{height:68px;width:min(1248px,calc(100% - 56px));margin:auto;display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid #385064}
    .brand{display:flex;align-items:center;gap:10px;letter-spacing:.045em;font:700 21px Oxanium,sans-serif}
    .mark{display:flex;align-items:center;gap:3px;transform:skew(-14deg)}
    .mark i{width:4px;height:12px;background:var(--ice)}
    .mark i:nth-child(2){height:23px}.mark i:nth-child(3){height:17px}
    a{min-height:44px;display:inline-flex;align-items:center;gap:8px;color:var(--ink);text-decoration:none;font-size:14px}
    a:hover{color:var(--ice)}
    svg{width:18px;height:18px;flex:none}
    a svg{color:var(--ice)}
    main{width:min(460px,calc(100% - 32px));margin:clamp(48px,13vh,132px) auto 40px;padding:clamp(24px,4.4vw,42px);border:1px solid #425d72;border-top-color:#a0c9d7;border-left-color:#607e90;border-radius:16px;background:linear-gradient(128deg,#1c364a 0%,#14293b 42%,#101d2d 100%);box-shadow:inset 0 1px #daffff22,0 20px 64px #04091080}
    .studio{color:var(--ice);font-size:14px;font-weight:650}
    h1{margin:9px 0 12px;font-size:clamp(32px,7.5vw,40px);line-height:1.2;letter-spacing:-.06em}
    p{margin:0;color:var(--dim);font-size:14px;line-height:1.65}
    form{margin-top:26px;display:grid;gap:16px}
    label{display:block;font-size:14px;font-weight:600;margin-bottom:7px}
    .input-wrap{position:relative}
    input,button{font:inherit}
    input{width:100%;min-height:49px;padding:11px 52px 11px 12px;border:1px solid #59758c;border-radius:8px;background:#0c1b2b;color:var(--ink)}
    input[aria-invalid=true]{border-color:#ff6b6b}
    input::-ms-reveal{display:none}
    button{cursor:pointer}
    :is(a,input,button):focus-visible{outline:2px solid var(--ice);outline-offset:3px}
    .reveal{position:absolute;inset:3px 3px 3px auto;width:44px;min-height:42px;display:grid;place-items:center;color:var(--ice);background:transparent;border:1px solid transparent;border-radius:6px}
    .reveal:hover{background:#234057;border-color:var(--line)}
    .eye-slash{display:none}.reveal[aria-pressed=true] .eye-slash{display:block}
    .error{margin-top:6px;color:#ff9c9c}.error:empty{display:none}
    .submit{min-height:49px;padding:10px 16px;background:var(--yellow);color:#211c10;border:1px solid var(--yellow);border-radius:8px;font-weight:750}
    .submit:hover:enabled{background:#ffe28c}.submit:disabled{opacity:.65;cursor:default}
    @media(max-width:520px){header{height:58px;width:calc(100% - 32px)}main{margin-top:57px}}
  </style>
</head>
<body>
  <header>
    <div class="brand"><span class="mark" aria-hidden="true"><i></i><i></i><i></i><i></i></span>VR GYM</div>
    <a href="/">게임으로 <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7M7 7h10v10"/></svg></a>
  </header>
  <main>
    <p class="studio">채보 스튜디오</p>
    <h1>${title}</h1>
    <p>${hint}</p>
    ${locked ? '' : `<form novalidate>
      ${change ? passwordField('current', '현재 비밀번호', 'current-password', 1) : ''}
      ${passwordField('password', setup || change ? '새 비밀번호 · 8자 이상' : '비밀번호', setup || change ? 'new-password' : 'current-password', setup || change ? 8 : 1)}
      <button class="submit" type="submit">${title}</button>
    </form>`}
  </main>
  <script>
    const form = document.querySelector('form');
    if (form) {
      const fields = Array.from(form.querySelectorAll('input'));
      const submit = form.querySelector('.submit');
      function showError(input, text) {
        document.getElementById(input.name + '-error').textContent = text;
        if (text) {
          input.setAttribute('aria-invalid', 'true');
          input.setAttribute('aria-describedby', input.name + '-error');
        } else {
          input.removeAttribute('aria-invalid');
          input.removeAttribute('aria-describedby');
        }
      }
      for (const input of fields) {
        input.addEventListener('input', () => showError(input, ''));
        const reveal = input.nextElementSibling;
        reveal.addEventListener('click', () => {
          const visible = input.type === 'password';
          input.type = visible ? 'text' : 'password';
          reveal.setAttribute('aria-pressed', String(visible));
        });
      }
      form.onsubmit = async (event) => {
        event.preventDefault();
        if (submit.disabled) return;
        for (const input of fields) showError(input, '');
        const invalid = fields.find((input) => input.value.length < input.minLength || input.value.length > input.maxLength);
        if (invalid) {
          showError(invalid, invalid.minLength === 8 ? '새 비밀번호를 8자 이상 입력해 주세요.' : '비밀번호를 입력해 주세요.');
          invalid.focus();
          return;
        }
        submit.disabled = true;
        const password = form.elements.namedItem('password');
        let errorField = password;
        try {
          const response = await fetch('/api/note/${mode}', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Note': '1' },
            body: JSON.stringify(Object.fromEntries(new FormData(form))),
          });
          if (!response.ok) {
            if (response.status === 401) errorField = form.elements.namedItem('current') || password;
            throw Error((await response.json()).message);
          }
          location.replace('/note/' + location.search + location.hash);
        } catch (error) {
          showError(errorField, error.message);
        } finally {
          submit.disabled = false;
        }
      };
    }
  </script>
</body>
</html>`);
}
