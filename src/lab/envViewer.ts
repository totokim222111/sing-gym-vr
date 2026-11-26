import * as THREE from 'three';
import { environments, environmentId, loadEnvironment } from '../environments/registry';
import type { GameEnvironment } from '../environments/types';
import { toonMat } from '../render/toon';

/**
 * 배경 구경 페이지. 게임 없이 배경(환경 층)만 띄워서 돌려 본다.
 * 게임 코드와 따로 떨어져 있어서, 게임을 고치는 중에도 배경 작업을 확인할 수 있다.
 *
 * 주소 인자: ?env=lake  &yaw=30(오른쪽으로 도)  &pitch=10(위로 도)  &fov=64
 *            &t=12(시간을 고정, 캡처용)  &bpm=120  &stage=0(임시 무대 숨김)
 * 자동화용: window.__envViewer = { ready, info(), set(id) }
 */

const params = new URLSearchParams(location.search);
const num = (key: string, fallback: number) => {
  const v = Number(params.get(key));
  return params.has(key) && Number.isFinite(v) ? v : fallback;
};

const stageEl = document.querySelector<HTMLElement>('#stage')!;
const statusEl = document.querySelector<HTMLElement>('#status')!;
const select = document.querySelector<HTMLSelectElement>('#env')!;
const vrButton = document.querySelector<HTMLButtonElement>('#vr')!;

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NoToneMapping;
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType('local-floor');
stageEl.append(renderer.domElement);

const scene = new THREE.Scene();
const EYE = 1.6;
const camera = new THREE.PerspectiveCamera(num('fov', 64), 1, 0.05, 2000);
camera.position.set(0, EYE, 0);
camera.rotation.order = 'YXZ';
let yaw = -THREE.MathUtils.degToRad(num('yaw', 0));
let pitch = THREE.MathUtils.degToRad(num('pitch', 0));

// 임시 무대: 게임의 갑판·레일·포털 자리를 보여 주는 대역. 배경과의 어울림을 보기 위한 것.
const stand = new THREE.Group();
stand.visible = params.get('stage') !== '0';
scene.add(stand);
{
  const navy = '#2b2f4a';
  const deck = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, 0.3, 72), [toonMat(navy), toonMat('#f4efe6'), toonMat(navy)]);
  deck.position.y = -0.15;
  stand.add(deck);
  const ring = (radius: number, width: number, color: string) => {
    const mesh = new THREE.Mesh(new THREE.RingGeometry(radius - width / 2, radius + width / 2, 96), toonMat(color));
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = 0.004;
    stand.add(mesh);
  };
  ring(2.4, 0.08, '#ff7a59');
  ring(0.6, 0.018, navy);
  for (const x of [-0.72, 0.72]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.012, 22), toonMat(navy));
    rail.position.set(x, 0.012, -11);
    stand.add(rail);
  }
  const portal = new THREE.Mesh(new THREE.TorusGeometry(1.6, 0.13, 8, 64), toonMat(navy));
  portal.position.set(0, 1.55, -22);
  stand.add(portal);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(1.47, 0.035, 6, 64), toonMat('#ff7a59'));
  rim.position.set(0, 1.55, -21.92);
  stand.add(rim);
}

let environment: GameEnvironment | null = null;
let maxCalls = 0;
let maxTriangles = 0;
let readyResolve: () => void = () => {};
let ready = new Promise<void>((resolve) => (readyResolve = resolve));

function setEnvironment(id: string): Promise<void> {
  environment?.dispose();
  maxCalls = maxTriangles = 0;
  ready = new Promise<void>((resolve) => (readyResolve = resolve));
  const next = loadEnvironment(environmentId(id), { scene });
  environment = next;
  select.value = next.id;
  statusEl.textContent = `${next.title} 불러오는 중…`;
  void next.ready.then(
    () => {
      if (environment === next) readyResolve();
    },
    (error) => {
      statusEl.textContent = `불러오지 못했습니다: ${String(error)}`;
    },
  );
  const url = new URL(location.href);
  url.searchParams.set('env', next.id);
  history.replaceState(null, '', url);
  return ready;
}

