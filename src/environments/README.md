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
물보라/안개, 인스턴스 새·구름·풀·나무, 100점 빛 먼지가 있다. `panorama.drift`로 별도
먼 구름 띠를 느리게 움직일 수도 있다. 맵의 인상을 정하는 바닥·건물·물·하늘은 부품을
그대로 쓰지 않고 맵 폴더 안에 따로 만든다. 가까운 구조물은 `art/env/<id>/build.mjs`가
빛과 그늘을 미리 계산해 GLB에 담는다(본보기: `arena/`, `palace/`, `isles/`).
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

산정 호수의 정면은 보관된 원본 PNG에서 다시 읽는다. 표본 수가 늘어도 2K 전후의 원화에 없는 세부 묘사는 생기지 않는다.
원본이 낮은 로비 배경, 구름, 천장과 천체의 세부 묘사는 별도로 판단한다.

기본 상한은 32 MB다. `textureBudget.ts`의 예외는 33–45 MB이며, 가장 큰 곳은 거꾸로 선 도시(약 44 MB)다.
낮·밤을 한 장씩만 읽는 장소는 같은 GPU 할당을 공유한다.
기존 오브젝트·UI 계측치의 최대 추정치를 더한 플레이 합계는 약 166 MB이며 XR 프레임버퍼,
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
`node src/environments/check-shaders.mjs`는 포트 5471에서 모든 장소를 두 분위기로 열어
WebGL 셰이더 컴파일·링크 로그를 확인한다. Windows에서는 격리 Chromium을 사용한다.

### 분위기와 길 장식

기본 `day`는 환경 원색을 사용한다. 우주의 원색은 밤하늘이고, 숲은 늦은 오후다.
`settings.lighting`에 주광·하늘·지면·림·안개색을, `exposure`에 배경의 선형 노출을 둔다.
`lighting.deck`의 `material`, `pigment`, `ring`이 플레이어 발판의 재질(`hull` 금속, `timber` 나무, `stone` 돌), 색, 테두리를 정한다.
발판의 줄눈·모따기는 `src/objects/orbs/deckSurface.ts`가 미터 단위로 그려 화면의 픽셀 폭에 맞춰 거르고, 결은 `python tools/gen/deck/grain.py`로 만든 `public/assets/deck/*.webp`에서 읽는다.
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

**autumn**은 `canopyLight(path, sunDirection, period)`와 `canopyGLSL`을 바닥·돌·수관에
공유한다. 같은 반환값을 `routeProps`의 마지막 인자 `{canopy: light}`로 넘기면 벤치와
목재 다리에도 투영한다. `coverageAsset(path, width, height)`은 한 파일에 세로로 쌓아 둔
커버리지 보존 밉을 읽는다. 알파 경계를 필터링하고 네 가지 수관 형태, 좌우 반전, 회전과
스케일을 조합한다. 가까운 낙엽은 별도 접힌 메시이며 돌풍 범위까지 접근 구역 밖에 둔다.
지면은 월드 크기의 두 타일과 미세 샘플을 섞고, 길 가장자리에는 실제 잎 더미를 배치한다.

기존 네 환경의 반사 지도는 `python art/reflection_probes.py`로 굽는다.
시범 세트의 반사 지도는 `node tools/gen/env/bake-env1.mjs .local/env2-probes`로 굽는다. 플레이어 눈높이에서
여섯 방향을 촬영하고 기존 `art/reflection_probes.py`와 같은 4단 GGX·RGBM 규격으로 저장한다.
결과 경로를 `settings.probe`에 넣는다. 숲 텍스처는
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

얕은 물이 고인 소금 호수 위로 석회암 문과 등불 길이 이어지고, 부서진 계단이 구름 틈의 마지막 문까지 오른다. 발판 둘레는 다각형으로 굳은 소금 바닥이고 멀어질수록 거울이 된다. 물에 비친 모습은 간략 모델을 뒤집어 수면 깊이에 그린다. 밤에는 물이 더 차올라 길 위를 가로지르는 은하수가 수면에 비친다.

`python tools/gen/env/mirror/prepare.py` → `python tools/gen/env/budget-textures.py mirror` → `node art/env/mirror/build.mjs`(초안은 `--draft`) 순서로 다시 만든다. `budget-textures.py`가 `ambient-hires.webp`를 덮어쓰므로 `bake-venue.mjs`는 늘 마지막에 실행한다.

### 거꾸로 선 도시 (`inverted`)

