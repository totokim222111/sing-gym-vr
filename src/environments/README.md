# 환경 추가

`src/environments/<id>/index.ts` 하나를 만들고 `meta`(id, 한국어 title, description)와
`createEnvironment(context): GameEnvironment`를 export한다. registry가 `./*/index.ts`를
자동 검색하며 `kit`는 제외한다. 웹의 **배경**, 프로필 `environment`, `?env=<id>`,
개발자용 준비/결과 판의 배경 순환에 등록된다. 현행 VR 설정판은 별도 고정 목록을 쓴다. 스킨은 갑판·블레이드·구슬·
글러브·HUD·소리만 소유한다. 좌표는 +Y 위, −Z 정면, +Z 뒤, 갑판 상면 y=0이다.

```ts
import { assemble, motion, skyDome, water } from '../kit';
export const meta = { id:'coast', title:'노을 해안', description:'…' };
export function createEnvironment(context) {
  const clock = motion();
  const settings = { lights:{direction:[-.4,.2,-.9],ambient:'#bed0ed'},
    fog:{color:'#acd9ec',near:85,far:430} };
  return assemble(meta,context,settings,clock,[
    skyDome({top:'#409aef',horizon:'#ffe1a0',sunDirection:[-.4,.2,-.9]},clock),
    water({y:-.5,sunDirection:[-.4,.2,-.9]},settings,clock),
  ]);
}
```

`kit`에는 하늘 돔/해/빛무리, 파노라마 띠, 노이즈 능선(3단 명암·높이색·설선·림·
공기 원근), 불투명 물(가까운 파도·흐름·해 반짝임), 뒤집은 실루엣 반사, 폭포 3겹/
물보라/안개, 인스턴스 새·구름·풀·나무, 100점 빛 먼지가 있다. 노을 해안은
`water.flow/waveHeight`, `ridge`, `birds`를, 하늘섬은 `ridge.base/depth`, `waterfall`,
`clouds`를 조합한다. `panorama.drift`로 별도 먼 구름 띠를 느리게 움직일 수도 있다.
중경 형상은 코드로 만들며 외부 에셋을 다운로드하지 않는다.

`assemble`은 조명 2개와 안개를 적용하고, `ready`, 실제 렌더 `stats`, 중복 없는
자원 해제와 로딩 중 취소를 관리한다. 각 part의 `object`를 root에 넣기 전에 완성한다.
새 ShaderMaterial sampler도 자동 소유/해제되므로 다른 환경의 전역 자원을 빌리지 않는다.
`update(time,beatPhase,camera)`는 준비한 uniform/행렬만 바꾼다. 매 프레임 할당 금지.
주광+환경광 합은 흰색에 가깝게 유지한다(`lights.tint`로 둘의 합을 약하게 기울임).
HUD는 unlit. 카메라 흔들림/후처리/반사 렌더 타깃은 쓰지 않는다.

