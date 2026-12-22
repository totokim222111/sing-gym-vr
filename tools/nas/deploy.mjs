import { spawn } from 'node:child_process';
import { createReadStream } from 'node:fs';
import { mkdtemp, rm, cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash, randomBytes } from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import { localConfig } from '../local-config.mjs';

const args = process.argv.slice(2);
if (args.some((a) => !['--dry-run', '--rollback'].includes(a)))
  throw Error('배포 옵션을 확인해 주세요.');
const rollback = args.includes('--rollback');
const { nasSshTarget, nasRoot, nasInboxPath, nasContainerUser } = localConfig();
if (!nasSshTarget || !/^[A-Za-z0-9][\w.@:-]*$/.test(nasSshTarget) ||
    !nasRoot || !nasRoot.startsWith('/') || nasRoot === '/' || /[\r\n]/.test(nasRoot) ||
    nasRoot.split('/').some((part) => part === '.' || part === '..'))
  throw Error('.local/config.json에 nasSshTarget과 NAS의 절대 경로 nasRoot를 설정해 주세요.');
if (nasContainerUser && !/^\d+:\d+$/.test(nasContainerUser))
  throw Error('nasContainerUser는 숫자 UID:GID 형식이어야 합니다.');
const root = "'" + nasRoot.replaceAll("'", "'\"'\"'") + "'";
const release = new Date().toISOString().replace(/[-:.]/g, '') + '-' + randomBytes(3).toString('hex');
if (args.includes('--dry-run')) {
  console.log(
    rollback
      ? '직전 릴리스로 current 교체 → 상태 확인'
      : 'NAS판 빌드 → tar와 SHA-256 → ' + nasSshTarget + ':' +
          nasRoot +
          '/releases/' +
          release +
          ' → 서버 갱신 → current 교체 → 상태 확인 → 최근 3개 보관',
  );
  process.exit(0);
}
async function run(command, argv, input, cwd) {
  const child = spawn(command, argv, {
    cwd,
    stdio: [input ? 'pipe' : 'ignore', 'inherit', 'inherit'],
    windowsHide: true,
  });
  const done = new Promise((ok, fail) => {
    child.once('error', fail);
    child.once('close', (code) => (code === 0 ? ok() : fail(Error(command + ' 종료 코드 ' + code))));
  });
  await Promise.all([done, input && pipeline(input, child.stdin)]);
}
const ssh = (command, input) =>
  run('ssh', ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=12', nasSshTarget, command], input);
const base = `set -eu
umask 022
test ! -L ${root}
mkdir -p ${root}
cd ${root}
for dir in releases data inbox server data/songs; do test ! -L "$dir"; mkdir -p "$dir"; done
mkdir .deploy-lock || { echo '다른 배포가 진행 중이에요.' >&2; exit 1; }
trap 'rmdir .deploy-lock' EXIT
was_running=0
if curl -fsS --max-time 3 http://127.0.0.1:61680/api/health >/dev/null 2>&1; then was_running=1; fi
`;
const check = `
rc=0
# A NAS with busy disks can take over a minute to restart the container.
for delay in 0 1 1 2 2 3 5 5 5 10 10 15 15 20 20; do
  sleep "$delay"
  if result=$(curl -fsS --max-time 5 http://127.0.0.1:61680/api/health 2>/dev/null); then rc=0; break; else rc=$?; fi
done
case "$rc" in
  0) echo "$result";;
  7) if [ "$was_running" = 1 ]; then echo '배포 전 응답하던 서버가 다시 열리지 않았어요.' >&2; exit 7; fi
     echo '컨테이너 미설치';;
  *) echo "서버 상태 확인 실패 (curl $rc)" >&2; exit "$rc";;
esac
ls -la; du -sh releases/* server data inbox 2>/dev/null || true
`;
if (rollback) {
  await ssh(
    base +
      `test -L current
previous=$(cat .previous)
echo "$previous" | grep -Eq '^releases/[0-9]{8}T[0-9]{9}Z-[a-f0-9]{6}$'
test -d "$previous" && test ! -L "$previous" && test -f "$previous/index.html"
old=$(readlink current)
ln -s "$previous" .deploy-lock/current; mv -Tf .deploy-lock/current current
echo "$old" > .deploy-lock/previous; mv -f .deploy-lock/previous .previous
` +
      check,
  );
} else {
  // Run npm through its JS entry point so Windows never needs a shell to stream the archive.
  await run(process.execPath, [process.env.npm_execpath, 'run', 'build:nas']);
  const tmp = await mkdtemp(join(tmpdir(), 'vrgym-release-'));
  try {
    const stage = join(tmp, 'package'),
      archive = join(tmp, 'release.tar');
    await mkdir(stage);
    await cp('.local/dist-nas', join(stage, 'site'), { recursive: true });
    await cp('server', join(stage, 'server'), {
      recursive: true,
      filter: (name) => !name.endsWith('.test.mjs'),
    });
    const compose = await readFile('deploy/nas/compose.yaml', 'utf8');
    await writeFile(join(stage, 'compose.yaml'), nasContainerUser
      ? compose.replace('${NAS_CONTAINER_USER:-1000:1000}', nasContainerUser) : compose);
    await writeFile(join(stage, 'studio-config.json'), JSON.stringify({ inboxPath: nasInboxPath ?? '' }));
    await run('tar', ['-cf', '../release.tar', 'site', 'server', 'compose.yaml', 'studio-config.json'], undefined, stage);
    const hash = createHash('sha256');
    for await (const chunk of createReadStream(archive)) hash.update(chunk);
    const sha = hash.digest('hex');
    await ssh(
      base +
        `
work=.upload-${release}
mkdir "$work"
trap 'rm -rf "$work"; rmdir .deploy-lock' EXIT
cat > "$work/release.tar"
echo '${sha}  '\"$work/release.tar\" | sha256sum -c -
echo 'SHA-256 ${sha}'
tar -xf "$work/release.tar" -C "$work"
test -f "$work/site/note/index.html"
mv "$work/site" releases/${release}
for f in "$work"/server/*.mjs "$work"/server/README-ai.md; do
  name=$(basename "$f")
  if ! cmp -s "$f" "server/$name"; then mv -f "$f" "server/$name"; fi
done
if [ ! -e compose.yaml ]; then mv "$work/compose.yaml" compose.yaml; fi
mv -f "$work/studio-config.json" data/studio-config.json
if [ -L current ]; then readlink current > "$work/previous"; mv "$work/previous" .previous; fi
ln -s 'releases/${release}' "$work/current"; mv -Tf "$work/current" current
` +
        check +
        `
ls -1 releases | grep -E '^[0-9]{8}T[0-9]{9}Z-[a-f0-9]{6}$' | sort -r | tail -n +4 | while IFS= read -r old; do
  [ "releases/$old" = "$(readlink current)" ] || [ "releases/$old" = "$(cat .previous 2>/dev/null || true)" ] || rm -rf "releases/$old"
done
`,
      createReadStream(archive),
    );
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
}