구름바다 위 사장교다. 머리 위 185 m에 도시가 거꾸로 매달려 있고, 정면의 가장 긴 탑이 다리 끝 둥근 역에 닿는다. 가까운 탑 109채는 모델이고 그 뒤는 같은 도시 계획(`art/env/inverted/city.mjs`)을 광선 추적한 그림이다. 해와 달의 방향과 높이는 `src/environments/inverted/plan.json` 한 곳에서 정한다.

`node art/env/inverted/city.mjs` → `python tools/gen/env/inverted/city.py`(약 3분) → `python tools/gen/env/inverted/prepare.py` → `node art/env/inverted/build.mjs`(1–8분, `--draft`는 시험용) 순서로 다시 만든다.

### 멈춘 시간의 정원 (`clockwork`)

구름 위 궁전 정원이다. 정면 산책로 끝에 바늘 없는 큰 시계의 시계관이 서고, 왼쪽은 멈춘 분수와 석조 구덩이의 황동 톱니 열, 오른쪽은 회양목 화단과 추·모래시계, 뒤는 정자와 구름 속 성이다. 정원은 멈춰 있고 톱니와 추만 박자를 따라 움직인다.

`python tools/gen/env/clockwork/prepare.py`가 하늘 판과 표면을 만들고, `node art/env/clockwork/build.mjs`가 GLB와 바닥 빛 지도를 굽는다(`--draft`는 빠른 확인용, `--no-ground`는 바닥 생략).

### 심해 관측 돔 (`abyss`)

산호초 끝에 선 반지름 10.4 m 유리 돔이다. 앞쪽 유리 터널은 본 기지로 이어지고, 왼쪽은 산호 비탈, 오른쪽은 난파선이 걸린 절벽이다. 고래와 새끼가 192박에 한 바퀴씩 유리 밖을 돈다. 치수는 `src/environments/abyss/plan.json`에 모여 있다.

`python tools/gen/env/abyss/prepare.py`로 그림을, `node art/env/abyss/build.mjs`(약 2분, 시험은 `--draft`)로 모형과 바닥 빛을 다시 만든다.

### 미래 체육관 (`neogym`)

항구 앞 목조 훈련 홀이다. 건물과 기구는 `art/env/neogym/build.mjs`가 배치하고, 햇빛·반사광·등불을 광선 추적으로 정점과 바닥 지도에 굽는다. 치수는 `src/environments/neogym/plan.ts` 한곳에서 고친다.

`python tools/gen/env/neogym/prepare-hall.py` → `node art/env/neogym/build.mjs`(빠른 확인은 `--draft`, 바닥 지도를 건너뛰려면 `--no-map`) 순서로 다시 만든다.

### 고리 행성의 아침 (`ringworld`)

얼음 위성의 관측 기지다. 서리 앉은 관측로가 천문대로 이어지고, 정면 위로 지름 26°의 행성과 고리가 떠 있다. 왼쪽은 거주동과 설상차, 오른쪽은 시추탑, 뒤는 착륙선이다. 밤에는 초승달 모양의 행성과 밝은 고리 아래 기지의 창과 등불이 켜진다. 햇빛·행성빛·등불·그늘을 미리 계산해 정점과 극좌표 지도 두 장(`relief`, `glow`)에 담고, 플레이어 머리가 갈 수 있는 곳에서 보이지 않는 면은 버린다(좌우 3.5 m, 앞 6 m, 뒤 5 m, 눈높이 0.5–3 m).

`python tools/gen/env/ringworld/prepare.py` → `python tools/gen/env/budget-textures.py ringworld` → `node art/env/ringworld/build.mjs`(약 5분, `--draft`는 저해상도) 순서로 다시 만든다.

### 수정 대공동 (`geode`)

거대한 정동의 속이다. 검은 호수를 가로지르는 돌길이 마노 섬의 수정 기둥 무리로 이어지고, 천장 틈의 햇살이 그 뒤로 떨어진다. 왼쪽은 자수정 기슭과 옆 동굴, 오른쪽은 황수정 기슭과 마노 벽, 뒤는 갱도와 나루터다. 수정은 불투명하게 그리되 굴절한 시선이 뒷면에 닿는 곳까지 계산한다. 햇빛·그늘·등불은 정점과 `ground-light.webp`에, 물에 비친 모습은 `lake.webp`에 미리 굽는다. 낮 고정이다.

