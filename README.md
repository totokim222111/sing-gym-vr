<div align="center">

# VR GYM

**음악에 맞춰 날아오는 타깃을 치고, 베고, 숙이고, 피하는 WebXR 피트니스 게임 — 복싱 · 듀얼 소드 · HIIT**

[라이브 데모](https://sing-gym-vr.pages.dev) · [내 음악으로 만들기](#나만의-음악으로-게임-만들기) · [BeatSaver·osu! 맵 가져오기](docs/맵-가져오기.md) · [AI 에이전트에게 맡기기](#ai-에이전트에게-맡기기) · [자동 채보](tools/songs/README.md) · [악기 분석](tools/stems/README.md)

![링 앞에서 주먹을 든 VR GYM 코치 다섯 명](public/assets/title/key.webp)

</div>

> **VR GYM** is a WebXR fitness rhythm game for Meta Quest, built with three.js, Vite and TypeScript, with two modes: **boxing** (punch orbs that arrive on the beat, squat through tunnels, weave under blades, step aside and guard) and **dual sword** (cut cone-shielded orbs from their open side with two energy blades). Five voiced coaches and 22 venues. Drop in your own music and a rule-based chart generator (optionally helped by Demucs stem separation) builds easy, normal and hard charts for both modes; the static build then deploys to your own Cloudflare Pages. When you run it yourself, the chart studio can also import BeatSaver maps and osu! beatmaps for private play ([guide](docs/맵-가져오기.md)). The repository ships **no songs**: add only tracks you have the rights to use. Released under [the Unlicense](LICENSE); third-party material keeps its own licence ([list](LICENSE-ASSETS.md)). The docs are in Korean, and AI coding agents can follow [AGENTS.md](AGENTS.md) end to end. Try the [live demo](https://sing-gym-vr.pages.dev) in the Quest browser or on a desktop.

## 특징

- **설치 없이 웹에서**: 퀘스트 브라우저로 주소를 열고 **복싱** 또는 **듀얼 소드**를 고른 뒤 **VR 입장**을 누릅니다. PC에서는 **PC에서 미리보기**로 화면을 확인할 수 있습니다.
- **두 가지 모드**: 복싱과 듀얼 소드를 로비에서 바로 바꿉니다. 기본 채보는 각 모드의 쉬움·보통·어려움 세 단계입니다. 외부 맵은 높은 원본부터 어려움, 보통, 쉬움에 배정합니다.
- **박자와 힘으로 치는 펀치**: 타깃은 정면에서 일직선으로 날아옵니다. 손 색(왼손 민트, 오른손 코랄)으로 빛나는 면을 맞는 손으로 치세요. 점수에는 박자 타이밍과 펀치 세기(POWER)가 함께 들어갑니다.
- **몸 동작**: 스쿼트 터널, 대각선 위빙, 스텝 벽, 가드 네 가지를 머리 위치로 판정합니다.
- **듀얼 소드**: 양손에 빛의 검을 들고, 단단한 원뿔에 싸인 구슬을 드러난 쪽에서 표시된 방향으로 벱니다. 손마다 내려베기와 올려베기를 번갈아 하며, 노트는 그 스윙이 지나가는 자리에 놓입니다. 눈앞은 비워 다음 노트가 보입니다. 기본 스윙 판정은 진입 70점, 중심 15점, 마무리 30점을 합쳐 115점까지 줍니다. 반대 손이나 잘못된 방향으로 중심을 치면 콤보가 끊깁니다. 설정의 플레이 탭에서 이전 피트니스 판정도 고를 수 있습니다. 검 종류(빛줄기·불꽃 플라스마), 구슬 3종과 원뿔 3종, 검 길이와 각도를 고릅니다.
- **[HIIT](https://sing-gym-vr.pages.dev/hiit/)**에서는 코치의 시범을 보고 연타, 스쿼트, 옆걸음과 런지를 반복합니다. 운동 강도는 쉬움·보통·어려움 중 고릅니다. 세 강도에서 같은 동작이 나옵니다. 어려울수록 깊은 스쿼트, 큰 회전, 런지, 복합 동작과 빠른 한 점 연타가 더 자주 나오고 휴식이 짧아집니다. 기물과 장소는 무작위로도 정할 수 있습니다. 스쿼트와 런지에서는 위아래 화살표로 앉고 일어설 높이를 확인하세요. 옆 표적은 한 발 내디뎌 닿는 곳까지 넓어졌고, 발을 어디에 놓든 색에 맞는 손이 닿으면 됩니다. 8타 반복은 코치가 보여 준 순서대로 이어집니다. 최대 10×10 크기의 연타 경로에서는 시선과 상관없이 색에 맞춰 양손을 번갈아 칩니다. 앞과 양옆으로 한 발 나가 팔을 펼 수 있는 공간에서 시작하세요. 운동 중에는 B 또는 Y를 길게 눌러 멈춥니다.
- **운동 파트너**는 설정에서 치비, 다섯 코치와 무작위 중 고릅니다. 각 코치에게 운동복과 평상복이 있습니다. 기본 파트너인 치비는 오른쪽 앞에서 얼굴이 보이도록 105° 돌아서 같은 채보를 칩니다. **설정 → 코치**에서 나란히(0°), 옆모습(75°), 비스듬히(105°), 마주보기(140°)를 고르거나 5°씩 돌릴 수 있습니다. 위치와 크기도 조절할 수 있고 일시정지 중에도 미리 볼 수 있습니다. 복싱에서는 잽·스트레이트·훅·어퍼컷·내려치기에 맞춰 체중을 옮기고, 연타에서는 준비와 복귀를 짧게 이어 갑니다. 듀얼 소드와 몸동작도 곡에 맞춰 따라갑니다. 왼쪽 점수판 아래의 트레이너가 따로 운동을 안내합니다.
- **VR 프레임 관리**는 브라우저가 알려 주는 주사율과 플레이 중의 프레임 간격을 사용합니다. 여러 초 동안 반복해서 지연될 때 지원 주사율 중 72 Hz 이상의 낮은 단계로 조정하고 필요하면 연출을 잠시 줄입니다. 프로필에 저장된 연출 설정은 그대로 유지됩니다. [기기에서 수치 확인하기](docs/WebXR.md)
- **코치**: 다섯 명이 통화 창에서 상황에 맞춰 말합니다. 한국어 음성 705줄이 들어 있고, 음성이 없는 대사는 자막으로 나옵니다.
- **배경 22곳**과 낮·밤, **타깃 모양 10종**, **주먹 네 가지**(기계팔·스포츠 장갑·복싱 글러브·강철 건틀릿)를 고릅니다. 듀얼 소드에서는 **검 네 가지**(빛줄기·불꽃 플라스마·은빛 장검·수정검)와 **원뿔 네 가지**를 고릅니다. 모양을 바꿔도 판정은 같습니다.
- **로비**에서 모드별 최근 곡, 즐겨찾기, 길이·BPM 정렬과 24초 미리듣기를 이용하세요. 가져온 곡이 있으면 **외부 맵**에서 원본 난이도와 간소화 여부를 확인할 수 있습니다. 하단의 그림 카드에서 장소·시간대·코치·타깃·주먹(검)을 바로 바꿉니다. [로비 조작과 단축키](src/menu/README.md)
- **운동 결과**에서 명중률과 정확도를 따로 보여 줍니다. 마일스톤(14종 × 20단계), 추정 칼로리(몸무게를 비워 두면 65 kg 기준)를 확인합니다. 보상이 여러 개일 때 **다음 운동**으로 바로 이동해도 달성 기록은 남습니다.
- **다음 운동**에서는 이유가 다른 추천 곡 세 개와 난이도를 한 화면에서 고르고 바로 시작합니다. 방금 한 판의 결과로 알맞은 난이도를 알려 주고, 15분을 넘게 운동했으면 가볍게 마무리할 곡을 넣습니다. 추천과 무작위 곡은 로비에서 고른 목록을 따릅니다.
- **내 곡이 바로 게임이 됩니다**: 음원을 넣으면 두 모드의 쉬움·보통·어려움 채보가 자동으로 만들어집니다.
- **BeatSaver·osu! 맵 가져오기**: 직접 구동할 때 채보 스튜디오(`/note`)에서 맵 번호·주소나 zip, `.osz`로 가져와 개인 플레이할 수 있습니다. [가이드](docs/맵-가져오기.md)

| 산정 호수 | 달빛 궁궐 | 챔피언 아레나 | 일식 수상 무대 |
|---|---|---|---|
| ![산정 호수](public/environments/lake/thumb.webp) | ![달빛 궁궐](public/environments/palace/thumb.webp) | ![챔피언 아레나](public/environments/arena/thumb.webp) | ![일식 수상 무대](public/environments/eclipse/thumb.webp) |

## 세 가지 시스템

| 시스템 | 하는 일 | 문서 |
|---|---|---|
| **메인 게임** | three.js와 WebXR로 만든 복싱·듀얼 소드 리듬 게임. 로비, 플레이, 코치, 기록 | 이 문서 |
| **자동 채보** | 곡 분석 → 두 모드의 규칙 채보 세 난이도. 명령줄 가져오기, 채보 스튜디오(`chart-maker.html`), BeatSaver·osu! 맵 가져오기, 선택 사항인 자체 호스팅 스튜디오와 AI 채보 | [tools/songs/README.md](tools/songs/README.md), [맵 가져오기](docs/맵-가져오기.md) |
| **악기 분석** | Demucs로 드럼·베이스·반주·보컬을 나눠 악기별 타점과 구간을 분석. 로컬 도우미와 **곡 보내기** 페이지 | [tools/stems/README.md](tools/stems/README.md) |

## 빠르게 시작하기

### 준비물

| 항목 | 언제 필요한가 | 버전 |
|---|---|---|
| Node.js | 항상 | 22.12 이상의 22.x, 24.x, 26 이상 (`package.json`의 `engines`) |
| Git | 코드를 받을 때 | 아무 버전 |
| FFmpeg | 곡 가져오기(필수), 악기 분리(7 이상), 빌드 때 코치 음성 압축(`libopus`, 없으면 WAV 그대로 복사) | 7 이상 권장 |
| Python 3.11 64비트 | 악기 분리를 쓸 때만 | 3.11 |
| NVIDIA GPU | 악기 분리를 빠르게 할 때만(없으면 CPU) | CUDA 12.6을 지원하는 드라이버 |
| Meta Quest | VR로 할 때. PC와 같은 Wi-Fi | 퀘스트 브라우저 |

검증은 Windows에서 했습니다. 게임·빌드·곡 가져오기는 Node와 FFmpeg만 쓰지만 macOS·Linux에서는 검증하지 않았습니다. 악기 분리 설치 스크립트(`npm run stems:setup`)와 `곡 보내기.cmd`는 Windows 전용입니다.

### 실행

```sh
git clone https://github.com/totokim222111/sing-gym-vr.git
cd sing-gym-vr
npm ci
npm run dev
```

- **PC**: <http://localhost:5237/>을 열고 **PC에서 미리보기**를 누르세요.
- **퀘스트**: `npm run dev` 대신 `npm run dev:https`를 실행하세요. 같은 Wi-Fi의 퀘스트 브라우저에서 터미널에 나온 Network 주소(`https://<PC의 LAN IP>:5237/`)를 열고 개발용 인증서 경고를 넘긴 뒤 **VR 입장**을 누르세요. WebXR은 HTTPS에서만 열립니다.

처음 받은 저장소에는 곡이 없어서 첫 화면에 `등록된 곡이 없어요.`가 나옵니다. 아래 순서로 곡을 넣으세요.

## 나만의 음악으로 게임 만들기

> **음원 권리**: 저장소에는 플레이할 곡이 없습니다(입구·로비 배경 음악만 CC BY 4.0으로 들어 있습니다). 직접 만든 곡, 이용 조건이 게임 사용과 공개 배포를 허락하는 AI 생성 곡, 정식으로 이용 허락을 받은 곡만 넣으세요. 배포한 사이트는 주소를 아는 누구나 열 수 있고 음원 파일도 내려받을 수 있습니다.

1. **코드 받기와 설치**: 위의 [실행](#실행)처럼 `git clone` 후 `npm ci`를 실행하세요.
2. **FFmpeg 확인**: `ffmpeg -version`이 버전을 출력해야 합니다. 악기별 분석을 쓰려면 Windows에서 `npm run stems:setup`을 한 번 실행하세요(약 6.5 GB). 건너뛰면 원곡을 그대로 분석합니다. [악기 분석 안내](tools/stems/README.md)
3. **곡을 한 폴더에 모으기**: MP3, OGG, M4A, WAV, FLAC 파일을 넣으세요. 파일당 25 MiB 이하, 길이는 2초~15분입니다. 하위 폴더는 읽지 않고, 파일 이름이 곡 제목이 됩니다.
4. **가져오기**: 곡마다 분석하고 세 난이도 채보를 만들어 `public/songs/<id>/`에 저장합니다.

   ```sh
   npm run songs:import -- "D:\Music\gym"
   ```

5. **플레이해 보기**: `npm run dev`(퀘스트는 `npm run dev:https`)로 열고 곡 목록을 확인하세요. 개발 서버가 켜져 있었다면 게임 페이지를 새로고침하세요.
6. **빌드**: `npm run build`가 `.local/dist-public/`에 정적 사이트를 만듭니다. 가져온 곡이 함께 들어갑니다. 파일이 20,000개를 넘거나 25 MiB가 넘는 파일이 있으면 빌드가 멈춥니다.
7. **내 Cloudflare Pages에 배포**: Cloudflare 계정이 없으면 <https://dash.cloudflare.com/sign-up>에서 무료로 만드세요. 로그인은 브라우저에서 직접 허용합니다. 프로젝트 만들기는 처음 한 번만 합니다.

   ```sh
   npx wrangler login
   npx wrangler pages project create <your-project> --production-branch main
   npx wrangler pages deploy .local/dist-public --project-name <your-project> --branch main
   ```

   배포가 끝나면 출력에 나온 `https://<your-project>.pages.dev` 같은 주소를 퀘스트 브라우저에서 여세요. pages.dev는 HTTPS라 바로 **VR 입장**이 됩니다. 로비에서 곡과 모드를 고르고 **시작** 타깃을 치면(듀얼 소드는 **베어서 시작**을 베면) 곡이 시작됩니다. 기록과 설정은 그 기기의 브라우저에 저장됩니다. Cloudflare 계정이 여러 개면 `CLOUDFLARE_ACCOUNT_ID`를 지정하세요. AI 에이전트가 이 명령을 실행할 때의 주의 사항은 [AGENTS.md](AGENTS.md#9-배포-사용자의-cloudflare-pages)에 있습니다.

곡을 더하거나 바꿀 때는 가져오기 → 빌드 → 배포를 다시 하면 됩니다. NAS에 설치했다면 곡은 NAS의 채보 스튜디오(`/note`)로 반영합니다([곡과 채보 반영하기](AGENTS.md#곡과-채보-반영하기)). `public/songs/`는 Git에서 제외되어 있으니 곡은 커밋되지 않습니다. 곡 하나를 다시 만들려면 그 곡 폴더를 지운 뒤 다시 가져오세요. 채보를 직접 손보려면 [채보 스튜디오](tools/songs/README.md#채보-스튜디오)를 쓰세요.

## AI 에이전트에게 맡기기

Claude Code, Codex 같은 코딩 에이전트에게 아래 문장 중 하나를 붙여 넣고 경로와 이름만 바꾸세요. 에이전트는 [AGENTS.md](AGENTS.md)의 순서대로 준비물을 확인하고, 음악 폴더와 음원 권리, 배포할 프로젝트 이름을 묻습니다. 곡마다 복싱과 듀얼 소드의 세 난이도 채보가 자동으로 만들어집니다. Cloudflare 로그인은 브라우저에서 직접 허용하면 되고, 비밀번호나 토큰을 알려 줄 필요는 없습니다.

**받아서 만들고 배포하기**

```text
https://github.com/totokim222111/sing-gym-vr 를 받아서 D:\Music 폴더의 내 곡으로 게임을 만들고, 내 Cloudflare Pages(프로젝트 이름: my-vr-gym)에 배포해 줘. 순서는 AGENTS.md를 따라.
```

**배포 없이 내 PC와 퀘스트에서만**

```text
https://github.com/totokim222111/sing-gym-vr 를 받아서 D:\Music 폴더의 내 곡으로 게임을 만들고, PC와 퀘스트에서 해 볼 수 있게 개발 서버를 켜 줘. 배포는 하지 마. 순서는 AGENTS.md를 따라.
```

**악기별 분석까지**

```text
sing-gym-vr에 악기 분리(Demucs)를 설치하고 D:\Music 폴더의 곡을 악기별 분석으로 가져와 줘. 설치가 실패하면 원곡 분석으로 진행해. 순서는 AGENTS.md를 따라.
```

**나중에 곡 추가하기 (Cloudflare Pages)**

```text
sing-gym-vr에 D:\Music\new 폴더의 곡을 추가하고 다시 빌드해서 my-vr-gym에 배포해 줘. AGENTS.md의 '곡과 채보 반영하기'를 따라.
```

**내 NAS에 게임과 채보 스튜디오 설치하기**

```text
https://github.com/totokim222111/sing-gym-vr 를 받아서 내 Synology NAS에 게임과 채보 스튜디오(/note)를 설치해 줘. NAS 주소는 nas.local, SSH 사용자는 me, 설치 경로는 /volume1/docker/vrgym, 게임 주소는 https://vrgym.example.com 이야. sudo와 비밀번호는 내가 직접 입력할게. 순서는 AGENTS.md의 11단계를 따라.
```

에이전트는 PC에서 빌드해 SSH로 올리고, `sudo docker compose`, DSM의 역방향 프록시와 인증서, 스튜디오 첫 비밀번호처럼 사용자가 직접 할 단계는 명령과 값을 알려 주고 결과를 확인합니다. 설치가 끝나면 스튜디오의 대기 폴더에 음원을 넣고 **채보 만들기**로 두 모드의 채보를 만듭니다. [NAS 설치 안내](deploy/nas/README.md)

**나중에 곡 추가하기 (NAS)**

```text
D:\Music\new 폴더의 곡을 내 NAS(https://vrgym.example.com)로 보내 줘. 채보는 NAS의 /note에서 다듬어서 게임에 추가할게. AGENTS.md의 '곡과 채보 반영하기'를 따라.
```

곡과 채보는 각자 자기 PC에서 만들고, Cloudflare Pages를 쓰면 로컬 빌드에 넣어 다시 배포하고, NAS를 쓰면 NAS의 채보 스튜디오(`/note`)로 보내 다듬은 뒤 **게임에 추가**합니다.

**BeatSaver·osu! 맵으로 개인 플레이**

```text
sing-gym-vr 개발 서버를 켜고 BeatSaver 맵 1a0b6을 개인 플레이용으로 가져와 줘. 공개 배포에는 넣지 마. 순서는 docs/맵-가져오기.md를 따라.
```

## 자주 쓰는 명령

| 명령 | 하는 일 |
|---|---|
| `npm run dev` | 개발 서버, <http://localhost:5237/> (HTTP) |
| `npm run dev:https` | 같은 포트를 HTTPS로. 퀘스트에서 LAN 주소로 접속 |
| `npm run songs:import -- "<파일 또는 폴더>"` | 곡 가져오기와 자동 채보. `--mix`는 원곡 분석 |
| `npm run songs:add -- <파일> [옵션]` | 제목·BPM·시드·프리셋을 직접 지정해 가져오기. `--help` |
| `npm run songs:beatsaver -- convert <번호·주소·zip> --out public/songs [--fill]` | BeatSaver 맵을 개인 플레이용 곡으로 가져오기. [가이드](docs/맵-가져오기.md) |
| `npm run songs:osu -- convert <파일.osz> --out public/songs [--fill]` | osu! 비트맵을 개인 플레이용 곡으로 가져오기 |
| `npm run stems:setup` | 악기 분리 환경 설치(Windows) |
| `npm run stems` | 악기 분리 도우미(127.0.0.1:8765). 채보 스튜디오의 악기별 분석에 사용 |
| `npm run typecheck` / `npm test` | 타입 검사 / Vitest. 바쁜 PC는 `npx vitest run --maxWorkers=2` |
| `npx tsx tools/sword-playtest.ts <채보.json>` | 사람만큼 어긋나는 가상 플레이어로 듀얼 소드 채보를 실제 판정으로 채점 |
| `npm run build` | 공개판 정적 빌드 → `.local/dist-public/` |
| `npm run preview` | 빌드 결과를 <http://localhost:5173/>에서 확인 |
| `npm run build:nas` / `npm run deploy:nas` | 자체 호스팅 스튜디오(`/note/`) 포함 빌드 / NAS 배포 |

## 프로젝트 구조

| 경로 | 내용 |
|---|---|
| `index.html` | 게임 입구. `src/app/`이 three.js·WebXR 게임을 묶습니다 |
| `chart-maker.html` | 채보 스튜디오. 개발 서버와 NAS판에서만 열립니다 |
| `send.html` | 곡 보내기 페이지(악기 분석 도우미가 띄움) |
| `play.html`, `dev.html` | 개발용 입구 |
| `coach-rig-lab.html`, `env-viewer.html`, `menu-lab.html`, `vector-lab.html`, `lab/` | 그림·UI 작업용 실험 페이지 |
| `src/` | 게임 코드: `game`(판정·점수), `chartgen`(자동 채보), `songs`(곡 목록), `environments`(배경), `menu`, `flow`, `coach`, `objects`, `render`, `ui` 등 |
| `public/` | 런타임 파일: 폰트, 그림, GLB 모델, 코치 음성, `songs/`(내 곡 보관, Git 제외) |
| `tools/` | 곡 가져오기(`songs`), 악기 분석(`stems`), NAS 빌드·배포(`nas`), 음성·그림·검사 도구 |
| `server/` | 자체 호스팅 스튜디오 서버(Node) |
| `deploy/nas/` | Docker Compose와 NAS 설치 안내 |
| `art/` | Blender 스크립트, 배경 모델 빌더, 코치 그림·리그 원본, 에셋 출처 |
| `packages/rig2d/` | 코치 2D 리그 엔진 |
| `docs/` | 기획서, 콘셉트 그림, 코치 녹음 대본 |
| `config.example.json` | 개인 설정 예시. NAS나 곡 보내기를 쓸 때만 `.local/config.json`으로 복사 |
| `.local/` | Git 제외. 개인 설정, 빌드 결과, 악기 분리 환경, 캐시 |

## 문서

| 문서 | 내용 |
|---|---|
| [AGENTS.md](AGENTS.md) | AI 에이전트용 작업 순서: 내 음악으로 만들고 배포하기 |
| [자동 채보](tools/songs/README.md) | 채보 규칙, 난이도, 채보 스튜디오, 파일 형식 |
| [맵 가져오기](docs/맵-가져오기.md) | 직접 구동할 때 BeatSaver·osu! 맵을 `/note`에서 주소나 zip으로 가져오기 |
| [악기 분석](tools/stems/README.md) | Demucs 설치, 분리·분석, 곡 보내기 |
| [게임 기획서](docs/기획서.md) | 판정·점수·채보·코치·화면의 기준 숫자 |
| [메뉴와 설정](src/menu/README.md) | 로비와 설정에서 바꿀 수 있는 것 |
| [배경 추가](src/environments/README.md) | 새 장소 만들기, 성능 예산, 품질 기준 |
| [코치 음성](docs/voice/README.md) | 대본과 음성 파일 넣기 |
| [2D 리그 엔진](packages/rig2d/README.md) | 코치 초상 엔진 |
| [Blender 그림](art/README.md) | 모델·반사 지도 다시 만들기(영문) |
| [NAS 설치](deploy/nas/README.md) | 자체 호스팅 게임과 스튜디오 |
| [NAS AI 채보 API](server/README-ai.md) | Codex 연동 서버 API(영문) |

## 라이선스

- [트레이너 다섯 명의 2D 리그](art/coach-rig/v2/README.md)는 [공개 캐릭터 시트 v2](https://github.com/totokim222111/ai-character-sheets/tree/1cab528b6fa691193c012e02d3ef183ba5ecc52d/characters)의 표정과 VR GYM의 운동용 손동작을 함께 사용합니다.
- [지피짱 치비 모델과 기본 동작](public/licenses/Chatjip-Chibi.txt)은 재킷 착용 모델(Unlicense)과 Quaternius의 대기 동작(CC0)을 사용했습니다. 비공식 팬 캐릭터이며 로고와 상표의 권리는 각 소유자에게 있습니다.

- **프로젝트가 만든 모든 것**: [The Unlicense](LICENSE). 코드, 코치 캐릭터 그림과 음성, 배경, 모델, 문서를 출처 표시 없이 어떤 목적으로든 쓸 수 있습니다.
- **서드파티 자료**: 각 원래 라이선스를 따릅니다. 입구·로비 음악(Kevin MacLeod, CC BY 4.0, 출처 표시 필요), 듀얼 소드 타격음(CC0), 폰트(SIL OFL 1.1), ZzFX(MIT), Kenney Nature Kit(CC0) 등입니다. [목록](LICENSE-ASSETS.md) · [자세한 출처](art/LICENSES.md)
- **곡과 맵**: 플레이할 곡은 들어 있지 않습니다. 공개 사이트에는 배포할 권리가 있는 곡만 넣으세요. BeatSaver·osu!에서 가져온 맵과 음원은 개인 플레이에만 쓰세요.

## 사용한 오픈소스

[three.js](https://threejs.org/), [Vite](https://vite.dev/), [TypeScript](https://www.typescriptlang.org/), [Vitest](https://vitest.dev/), [Demucs](https://github.com/facebookresearch/demucs), [PyTorch](https://pytorch.org/), [ZzFX](https://github.com/KilledByAPixel/ZzFX), [IWER](https://github.com/meta-quest/immersive-web-emulation-runtime), fflate, fft.js, sharp, glTF Transform, meshoptimizer, 폰트 Fredoka·Jua·Noto Sans KR·Oxanium. 버전과 고지는 `package.json`, `package-lock.json`, [art/LICENSES.md](art/LICENSES.md)에 있습니다.
