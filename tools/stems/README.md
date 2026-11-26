[메인 게임](../../README.md) · [자동 채보](../songs/README.md) · **악기 분석**

# 악기 분석

Demucs v4의 `htdemucs` 모델로 음원을 드럼(`drums`), 베이스(`bass`), 기타 반주(`other`), 보컬(`vocals`) 네 줄기로 나눕니다. [자동 채보](../songs/README.md)의 분석기(`src/chartgen/stemAnalysis.ts`)가 줄기마다 타점, 세기, 음량, 지속음을 뽑아 `analysis.json`에 저장하고, 생성기는 이 정보로 4마디마다 칠 악기를 고르고 스쿼트·위빙 자리를 정합니다.

악기 분석은 선택 사항입니다. 설치하지 않으면 원곡을 대역별 온셋·박자·구간 에너지로 분석해 채보를 만듭니다. 분리한 줄기 소리는 곡 폴더에 저장하지 않고 분석 결과만 남깁니다.

## 구성

| 구성 | 파일 | 역할 |
|---|---|---|
| 설치 | `setup.ps1` (`npm run stems:setup`) | Windows용 `.local/stems-venv` 설치 |
| 분리 엔진 | `processing.py` | FFmpeg로 디코딩 → Demucs → 22,050 Hz PCM16 |
| 파일 분리 | `separate.py` (`npm run stems:file`) | 파일 하나를 `.local/` 아래에 분리 |
| 도우미 서버 | `server.py` (`npm run stems`) | `127.0.0.1:8765`. 채보 스튜디오와 곡 보내기 페이지가 사용 |
| 곡 보내기 | `send.mjs` (`npm run send`), `send.html`, `src/send/` | 분리 → 분석 → 규칙 채보 → NAS 초안 업로드 |
| 음악 폴더, NAS 업로드 | `library.py`, `nas_upload.py` | 곡 보내기 페이지의 폴더 목록과 업로드 |
| 테스트 | `test_library.py`, `test_send.py` | Python 단위 테스트 |

## 설치

필요한 것: Python 3.11 64비트, FFmpeg 7 이상(파일 디스크립터 `fd:` 입력을 씁니다), 내려받기 약 6.5 GB. NVIDIA GPU가 있으면 CUDA로, 없으면 CPU로 분리합니다. 기획서 기준으로 한 곡에 GPU 약 25초, CPU 약 90초가 걸립니다.

**Windows**(검증됨, `py` 런처 필요):

```powershell
npm run stems:setup
```

`.local/stems-venv`에 Torch·torchaudio 2.8.0(CUDA 12.6 휠)과 `demucs==4.0.1`을 설치합니다. CUDA 휠도 GPU가 없으면 CPU로 돕니다.

**macOS·Linux**(미검증): 설치 스크립트가 없으니 같은 경로에 직접 만드세요. 명령들은 `.local/stems-venv/bin/python`을 찾습니다.

```sh
python3.11 -m venv .local/stems-venv
.local/stems-venv/bin/python -m pip install torch==2.8.0 torchaudio==2.8.0 demucs==4.0.1
```

**확인**:

```powershell
.local/stems-venv/Scripts/python.exe -c "import demucs, torch; print(torch.__version__, torch.cuda.is_available())"
```

macOS·Linux에서는 `.local/stems-venv/bin/python`으로 바꿔 실행하세요. 모델 가중치는 첫 분리 때 `.local/stems-venv/cache/`에 내려받습니다.

## 쓰는 법

### 곡 가져오기와 함께 (가장 쉬움)

```sh
npm run songs:import -- "<음원 파일 또는 폴더>"
```