`python tools/gen/env/geode/prepare.py` → `python tools/gen/env/budget-textures.py geode` → `node art/env/geode/build.mjs --mirror`(약 100초, `--draft`는 저해상도) 순서로 만든다. 물에 비친 모습은 `node tools/gen/env/geode/lake.mjs --plain`을 먼저 실행하고, `.local/geode-mirror.glb`를 잠시 `scenery.glb` 자리에 놓은 채 발판 없이 (0, -3.7, 0)에서 `face0`–`face4`를 찍은 뒤 `lake.mjs <폴더>`로 굽고 모델을 되돌린다. 끝으로 `bake-venue.mjs`를 실행한다.

### 클래식 하늘 (`classic`)

구름바다 위로 솟은 열기구 정거장이다. 난간을 두른 갑판이 90 m 앞 정류 탑까지 뻗고, 그 옆에 가장 큰 기구가 묶여 있다. 배치 수치는 `plan.ts`, 빛은 `light.ts`, 열기구 천은 `cloth.ts`, 구름은 `clouds.ts`에 있다.

`python tools/gen/env/classic/prepare.py` → `python tools/gen/env/budget-textures.py classic` → `node art/env/classic/build.mjs`(시험은 `--draft`) 순서로 다시 만든다.

### 일식 수상 무대 (`eclipse`)

은빛 아치 너머에 일식이 떠 있는 수상 공연장이다. 수면은 하늘과 도시의 방향을 다시 계산해 반사하고, 박자에 맞춰 양쪽 조명이 차례로 켜진다. 일식의 밝은 테두리는 노트가 다가오는 구역을 벗어나게 잡았다. 원래 모습으로 고정이다.

`node tools/gen/env/eclipse/sky.mjs`로 하늘과 항구의 원경을 생성하고 `node tools/gen/env/eclipse/capture.mjs`로 6방향 반사 프로브와 로비 사진을 굽는다. 고해상도 리소스는 폭 2048px를 넘는 데스크톱에 한해 사용한다. 헤드셋은 4096px 원경을 사용한다. `node tools/visual-review.mjs --shots play-eclipse,sword-play-eclipse,sword-budget-eclipse`로 두 모드와 밀집 구간을 확인한다.

### 달빛 궁궐 (`palace`)

보름달 아래 화강석 어도가 이층 정전까지 이어지는 궁궐 마당이다. 품계석 18쌍과 청사초롱 8쌍, 석등이 길 양쪽에 서고 좌우를 행각이 두른다. 뒤를 돌아보면 이층 문루가 있다. 문살·단청·기와는 텍스처 없이 셰이더가 거리에 맞춰 걸러 그린다. 청사초롱과 문살의 불빛은 박자를 약하게 따르고, 먼 하늘에는 풍등 열한 개가 떠오른다. 원래 모습으로 고정이다.

