import { createSkyDeck } from '../world/skyDeck';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { addToonLights } from '../render/toon';
import { createGptChibi } from '../coach/chibi3d/GptChibi';
import { createSpriteCoach } from '../coach/sprite/SpriteCoach';
import type { CoachId } from '../coach/sprite/SpriteCoach';
import { COACH_ACTIONS, COACH_EXPRESSIONS } from '../coach/types';
import type { CoachAction, CoachActor, CoachExpression } from '../coach/types';
import './coachSample.css';

const stage = document.querySelector<HTMLElement>('#stage')!;
const status = document.querySelector<HTMLElement>('#status')!;
const vrButton = document.querySelector<HTMLButtonElement>('#vr')!;
const talking = document.querySelector<HTMLInputElement>('#talking')!;
const autoplay = document.querySelector<HTMLInputElement>('#autoplay')!;
const scene = new THREE.Scene();
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NoToneMapping;
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType('local-floor');
stage.append(renderer.domElement);
renderer.domElement.setAttribute('aria-label', '코치 비교 3D 무대. 드래그로 회전하고 휠로 확대합니다.');
const camera = new THREE.PerspectiveCamera(58, 1, .05, 100);
camera.position.set(0, 1.45, .9);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, .85, -2.8);
controls.enableDamping = true;
controls.minDistance = .7;
controls.maxDistance = 12;
controls.maxPolarAngle = Math.PI * .495;
controls.update();
addToonLights(scene);

const skyDeck = createSkyDeck(scene);
const disc = skyDeck.disc;

const shadowCanvas = document.createElement('canvas'); shadowCanvas.width = shadowCanvas.height = 128;
const shadowContext = shadowCanvas.getContext('2d')!;
const shadowGradient = shadowContext.createRadialGradient(64,64,8,64,64,64);
shadowGradient.addColorStop(0, 'rgba(35,32,53,.28)'); shadowGradient.addColorStop(1, 'rgba(35,32,53,0)');
shadowContext.fillStyle = shadowGradient; shadowContext.fillRect(0,0,128,128);
const shadowTexture = new THREE.CanvasTexture(shadowCanvas); shadowTexture.colorSpace = THREE.SRGBColorSpace;
const shadowMaterial = new THREE.MeshBasicMaterial({ map: shadowTexture, transparent: true, depthWrite: false });
const shadowGeometry = new THREE.PlaneGeometry(1,1);

interface Slot { mount: THREE.Group; actor: CoachActor; label: THREE.Mesh; height: number }
const slots: Slot[] = [];
function nameplate(text: string) {
  const canvas = document.createElement('canvas'); canvas.width = 1024; canvas.height = 144;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff'; ctx.fillRect(2,2,1020,140);
  ctx.strokeStyle = '#30282e'; ctx.lineWidth = 3; ctx.strokeRect(2,2,1020,140);
  ctx.fillStyle = '#30282e'; ctx.font = '500 62px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(text,512,74);
  const map = new THREE.CanvasTexture(canvas); map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.PlaneGeometry(1.35,.19), new THREE.MeshBasicMaterial({ map, transparent: true, side: THREE.DoubleSide }));
}
function addSlot(x: number, z: number, actor: CoachActor, height: number, text: string) {
  const podium = disc(.55, .12, '#ffd66b'); podium.position.set(x,.06,z); scene.add(podium);
  const shadow = new THREE.Mesh(shadowGeometry, shadowMaterial);
  shadow.rotation.x = -Math.PI*.5; shadow.scale.set(.9,.48,1); shadow.position.set(x,.122,z); scene.add(shadow);
  const mount = new THREE.Group(); mount.position.set(x,.12,z);
  mount.rotation.y = Math.atan2(-x,-z); mount.add(actor.root); scene.add(mount);
  const label = nameplate(text); label.position.set(x,height+.42,z); scene.add(label);
  slots.push({ mount, actor, label, height });
}
addSlot(-1.5, -2.45, createGptChibi({ height: 1.1 }), 1.1, 'A · 3D 툰 모델');
addSlot(0, -2.8, createSpriteCoach({ id: 'chatjip', style: 'chibi', height: 1.1 }), 1.1, 'B · 2D 치비');
addSlot(1.5, -2.45, createSpriteCoach({ id: 'chatjip', style: 'illustration', height: 1.6 }), 1.6, 'C · 2D 원화');

