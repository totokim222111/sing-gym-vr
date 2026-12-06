# 개인 NAS에서 VR GYM 열기

게임 주소는 `https://<your-nas-host>/`이고, 채보 스튜디오는 주소창에 `https://<your-nas-host>/note/`를 입력해 엽니다. 스튜디오에서 게임으로 돌아갈 수 있습니다.

AI 코딩 에이전트에게 맡길 때는 [AGENTS.md의 11단계](../../AGENTS.md#11-nas에-설치-자체-호스팅)를 따르게 하세요. 에이전트가 할 일과 사용자가 직접 할 일(`sudo`, DSM 설정, 비밀번호)이 나뉘어 있습니다.

## 처음 한 번

`config.example.json`을 `.local/config.json`으로 복사하고 `nasSshTarget`, `nasRoot`, `nasContainerUser`, `nasUrl`, `nasInboxPath`를 설정하세요. SSH 별칭은 키로 로그인할 수 있어야 하고, 컨테이너 사용자는 NAS 저장 경로에 쓸 수 있어야 합니다. PC에서 `npm run deploy:nas`를 실행하면 게임과 스튜디오, 서버 코드, `compose.yaml`이 NAS에 준비됩니다. 컨테이너가 없는 첫 배포는 ‘컨테이너 미설치’로 끝납니다. NAS의 SSH 터미널에서 아래 명령을 실행하세요. 첫 실행에는 컨테이너 이미지를 내려받는 시간이 걸릴 수 있습니다.

```sh
cd "<NAS 설치 경로>"
sudo docker compose -f compose.yaml up -d
curl -fsS http://127.0.0.1:61680/api/health
```

DSM의 **제어판 → 로그인 포털 → 고급 → 역방향 프록시**에 다음 연결을 등록하세요.

| 항목 | 값 |
|---|---|
| 원본 | HTTPS · <your-nas-host> · 443 |
| 대상 | HTTP · 127.0.0.1 · 61680 |
| 인증서 | <your-nas-host> 인증서 |

프록시가 전달하는 `X-Real-IP`에는 접속자의 주소가 들어가게 하세요. DSM에서 사용자 지정 헤더를 지정한다면 `X-Real-IP`의 값은 `$remote_addr`입니다. 서버는 이 헤더를 먼저 읽고, 없으면 `X-Forwarded-For`의 첫 주소를 읽습니다. 컨테이너 포트는 NAS의 루프백 주소에만 열립니다.

컨테이너를 올린 직후 스튜디오를 열어 비밀번호를 정하세요. 첫 30분은 외부에서도 최초 설정 화면을 열 수 있으므로 외부에 주소를 공유하기 전에 마치는 것이 좋습니다. 이후 최초 설정은 집 안의 사설망 주소에서 가능합니다. 비밀번호와 로그인 정보는 `data/note-auth.json`에 보관됩니다. 로그인 후 상단에서 비밀번호 변경과 로그아웃을 할 수 있습니다.

## 음원에서 게임 곡까지

1. File Station에서 `<NAS 설치 경로>/inbox`를 열거나, Windows 탐색기 주소창에 `\\<your-nas-host>\<share>\vrgym\inbox`를 입력해 음원을 복사하세요. 스튜디오 창에 파일을 놓아도 됩니다.
2. **대기 폴더**에서 곡, 프리셋, 난이도를 고르고 **채보 만들기**를 누르세요. 브라우저가 한 곡씩 분석하므로 끝날 때까지 창을 열어 두세요. 취소해도 먼저 끝난 곡은 초안에 있습니다.
3. **곡 목록 → 편집**에서 타임라인을 끌어 구간을 고르세요. 시작과 길이를 직접 입력해도 됩니다. 집중 동작과 자세를 고르고 **이 구간 다시 만들기**를 누르세요. 편집 기록에서 한 항목만 되돌리거나, 실행 취소와 다시 실행으로 여러 변경을 오갈 수 있습니다.
4. **게임에 추가**를 누른 뒤 게임을 열거나 새로고침하세요. **초안으로 저장**하면 스튜디오에만 보입니다. 이미 공개한 곡도 이 버튼으로 초안으로 내릴 수 있습니다.
5. 대기 음원은 `inbox/.trash/`, 삭제한 곡은 `data/.trash/`로 옮겨집니다. 저장한 곡에는 음원 사본이 있어 대기 파일을 지운 뒤에도 플레이할 수 있습니다.

## PC에서 곡 보내기

`/note#upload-key`에서 **키 만들기**를 누르고 키를 복사하세요. PC에서 `곡 보내기.cmd` 또는 `npm run send`를 실행한 뒤 **NAS 연결**에 주소와 키를 붙여 넣으세요. 이 페이지에 놓은 음원은 PC에서 악기별로 분석되고, 원곡과 분석, 세 난이도의 규칙 채보가 NAS에 비공개 초안으로 저장됩니다. `/note`의 곡 목록에서 편집하거나 저장된 분석으로 AI 채보를 다시 만들 수 있습니다.

- `GET`, `POST`, `DELETE /api/note/upload-key`는 스튜디오 로그인 세션과 `X-Note: 1`이 필요합니다. 발급 또는 교체 응답 한 번에만 키가 표시됩니다. **새 키로 바꾸기**와 **키 끄기**는 기존 키를 즉시 폐기합니다. `data/upload-key.json`에는 SHA-256과 발급·마지막 사용 시각만 저장되며 Unix 파일 권한은 `0600`입니다.
- 업로드 키는 `Authorization: Bearer`로 `GET /api/upload/check`, `PUT /api/upload/audio/<name>`, `PUT /api/upload/songs/<id>`에만 사용합니다. 서버는 중복 확인용 ID·제목·용량·해시를 제공하고, 60 MB 이하의 음원과 24 MB 이하의 곡 데이터를 받습니다. 새 ID의 비공개 초안만 만들 수 있습니다. 10분 안에 인증을 다섯 번 틀리면 잠시 잠깁니다.

## 다음 배포와 되돌리기

PC의 프로젝트 폴더에서 실행하세요.

```sh
npm run deploy:nas -- --dry-run
npm run deploy:nas
npm run deploy:nas -- --rollback
```

첫 줄은 전송할 작업을 보여 줍니다. 둘째 줄은 빌드와 해시 검증 후 `current`를 새 릴리스로 바꿉니다. 서버 코드가 바뀌면 컨테이너가 자동으로 다시 시작합니다. 셋째 줄은 직전 **화면 빌드**로 돌아갑니다. 되돌리기는 이전 배포가 있을 때 사용할 수 있습니다. 릴리스는 최근 세 개를 보관합니다.

게임과 스튜디오의 빌드는 `releases/`, 사용자 곡과 비밀번호는 `data/`, 원본 대기 음원은 `inbox/`에 있습니다. 백업할 때는 `data/`와 `inbox/`를 함께 복사하세요.

채보 도우미의 CLI와 로그인 정보는 `data/codex/`에 보관되며 배포본을 교체해도 유지됩니다. Synology Linux 4.4.302에서는 Codex 0.172.0 설치와 모델 조회가 성공했습니다. Bubblewrap은 사용자 네임스페이스를 만들지 못해 검사 명령 실행을 거부했고, 시작 표시와 쓰기 파일이 모두 없었습니다.

배포 후 `data/codex/status.json`의 `execution.state`와 `execution.isolation`을 확인하세요. `ready`와 `sandbox`는 격리 검사를 통과한 상태입니다. `ready`와 `no-exec`는 격리 명령의 실행이 거부됐으며 모델이 도구 없이 답변할 수 있는 상태입니다. 검사에서 읽기나 쓰기가 가능하거나, 검사 시간이 초과되거나, 결과가 불명확하면 `blocked` 상태로 작업을 차단합니다. [Codex API와 NAS 확인 절차](../../server/README-ai.md)

## PC 검증

`npm run build:public`, `npm run build:nas` 후 `node tools/nas/check-browser.mjs`를 실행하면 설치된 Chrome으로 임시 NAS를 검사하고 1440×900 캡처를 `tools/shots/nas1/`에 저장합니다. 이때 PC의 5237 포트를 비워 두세요. 서버만 시험할 때는 이미 만든 빈 디렉터리를 `NAS_ROOT`, NAS 빌드의 절대 경로를 `NAS_DIST`로 지정한 뒤 `node server/server.mjs`를 실행하세요. 기본 포트는 8080이고 `PORT`로 바꿀 수 있습니다.