`node art/env/palace/build.mjs`로 모델 묶음을, `python tools/gen/env/palace/prepare.py`와 `python tools/gen/env/budget-textures.py palace`로 하늘·달·돌 질감을 만든다. 반사 프로브와 로비 사진은 개발 서버에 연 페이지에서 `tools/gen/env/palace/stage.ts`의 `shoot`으로 찍어 [공용 도구](#프로브와-선택-사진-다시-굽기)로 굽는다. 확인 장면은 `play-venue-palace`와 `sword-play-venue-palace`다.

### 챔피언 아레나 (`arena`)

타이틀전이 열리는 밤의 실내 경기장이다. 플레이어는 입장 무대에 서서 88 m 앞의 링을 바라본다. 하단 관중석 13줄, 유리 박스석, 상단 11줄은 셰이더가 줄마다 앉은 사람을 그리고, 무대 옆 앞 두 줄과 가까운 바닥석만 입체 인물이다. 조명 빔은 16박에 한 번 왕복하고, 관중의 불빛 물결은 16박, 흔들림은 8박 주기다. 번쩍이는 연출은 없고 빔은 레인 가운데를 지나지 않는다. 화면과 전광판에는 글자와 상표를 쓰지 않는다. 원래 모습으로 고정이다.

`node art/env/arena/build.mjs`로 모델 묶음을, `python tools/gen/env/arena/prepare.py`와 `python tools/gen/env/budget-textures.py arena`로 먼 관중과 지붕 그림을 만든다. 프로브는 달빛 궁궐과 같은 방법으로 굽는다. 로비 사진은 링이 보이도록 런웨이 중간(`at:[0,1.9,-34]`, 시야각 52°, 위로 6°)에서 찍는다. 확인 장면은 `play-venue-arena`와 `sword-play-venue-arena`다.

### 사건의 지평선 (`horizon`)

탐사선 갑판에서 바라보는 블랙홀이다. 원반은 그림이 아니라 계산이다. `art/env/horizon/lens.py`가 휘어진 빛길을 풀어 시선마다 원반과 만나는 두 자리를 `lens.json`에 남기고, `disc.ts`가 그 표로 만든 극좌표 판에 가스 무늬(`gas.py` → `gas.webp`)를 흘린다. 안쪽 가스가 바깥을 앞질러 돌고, 다가오는 왼쪽이 더 밝다. 점으로 찍는 별은 블랙홀 곁에서 휘어 보일 자리에 놓이고, 은하수는 그림 한 장을 하늘의 큰 원을 따라 두른 것이다. 원래 모습으로 고정이다.

갑판 구조물은 `node art/env/horizon/build.mjs`(약 5분, `--quick`은 시험용)로 만든다. 원반이 드리우는 그림자와 등불 빛을 한 번에 추적해 정점과 `deck-light.webp`에 함께 담는다. 하늘은 `python tools/gen/env/horizon/prepare.py` 다음 `python tools/gen/env/budget-textures.py horizon`이다. 블랙홀의 높이와 크기(`disc.ts`의 `HOLE`)를 바꾸면 `build.mjs`의 `lift`·`lean`·`shadow`도 맞춘다. 확인 장면은 `play-venue-horizon`과 `sword-play-venue-horizon`이다.

### 세 개의 달 (`threemoons`)

해가 막 진 현무암 고원이다. 배치와 해·달·등불의 위치는 `plan.json` 한 곳에 있고, 빌드가 빛과 그림자를 구운 뒤 플레이어 자리에서 보이는 면만 남긴다(가운데에서 약 1.7 m, 눈높이 1.05–2.1 m). `python tools/gen/env/threemoons/prepare.py` → `python tools/gen/env/budget-textures.py threemoons` → `node art/env/threemoons/build.mjs`(약 5분, 시험은 `--draft`) 순서로 다시 만든다.

### 사막 유적의 황혼 (`ruins`)

모래에 묻힌 행렬길을 사자 석상이 지키고, 큰 아치를 지나 절벽 아래 성문에 닿는다. 밤에는 화로가 석상과 아치를 비춘다. `python tools/gen/env/ruins/prepare.py` → `python tools/gen/env/budget-textures.py ruins` → `node art/env/ruins/build.mjs`(약 3분, `--draft`는 빠른 확인용) 순서로 다시 만든다. 해와 달의 방향은 `scene.mjs`와 `light.ts`를 함께 고친다. 빌드는 발판에서 보이지 않는 면을 버린다(좌우 약 3 m, 눈높이 0.35–2.6 m).

### 하늘섬 (`isles`)

구름바다 위 돌다리와 떠 있는 섬들이다. 정면 95 m에 달문이 서고 그 옆으로 큰 나무와 층층의 누각이, 왼쪽에는 하늘배가 닿은 선착장, 오른쪽에는 폭포가 있는 정원 섬, 뒤에는 이층 문루와 마을이 있다. 밤에는 보름달 아래 창과 석등이 켜진다. 형태와 정점 빛은 `node art/env/isles/build.mjs`(`--quick`은 빠른 확인용)가, 하늘·구름·붓결 그림은 `python tools/gen/env/isles/prepare.py` 다음 `python tools/gen/env/budget-textures.py isles`가 만든다. 보이지 않는 면은 빌드에서 빠지므로 플레이 위치를 옮기면 다시 빌드한다.

### 오로라 빙원 (`aurora`)

얼어붙은 강 끝에 얼음 아치가 서 있는 극지의 밤이다. 오른쪽은 관측 기지, 왼쪽은 얼음 절벽과 야영지, 뒤는 얼음에 갇힌 조사선이다. 오로라는 그림이 아니라 접힌 띠 모양의 메시이고 64–96박에 걸쳐 주름이 흐른다. 빛과 그림자는 정점과 `ground.webp`에 구워 둔다. 원래 모습으로 고정이다.

`python tools/gen/env/aurora/prepare.py` → `python tools/gen/env/budget-textures.py aurora` → `node art/env/aurora/build.mjs`(약 13분, `--draft`는 시험용, `--no-map`은 바닥 지도를 뺀다) 순서로 다시 만든다. 강 얼음에 비치는 상(`mirror.webp`)은 미리 찍은 그림이므로, 모습을 크게 바꿨으면 여섯 면을 찍어 `node tools/gen/env/aurora/mirror.mjs <폴더>`로 먼저 굽고, 다시 찍어 프로브를 굽는다.

### 노을 해안 (`coast`)

해 질 녘과 밤의 화강암 방파제다. 정면 90 m쯤에 등대가 서고, 왼쪽은 고깃배가 묶인 내항과 곶, 오른쪽은 난간벽 너머 먼바다와 뭉게구름, 뒤는 언덕을 낀 항구 마을이다. 치수와 해·달의 방향은 `src/environments/coast/plan.ts` 한곳에 있고, 그림자와 물비늘과 눈부심이 모두 그 값을 따른다. 배는 너울에 흔들리고, 밤에는 등대 불빛이 32초에 한 바퀴 돌며 창과 가로등이 물에 비친다. 하늘섬처럼 `kit/boxView.ts`로 눈마다 화면 밖 조각을 상자째 거르는데, 머리가 도는 시간을 감안해 화면보다 5도쯤 넓게 본다.

`python tools/gen/env/coast/prepare.py` → `python tools/gen/env/budget-textures.py coast` → `node art/env/coast/build.mjs`(약 2분, `--draft`는 시험용) 순서로 다시 만든다. 자세한 순서는 `tools/gen/env/coast/README.md`에 있다.

### 프로브와 선택 사진 다시 굽기

맵의 모습이 바뀌면 발판을 뺀 화면을 눈높이 1.6 m에서 여섯 방향(`face0`–`face5`, 1024px, 90°)과 16:9 사진(`card`)으로 찍은 뒤 `node tools/gen/env/bake-venue.mjs <id> <낮 폴더> [밤 폴더] --lobby <발판 폴더>`를 실행한다. 반사 프로브, 로비 배경, 선택 화면 사진이 한꺼번에 바뀐다. 길바닥은 발판 밑에서 끝나므로, 로비 배경에는 발판을 놓고 찍은 낮의 여섯 방향(`<발판 폴더>`)을 따로 쓴다. 로비만 고칠 때는 낮 폴더를 빼고 `--lobby`만 준다.

## 산정 호수 (`lake`)

나무 부두가 호수 한가운데 섬까지 이어지고, 섬에는 산장과 종탑, 배 창고가 있다. 밤에는 산장 창과 부두의 가로등이 켜진다. 부두 널판(`pier.ts`)은 한 줄이 사각형 하나이고 줄눈·못·결과 난간 기둥·밧줄·가로등의 그림자를 셰이더가 픽셀 폭에 맞춰 그린다. 섬(`island.ts`)은 한 번에 그리며, 간략 모델을 수면 아래로 뒤집어 물결에 깨진 상으로 한 번 더 그린다. 섬은 레인 끝에 있으므로 `OWN_LANE`으로 정면 대비 보정에서 빼고 재질이 직접 밝은 부분을 누른다.

`node art/env/lake/build.mjs`로 부두 소품을, `node art/env/lake/island.mjs`로 섬을 굽는다.

## 호수의 범선

산정 호수의 범선은 `kit/sailing.ts`의 선체와 돛이다. 물에 비친 상은 배의 정점 버퍼를 함께 쓰며, 수면 아래에 뒤집은 돛과 한쪽 외판만 그린다. 양쪽 눈에서 카메라와 수면의 교점을 따로 계산한다. 수면의 깊이 기록을 켤 경우 반사도 함께 수정해야 한다. 노을 해안의 배들은 `art/env/coast/boats.mjs`에서 따로 만든다.

## 네온 옥상

옥상의 아치 조명은 하중을 받는 기둥, 확산판, 금속 테두리를 한 메시로 그린다. 바닥은 양쪽 눈마다 빗물 반사 방향과 가장 가까운 기둥 열의 교점을 구한다. 밤으로 연출된 단일 시각만 쓴다.

`new Architecture(true)`는 플레이 영역에서 가장 가까운 모서리까지의 수평 거리를 기준으로 먼 건축물의 작은 모따기를 생략한다. 난간처럼 긴 부품은 한쪽 끝이라도 가까우면 원래 단면을 유지한다.

`node tools/gen/env/refresh-venue.mjs rooftop`을 실행하면 선택 화면, 로비 원경, 조명 프로브를 갱신한다. `node tools/visual-review.mjs --shots play-dark,sword-play-dark,sword-budget-rooftop`으로 배경과 노트를 함께 확인한다.