const characters: [CoachId, string][] = [['chatjip','지피짱'],['gemhwang','젬짱'],['claude','클로드짱'],['grok','그록짱'],['deepseek','딥시크짱']];
const actionLabels = ['기본', '인사', '응원', '경고', '칭찬', '잽 시범', '가드 시범', '마무리'];
const expressionLabels = ['무표정','활짝','잘난 척','삐침','화남','놀람','눈물','졸림','의심','깨달음','당황','사과'];
const actionExpressions: Record<CoachAction, CoachExpression> = {
  idle: 'deadpan', greet: 'deadpan', cheer: 'delight', warn: 'shock', praise: 'smug', demoJab: 'angry', demoGuard: 'suspicious', finish: 'apology',
};
let currentAction: CoachAction = 'idle';
let currentExpression: CoachExpression = 'deadpan';
let demoIndex = -1, demoElapsed = 0, demoStep = 0;
function pressed(container: string, value: string) {
  document.querySelectorAll<HTMLButtonElement>(`${container} button`).forEach(button => {
    button.setAttribute('aria-pressed', String(button.dataset.value === value));
  });
}
function expression(value: CoachExpression) {
  currentExpression = value;
  slots.forEach(s => s.actor.setExpression(value)); pressed('#expressions',value);
}
function play(value: CoachAction) {
  currentAction = value; demoElapsed = 0;
  slots.forEach(s => s.actor.play(value)); pressed('#actions',value);
  expression(actionExpressions[value]);
}
function nextDemo() {
  demoIndex = (demoIndex+1)%COACH_ACTIONS.length;
  play(COACH_ACTIONS[demoIndex]);
  // First cycle shows the action/expression pairs. Later cycles expose all 12 busts.
  if (demoStep >= COACH_ACTIONS.length) expression(COACH_EXPRESSIONS[(demoStep-COACH_ACTIONS.length)%COACH_EXPRESSIONS.length]);
  demoStep++;
}
for (const [values, labels, container, handler] of [
  [COACH_ACTIONS, actionLabels, '#actions', play],
  [COACH_EXPRESSIONS, expressionLabels, '#expressions', expression],
] as const) {
  values.forEach((value, i) => {
    const button = document.createElement('button'); button.type = 'button'; button.textContent = labels[i];
    button.dataset.value = value; button.setAttribute('aria-pressed', String(value === 'idle' || value === 'deadpan'));
    button.addEventListener('click', () => (handler as (value: string) => void)(value));
    document.querySelector(container)!.append(button);
  });
}
for (const [selector, index, style] of [['#character-b',1,'chibi'], ['#character-c',2,'illustration']] as const) {
  const select = document.querySelector<HTMLSelectElement>(selector)!;
  characters.forEach(([id,label]) => select.add(new Option(label,id)));
  select.addEventListener('change', () => {
    const slot = slots[index]; slot.actor.dispose();
    slot.actor = createSpriteCoach({ id: select.value as CoachId, style, height: slot.height });
    slot.mount.add(slot.actor.root); slot.actor.setTalking(talking.checked);
    slot.actor.play(currentAction); slot.actor.setExpression(currentExpression);
  });
}
// 보기 전환: 전체 구도와 자리별 가까이 보기. 주소에 ?focus=a 처럼 붙여도 된다.
const viewLabels: [string, string][] = [['all', '전체'], ['a', 'A 가까이'], ['b', 'B 가까이'], ['c', 'C 가까이']];
function focusView(key: string) {
  const index = ['a', 'b', 'c'].indexOf(key);
  if (index < 0) {
    camera.position.set(0, 1.45, .9); controls.target.set(0, .85, -2.8);
  } else {
    const slot = slots[index];
    const at = slot.mount.position;
    const toPlayer = new THREE.Vector3(-at.x, 0, -at.z).normalize();
    controls.target.set(at.x, at.y + slot.height * .55, at.z);
    camera.position.copy(controls.target).addScaledVector(toPlayer, slot.height * 1.55).setY(at.y + slot.height * .62);
  }
  controls.update(); pressed('#views', index < 0 ? 'all' : key);
}
viewLabels.forEach(([value, label]) => {
  const button = document.createElement('button'); button.type = 'button'; button.textContent = label;
  button.dataset.value = value; button.setAttribute('aria-pressed', String(value === 'all'));
  button.addEventListener('click', () => focusView(value));
  document.querySelector('#views')!.append(button);
});
const initialFocus = new URLSearchParams(location.search).get('focus');
if (initialFocus) focusView(initialFocus);

talking.addEventListener('change', () => slots.forEach(s => s.actor.setTalking(talking.checked)));
autoplay.addEventListener('change', () => { if (autoplay.checked) nextDemo(); });

