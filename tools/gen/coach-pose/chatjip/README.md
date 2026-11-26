# 지피짱 치비 코치 포즈

Built-in `image_gen` 사용. API/CLI 이미지 생성, 프로젝트 의존성 설치, commit/push 없음.

## 재실행

작업 폴더에서 `python tools/gen/coach-pose/chatjip/extract_poses.py`.
Python 3 + 시스템 Pillow만 필요하다. 원본 1024×1536 시트를 512×768 셀로 나누고,
그린 배경의 색 혼합을 풀어 알파를 계산한 뒤 RGB의 초록 스필을 제거한다.
분리된 배경 잡음을 제거하고 알파 경계에 사방 8px 투명 여백을 붙인다.
확대/축소/리샘플링은 전혀 하지 않는다. `pixelScale`은 전부 1.0이다.
`heightRatio`는 여백을 포함한 PNG 높이를 idle PNG 높이로 나눈 값이다.

## 생성 이력

총 도구 호출 4회. 포즈별 시도는 cheer 3회, 나머지 7개 2회다.

| 호출 | 원본 | 프롬프트 | 결과/선택 |
|---|---|---|---|
| 1 | source-attempt-01.png | prompt-attempt-01.txt | 1536×1024, 4×2. 각 포즈 약 400px여서 최종 미사용 |
| 2 | source-attempt-02a.png | prompt-attempt-02a.txt | 1024×1536, 2×2. idle/greet/warn 채택. cheer 팔 높이 재교정 |
| 3 | source-attempt-02b.png | prompt-attempt-02b.txt | 1024×1536, 2×2. praise/demoJab/demoGuard/finish 채택 |
| 4 | source-attempt-03-cheer.png | prompt-attempt-03-cheer.txt | 호출 2 시트의 cheer만 편집. 해당 셀만 최종 채택 |

읽기 전용 참조: `<코치 원본 폴더>/chatjip/master-chibi-v03.png`,
동일 v03 `STYLE-GUIDE.md` 치비 절 및 `chatjip/prompts/master-chibi-v03.txt`.
호출 1은 마스터를, 호출 2는 마스터+호출 1을,
호출 3은 마스터+호출 2를, 호출 4는 호출 2를 이미지 참조로 사용했다.
원본 참조는 수정하지 않았다.

## 직접 시각 검수

`contact-sheet.png`는 중간 회색 배경 위 가로 한 줄, 원본 1:1 배율이다.
`contact-sheet-detail.png`는 같은 배율의 4×2 배치이며 두 파일 모두 직접 열어 확인했다.
캐릭터와 얼굴 비율은 시각적으로 일치한다. 생성 그림 특성상 선/실루엣의 픽셀 단위 미세 차이는 있다.

| 포즈 | 캐릭터 동일성 | 손발/동작 | 가장자리 |
|---|---|---|---|
| idle | 양호, 은발/파란 속머리/머리핀/분홍 볼 유지 | 평평한 눈꺼풀, 팔 살짝 벌림, 두 발 온전 | 양호, 초록 스필 없음 |
| greet | 양호 | 한 손의 손바닥 인사, 옅은 미소, 두 발 온전 | 양호 |
| cheer | 양호 | 높은 V자 두 팔, 감은 눈/활짝 웃음, 점프와 양쪽 밑창. 손 높이는 머리 양옆의 이마 높이 | 양호 |
| warn | 양호 | 앞으로 내민 손바닥, 다섯 손가락, 진지한 눈, 두 발 온전 | 양호 |
| praise | 양호 | 엄지와 구부린 나머지 손가락 구분, 잘난 미소 | 양호 |
| demoJab | 양호 | 캐릭터 왼손/화면 오른쪽 주먹 잽, 반대 손 가드, 두 발 온전 | 양호 |
| demoGuard | 양호 | 양 주먹 사이로 눈이 보임, 굽힌 무릎, 두 발 온전 | 양호 |
| finish | 양호 | 둥근 손등을 이마에 대는 간단한 치비 표현, 옅은 미소 | 양호 |

심각한 동일성/손발/가장자리 불량으로 제외해야 할 최종 포즈는 없다.
cheer는 3차에도 손이 정수리보다 높지는 않으므로, 완전히 머리 위까지 뻗는 자세가 필요하면 미충족이다.
finish의 손은 마스터처럼 둥근 치비 손으로 단순화되었다.

## 산출물

- `public/assets/coach/chatjip/chibi/pose/`: idle.png, greet.png, cheer.png, warn.png, praise.png, demoJab.png, demoGuard.png, finish.png, manifest.json
- 현재 폴더: 원본 4장, 프롬프트 4개, extract_poses.py, extraction-report.json, contact-sheet.png, contact-sheet-detail.png, README.md
- `extraction-report.json`에 원본 해시/셀 좌표/콘텐츠 경계/리샘플링 미사용 기록을 보관한다.
