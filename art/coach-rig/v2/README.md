# VR GYM 트레이너 v2

[공개 시트](https://github.com/totokim222111/ai-character-sheets/tree/1cab528b6fa691193c012e02d3ef183ba5ecc52d/characters)의 4×3 표정 원화와 기존 운동용 팔을 결합한다. [원본 목록과 이용 조건](../../../public/licenses/Coach-Sheets-v2.txt)에 다섯 시트의 경로가 있다. 기존 리그와 승인된 원화는 보존하고, 게임에는 `public/assets/coach/<id>/rig-v2/`와 새 썸네일만 넣는다. 목소리, 캐릭터 ID, 콤보 동작 번호는 유지한다.

## 다시 만들기

저장소 루트에서 `npm ci`로 의존성을 준비하고, 마지막 인자에 별도로 받은 `ai-character-sheets` 저장소의 경로를 넘긴다. 파일마다 SHA-256을 검사하므로 다른 시트가 섞이면 빌드를 중단한다. 게임 실행에 시트 저장소가 필요하지는 않다.

```sh
npm run coach:rig:v2 -- ../ai-character-sheets
node tools/coach/thumbs.mjs
npx vitest run packages src/coach
node art/coach-rig/v2/review.mjs
```

검수 스크립트는 격리된 Chromium과 로컬 Vite를 사용한다. `.local/v2coach/renders/`의 표정, 손짓, 발음, 96픽셀 통화 창, Canvas2D 비교 이미지와 `report.json`을 확인한다. 게임 안에서는 로비 코치 선택, 일시정지 설정, 운동 중 통화 창에서 확인한다. 개발 서버의 `/coach-rig-lab.html?coach=claude`에서도 동작을 선택할 수 있다.

## 조정할 위치

- `landmarks.mjs`에는 각 칸의 왼눈, 오른눈, 입 중심을 656×645 원화 좌표로 기록한다. 기울어진 눈의 중심선에 맞춰 눈썹과 안경까지 함께 옮긴다. 입 크기를 바꿀 때는 안쪽만 확대·축소해 주변 턱선이 따라오지 않게 한다.
- `build.mjs`의 `arms`는 팔꿈치 축과 손 전체를 같은 거리만큼 옮긴다. 클로드짱의 손끝은 안경테에, 딥시크짱의 모은 손은 턱 아래에 맞춘다. 지피짱은 운동용 원화의 별핀과 이너를 사용한다.
- `packages/rig2d`의 `faceRig`는 턱 관절, 홍채와 시선, 머리카락 세 부위의 반응을 정한다. WebGL에서는 표정과 몸이 같은 깊이 곡면을 따른다. 얼굴의 격자를 유지하고 나머지 격자를 줄인 통화 창은 1,364개, 전체 격자는 3,944개의 삼각형으로 그린다. 둘 다 인물당 아틀라스 한 장과 드로우콜 한 번을 사용한다.