분리 환경이 있으면 자동으로 악기별 분석을 합니다. 분리에 실패하면 그 파일은 실패로 보고하니 `--mix`로 원곡 분석을 하세요. 자세한 규칙은 [자동 채보](../songs/README.md#명령줄)에 있습니다.

### 파일만 분리

```sh
npm run stems:file -- .local/stems/my-song/audio.mp3 --out .local/stems/my-song
npm run songs:add -- .local/stems/my-song/audio.mp3 --stems .local/stems/my-song
```

출력 폴더는 프로젝트의 `.local/` 아래여야 합니다. 결과는 `drums.wav`, `bass.wav`, `other.wav`, `vocals.wav`, 네 채널을 묶은 `stems.wav`(22,050 Hz PCM16), 모델·장치·시간을 담은 `meta.json`입니다. 두 번째 줄처럼 `songs:add --stems`에 폴더나 `stems.wav`를 넘기면 다시 분리하지 않고 곡을 만듭니다.

### 도우미 서버

```sh
npm run stems
npm run stems -- --port 8766
```

`준비됨 (cuda, 127.0.0.1:8765)`처럼 장치와 주소가 나오면 <http://127.0.0.1:8765/health>에서 상태를 볼 수 있습니다. `Ctrl+C`로 끕니다. [채보 스튜디오](../songs/README.md#채보-스튜디오)에서 분석 방식 **악기별(권장)**을 고르면 이 도우미에 곡을 보냅니다.

| 항목 | 값 |
|---|---|
| 엔드포인트 | `GET /health`, `POST /separate`(본문은 오디오 파일 바이트 그대로) |
| 입력 | MP3, WAV, OGG, FLAC, M4A. 최대 80 MB, 15분 |
| 응답 | 네 채널 PCM16 22,050 Hz WAV 하나. 채널 순서는 `X-Stems-Order`, 장치는 `X-Stems-Device`, 걸린 시간은 `X-Stems-Seconds` |
| 동시 작업 | 한 번에 하나. 작업 중이면 `409` |
| 허용 출처 | `http(s)://localhost:5237`, `http(s)://127.0.0.1:5237`, `.local/config.json`의 `nasUrl`, `STEMS_ORIGINS`(쉼표 구분) |
| 포트 | `--port` 또는 `STEMS_PORT`, 기본 8765 |

## 곡 보내기

```sh
npm run send
```

Windows에서는 프로젝트 폴더의 `곡 보내기.cmd`를 두 번 눌러도 됩니다. 페이지를 `.local/send-web/`에 빌드하고 도우미를 띄운 뒤 기본 브라우저에서 <http://127.0.0.1:8765/>을 엽니다. `--no-browser`는 주소만 출력하고, `--port`로 포트를, `--library "<음악 폴더>"`로 음악 폴더를 바꿉니다.

**보내기에는 자체 호스팅 서버(NAS)가 필요합니다.** 음원을 한 곡씩 분리하고 악기별로 분석해 규칙 채보 세 난이도를 만든 뒤, 원곡·분석·채보를 NAS의 비공개 초안으로 올립니다. NAS 없이도 음악 폴더를 둘러보고 미리 들을 수는 있지만, 로컬에 곡을 만들려면 `npm run songs:import`를 쓰세요.

1. NAS의 `/note#upload-key`에서 **키 만들기**로 업로드 키를 만들고 복사하세요. [NAS 설치 안내](../../deploy/nas/README.md#pc에서-곡-보내기)
2. 곡 보내기 페이지의 **NAS 연결**에 주소(`https://<your-nas-host>`)와 키를 넣고 **저장하고 확인**을 누르세요.
3. **음악 폴더**에서 곡을 찾아 **보내기**를 누르거나, 여러 곡을 골라 **선택한 곡 보내기**를 누르세요. 60 MB 이하의 MP3, M4A, OGG, WAV, FLAC 파일이나 폴더를 끌어 놓아도 됩니다. 원곡의 SHA-256으로 중복을 먼저 확인하고, **NAS 중복 확인**은 폴더 전체를 비교합니다.

| 설정 | 위치 |
|---|---|
| 기본 음악 폴더 | `--library` → 페이지의 **폴더 바꾸기**로 저장한 경로 → `.local/config.json`의 `musicLibrary` → 홈의 `Music` 순 |
| 업로드 키, 보낸 기록, 저장한 폴더 | Windows `%LOCALAPPDATA%\my_vr_gym\`, 그 밖 `~/.local/share/my_vr_gym/` (`nas-upload.json`, `send-history.json`, `send-library.json`) |

키는 이 PC에만 저장되고 브라우저에는 끝 네 글자만 돌아옵니다. 업로드 키로는 새 비공개 초안만 올릴 수 있습니다. 페이지와 API는 `127.0.0.1`에만 열리며, 전송과 폴더 관리 요청은 `X-Send: 1`과 같은 출처를 요구합니다.

## 테스트

```powershell
.local\stems-venv\Scripts\python.exe -B -X utf8 -m unittest discover -s tools/stems -p "test_*.py"
```

macOS·Linux에서는 `.local/stems-venv/bin/python`으로 실행하세요.

## 문제 해결

| 증상 | 해결 |
|---|---|
| `악기 분리 도우미를 설치하려면 npm run stems:setup을 실행해 주세요.` | 설치가 안 됐습니다. 위 설치 순서를 따르거나 `songs:import`에 `--mix` |
| `FFmpeg를 찾을 수 없습니다.` / `파일 디스크립터를 지원하는 FFmpeg 7 이상이 필요합니다.` | FFmpeg 7 이상을 설치하고 PATH에 추가 |
| VRAM 부족 | CUDA 메모리 오류가 나면 짧은 구간으로 다시 시도하고, 그래도 실패하면 CPU로 바꿉니다. 실제 장치는 `X-Stems-Device`나 `meta.json`에서 확인 |
| 포트 사용 중 | 포트를 쓰는 프로세스를 확인하거나 `--port`로 바꿉니다. 스튜디오는 기본 8765를 찾습니다 |
| 브라우저가 로컬 네트워크 접근을 물음 | 스튜디오 페이지에서 허용합니다. 이전에 막았다면 사이트 설정에서 바꾼 뒤 새로고침 |
| 설치 실패(Torch·Demucs) | 원곡 분석으로 계속 쓸 수 있습니다. 다시 설치하려면 `.local/stems-venv`를 지우고 설치 명령을 다시 실행 |

설계 배경은 [기획서 6.1 곡 분석](../../docs/기획서.md#61-곡-분석)과 [6.4 채보 스튜디오와 곡 추가](../../docs/기획서.md#64-채보-스튜디오와-곡-추가)에 있습니다.
