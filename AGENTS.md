# AGENTS.md: 내 음악으로 VR GYM 만들고 배포하기

AI 코딩 에이전트(Claude Code, Codex 등)가 사용자에게 이 저장소 주소만 받고 "내 곡으로 게임을 만들어 배포해 줘" 또는 "내 NAS에 설치해 줘"라는 부탁을 받았을 때 따르는 순서입니다. 각 단계의 **통과 기준**을 확인한 뒤 다음 단계로 갑니다. 사람이 읽는 안내는 [README.md](README.md)에 있습니다.

| 부탁 | 따를 순서 |
|---|---|
| 내 PC·퀘스트에서 하기, 내 Cloudflare Pages에 배포 | 1–10단계 |
| NAS나 집 서버에 게임과 채보 스튜디오(`/note/`) 설치 | 1–3단계 뒤 [11단계](#11-nas에-설치-자체-호스팅) |
| 곡을 더 만들거나 채보를 손봐서 내 사이트에 반영 | [곡과 채보 반영하기](#곡과-채보-반영하기): Pages는 로컬 빌드로, NAS는 NAS의 `/note`로 |
| BeatSaver·osu! 맵을 개인 플레이용으로 가져오기 | 1–3단계 뒤 [맵 가져오기](docs/맵-가져오기.md). 공개 배포(8–9단계)에는 넣지 않습니다 |

**목표**: 사용자의 음악 폴더 → `public/songs/`에 곡과 두 모드(복싱·듀얼 소드)의 세 난이도 채보 → 정적 빌드 `.local/dist-public/` → 사용자 본인의 Cloudflare Pages 주소. 배포를 원하지 않으면 7단계(플레이 확인)에서 끝냅니다.

## 하지 말 것

- **음원을 커밋하거나 푸시하지 않습니다.** `public/songs/`와 음원 확장자(`*.mp3`, `*.wav`, `*.flac` 등)는 `.gitignore`가 일부러 막고 있습니다. `git add -f`로 우회하지 않습니다.
- **권리를 확인하지 않은 음악은 가져오거나 배포하지 않습니다.** 배포한 사이트에서는 누구나 음원 파일을 내려받을 수 있습니다.
- **BeatSaver·osu!에서 가져온 곡(`bs-…`, `osu-…`)은 공개 빌드나 배포에 넣지 않습니다.** 개인 플레이용입니다([맵 가져오기](docs/맵-가져오기.md)). `npm run build`가 이런 곡을 찾으면 멈추니, 우회하지 말고 사용자에게 알립니다.
- **이 원본 저장소(`totokim222111/sing-gym-vr`)에 push, PR, 이슈를 만들지 않습니다.** 사용자가 자기 포크에 올리라고 할 때만 그 원격을 씁니다.
- **비밀번호, API 토큰, Cloudflare 키를 묻거나 입력하지 않습니다.** 로그인은 `wrangler login`을 띄우고 사용자가 브라우저에서 허용하는 방식만 씁니다. NAS의 `sudo`·관리자 비밀번호, 스튜디오 비밀번호, 업로드 키도 사용자가 직접 입력합니다.
- **원 소유자의 개인 설정을 쓰지 않습니다.** 1–10단계에는 `.local/config.json`이 필요 없고, 11단계에서는 사용자 자신의 값으로 새로 만듭니다. 남의 NAS 주소나 계정 ID를 넣지 않습니다.
- `npm run send`, `npm run deploy:nas`, `npm run build:nas`는 NAS 전용이라 11단계에서만 씁니다.
- 사용자에게 알리지 않고 시스템 프로그램을 설치하거나, 내가 띄우지 않은 프로세스를 종료하거나, `public/songs/`의 곡 폴더를 지우지 않습니다.

## 1. 사용자에게 먼저 물을 것

한 번에 묻고 답을 기록해 둡니다.

1. **음악 폴더 경로**. 하위 폴더까지 가져올지도 묻습니다(가져오기는 폴더 바로 안의 파일만 읽습니다).
2. **음원 권리 확인**: "이 폴더의 곡은 직접 만들었거나, 게임 사용과 공개 배포를 허락하는 조건(AI 생성 곡의 이용 조건 포함)이거나, 정식으로 이용 허락을 받은 곡인가요?" 분명히 "예"라고 답하기 전에는 5단계로 가지 않습니다.
3. **배포 여부와 Cloudflare Pages 프로젝트 이름**(영문 소문자, 숫자, `-`). 예: `my-vr-gym`.
4. **악기별 분석(Demucs) 설치 여부**. Windows만 자동 설치되고, 약 6.5 GB를 내려받습니다. 기본은 설치하지 않고 원곡 분석입니다.
5. **저장소를 받을 폴더**. 정하지 않으면 현재 작업 폴더 아래에 받습니다.
6. **설치할 곳**: 내 PC(그리고 Pages)인지, NAS·집 서버인지. NAS면 11-1의 질문을 함께 묻습니다.

## 2. 준비물 확인

| 확인 | 명령 | 통과 기준 |
|---|---|---|
| Node.js | `node --version` | `v22.12` 이상의 `v22.x`, `v24.x`, `v26` 이상 (`package.json`의 `engines`) |
| npm | `npm --version` | 버전 출력 |
| Git | `git --version` | 버전 출력 |
| FFmpeg | `ffmpeg -version` | 첫 줄 `ffmpeg version 7` 이상. 원곡 분석만 하면 디코딩만 되면 되지만, 악기 분리는 7 이상이 필요합니다 |
| Python (악기 분리를 할 때만) | Windows `py -3.11-64 --version`, 그 밖 `python3.11 --version` | `Python 3.11.x` |
| GPU (선택) | `nvidia-smi` | GPU가 보이면 CUDA로 분리합니다. 없으면 CPU로 하며 느립니다 |

빠진 것이 있으면 사용자에게 무엇을 설치할지 알리고 동의를 받은 뒤 설치합니다. 설치 후에는 새 터미널을 열어 PATH를 다시 읽습니다.

- **Windows(검증됨)**: `winget install -e --id OpenJS.NodeJS.LTS`, `winget install -e --id Git.Git`, `winget install -e --id Gyan.FFmpeg`, 악기 분리용 `winget install -e --id Python.Python.3.11`
- **macOS(미검증)**: `brew install node git ffmpeg python@3.11`
- **Linux(미검증)**: 배포판 패키지로 Node, Git, FFmpeg를 설치합니다. 배포판의 FFmpeg가 7보다 낮으면 악기 분리를 건너뜁니다.

Windows 전용: `npm run stems:setup`(PowerShell과 `py` 런처 사용), `곡 보내기.cmd`. 나머지 명령은 Node와 FFmpeg만 쓰지만 검증은 Windows에서만 했습니다.

## 3. 코드 받기와 설치

```sh
git clone https://github.com/totokim222111/sing-gym-vr.git
cd sing-gym-vr
npm ci
npm run typecheck
```

**통과 기준**: `npm ci`와 `npm run typecheck`가 오류 없이 끝납니다. 저장소는 코치 음성과 3D 모델 때문에 약 610 MB입니다. 이후 명령은 모두 저장소 루트에서 실행합니다.

## 4. (선택) 악기별 분석 설치

Windows:

```powershell
npm run stems:setup
.local\stems-venv\Scripts\python.exe -c "import demucs, torch; print(torch.__version__, torch.cuda.is_available())"
```

macOS·Linux(미검증, 설치 스크립트가 없어 직접 만듭니다):

```sh
python3.11 -m venv .local/stems-venv
.local/stems-venv/bin/python -m pip install torch==2.8.0 torchaudio==2.8.0 demucs==4.0.1
.local/stems-venv/bin/python -c "import demucs, torch; print(torch.__version__, torch.cuda.is_available())"
```

**통과 기준**: 마지막 명령이 `2.8.0…`과 `True`/`False`를 출력합니다. 실패하면 사용자에게 알리고 원곡 분석으로 진행합니다. 설치가 반쯤 된 `.local/stems-venv`가 남아 있으면 가져오기가 분리를 시도하다 실패하므로 5단계에서 `--mix`를 붙입니다. 첫 분리 때 `htdemucs` 가중치를 `.local/stems-venv/cache/`에 내려받습니다.

## 5. 곡 가져오기

| 규칙 | 값 |
|---|---|
| 형식 | MP3, OGG, M4A, WAV, FLAC |
| 크기·길이 | 파일당 25 MiB 이하, 2초~15분 |
| 폴더 | 폴더 바로 안의 파일만. 하위 폴더는 읽지 않습니다 |
| 곡 ID와 제목 | 파일 이름에서 만듭니다. 같은 ID의 폴더가 있으면 그 파일은 건너뛰고 `같은 이름의 곡이 있습니다.`를 출력합니다 |
| 분석 방식 | `.local/stems-venv`가 있으면 Demucs 악기별 분석, 없거나 `--mix`면 원곡 분석 |
| 저장 위치 | `public/songs/<id>/`에 `audio.<확장자>`, `song.json`, `analysis.json`, 복싱 채보 `chart.easy.json`·`chart.normal.json`·`chart.hard.json`, 듀얼 소드 채보 `chart.sword.easy.json`·`chart.sword.normal.json`·`chart.sword.hard.json`. `public/songs/index.json`을 다시 만듭니다 |

```powershell
npm run songs:import -- "D:\Music"
```

하위 폴더까지 가져올 때(PowerShell, bash 순):

```powershell
@(Get-Item "D:\Music") + @(Get-ChildItem "D:\Music" -Directory -Recurse) | ForEach-Object { npm run songs:import -- $_.FullName }
```

```sh
find ~/Music -type d -exec npm run songs:import -- {} \;
```

경로 끝에 `\`를 붙이지 않습니다(`"D:\Music\"`는 따옴표가 깨집니다). 성공한 곡마다 `public/songs/<id> · <BPM> BPM`과 난이도별 `분당 타격`·`몸 동작` 줄이 나옵니다. 실패한 파일은 `<파일 이름> · <이유>`로 나오고 종료 코드가 1이 되지만, 앞서 성공한 곡은 그대로 저장됩니다. 음원이 없는 하위 폴더는 `지원하는 음원 파일을 찾지 못했어요.`로 끝나며 무시해도 됩니다. 실패 목록은 보고용으로 모아 둡니다.

## 6. 확인

```sh
node -e "const a=require('./public/songs/index.json'),n=(t,d)=>t&&t[d]?t[d].notes:0,L=['easy','normal','hard'];console.log('곡 수',a.length);for(const s of a)console.log(s.id,'| 복싱',L.map(d=>n(s.stats,d)).join('/'),'| 소드',L.map(d=>n(s.sword&&s.sword.stats,d)).join('/'))"
npm run typecheck
npx vitest run --maxWorkers=2
```

**통과 기준**: 곡 수가 성공한 가져오기 수와 같고(이전에 있던 곡 포함), 곡마다 복싱과 소드 모두 세 난이도의 노트 수가 0보다 큽니다. 타입 검사와 테스트가 통과합니다. 노트 수가 0인 난이도가 있으면 곡이 너무 짧거나 5초 뒤에 소리가 거의 없는 경우입니다. 첫 노트는 항상 곡 시작 5초 이후에 놓입니다.

## 7. 플레이 확인

1. `npm run dev`를 백그라운드로 실행합니다. 포트는 5237으로 고정입니다.
2. 개발 서버가 곡을 읽는지 확인합니다.

   ```sh
   node -e "fetch('http://localhost:5237/songs/index.json').then(r=>r.json()).then(s=>console.log('개발 서버 곡 수',s.length))"
   ```

3. 사용자에게 PC 브라우저로 <http://localhost:5237/>을 열고 **PC에서 미리보기**를 눌러 보라고 안내합니다. 첫 화면에 `등록된 곡이 없어요.`가 보이면 실패입니다. 헤드셋이 없을 때는 개발 서버 전용 `http://localhost:5237/?emulate=quest`(Quest 2 에뮬레이터)로 **VR 입장** 흐름을 볼 수 있습니다.
4. 퀘스트로 해 보려면 `dev`를 멈추고 `npm run dev:https`를 실행합니다(두 서버는 같은 포트라 동시에 못 띄웁니다). 터미널에 나온 Network 주소 `https://<PC의 LAN IP>:5237/`을 사용자에게 알려 줍니다. 같은 Wi-Fi의 퀘스트 브라우저에서 열고 인증서 경고를 넘긴 뒤 **VR 입장**을 누르면 됩니다.

## 8. 빌드

```sh
npm run build
node -e "console.log(require('./.local/dist-public/songs/index.json').length)"
```

**통과 기준**: 마지막 출력 줄이 `.local/dist-public index.html · chartMaker JS 0 · <파일 수> files · <바이트> bytes` 형태이고, 두 번째 명령이 6단계의 곡 수와 같습니다. 빌드는 Cloudflare Pages 한도(파일 20,000개, 파일당 25 MiB)를 넘으면 `Cloudflare Pages 용량 한도를 초과했어요.`로 멈춥니다. 참고로 129곡 빌드가 파일 1,541개, 874 MB였습니다. `npm run preview`는 빌드를 <http://localhost:5173/>에서 보여 주지만 HTTP라 퀘스트 VR 확인에는 쓰지 않습니다.

## 9. 배포 (사용자의 Cloudflare Pages)

**준비**

- **Cloudflare 계정**: 없으면 사용자가 <https://dash.cloudflare.com/sign-up>에서 직접 만듭니다(무료). 에이전트는 계정을 만들거나 이메일·비밀번호를 받지 않습니다. 무료 요금제로 충분합니다.
- **한도**: 사이트 하나에 파일 20,000개, 파일당 25 MiB. 곡 하나가 파일 약 8개라 곡이 약 2,000개를 넘으면 파일 수 한도에 걸립니다.
- **공개 범위**: 배포한 주소는 누구나 열 수 있고 음원도 내려받을 수 있습니다. 1단계 2번의 음원 권리 답이 "예"가 아니면 배포하지 않습니다.
- **에이전트가 브라우저를 열 수 없는 환경**(원격 서버, 클라우드 작업 공간)이면 `wrangler login`의 허용 단계가 끝나지 않습니다. 이때는 8단계의 빌드 결과(`.local/dist-public/`)를 사용자 PC로 옮기고, 아래 명령을 사용자가 자기 PC 터미널에서 직접 실행하도록 순서대로 알려 줍니다.

`wrangler`는 `npx`로 실행합니다. 처음 실행할 때 내려받기 확인이 뜨지 않도록 `--yes`를 붙입니다.

1. **로그인**: `npx --yes wrangler login`을 백그라운드로 띄우고, 열린 브라우저에서 Cloudflare에 로그인해 허용해 달라고 사용자에게 부탁합니다. 확인은 `npx --yes wrangler whoami`.
2. **계정 고르기**: `whoami`에 계정이 여러 개 나오면 목록을 보여 주고 사용자가 고르게 한 뒤 지정합니다. PowerShell `$env:CLOUDFLARE_ACCOUNT_ID = '<account-id>'`, bash `export CLOUDFLARE_ACCOUNT_ID=<account-id>`.
3. **프로젝트 만들기(처음 한 번)**: 먼저 `npx --yes wrangler pages project list`로 이미 있는지 봅니다. 없을 때만 실행합니다.

   ```sh
   npx --yes wrangler pages project create <your-project> --production-branch main --force
   ```

   wrangler 4.16x는 AI 에이전트가 실행한 것을 감지하면 **새** Pages 프로젝트 요청을 Cloudflare Workers 배포로 넘기고(`Delegating to the latest version of Cloudflare Pages, now part of Cloudflare Workers`), 이 흐름에서는 실패합니다. `--force`는 그 한 번만 일반 Pages 프로젝트로 만듭니다. 프로젝트가 생긴 뒤의 명령에는 `--force`를 붙이지 않습니다. 사람이 직접 터미널에서 실행할 때는 필요 없습니다.
4. **배포**: 프로젝트를 먼저 만든 뒤에 실행합니다. 없는 프로젝트에 바로 배포하면 같은 위임이 일어납니다.

   ```sh
   npx --yes wrangler pages deploy .local/dist-public --project-name <your-project> --branch main
   ```

5. **통과 기준**: 출력에 배포 주소가 나옵니다. 사이트 주소는 보통 `https://<your-project>.pages.dev`이며, `pages project list`의 도메인 칸에서 확인합니다. 아래 명령이 8단계의 곡 수를 출력해야 합니다.

   ```sh
   node -e "fetch('https://<your-project>.pages.dev/songs/index.json').then(r=>r.json()).then(s=>console.log(s.length))"
   ```

Workers로 위임된 배포가 되었다면(주소가 `workers.dev`) Pages에 올렸다고 보고하지 말고, 일어난 일을 그대로 사용자에게 알립니다. Pages 한도는 파일 20,000개와 파일당 25 MiB입니다. 대시보드 ZIP 업로드는 1,000개 제한이 따로 있으니 쓰지 않습니다. 참고로 129곡 빌드는 약 70초 만에 올라갔습니다.

## 10. 플레이 안내와 보고

### 퀘스트에서 플레이하기

사용자에게 아래 순서를 알려 줍니다. 배포했다면 `https://<your-project>.pages.dev`, 배포하지 않았다면 7단계의 `https://<PC의 LAN IP>:5237/`이 주소입니다.

1. 퀘스트에서 **브라우저**를 열고 주소를 입력합니다. 북마크해 두면 다음부터 바로 열 수 있습니다.
2. 입장 준비가 100 %가 되면 **VR 입장**을 누릅니다. 브라우저가 VR 사용을 물으면 허용합니다. 버튼이 **PC에서 미리보기**로만 보이면 HTTPS 주소가 아닙니다.
3. 팔과 검을 앞과 양옆으로 휘둘러도 닿지 않는 공간(약 2 m × 2 m)을 비우고, 퀘스트의 경계를 그 공간에 맞춥니다.
4. 로비에서 곡과 난이도를 고르고, 복싱과 듀얼 소드 중 모드를 고릅니다. 앞에 뜨는 **시작** 타깃을 치면(듀얼 소드는 **베어서 시작**을 베면) 곡이 시작됩니다.
5. 기록과 설정은 그 기기의 브라우저에 저장됩니다. 퀘스트 브라우저의 사이트 데이터를 지우면 사라지고, PC와 퀘스트의 기록은 따로입니다.
6. 곡을 더해 다시 배포했다면 퀘스트 브라우저에서 페이지를 새로고침합니다.
7. PC 브라우저에서는 **PC에서 미리보기**로 화면만 볼 수 있습니다. 판정과 운동은 헤드셋으로 합니다.

### 보고

사용자에게 다음을 알립니다.

- 배포 주소(또는 로컬 주소 <http://localhost:5237/>, 퀘스트용 `https://<PC의 LAN IP>:5237/`)
- 곡 수, 분석 방식(악기별 / 원곡), 가져오지 못한 파일과 이유
- 퀘스트에서 하는 법: 퀘스트 브라우저에서 주소를 열고 **VR 입장**. 로비에서 복싱과 듀얼 소드를 바꿀 수 있고, 모든 곡에 두 모드의 채보가 있습니다
- 음원은 커밋되지 않았고 `public/songs/`에만 있다는 것. 다른 PC로 옮기려면 이 폴더를 통째로 복사합니다

## 곡 바꾸기

| 하고 싶은 일 | 순서 |
|---|---|
| 곡 추가 | `npm run songs:import -- "<새 폴더>"` → `npm run build` → 9단계 4번(배포, `--force` 없이) |
| 곡 다시 만들기·교체 | 사용자 확인 후 `public/songs/<id>/` 폴더 삭제 → 다시 가져오기 → 빌드 → 배포 |
| 곡 삭제 | 사용자 확인 후 폴더 삭제 → 빌드(목록은 빌드와 개발 서버가 다시 만듭니다) → 배포 |
| 제목·아티스트 | 가져오기 전에 파일 이름을 바꾸거나, `song.json`의 `title`, `artist`를 고칩니다. 처음부터 지정하려면 `npm run songs:add -- "<파일>" --title "<제목>" --artist "<아티스트>"` |
| 채보 손보기 | 개발 서버에서 <http://localhost:5237/chart-maker.html> ([자동 채보 안내](tools/songs/README.md)) |
| BeatSaver·osu! 맵으로 개인 플레이 | [맵 가져오기](docs/맵-가져오기.md). 공개 빌드는 가져온 곡이 있으면 멈추니, 배포 전에 그 곡 폴더를 옮깁니다 |

## 곡과 채보 반영하기

각자 자기 PC에서 곡과 채보를 만들고, 쓰는 곳에 반영합니다. **Cloudflare Pages 사용자**는 로컬의 배포 묶음에 넣어 다시 배포하고, **NAS 사용자**는 NAS의 채보 스튜디오(`/note`)를 씁니다. 어느 쪽인지 모르면 사용자에게 묻습니다.

### 내 PC에서 만들기 (공통)

| 하는 일 | 명령·주소 | 결과 |
|---|---|---|
| 새 곡과 자동 채보 | `npm run songs:import -- "<폴더>"` | `public/songs/<id>/`에 곡과 두 모드(복싱·듀얼 소드)의 세 난이도 채보 |
| 채보 손보기 | `npm run dev` → <http://localhost:5237/chart-maker.html>의 **곡 라이브러리**에서 곡을 열어 편집 → **게임에 바로 추가** | `public/songs/<id>/`가 고친 채보로 바뀝니다 |
| 내 PC·퀘스트에서 시험 | <http://localhost:5237/>, 퀘스트는 `npm run dev:https`의 `https://<PC의 LAN IP>:5237/` | 7단계와 같습니다 |

### Cloudflare Pages에 반영

1. 6단계 명령으로 곡 수와 두 모드의 노트 수를 확인합니다.
2. **배포 묶음 만들기**: `npm run build`가 `.local/dist-public/`을 만듭니다. 이 폴더가 Pages에 올라가는 전부입니다. 묶음을 보관하거나 다른 PC로 옮길 때는 `npm run pack`으로 같은 내용을 `release/my_vr_gym-<날짜>.zip`에 담습니다(빌드부터 다시 합니다).
3. **반영(배포)**: 처음이면 9단계 전체, 그 뒤로는 9단계 4번만 실행합니다.

   ```sh
   npx --yes wrangler pages deploy .local/dist-public --project-name <your-project> --branch main
   ```

   zip을 다른 PC에서 올릴 때는 빈 폴더에 풀고, 위 명령의 `.local/dist-public` 자리에 그 폴더를 넣습니다. Cloudflare 대시보드의 끌어다 놓기 업로드는 파일 1,000개까지라, 곡이 없어도 파일이 약 1,130개인 이 게임은 올라가지 않습니다. 항상 `wrangler`로 올립니다.
4. **통과 기준**: `https://<your-project>.pages.dev/songs/index.json`의 곡 수가 1번과 같습니다(9단계 5번 명령). 사용자에게 퀘스트 브라우저에서 새로고침하라고 알립니다.
5. BeatSaver·osu!에서 가져온 곡이 `public/songs/`에 있으면 빌드가 멈춥니다. 그 곡은 개인 플레이용이니 사용자 확인 후 폴더를 옮기고 다시 빌드합니다.

### NAS에 반영 (NAS의 `/note`)

NAS의 곡과 채보는 NAS의 `data/`에 있습니다. 로컬 `public/songs/`는 NAS로 가지 않고, `npm run deploy:nas`도 게임과 스튜디오 코드만 바꿀 뿐 NAS의 곡은 건드리지 않습니다. 그래서 곡은 아래 방법으로 NAS에 넣고, 채보 다듬기와 반영은 NAS의 `/note`에서 합니다.

1. **PC에서 만들어 보내기**(Windows, 악기별 분석): 에이전트가 `npm run send`를 띄웁니다. **[사용자]** `/note#upload-key`에서 업로드 키를 만들어 곡 보내기 페이지의 **NAS 연결**에 주소와 함께 붙여 넣고, 곡을 골라 **보내기**를 누릅니다. PC가 분석하고 두 모드의 채보를 만들어 NAS에 비공개 초안으로 올립니다. [곡 보내기 안내](tools/stems/README.md#곡-보내기)
2. **NAS에서 바로 만들기**: `/note`의 **음원 올리기**, 또는 대기 폴더(`<nasRoot>/inbox`)에 음원을 넣고 **채보 만들기**(11-9).
3. **다듬고 반영하기** **[사용자]**: `/note`의 **곡 목록 → 편집**에서 채보를 손보고 **게임에 추가**를 누릅니다. **초안으로 저장**한 곡은 스튜디오에만 보입니다.
4. **통과 기준**: `https://<게임 주소>/api/health`의 `songs`가 늘고, 게임을 새로고침하면 곡 목록에 보입니다.
5. 게임 코드 자체를 고쳤을 때만 PC에서 `npm run deploy:nas`로 다시 올립니다(11-10).

## 문제 해결

| 증상 | 해결 |
|---|---|
| `FFmpeg를 설치하고 PATH에 추가해 주세요.` | FFmpeg를 설치하고 새 터미널에서 다시 실행 |
| `파일 디스크립터를 지원하는 FFmpeg 7 이상이 필요합니다.` | FFmpeg 7 이상으로 올리거나 `--mix` |
| `npm run stems:setup` 실패, `악기 분리에 실패했어요.` | `--mix`로 원곡 분석. 다시 설치하려면 사용자 확인 후 `.local/stems-venv` 삭제 → `npm run stems:setup` |
| `악기 분리 환경이 없어 원곡으로 분석합니다.` | 오류가 아닙니다. 악기별 분석을 원하면 4단계 |
| `오디오는 25 MiB 이하입니다.` | 사용자 동의 후 다시 인코딩. 예: `ffmpeg -i "곡.flac" -b:a 192k "곡.mp3"` |
| `2초에서 15분 사이의 오디오를 선택하세요.` | 그 파일은 제외하고 보고 |
| `같은 이름의 곡이 있습니다.` | 파일 이름을 바꾸거나 "곡 바꾸기"의 교체 순서 |
| `Port 5237 is already in use` | 이미 떠 있는 개발 서버를 그대로 쓰거나, 사용자 확인 후 종료. `dev`와 `dev:https`는 동시에 못 띄웁니다 |
| 퀘스트에 **VR 입장** 대신 **PC에서 미리보기** | HTTP로 열었습니다. `npm run dev:https` 또는 배포한 pages.dev 주소 |
| 퀘스트에서 주소가 안 열림 | 같은 Wi-Fi인지, PC 방화벽이 Node.js의 5237 포트를 막지 않는지 확인 |
| 가져온 곡이 게임에 안 보임 | 게임 페이지 새로고침. 6단계 명령으로 `index.json` 확인 |
| `Cloudflare Pages 용량 한도를 초과했어요.` | 출력에 나온 파일을 줄이거나 곡 수를 줄여 다시 빌드 |
| `Delegating to … Cloudflare Workers`, `Notice to agents: … failed` | 9단계 3번처럼 프로젝트 만들기에 `--force`를 한 번 붙입니다. 같은 명령을 그대로 반복하지 않습니다 |
| wrangler 인증 오류 | `npx --yes wrangler login`을 다시 띄우고 사용자가 브라우저에서 허용 |
| 계정 선택 오류 | `CLOUDFLARE_ACCOUNT_ID` 지정(9단계 2번) |
| `가져온 BeatSaver/osu! 채보는 개발 서버 또는 자체 호스팅 서버에서만 사용할 수 있어요.` | 우회하지 않습니다. 사용자에게 알리고, 동의를 받아 나열된 곡 폴더를 `public/songs/` 밖으로 옮긴 뒤 다시 빌드 |
| `.local/config.json에 nasSshTarget과 NAS의 절대 경로 nasRoot를 설정해 주세요.` | 11-4 |
| `ssh 종료 코드 255` | SSH 키 로그인이 안 됩니다(11-3) |
| `다른 배포가 진행 중이에요.` | 다른 배포가 끝났는지 확인합니다. 중단된 배포가 남긴 `<nasRoot>/.deploy-lock` 폴더는 사용자 확인 후 지웁니다 |
| `배포 전 응답하던 서버가 다시 열리지 않았어요.` | 서버 코드가 바뀌어 컨테이너가 다시 시작하는 중일 수 있습니다. 30초 뒤 11-6의 상태 확인을 하고, 응답하면 `npm run deploy:nas`를 한 번 더 실행 |
| NAS 배포의 `컨테이너 미설치` | 첫 배포에서는 정상입니다(11-6) |
| `wrangler login`이 끝나지 않음 | 에이전트 기기에서 브라우저가 열리지 않는 환경입니다. 9단계 준비의 마지막 항목처럼 사용자 PC에서 배포 |
| 사이트 주소가 `<your-project>-<글자>.pages.dev` | 프로젝트 이름이 이미 쓰이고 있어 Cloudflare가 붙인 주소입니다. `pages project list`의 도메인 칸 주소를 씁니다 |
| 퀘스트에서 소리가 안 남 | 퀘스트 볼륨과 브라우저 탭의 음소거를 확인하고, 페이지를 새로고침 |
| 퀘스트 기록이 사라짐 | 브라우저 사이트 데이터가 지워졌습니다. 기록은 기기 브라우저에만 저장됩니다 |

## 11. NAS에 설치 (자체 호스팅)

사용자가 NAS나 집 서버에 설치해 달라고 할 때만 따릅니다. 그 서버에서 게임, 채보 스튜디오(`/note/`), 로그인, 대기 폴더 일괄 채보, BeatSaver·osu! 맵 가져오기가 돌아갑니다. 검증된 환경은 Synology DSM(Container Manager의 Docker)입니다. Docker Compose와 HTTPS 역방향 프록시가 있는 다른 Linux 서버도 같은 순서입니다(미검증). 사람용 설명은 [deploy/nas/README.md](deploy/nas/README.md), 서버 API는 [server/README-ai.md](server/README-ai.md)에 있습니다.

**나눠 맡기**: 에이전트는 PC에서 빌드·배포하고, 결과를 확인하고, 사용자가 칠 명령과 넣을 값을 정확히 알려 줍니다. `sudo`, DSM 관리 화면, 비밀번호, 업로드 키는 사용자가 직접 합니다. 아래에서 **[사용자]** 표시가 그런 단계입니다.

### 11-1. 사용자에게 물을 것

1. NAS 종류(Synology DSM 버전 또는 다른 Linux)와 Docker(Container Manager) 설치 여부
2. NAS의 SSH 접속 정보: 주소, 사용자 이름, 포트. SSH 키로 로그인이 되는지
3. NAS의 설치 경로(절대 경로). 예: `/volume1/docker/vrgym`
4. 게임을 열 HTTPS 주소. 예: `vrgym.example.com`. 퀘스트의 **VR 입장**은 HTTPS에서만 됩니다
5. (선택) 대기 폴더의 Windows 공유 경로. 예: `\\<NAS>\docker\vrgym\inbox`

### 11-2. PC 준비

1–3단계(물을 것, 준비물, 코드 받기와 `npm ci`)를 마칩니다. 5단계의 곡 가져오기는 하지 않아도 됩니다. 곡은 NAS의 스튜디오에서 만듭니다.

### 11-3. SSH 키 로그인

배포 스크립트는 비밀번호 없이 SSH 키로 접속합니다.

```sh
ssh -o BatchMode=yes <SSH 별칭> "echo ok && id"
```

**통과 기준**: `ok`와 `uid=…(사용자) gid=…` 줄이 나옵니다. 안 되면:

- PC에 키가 없으면 사용자 동의를 받아 `ssh-keygen -t ed25519`로 만듭니다(암호 문구는 사용자가 정합니다).
- **[사용자]** NAS에서 SSH를 켜고(DSM: 제어판 → 터미널 및 SNMP, 제어판 → 사용자 → 고급 → 사용자 홈 서비스 켜기), PC의 공개 키(`~/.ssh/id_ed25519.pub`)를 NAS 사용자의 `~/.ssh/authorized_keys`에 넣습니다. 에이전트는 이 파일의 권한(`~/.ssh` 700, `authorized_keys` 600)을 안내합니다.
- PC의 `~/.ssh/config`에 별칭을 만듭니다.

  ```text
  Host vrgym-nas
    HostName <NAS 주소>
    User <NAS 사용자>
    Port <SSH 포트>
    IdentityFile ~/.ssh/id_ed25519
  ```

### 11-4. 설정 파일

`config.example.json`을 `.local/config.json`으로 복사하고 사용자의 값으로 채웁니다. 이 파일은 Git에서 제외됩니다.

| 키 | 값 |
|---|---|
| `nasSshTarget` | 11-3의 SSH 별칭. 예: `vrgym-nas` |
| `nasRoot` | NAS 설치 경로(절대 경로, `/`는 안 됨). 배포가 없으면 만듭니다 |
| `nasContainerUser` | 설치 경로에 쓸 수 있는 NAS 사용자의 `UID:GID`. 11-3에서 나온 `id`의 숫자 |
| `nasUrl` | `https://<게임 주소>` |
| `nasInboxPath` | (선택) 대기 폴더의 Windows 경로. 스튜디오에 복사용으로 표시됩니다 |

나머지 키(`musicLibrary`, `blenderPath`, `coachAssetsSource`)는 이 흐름에 필요 없으니 지웁니다.

### 11-5. 첫 배포

```sh
npm run deploy:nas -- --dry-run
npm run deploy:nas
```

**통과 기준**: 첫 명령이 `NAS판 빌드 → tar와 SHA-256 → … → 상태 확인 → 최근 3개 보관` 한 줄을 보여 주고, 둘째 명령이 `release.tar: OK`와 `SHA-256 …`을 출력한 뒤 `컨테이너 미설치`로 끝납니다. 첫 배포에는 컨테이너가 없으니 정상입니다.

### 11-6. 컨테이너 켜기 **[사용자]**

NAS의 SSH 터미널에서 사용자가 직접 실행하게 합니다. `sudo` 비밀번호는 사용자가 입력합니다.

```sh
cd "<nasRoot>"
sudo docker compose -f compose.yaml up -d
curl -fsS http://127.0.0.1:61680/api/health
```

**통과 기준**: 마지막 줄이 `{"version":"nas-1","songs":0,"inbox":0}` 형태의 JSON입니다. 에이전트는 `ssh <SSH 별칭> "curl -fsS http://127.0.0.1:61680/api/health"`로 같은 결과를 확인합니다. 컨테이너 포트는 NAS의 루프백 주소에만 열립니다.

### 11-7. HTTPS 연결 **[사용자]**

- **Synology**: 제어판 → 로그인 포털 → 고급 → 역방향 프록시에 원본 `HTTPS · <게임 주소> · 443`, 대상 `HTTP · 127.0.0.1 · 61680`을 등록합니다. 사용자 지정 헤더에 `X-Real-IP` = `$remote_addr`를 넣습니다. 인증서는 제어판 → 보안 → 인증서에서 그 주소로 받아(Let's Encrypt) 이 연결에 지정합니다. 집 밖에서 열려면 공유기에서 443 포트를 NAS로 넘겨야 합니다.
- **다른 서버**: Caddy나 nginx로 같은 연결을 만들고 `X-Real-IP`에 접속자 주소를 넣습니다.

**통과 기준**: PC에서 아래 명령이 11-6과 같은 JSON을 출력합니다.

```sh
node -e "fetch('https://<게임 주소>/api/health').then(r=>r.json()).then(console.log)"
```

### 11-8. 스튜디오 비밀번호 **[사용자, 30분 안에]**

컨테이너를 켠 뒤 30분 안에 사용자가 `https://<게임 주소>/note/`를 열어 비밀번호를 정합니다. 그 뒤의 최초 설정은 집 안 사설망 주소에서만 됩니다. 에이전트는 비밀번호를 정하거나 입력하지 않습니다.

### 11-9. 곡 넣고 채보 만들기

사용자와 함께 아래 중 하나를 고릅니다. 어느 쪽이든 복싱과 듀얼 소드의 세 난이도 채보가 함께 만들어집니다.

1. **대기 폴더에서**: 음원을 `<nasRoot>/inbox`에 넣습니다. 사용자가 File Station이나 공유 폴더로 복사하거나, 동의를 받아 에이전트가 `scp "<파일>" <SSH 별칭>:"<nasRoot>/inbox/"`로 보냅니다. **[사용자]** 스튜디오의 **대기 폴더**에서 곡·프리셋·난이도를 고르고 **채보 만들기**를 누릅니다. 브라우저가 한 곡씩 분석하니 끝날 때까지 창을 열어 둡니다. 끝나면 **곡 목록**에서 **게임에 추가**를 누릅니다.
2. **PC에서 보내기**(Windows, 악기별 분석): **[사용자]** 스튜디오의 `/note#upload-key`에서 키를 만들어 복사합니다. 에이전트가 PC에서 `npm run send`를 띄우면(악기 분리를 쓰려면 4단계 먼저), 사용자가 열린 페이지의 **NAS 연결**에 주소와 키를 붙여 넣고 음원을 놓습니다. 곡은 NAS에 비공개 초안으로 저장되니 스튜디오에서 **게임에 추가**를 누릅니다.
3. **BeatSaver·osu! 맵**: 스튜디오의 **BeatSaver·osu! 맵 가져오기**에 맵 번호·주소를 넣거나 zip·`.osz`를 고릅니다. 개인 플레이 전용입니다([맵 가져오기](docs/맵-가져오기.md)).

**통과 기준**: `https://<게임 주소>/api/health`의 `songs`가 늘고, 게임 첫 화면의 곡 목록에 곡이 보입니다.

### 11-10. 보고와 다음 배포

- 사용자에게 알릴 것: 게임 주소 `https://<게임 주소>/`, 스튜디오 주소 `/note/`, 곡 수, 퀘스트에서는 그 주소를 열고 **VR 입장**, 아직 사용자가 할 일.
- 서버 주소를 아는 사람은 누구나 게임을 열 수 있습니다. 가져온 BeatSaver·osu! 곡을 둔 서버의 주소는 공유하지 말라고 알립니다.
- 코드를 바꾼 뒤 다시 올릴 때는 `npm run deploy:nas`, 직전 화면 빌드로 되돌릴 때는 `npm run deploy:nas -- --rollback`. 배포는 `data/`(곡, 비밀번호)와 `inbox/`를 건드리지 않습니다. 백업할 때는 이 두 폴더를 함께 복사합니다.
- 선택 기능인 AI 채보(Codex 연동)는 [server/README-ai.md](server/README-ai.md)를 따르고, 사용자가 원할 때만 설정합니다.


## 코드를 고칠 때

- 게임과 스튜디오에서 사용자에게 보이는 문구는 한국어로 씁니다. 규칙과 숫자의 기준은 [docs/기획서.md](docs/기획서.md)입니다.
- 고친 뒤 `npm run typecheck`, `npm test`(바쁜 PC는 `npx vitest run --maxWorkers=2`)를 통과시킵니다. 서버를 고쳤으면 `npx vitest run --root server --maxWorkers=2`도 실행합니다.
- 공개 빌드에 스튜디오 코드(`src/lab`, `src/chartgen`, `src/send`)가 섞이면 빌드가 실패하도록 되어 있습니다. 게임 코드에서 이 폴더를 가져오지 않습니다.