for (const meta of environments) select.add(new Option(meta.title, meta.id));
select.addEventListener('change', () => void setEnvironment(select.value));
void setEnvironment(params.get('env') ?? 'classic');

// 둘러보기: 끌어서 시선 돌리기, 화살표 키
let dragging = false;
renderer.domElement.addEventListener('pointerdown', (e) => {
  dragging = true;
  renderer.domElement.setPointerCapture(e.pointerId);
});
renderer.domElement.addEventListener('pointerup', () => (dragging = false));
renderer.domElement.addEventListener('pointermove', (e) => {
  if (!dragging) return;
  yaw += e.movementX * 0.0035;
  pitch = THREE.MathUtils.clamp(pitch + e.movementY * 0.0035, -1.3, 1.3);
});
window.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowLeft') yaw += 0.08;
  else if (e.key === 'ArrowRight') yaw -= 0.08;
  else if (e.key === 'ArrowUp') pitch = Math.min(1.3, pitch + 0.06);
  else if (e.key === 'ArrowDown') pitch = Math.max(-1.3, pitch - 0.06);
});

// VR: 트리거를 누르면 다음 배경
let session: XRSession | null = null;
function nextEnvironment() {
  const index = environments.findIndex((m) => m.id === environment?.id);
  void setEnvironment(environments[(index + 1) % environments.length].id);
}
for (let i = 0; i < 2; i++) {
  const controller = renderer.xr.getController(i);
  controller.addEventListener('selectstart', nextEnvironment);
  scene.add(controller);
}
renderer.xr.addEventListener('sessionstart', () => {
  camera.position.set(0, 0, 0);
  camera.rotation.set(0, 0, 0);
  vrButton.textContent = 'VR 끝내기';
});
renderer.xr.addEventListener('sessionend', () => {
  session = null;
  camera.position.set(0, EYE, 0);
  vrButton.textContent = 'VR로 보기';
});
vrButton.addEventListener('click', async () => {
  if (session) {
    await session.end();
    return;
  }
  try {
    session = await navigator.xr!.requestSession('immersive-vr', { requiredFeatures: ['local-floor'] });
    await renderer.xr.setSession(session);
  } catch {
    statusEl.textContent = 'VR을 시작하지 못했습니다. HTTPS 연결과 브라우저의 VR 권한을 확인해 주세요.';
  }
});
if (navigator.xr) {
  void navigator.xr
    .isSessionSupported('immersive-vr')
    .then((ok) => (vrButton.disabled = !ok))
    .catch(() => {});
}

function resize() {
  const w = stageEl.clientWidth;
  const h = stageEl.clientHeight;
  if (!renderer.xr.isPresenting) renderer.setSize(w, h, false);
  camera.aspect = w / Math.max(1, h);
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(stageEl);
resize();

const fixedTime = params.has('t') ? num('t', 0) : null;
const bpm = num('bpm', 120);
let lastStatus = 0;
renderer.setAnimationLoop((ms) => {
  const time = fixedTime ?? ms / 1000;
  if (!renderer.xr.isPresenting) camera.rotation.set(pitch, yaw, 0);
  const view = renderer.xr.isPresenting ? renderer.xr.getCamera() : camera;
  environment?.update(time, (time * bpm / 60) % 1, view);
  renderer.render(scene, camera);
  maxCalls = Math.max(maxCalls, renderer.info.render.calls);
  maxTriangles = Math.max(maxTriangles, renderer.info.render.triangles);
  if (environment && ms - lastStatus > 500) {
    lastStatus = ms;
    statusEl.textContent = `${environment.title} · 드로 콜 ${renderer.info.render.calls} · 삼각형 ${renderer.info.render.triangles.toLocaleString()}`;
  }
});

declare global {
  interface Window {
    __envViewer?: { ready: () => Promise<void>; info: () => { id: string; calls: number; triangles: number }; set: (id: string) => Promise<void> };
  }
}
window.__envViewer = {
  ready: () => ready,
  info: () => ({ id: environment?.id ?? '', calls: maxCalls, triangles: maxTriangles }),
  set: setEnvironment,
};