let xrSession: XRSession | null = null;
let previousAuto = false;
const savedPosition = new THREE.Vector3(), savedQuaternion = new THREE.Quaternion();
renderer.xr.addEventListener('sessionstart', () => {
  previousAuto = autoplay.checked; autoplay.checked = true; autoplay.disabled = true;
  savedPosition.copy(camera.position); savedQuaternion.copy(camera.quaternion);
  controls.enabled = false; camera.position.set(0,0,0); camera.quaternion.identity();
  vrButton.textContent = 'VR 끝내기'; nextDemo();
});
renderer.xr.addEventListener('sessionend', () => {
  xrSession = null; autoplay.checked = previousAuto; autoplay.disabled = false;
  camera.position.copy(savedPosition); camera.quaternion.copy(savedQuaternion); controls.enabled = true; controls.update();
  vrButton.textContent = 'VR로 보기';
});
for (let i = 0; i < 2; i++) {
  const controller = renderer.xr.getController(i);
  controller.addEventListener('selectstart', nextDemo); scene.add(controller);
}
vrButton.addEventListener('click', async () => {
  if (xrSession) { await xrSession.end(); return; }
  try {
    const session = await navigator.xr!.requestSession('immersive-vr', { requiredFeatures: ['local-floor'] });
    xrSession = session;
    await renderer.xr.setSession(session);
    status.textContent = '';
  } catch {
    if (xrSession) { await xrSession.end().catch(() => {}); xrSession = null; }
    status.textContent = 'VR을 시작하지 못했습니다. HTTPS 연결과 브라우저의 VR 권한을 확인해 주세요.';
  }
});
if (navigator.xr) {
  void navigator.xr.isSessionSupported('immersive-vr').then(supported => {
    vrButton.disabled = !supported;
    if (!supported) vrButton.title = 'VR 기기의 WebXR 지원 브라우저에서 열어 주세요.';
  }).catch(() => { vrButton.title = 'HTTPS 연결에서 VR을 사용할 수 있습니다.'; });
} else {
  vrButton.title = '퀘스트에서 npm run dev:https의 LAN 주소로 접속해 주세요.';
}

function resize() {
  const w = stage.clientWidth, h = stage.clientHeight;
  if (!renderer.xr.isPresenting) renderer.setSize(w,h,false);
  camera.aspect = w/h; camera.updateProjectionMatrix();
  // Keep all three comparison slots in view on portrait screens without moving
  // the specified starting viewpoint. Desktop retains the 58-degree lens.
  camera.fov = THREE.MathUtils.radToDeg(2*Math.atan(Math.tan(THREE.MathUtils.degToRad(58)*.5)*Math.max(1,1.6/camera.aspect)));
  camera.updateProjectionMatrix();
}
const resizeObserver = new ResizeObserver(resize); resizeObserver.observe(stage); resize();
const viewPosition = new THREE.Vector3();
let lastTime: number | undefined, elapsed = 0;
renderer.setAnimationLoop(time => {
  const rawDt = lastTime === undefined ? 0 : Math.max(0, (time-lastTime)/1000);
  const dt = Math.min(rawDt,.05);
  lastTime = time; elapsed += rawDt; demoElapsed += rawDt;
  if (controls.enabled) controls.update();
  if ((autoplay.checked || renderer.xr.isPresenting) && demoElapsed >= 3) nextDemo();
  const viewCamera = renderer.xr.isPresenting ? renderer.xr.getCamera() : camera;
  viewCamera.getWorldPosition(viewPosition);
  slots.forEach(slot => {
    slot.actor.update(dt,elapsed);
    slot.label.rotation.y = Math.atan2(viewPosition.x-slot.label.position.x, viewPosition.z-slot.label.position.z);
  });
  skyDeck.update(elapsed);
  renderer.render(scene,camera);
});
// Wait for all required full-body images before clearing the loading message.
const base = new URL('../assets/coach/', document.baseURI);
void Promise.all(['chatjip/chibi/front.png','chatjip/illustration/front.png'].map(path => new Promise<void>((resolve,reject) => {
  const image = new Image(); image.onload = () => resolve(); image.onerror = reject; image.src = new URL(path,base).href;
}))).then(() => { status.textContent = ''; }).catch(() => { status.textContent = '코치 그림을 읽지 못했습니다. 자산 준비 스크립트를 실행해 주세요.'; });

function cleanup() {
  renderer.setAnimationLoop(null); resizeObserver.disconnect(); controls.dispose();
  slots.forEach(s => s.actor.dispose());
  const geometries = new Set<THREE.BufferGeometry>(), materials = new Set<THREE.Material>(), maps = new Set<THREE.Texture>();
  scene.traverse(object => {
    if (!(object instanceof THREE.Mesh)) return;
    geometries.add(object.geometry);
    (Array.isArray(object.material) ? object.material : [object.material]).forEach(material => {
      materials.add(material);
      if ('map' in material && material.map instanceof THREE.Texture) maps.add(material.map);
    });
  });
  geometries.forEach(g => g.dispose()); materials.forEach(m => m.dispose()); maps.forEach(t => t.dispose()); renderer.dispose();
}
window.addEventListener('pagehide', cleanup, { once: true });
if (import.meta.hot) import.meta.hot.dispose(cleanup);
