# 하늘섬 · isles

`env-viewer.html?env=isles&yaw=0&pitch=0&t=12&fov=64&stage=1`

공유 kit·registry·게임·스킨 파일은 수정하지 않았다. `index.ts`가 자동 등록되며,
전용 서버 포트는 5184, 빌드 결과는 `.local/dist-isles`다.

## 층과 움직임

| 층 | 형태 / 거리 | 움직임 |
| --- | --- | --- |
| 하늘과 먼 구름 탑 | kit 하늘 돔 + 그림 파노라마, 반지름 340m | 주광 왼쪽 위 약 54°, 낮은 알파 빛줄기 3개 |
| 왼쪽 섬 | 휜 알파 테스트 그림, 약 85m, 두 폭포, 기존보다 13% 축소 | 16초 주기 ±0.6m, 마스크 안에서만 물 흐름 |
| 오른쪽 섬 | 휜 알파 테스트 그림, 약 102m, 한 폭포 | 19초 주기 ±0.6m, 물 흐름 |
| 먼 군도 | 5개 섬을 그린 그림, 246m | 섬 영역마다 다른 UV 부유 위상, 전체 이동과 합쳐 ±0.6m |
| 뒤쪽 섬 | 가까운 그림 두 장(122/136m) + 새 먼 군도(230m) | 서로 다른 부유 주기, 후면 광원 방향에 맞춰 UV 반전 |
| 구름 바다 | y=-42m 불투명 바닥 + 그림 구름 덩어리 14개(35~394m) + 작은 안개 조각 3개 | 층 시차·바닥 흐름·구름 그림자·구름 이동 |
| 가까운 곶 | 앞 4.7m·옆 5.5m·뒤 15.5m, 둥글게 말리는 흙/바위 가장자리 | 4종 그림 풀·꽃 포기 820개 흔들림 |
| 가까운 소품 | 막대 나무와 이끼 원반 바위 제거 | 가까운 깊이감은 곶의 입체 가장자리와 풀 포기로 제공 |
| 생명·공기 | 가까운 새 16마리·먼 새 24마리, 꽃잎·빛 먼지·폭포 물보라 | 날갯짓·비행·부유·물보라 소멸 |

섬 그림은 6장, 풀과 구름은 각각 인스턴싱한 그림 cutout으로 그린다. 모두
알파 테스트 후 불투명 alpha=1로 출력해 투명 캔버스의 흰 테두리를 없앴다. 앞쪽 중앙은
하늘색으로 비우고, 큰 흰 구름은 통로 아래와 좌우에 둔다. 멀리서 비스듬히 보이는
구름 바닥은 같은 파노라마의 구름 그림으로 이어진다. 렌더 타깃·후처리는 없다.
재생 루프에서는 clock uniform과 기존 객체의 y 위치만 바꾼다.

## 재현과 검증

```powershell
npx vite --host 127.0.0.1 --port 5184 --strictPort
python tools/gen/env/isles/prepare-v2.py
node tools/gen/env/isles/review.mjs --all
node tools/gen/env/isles/readability.mjs
node tools/gen/env/isles/verify.mjs
python tools/gen/env/isles/compare.py
npx tsc --noEmit
npx vitest run src/environments/isles
npx vite build --outDir .local/dist-isles --emptyOutDir
```

이미지는 내장 imagegen으로 누적 9회(검수 보완 3회) 생성했다. 원본·정확한 프롬프트·Pillow 가공 코드는
`tools/gen/env/isles/`에, 런타임에서 사용하는 WebP 8장은 `public/environments/isles/`에 있다.
`prepare.py`는 보관한 원본을 우선 사용하므로 다시 생성하거나 다운로드하지 않는다.
재현에 필요한 이미지 라이브러리는 Pillow뿐이다.

측정 기준은 Chrome headless / ANGLE SwiftShader, 1664×936, 단일 시점이다.
환경 최대 18콜 / 13,142삼각형, 무대 포함 `.info()` 최대 26콜 / 15,438삼각형이다.
정면 무대의 8콜 / 2,296삼각형을 제외한 추정치도 같은 예산 안이다.
여덟 텍스처의 RGBA8+밉맵 합은 60,120,512바이트, 약 57.335MiB다.
검수 시야에서 화면 1/6 이상을 덮는 반투명 면은 0개다. 작은 하늘 halo 1개,
좁은 빛줄기 3개, 안개 조각 3개와 작은 입자만 일반/가산 알파를 사용한다.

60초 실제 재생 중 지오메트리 23 / 텍스처 9(무대 포함)가 유지됐다. 여섯 번 교체·해제,
로딩 중 취소 후에는
기준 지오메트리 8 / 텍스처 1로 돌아온다. 상세 수치와 콘솔 검사 결과는
`tools/shots/env-isles/verification.json`, 각 방향 수치는 `review.json`에 저장한다.
색·흰 표식 검사는 구경 페이지에만 잠깐 추가한 테스트 구슬로 확인하며 실제 게임은 실행하지 않는다.

## 시각 검수

`front`, `left45`, `right45`, `left90`, `right90`, `rear`, `up30`, `down20`,
`motion-a`, `motion-b`, `parallax-left`, `parallax-right`, `readability`,
`concept-compare`, `contact-sheet`를 직접 보고 검수한다.

검수 보완에서는 사람이 지적한 가까운 3D 덩어리를 제거하고, 풀밭의 반복 텍스처를
한 번 펼친 큰 색 얼룩 그림으로 바꿨다. 정면·좌우의 작은 곶 밖으로 구름 바다가
넓게 보이고 뒤쪽에도 구름 탑과 먼 섬이 있다. 구름 카드의 흰 테두리와 교차 평면의
직선 이음매를 제거한 후 같은 캡처 세트를 직접 다시 보고 확인했다.
풀 포기는 4종 아틀라스를 반복하므로 일부 같은 모양이 남는다. Quest 2 실제 프레임
시간과 양안 체감은 헤드셋에서 아직 측정하지 않았다.

구경 페이지 요청: 로딩 중 다른 배경으로 바꾸면 이전 `set()`의 반환 Promise가
완료되지 않는다. 검사에서는 취소할 환경 자체의 `ready`를 보관해 기다린다.
공유 페이지는 수정하지 않았다. kit 수정 요청은 없다.