예산: 전체 90콜/120,000삼각형, 환경 40콜/70,000삼각형. 환경 텍스처는 RGBA8
`width*height*4*4/3`(밉맵 포함)으로 추정한다. 장소별 상한은 [배경 해상도](#배경-해상도)를
따른다. 큰 가산 면은 3장 이하다.
호수는 해 빛무리 1장 + 좁은 해 반짝임 경로 1장, 일반 알파 안개 3장(폭포 포함,
낮은 opacity), 빛 먼지 1콜이다.
`stats`는 그 프레임에 실제 그려진 환경만 센다. 스테레오는 두 눈 합이므로 예산 비교는
데스크톱 단일 시점으로 한다. 셰이더 애니메이션은 CPU culling 경계를 벗어날 수 있어
새·구름·풀은 보수적으로 culling을 끈다.

파노라마는 내장 image_gen으로 순수 풍경을 생성한다(무대/기물/UI 없음). 원본·프롬프트·
가공 스크립트를 `tools/gen/env/<id>/`에, 런타임 WebP를 `public/environments/<id>/`에 둔다.
파노라마 원본을 가공해 구형·원통형 배경에 쓴다. 원통의 반지름은 약 300m다. 앞은
원본 차트의 등록 좌표, 뒤 +Z는 원통형 차트의 이음매다. 원통은 기존 오프라인
교차 페이드와 셰이더 겹침을 유지한다. `centerY/height`로 그림의 수면선을
y≈0에 맞추고 위/아래 색을 돔과 물에 맞춘다. 반사는 `reflection(mesh,waterY,clock)`로
수면 아래 복제하고 물의 깊이 쓰기는 끈다. 반사 셰이더는 수면 위를 자른다.

### 배경 해상도

실행 중 배경은 GLSL 하늘과 WebP 원경을 사용한다. 호수 SVG 네 장은 벡터 시험 소스다.
입장 로고만 SVG를 사용했으며, 이제 `node tools/gen/env/wordmark.mjs`로 투명
2,048×768 WebP를 미리 굽는다. 원본 SVG의 배치와 로고 판 크기를 그대로 쓴다.

`python tools/gen/env/budget-textures.py`로 `*-hires.webp`를 갱신한다. 뒤에 장소 ID를
주면 그 장소만 굽는다. 격자는 `backgroundLayouts.json`의 `[행, 정면 u, 수평선 v, 세로 각도, 폭, 수평선 최대 행/°]`이며
뒤 두 값을 빼면 5,504 px와 20이다. 정면 ±60°의 가로 밀도는 뒤쪽의 약 1.7배이고 60°–75°에서 이어진다.
가로는 폭에 비례해 정면 11.2–20.5, 옆과 뒤 6.6–12.1 texel/°다. 세로는 수평선 ±5°를 우선하되,
**그 위쪽의 행/°가 원화의 80% 아래로 내려가면 안 된다.** 내려가면 하늘과 첨탑이 세로로 늘어진다
(`prefetchAssets.test.ts`가 검사한다). 구형 주변광 차트(`ambient`)는 2,880×704, 최대 8행/°이다.
주소의 `?grid=폭x행`은 브라우저에 남은 옛 격자를 새 셰이더로 읽지 않게 한다. 격자를 바꾸면 다시 굽는다.
셰이더는 원래 방향을
새 차트에서 읽고, 경도 이음매를 보정한 미분으로 밉을 고른다. 상단 덮개의 전환은 기존
방향으로 계산한다. `?sky=old`로 기존 차트, 헤드셋 사본과 천장 전환을 비교할 수 있다.

산정 호수의 정면은 보관된 원본 PNG에서 다시 읽는다. 하늘섬은 좌우·원경 섬의 원래
WebP를 쓰고 구름 카드와 해안의 일부 원경은 오프라인에서 재표본화한다. 표본 수가 늘어도 2K 전후의 원화에 없는 세부 묘사는 생기지 않는다.
원본이 낮은 로비 배경, 구름, 천장과 천체의 세부 묘사는 별도로 판단한다.

기본 상한은 32 MB다. `textureBudget.ts`의 예외는 33–65 MB이며, 가장 큰
거꾸로 선 도시는 64.38 MB다. 낮·밤을 한 장씩만 읽는 장소는 같은 GPU 할당을 공유한다.
거꾸로 선 도시는 야간에도 낮 판을 유리에 쓰므로 두 판과 두 덮개를 유지한다.
기존 오브젝트·UI 계측치의 최대 추정치를 더한 플레이 합계는 약 186 MB이며 XR 프레임버퍼,
디코드 메모리, 캐시 및 브라우저 비용은 이 합계 밖이다. Quest 2에서 확보되는 실제
메모리 여유와 50 ms 이내 업로드는 헤드셋 계측으로 확인한다. 큰 이미지의
디코드와 상하 반전을 업로드 전에 끝내고, 기존 로더가 여러 텍스처를 배치로 나눠 올린다.

### 천장(천정) 덮개

하늘과 수면·유리의 반사는 프래그먼트마다 정규화한 시선 또는 반사 방향으로 계산한다.
위쪽 극에 경도가 모이는 파노라마와 구면 메시의 UV는 천장 무늬에 쓰지 않는다.
`zenithBands.json`은 장소별 전환 시작·끝 고도를 도 단위로 지정한다. 기본값은 45°–60°이며
두 각도는 12° 이상 벌린다. 시작 아래에서는 기존 수평선을 쓰고 끝 위에서는 덮개만 읽는다.

새 장소는 `kit/zenith.ts`의 `zenithProjection(id)`로 +Y 중심 입체사영을 만들고 기존 하늘 재질에서
두 색을 선형광으로 섞는다. 단색과 별은 방향으로 계산한다. 그림이 필요한 경우
`tools/gen/env/zenith/prepare.py`에서 같은 전환 각도로 구름·암석 등을 평면에 배치하고,
모든 방위에서 가장자리 색과 밝기를 맞춘다. 덮개 WebP를 장소의 프리페치 목록에 추가한다.
달과 채광구는 원래 방향에 고정하며 거울과 유리에도 같은 덮개를 쓴다. 하늘이 달라진 분위기를
`zenithProbes.json`에 등록한 뒤 `node tools/gen/env/zenith/probes.mjs capture <id>`와
`bake <id>`로 반사 지도를 갱신한다. 개발·공개 빌드에서 `?sky=old`로 원래 하늘과 반사를 확인한다.
`node tools/env-review-sheets.mjs --views up90 --check-poles --port 5441`은 경도와 구면 UV를
흔든 뒤 천정 중앙의 픽셀이 같은지 검사하고 장소별 렌더 예산도 확인한다.
거꾸로 선 도시의 첨탑 경계는 `python src/environments/inverted/prepare-zenith.py`로 굽는다.
`node src/environments/check-shaders.mjs`는 포트 5471에서 모든 장소를 두 분위기로 열어
WebGL 셰이더 컴파일·링크 로그를 확인한다. Windows에서는 격리 Chromium을 사용한다.

### 분위기와 길 장식

기본 `day`는 환경 원색을 사용한다. 우주의 원색은 밤하늘이고, 숲은 늦은 오후다.
`settings.lighting`에 주광·하늘·지면·림·안개색을, `exposure`에 배경의 선형 노출을 둔다.
`lighting.deck`의 `material`, `pigment`, `ring`이 스킨 갑판의 금속판 또는 목재 표면을 정한다.
`?mood=night`는 야간 색보정을 강제한다. 유리 기물과 바닥 예고는 독립적으로 동일한 명암 체계를 쓴다.

`pairedRow(5, 96, 6.5, (distance, side, index) => placements)`는 양옆의 미터 좌표를 만든다.
반환할 배치에는 `model, x, y, z`와 선택적으로 `yaw, scale, contact`(접지 타원의 반경)를 넣는다.
`routeProps(id, settings, placements)`는 모델 이름별로 한 번에 그리며, 기본 27 m 너머에는
`_far` 원형을 쓴다. 각 원형은 +Y 위, 미터 단위이고 발밑 원점에서 시작한다.
`art/env/<id>/build.mjs`에서 원형·면취·안쪽 AO를 만들고 `node art/env/<id>/build.mjs`로
`public/models/env/<id>/scenery.glb`를 갱신한다. 신규 세트는 같은 구조에 원형과 배치를 추가한다.
장식의 실루엣과 움직임 전체가 통로 밖에 있어야 한다. 중앙 위 구조물은 3.2 m 이상 확보한다.

### 품질 기준

1. **실루엣과 재질을 가까운 거리에서 확인한다.** 실제 용도에 맞게 두께, 단차, 면취,
   접합부를 만든다. 가까운 시점에서 패널·해치·볼트·마모가 보이고 여유가 있는 중경에서는
   덩어리와 외곽선이 남아야 한다. 금속은 좁은 반사와 먼 쪽 색을, 목재와 돌은 넓은 명암과
   결을 쓴다. 단색 상자, 같은 무광 회색으로 채운 구조물, 늘어난 표면 텍스처는 걷어낸다.
2. **주광 방향과 그늘을 정한다.** 따뜻한 주광과 차가운 보조광의 방향을 다르게 두고, 접지
   AO와 모서리 반사로 부피를 드러낸다. 숲의 햇빛 무늬는 바닥·줄기·가구가 같은 월드 좌표의
   광량 지도를 읽게 한다. 원경은 공기 원근으로 대비를 낮추고 가까운 물체의 톤과 구분한다.
3. **발광은 기능과 방향을 보여주는 악센트로 쓴다.** 활주등·창·항법등은 작은 선과 면으로
   만들고, 멀어지는 띠에는 분절과 감쇠를 준다. 손 색과 위험 표시를 피하고, 기물로 읽힐
   발광 구체나 경로를 가리는 큰 발광면은 배치하지 않는다. 실제 곡에서 구슬·칼날·바닥
   예고·HUD를 동시에 확인하고, 필요하면 `laneContrast`로 정면 원경의 밝은 부분을 누른다.
4. **눈높이에서 둘러볼 이유를 둔다.** 정면뿐 아니라 ±60°, 뒤, 위 30°에서 전경·중경·원경의
   연결을 본다. 선체는 옆 구조물과 후방 함교로 이어지고, 숲은 나무 사이 개켜와 길 끝의
   다리·개울·능선으로 깊이를 준다. 같은 크기·밝기의 점 별이나 같은 모양·높이의 수관이
   반복되는 패턴은 피한다. `pairedRow`로 배치할 때도 실루엣과 간격에 변화를 준다.
5. **플레이 공간과 비용을 검증한다.** 눈높이 1.6 m에서 정면 플레이 두 시점, 로비,
   좌우와 뒤·위를 캡처한다. 중앙 ±2.4 m, 앞 27 m의 접근 구역에는 장식과 움직이는 잎이
   침범하지 않게 한다. 곡이 시작되는 순간부터 오프닝 오브가 보이도록, 타격면 앞 70 m까지
   펀치와 듀얼 소드 레인의 시야를 비운다. 듀얼 소드 5열·3행은 노트 가장자리까지 검사한다. `sightline.test.ts`는 모든 환경에서 플레이어 원점의
   기본 눈높이(약 1.59 m)와 웅크린 눈높이로 레인을 향해 광선을 쏜다. 광선은 오브 위치에서
   끝나므로 그 너머의 하늘과 원경은 허용한다. 점 입자, 가산광과 시야를 가리지 않는
   반투명 유리·안개 효과는 차폐 검사에서 제외한다. 환경은 40콜·70,000삼각형과 장소별 텍스처 상한을 유지한다.
   실시간 그림자·후처리·렌더 타깃을 만들지 않고, 매 프레임 할당 없이 uniform이나 행렬을 갱신한다.

**horizon**은 `routeProps(id, settings, places, 27, undefined, {metal:true})`로 모델을
그래파이트 합금으로 조명한다. `hullPlatesGLSL`을 갑판과 플레이어 발판에 공유하고,
월드 좌표로 이음매·마모와 활주등을 그린다. 빛나는 부품은 모델의 발광 응답 값으로 처리한다.
별은 크기·광량·색온도를 구워 돔에서 한 번에 읽고, 블랙홀은 17.3° 그림자, 광자 고리,
위아래 렌즈 호, 흐르는 띠와 도플러 밝기차를 같은 셰이더에서 합성한다.

**autumn**은 `canopyLight(path, sunDirection, period)`와 `canopyGLSL`을 바닥·돌·수관에
공유한다. 같은 반환값을 `routeProps`의 마지막 인자 `{canopy: light}`로 넘기면 벤치와
목재 다리에도 투영한다. `coverageAsset(path, width, height)`은 한 파일에 세로로 쌓아 둔
커버리지 보존 밉을 읽는다. 알파 경계를 필터링하고 네 가지 수관 형태, 좌우 반전, 회전과
스케일을 조합한다. 가까운 낙엽은 별도 접힌 메시이며 돌풍 범위까지 접근 구역 밖에 둔다.
지면은 월드 크기의 두 타일과 미세 샘플을 섞고, 길 가장자리에는 실제 잎 더미를 배치한다.

기존 네 환경의 반사 지도는 `python art/reflection_probes.py`로 굽는다.
시범 세트의 반사 지도는 `node tools/gen/env/bake-env1.mjs .local/env2-probes`로 굽는다. 플레이어 눈높이에서
여섯 방향을 촬영하고 기존 `art/reflection_probes.py`와 같은 4단 GGX·RGBM 규격으로 저장한다.
결과 경로를 `settings.probe`에 넣는다. 별은 `python art/env/horizon/stars.py`, 숲 텍스처는
`python tools/gen/env/autumn/prepare.py` 실행 뒤 `python tools/gen/env/autumn/prepare-env2.py`로 갱신한다.
`node tools/check-environments-env2.mjs --thumbs`는 5205번에서 플레이와 로비를 캡처하고,
512×288 `meta.thumb`, `tools/shots/env2/compare.webp`, 예산표를 만든다.

검사: `npm run typecheck`, `npm test`, `npm run build`,
`node tools/check-environments.mjs` (한 곡 완주·기계 주먹의 삼각형 수·반복 GPU 자원 회수),
`node tools/check-environments-xr.mjs` (Quest 에뮬레이터의 입장 화면에서 로비로 진입한 뒤 왼쪽 스틱으로 장소 변경·저장 확인),
`src/environments/prefetchAssets.test.ts` (장소별 런타임 파일과 로비 썸네일의 프리페치 목록 확인),
마지막 `npm run pack`.
`--review`는 시각 수정용 짧은 실행이다. Quest 2의 실제 프레임 시간은 헤드셋에서 별도 확인한다.

### 하늘 거울 (`mirror`)

소금호수는 같은 새벽 파노라마를 수평선에서 접어 비춘다. 석회암 문과 등잔은 같은 GLB 원형을 수면 아래로 뒤집으며, 떠 있는 문은 물과 반영 사이에 하늘이 보인다. 밤에는 은하수가 호수에 비친다.

### 거꾸로 선 도시 (`inverted`)

아침 운해 위로 유리 난간과 사장교 케이블이 이어진다. 하늘 쪽 시가지는 파노라마와 입체 첨탑으로 나누고, 두 세계 사이에 새 떼와 거슬러 오르는 폭포를 배치했다. 밤에는 천장의 창과 도로망, 난간 표지가 길을 밝힌다.

### 멈춘 시간의 정원 (`clockwork`)

석재 난간과 회양목을 지나면 박자에 맞춰 조금씩 돌아가는 황동 기어, 바늘 없는 시계와 느린 추가 보인다. 기어마다 축과 회전 반경을 통로 밖에 두었다. 밤에는 구름과 기어 테두리에 달빛이 들고 가로등 아래에 호박색 빛이 고인다.

세 곳의 ImageGen 원본과 프롬프트는 `tools/gen/env/<id>/`에 있다. `python tools/gen/env/mirror/prepare.py`로 이음매를 처리한 낮·밤 WebP를 만들고, `node art/env/<id>/build.mjs`로 각 GLB를 굽는다.
`python tools/gen/env/inverted/deck-light.py`는 교각과 케이블의 햇빛 방향을 교량 상판에 굽는다.
`node tools/gen/env/mirror/capture.mjs --full-song`은 눈높이 반사 프로브, 로비용 낮·밤 사진, 오브 비행 사진을 만들고 세 곳에서 곡 완주와 GPU 자원 회수를 검사한다.
`node tools/env-review-sheets.mjs --ids mirror,inverted,clockwork --out .local/review/env-new`로 6시점 시트를, `node tools/gen/env/inverted/check-xr.mjs`로 XR 로비의 장소 선택을 확인한다. 세 브라우저 도구는 5321번 포트를 차례로 사용한다.

### 고리 행성의 아침 (`ringworld`)

얼음 능선의 관측로에서 왼쪽 25°, 위 30°를 바라보면 행성의 구름띠와 고리 그림자가 보인다. 측면에는 접시 안테나와 착륙선, 얼음 틈에서 솟는 세 간헐천이 있다. 밤에는 같은 빙벽 위로 초승달 모양의 행성과 별이 드러나고 고리의 얼음 알갱이가 박자에 맞춰 살짝 반짝인다. `python tools/gen/env/ringworld/prepare.py`로 빙원 사진 위에 행성과 고리의 가림·그림자를 굽는다.

### 수정 대공동 (`geode`)

마노 단면 사이로 난 채광구에서 오른쪽 수면에 햇빛이 닿는다. 돌길 양옆의 자수정·연수정·황수정은 각 면의 굴절 방향으로 먼 암벽을 읽고, 천천히 회전하는 결정은 검은 호수에도 비친다. 빛줄기 속 먼지는 박자에 맞춰 미세하게 밝아진다. 낮 고정이며 `python tools/gen/env/geode/prepare.py`로 공동 파노라마를 굽는다.

두 곳의 GLB는 `node art/env/<id>/build.mjs`로 만든다. 5321번에서 `node tools/gen/env/ringworld/capture.mjs --full-song`, `node tools/env-review-sheets.mjs --ids ringworld,geode --out .local/review/env-new`, `node tools/gen/env/ringworld/check-xr.mjs`를 차례로 실행하면 프로브·로비 사진·플레이 사진·6시점 시트를 갱신하고 곡 완주, 자원 회수, XR 장소 선택을 확인한다.

### 클래식 하늘 (`classic`)

일사량과 달빛, 구름의 불투명도를 미리 계산해 한 장에 저장한다. 지평선은 경도 방향으로, 발아래는 극점이 없는 평면에 투영해 낮과 밤에 같은 텍스처 두 장을 공유한다. 시야에 보이는 열기구만 한 번에 그린다. 이음매와 바구니, 불꽃은 입체 모형이다.

재생성에는 Python의 numpy와 numba, 프로젝트의 sharp가 필요하다. `node tools/gen/env/classic/sky.mjs`로 두 조명 텍스처를 만든 후 `node tools/gen/env/classic/capture.mjs`로 로비용 사진과 낮밤 반사 프로브를 굽는다. `--preview`를 붙이면 렌더링만 확인한다. `node tools/visual-review.mjs --shots play-classic,play-classic-night,sword-play-classic,sword-play-classic-night,sword-budget-classic`으로 두 모드의 시야와 고밀도 구간을 확인한다.

### 일식 수상 무대 (`eclipse`)

은빛 아치 너머에 일식이 떠 있는 수상 공연장이다. 수면은 하늘과 도시의 방향을 다시 계산해 반사하고, 박자에 맞춰 양쪽 조명이 차례로 켜진다. 일식의 밝은 테두리는 노트가 다가오는 구역을 벗어나게 잡았다. 원래 모습으로 고정이다.

`node tools/gen/env/eclipse/sky.mjs`로 하늘과 항구의 원경을 생성하고 `node tools/gen/env/eclipse/capture.mjs`로 6방향 반사 프로브와 로비 사진을 굽는다. 고해상도 리소스는 폭 2048px를 넘는 데스크톱에 한해 사용한다. 헤드셋은 4096px 원경을 사용한다. `node tools/visual-review.mjs --shots play-eclipse,sword-play-eclipse,sword-budget-eclipse`로 두 모드와 밀집 구간을 확인한다.

### 달빛 궁궐 (`palace`)

보름달 아래 화강석 어도가 이층 정전까지 이어지는 궁궐 마당이다. 품계석 18쌍과 청사초롱 8쌍, 석등이 길 양쪽에 서고 좌우를 행각이 두른다. 뒤를 돌아보면 이층 문루가 있다. 문살·단청·기와는 텍스처 없이 셰이더가 거리에 맞춰 걸러 그린다. 청사초롱과 문살의 불빛은 박자를 약하게 따르고, 먼 하늘에는 풍등 열한 개가 떠오른다. 원래 모습으로 고정이다.

`node art/env/palace/build.mjs`로 모델 묶음을, `python tools/gen/env/palace/prepare.py`와 `python tools/gen/env/budget-textures.py palace`로 하늘·달·돌 질감을 만든다. 반사 프로브와 로비 사진은 개발 서버에 연 페이지에서 `tools/gen/env/palace/stage.ts`의 `shoot`으로 여섯 면(`face0`–`face5`)과 `card`를 찍은 뒤 `node tools/gen/env/palace/bake.mjs <폴더>`로 굽는다. 확인 장면은 `play-venue-palace`와 `sword-play-venue-palace`다.

### 챔피언 아레나 (`arena`)

타이틀전이 열리는 밤의 실내 경기장이다. 플레이어는 입장 무대에 서서 88 m 앞의 링을 바라본다. 하단 관중석 13줄, 유리 박스석, 상단 11줄은 셰이더가 줄마다 앉은 사람을 그리고, 무대 옆 앞 두 줄과 가까운 바닥석만 입체 인물이다. 조명 빔은 16박에 한 번 왕복하고, 관중의 불빛 물결은 16박, 흔들림은 8박 주기다. 번쩍이는 연출은 없고 빔은 레인 가운데를 지나지 않는다. 화면과 전광판에는 글자와 상표를 쓰지 않는다. 원래 모습으로 고정이다.

`node art/env/arena/build.mjs`로 모델 묶음을, `python tools/gen/env/arena/prepare.py`와 `python tools/gen/env/budget-textures.py arena`로 먼 관중과 지붕 그림을 만든다. 프로브는 달빛 궁궐과 같은 방법으로 `tools/gen/env/arena/`에서 굽는다. 로비 사진은 링이 보이도록 런웨이 중간(`at:[0,1.9,-34]`, 시야각 52°, 위로 6°)에서 찍는다. 확인 장면은 `play-venue-arena`와 `sword-play-venue-arena`다.

## 호수와 해안의 범선

산정 호수와 노을 해안은 `kit/sailing.ts`의 선체와 돛 구조를 공유한다. 물에 비친 상은 배의 정점 버퍼를 함께 쓰며, 수면 아래에 뒤집은 돛과 한쪽 외판만 그린다. 양쪽 눈에서 카메라와 수면의 교점을 따로 계산한다. 두 수면의 깊이 기록을 켤 경우 반사도 함께 수정해야 한다.

`node tools/gen/env/refresh-venue.mjs lake`와 `node tools/gen/env/refresh-venue.mjs coast`로 선택 화면과 낮밤 조명 프로브를 다시 만든다. `--preview`는 검토용 사진만 저장한다. 바뀐 선착장과 등대의 위치는 `play-lake`, `play-coast`, `play-coast-night`, `sword-play-lake`, `sword-play-coast`에서 확인할 수 있다.

## 네온 옥상과 미래 체육관

옥상의 아치 조명은 하중을 받는 기둥, 확산판, 금속 테두리를 한 메시로 그린다. 바닥은 양쪽 눈마다 빗물 반사 방향과 가장 가까운 기둥 열의 교점을 구한다. 체육관은 천창과 매달린 조명 아래에서 레인과 장비를 구별할 수 있게 했고, 야간에는 장비의 원래 거칠기에 맞춰 가장 가까운 조명의 빛을 더한다.

`new Architecture(true)`는 플레이 영역에서 가장 가까운 모서리까지의 수평 거리를 기준으로 먼 건축물의 작은 모따기를 생략한다. 난간처럼 긴 부품은 한쪽 끝이라도 가까우면 원래 단면을 유지한다.

`node tools/gen/env/refresh-venue.mjs rooftop`과 `node tools/gen/env/refresh-venue.mjs neogym`을 실행하면 선택 화면, 로비 원경, 조명 프로브를 갱신한다. 옥상은 밤으로 연출된 단일 시각만 쓴다. `node tools/visual-review.mjs --shots play-dark,play-neogym,play-neogym-night,sword-play-dark,sword-play-neogym,sword-budget-rooftop,sword-budget-neogym`으로 배경과 노트를 함께 확인한다.
