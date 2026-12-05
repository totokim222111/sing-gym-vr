import * as T from 'three';
import { environmentId, loadEnvironment } from '../environments/registry';
import { bodyUnits } from '../game/bodyJudge';
import { readChart } from '../game/chart';
import { GRADES } from '../game/judge';
import { RunStats } from '../game/results';
import type { ResultRank } from '../game/results';
import type { Chart, Profile } from '../game/types';
import { createMenu, defaultSettings } from '../menu';
import type { MenuHand, MenuInput, MenuSettings, MenuView, Selection, SongEntry } from '../menu';
import { createRecordsStore, runFromResult } from '../records';
import { guardTime } from '../records/chartStats';
import { glassDepth } from '../ui/glass';
import { boardGlass } from '../ui/menuGlass';

const params = new URLSearchParams(location.search);
const stage = document.querySelector<HTMLElement>('#stage')!;
const status = document.querySelector<HTMLElement>('#status')!;
const vr = document.querySelector<HTMLButtonElement>('#vr')!;
const eye = 1.6;
const horizontalFov = 95;
const scene = new T.Scene();
const camera = new T.PerspectiveCamera(65, 1, .03, 900);
const player = new T.Group();
scene.add(player);
const renderer = new T.WebGLRenderer({ antialias: true });
renderer.outputColorSpace = T.SRGBColorSpace;
renderer.toneMapping = T.NoToneMapping;
renderer.setPixelRatio(Math.min(1.5, devicePixelRatio));
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType('local-floor');
renderer.domElement.tabIndex = 0;
renderer.domElement.setAttribute('aria-label', '가상 복싱 체육관 메뉴');
stage.append(renderer.domElement);

if (import.meta.env.DEV && params.get('emulate') === 'quest') {
  const { XRDevice, metaQuest2 } = await import('iwer');
  const quest = new XRDevice(metaQuest2);
  quest.installRuntime({ forceInstall: true });
  quest.position.set(0, eye, 0);
  Object.assign(window, { menuQuest: quest });
}

const settings: MenuSettings = { ...defaultSettings, environment: environmentId(params.get('env') ?? defaultSettings.environment) as MenuSettings['environment'] };
let environment = loadEnvironment(settings.environment, { scene });
const deck = new T.Group();
const deckMesh = new T.Mesh(new T.CircleGeometry(4.1, 64), new T.MeshBasicMaterial({ color: '#eee6d6' }));
const rim = new T.Mesh(new T.RingGeometry(3.94, 3.975, 64), new T.MeshBasicMaterial({ color: '#ff7a59' }));
for (const item of [deckMesh, rim]) {
  item.rotation.x = -Math.PI / 2;
  item.position.z = .22;
  deck.add(item);
}
rim.position.y = .003;
scene.add(deck);

const firstSelection: Selection = { songId: 'bittersweet-echoes', difficulty: 'normal' };
const indexURL = new URL('songs/index.json', document.baseURI);
const responseJSON = async (url: URL) => {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`읽지 못했습니다. ${url.pathname}`);
  return response.json();
};
const songs = await responseJSON(indexURL) as SongEntry[];
for (const song of songs) song.analysis = `${song.id}/analysis.json`;
const charts = new Map<string, Promise<Chart>>();
function loadChart(id: string, difficulty: Selection['difficulty']) {
  const path = songs.find(song => song.id === id)?.charts[difficulty];
  if (!path) throw new Error('선택한 난이도의 채보가 없습니다.');
  let pending = charts.get(path);
  if (!pending) {
    pending = responseJSON(new URL(path, indexURL)).then(value=>{
      const parsed=readChart(value);
      if(parsed.mode==='sword')throw Error('복싱 채보를 선택하세요.');
      return parsed as Chart;
    });
    charts.set(path, pending);
    void pending.catch(() => { if (charts.get(path) === pending) charts.delete(path); });
  }
  return pending;
}

const records = createRecordsStore({
  getItem: key => localStorage.getItem(key.replace('.records.', '.menuLab.records.')),
  setItem: (key, value) => localStorage.setItem(key.replace('.records.', '.menuLab.records.'), value),
});
const audio = new AudioContext();
const desktop: MenuInput = { hand: 'right', rayOrigin: new T.Vector3(), rayDir: new T.Vector3(0, 0, -1),
  trigger: false, buttonB: false, stickY: 0, showBeam: false };
const pointer = new T.Vector2(2, 2);
const desktopRay = new T.Raycaster();
const desktopInputs = [desktop];
const xrInputs: MenuInput[] = [];
const forward = new T.Vector3(0, 0, -1);
const controllers = [renderer.xr.getController(0), renderer.xr.getController(1)];
const grips = [renderer.xr.getControllerGrip(0), renderer.xr.getControllerGrip(1)];
const sourceSlots = controllers.map(() => ({
  source: undefined as XRInputSource | undefined,
  active: false,
  input: {
    hand: 'right', rayOrigin: new T.Vector3(), rayDir: new T.Vector3(),
    trigger: false, stickY: 0, buttonB: false, gripPose: { position: new T.Vector3(), quaternion: new T.Quaternion() },
  } satisfies MenuInput as MenuInput,
}));
for (const [i, controller] of controllers.entries()) {
  scene.add(controller, grips[i]);
  controller.addEventListener('connected', event => { sourceSlots[i].source = event.data; });
  controller.addEventListener('disconnected', () => { sourceSlots[i].source = undefined; sourceSlots[i].active = false; });
  controller.addEventListener('selectstart', () => { sourceSlots[i].active = true; menu.unlockAudio(); });
  controller.addEventListener('selectend', () => { sourceSlots[i].active = false; });
}

function inputs(): readonly MenuInput[] {
  if (!renderer.xr.isPresenting) {
    camera.updateMatrixWorld();
    desktopRay.setFromCamera(pointer, camera);
    desktop.rayOrigin.copy(desktopRay.ray.origin);
    desktop.rayDir.copy(desktopRay.ray.direction);
    return desktopInputs;
  }
  xrInputs.length = 0;
  for (const [i, controller] of controllers.entries()) {
    const { source, input, active } = sourceSlots[i];
    if (!source || !controller.visible || (source.handedness !== 'left' && source.handedness !== 'right')) continue;
    input.hand = source.handedness;
    controller.getWorldPosition(input.rayOrigin);
    controller.getWorldQuaternion(input.gripPose!.quaternion);
    input.rayDir.copy(forward).applyQuaternion(input.gripPose!.quaternion);
    grips[i].getWorldPosition(input.gripPose!.position);
    grips[i].getWorldQuaternion(input.gripPose!.quaternion);
    const pad = source.gamepad;
    input.trigger = active || !!pad?.buttons[0]?.pressed;
    input.stickY = pad?.axes[3] ?? pad?.axes[1] ?? 0;
    input.buttonB = !!pad?.buttons[5]?.pressed;
    xrInputs.push(input);
  }
  return xrInputs;
}

type HapticPad = Gamepad & { hapticActuators?: { pulse(value: number, ms: number): Promise<boolean> }[] };
const menu = createMenu({
  scene: player, eyeHeight: () => eye, songs, loadChart, inputs, records, audioContext: audio,
  profile: () => settings,
  haptic(hand, intensity, ms) {
    const pad = sourceSlots.find(slot => slot.source?.handedness === hand)?.source?.gamepad as HapticPad | undefined;
    try {
      const actuator = pad?.hapticActuators?.[0];
      if (actuator) void actuator.pulse(intensity, ms).catch(() => {});
      else void pad?.vibrationActuator?.playEffect('dual-rumble', { duration: ms, strongMagnitude: intensity, weakMagnitude: intensity }).catch(() => {});
    } catch { /* Optional hardware. */ }
  },
});

const spheres = new T.Group();
player.add(spheres);
const sphereGeo = new T.SphereGeometry(1, 24, 16);
const sphereEdges = new T.EdgesGeometry(new T.IcosahedronGeometry(1.014, 1), 18);
const targets = Array.from({ length: 2 }, () => {
  const mesh = new T.Mesh(sphereGeo, new T.MeshBasicMaterial());
  const wire = new T.LineSegments(sphereEdges, new T.LineBasicMaterial({ color: '#fff7e8', transparent: true, opacity: .5 }));
  mesh.add(wire);
  spheres.add(mesh);
  return mesh;
});
const hitPulse = [0, 0];
const reportEvents: { event: string; value: unknown }[] = [];
function report(event: string, value?: unknown) {
  reportEvents.push({ event, value });
  status.textContent = event;
}

let activeSong: Selection = firstSelection;
function play(label: string, selected: Selection) {
  activeSong = selected;
  report(label, selected);
  menu.hide();
}
menu.on('start', selected => play('시작', selected));
menu.on('retry', selected => play('다시 하기', selected));
menu.on('next', selected => play('다음 곡', selected));
menu.on('resume', () => play('계속', activeSong));
menu.on('restart', () => play('처음부터', activeSong));
menu.on('toSelect', selected => { report('곡 선택', selected); });
menu.on('settingsChanged', patch => {
  Object.assign(settings, patch);
  if (patch.environment && environment.id !== patch.environment) {
    environment.dispose();
    environment = loadEnvironment(patch.environment, { scene });
    void environment.ready.catch(showError);
  }
  report('설정 적용', patch);
});
menu.on('recalibrateGlove', () => report('글러브 다시 맞추기'));
menu.on('practice', ({ hand }) => {
  report('연습', hand);
  const buffer = audio.createBuffer(1, Math.round(audio.sampleRate * .09), audio.sampleRate);
  const samples = buffer.getChannelData(0);
  const blend = { A: .24, B: .48, C: .12 }[settings.hitSound];
  let noise = 0;
  for (let i = 0; i < samples.length; i++) {
    noise += blend * (Math.random() * 2 - 1 - noise);
    samples[i] = noise * .55 * Math.exp(-5 * i / samples.length);
  }
  if (audio.state === 'running') {
    const source = audio.createBufferSource();
    source.buffer = buffer;
    source.connect(audio.destination);
    source.onended = () => source.disconnect();
    source.start();
  }
});

const demoProfile: Profile = { height: 171, reach: .68, offsetMs: 0, weight: 0, maxSpeed: 4.5 };
async function demoResult(grade: 'S' | 'C', selection: Selection) {
  const chart = await loadChart(selection.songId, selection.difficulty);
  const stats = new RunStats();
  let hit = 0;
  function contact() {
    const i = (hit++ * 37) % 100;
    const index = grade === 'S' ? i < 89 ? 0 : i < 98 ? 1 : 2 : i < 31 ? 0 : i < 47 ? 1 : i < 60 ? 2 : i < 80 ? 3 : 4;
    stats.counts[GRADES[index]]++;
    stats.raw += [100, 85, 70, 40, 0][index];
    return index;
  }
  for (const note of chart.notes) {
    if (note.k === 'punch') {
      const value = contact();
      if (value !== 4 || hit % 3 === 0) stats.swing(note.t, (grade === 'S' ? 4 : 2.4) + (hit % 17) / 10);
    } else {
      const len = note.k === 'squat' ? note.len : 0;
      for (let i = 0; i < (note.k === 'guard' ? note.count : 1); i++) {
        const value = contact();
        const time = note.k === 'guard' ? guardTime(note, i) : note.t + (note.k === 'weave' ? .25 : len);
        stats.body(note.k, time, bodyUnits(note.k, len), grade === 'S' || value < 3 ? 100 : -1, len);
      }
    }
  }
  stats.score = grade === 'S' ? Math.max(48650, (records.best(selection.songId, selection.difficulty)?.score ?? 0) + 750) : 19320;
  stats.maxCombo = grade === 'S' ? Math.min(125, hit) : 28;
  const result = stats.result(chart, { ...demoProfile, weight: settings.weight }, chart.duration);
  if (result.rank !== grade) throw new Error(`결과 시험 데이터 등급 불일치: ${result.rank} / ${grade}`);
  return result;
}

let mockPending = false;
let mockNext: 'S' | 'C' = 'S';
async function showMock(grade: 'S' | 'C') {
  if (mockPending) return;
  mockPending = true;
  try {
    const selected = menu.view ? { ...menu.selected } : activeSong;
    if (grade === 'C' && !records.best(selected.songId, selected.difficulty)?.rank) {
      records.addRun(runFromResult(await demoResult('S', selected)));
    }
    menu.showResults(await demoResult(grade, selected));
    mockNext = grade === 'S' ? 'C' : 'S';
  } catch (error) { showError(error); }
  finally { mockPending = false; }
}

const rotation = new T.Euler(0, 0, 0, 'YXZ');
let defaultTilt = -.112;
function desktopPose() {
  camera.position.set(0, eye, 0);
  rotation.set(defaultTilt, 0, 0);
  camera.quaternion.setFromEuler(rotation);
}
function fov(horizontal = horizontalFov) {
  camera.fov = T.MathUtils.radToDeg(2 * Math.atan(Math.tan(T.MathUtils.degToRad(horizontal / 2)) / camera.aspect));
  camera.updateProjectionMatrix();
}
desktopPose();
function resize() {
  if (renderer.xr.isPresenting) return;
  const width = stage.clientWidth, height = stage.clientHeight;
  renderer.setSize(width, height, false);
  camera.aspect = width / Math.max(height, 1);
  fov();
}
const observer = new ResizeObserver(resize);
observer.observe(stage);
resize();

let drag: { id: number; x: number; y: number; move: boolean } | undefined;
function aim(event: PointerEvent) { pointer.set(event.clientX / innerWidth * 2 - 1, 1 - event.clientY / innerHeight * 2); }
renderer.domElement.addEventListener('pointerdown', event => {
  menu.unlockAudio();
  aim(event);
  if (event.button !== 0) return;
  drag = { id: event.pointerId, x: event.clientX, y: event.clientY, move: false };
  renderer.domElement.setPointerCapture(event.pointerId);
});
renderer.domElement.addEventListener('pointermove', event => {
  aim(event);
  if (!drag) return;
  const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
  if (!drag.move && Math.hypot(dx, dy) < 5) return;
  drag.move = true;
  drag.x = event.clientX;
  drag.y = event.clientY;
  rotation.y -= dx * .003;
  rotation.x = Math.max(-1.15, Math.min(1.15, rotation.x - dy * .003));
  camera.quaternion.setFromEuler(rotation);
});
renderer.domElement.addEventListener('pointerup', event => {
  aim(event);
  if (drag?.id === event.pointerId && !drag.move) desktop.trigger = true;
  drag = undefined;
});
renderer.domElement.addEventListener('pointercancel', () => { drag = undefined; });
renderer.domElement.addEventListener('pointerleave', () => { if (!drag) pointer.set(2, 2); });
renderer.domElement.addEventListener('wheel', event => {
  event.preventDefault();
  desktop.stickY = Math.sign(event.deltaY);
}, { passive: false });
window.addEventListener('keydown', event => {
  if (event.repeat) return;
  if (['Escape', 'Digit1', 'Digit2', 'KeyR'].includes(event.code)) menu.unlockAudio();
  if (event.code === 'Escape') {
    if (!menu.view) menu.showPause();
    else desktop.buttonB = true;
  } else if (event.code === 'Digit1' || event.code === 'Digit2') {
    const hand = event.code === 'Digit1' ? 'left' : 'right';
    const choices = menu.punchTargets();
    const index = choices.findIndex(target => target.hand === hand || !target.hand);
    if (index >= 0) {
      hitPulse[index] = performance.now() / 1000 + .16;
      menu.punch(choices[index].id, hand);
    }
  } else if (event.code === 'KeyR') void showMock(mockNext);
});

function showError(error: unknown) {
  status.textContent = String(error);
  console.error(error);
}

vr.addEventListener('click', async () => {
  try {
    if (renderer.xr.isPresenting) { await renderer.xr.getSession()?.end(); return; }
    menu.unlockAudio();
    const session = await navigator.xr!.requestSession('immersive-vr', { requiredFeatures: ['local-floor'] });
    camera.position.set(0, 0, 0);
    camera.quaternion.identity();
    await renderer.xr.setSession(session);
    vr.textContent = 'VR 종료';
    session.addEventListener('end', () => { desktopPose(); resize(); vr.textContent = 'VR 시작'; }, { once: true });
  } catch (error) { showError(error); }
});
void navigator.xr?.isSessionSupported('immersive-vr').then(supported => {
  vr.disabled = !supported;
}).catch(() => { vr.disabled = true; });

await Promise.all([menu.ready, environment.ready]);
status.textContent = '';
const requested = params.get('view') ?? 'select';
menu.showSelect(firstSelection);
if (params.get('record') === '1') records.addRun(runFromResult(await demoResult('S', firstSelection)));
if (requested === 'settings') menu.showSettings();
else if (requested === 'results') await showMock(params.get('rank') === 'C' ? 'C' : 'S');
else if (requested === 'pause') menu.showPause();

let previous = 0;
let renderWidth = stage.clientWidth;
let measureXR: ((value: typeof renderer.info.render) => void) | undefined;
renderer.setAnimationLoop(ms => {
  const time = ms / 1000, dt = previous ? Math.min(.1, time - previous) : 1 / 60;
  previous = time;
  menu.update(time, dt);
  desktop.trigger = desktop.buttonB = false;
  desktop.stickY = 0;
  const items = menu.punchTargets();
  targets.forEach((mesh, i) => {
    const item = items[i];
    mesh.visible = !!item;
    if (item) {
      mesh.material.color.set(item.color);
      mesh.position.copy(item.position);
      mesh.scale.setScalar((.070 - .016 * Math.max(0, (hitPulse[i] - time) / .16)) * settings.objectScale);
    }
  });
  const view = renderer.xr.isPresenting ? renderer.xr.getCamera() : camera;
  environment.update(time, 0, view);
  if (measureXR) {
    environment.root.visible = deck.visible = spheres.visible = false;
    renderer.render(scene, camera);
    const complete = measureXR;
    measureXR = undefined;
    complete({ ...renderer.info.render });
    environment.root.visible = deck.visible = spheres.visible = true;
  } else renderer.render(scene, camera);
});

if (import.meta.env.DEV) {
  function aimPoint(name: string, x: number, y: number) {
    const object = menu.root.getObjectByName('menu:' + name) as T.Mesh<T.PlaneGeometry>;
    const { width, height } = object.geometry.parameters;
    const glass = boardGlass(object.parent);
    const horizontal = x / 500 - width / 2;
    const vertical = (height / 2 - y / 500) * (glass?.opening ?? 1) + (glass?.bob ?? 0);
    return object.localToWorld(new T.Vector3(horizontal, vertical, glass?.radius ? glassDepth(horizontal, glass.radius) : 0));
  }

  Object.assign(window, { menuLab: {
    menu, records, scene, player, renderer, camera, reportEvents, settings, songs,
    setView(view: MenuView) {
      if (view === 'select') menu.showSelect();
      if (view === 'settings') menu.showSettings();
      if (view === 'pause') menu.showPause();
      if (view === 'results') return showMock(mockNext);
    },
    point(name: string, x: number, y: number) {
      const pt = aimPoint(name, x, y).project(camera);
      return { x: (pt.x + 1) * innerWidth / 2, y: (1 - pt.y) * innerHeight / 2 };
    },
    aimXR(hand: MenuHand, name: string, x: number, y: number) {
      const device = (window as unknown as { menuQuest: import('iwer').XRDevice }).menuQuest.controllers[hand];
      if (!device) throw new Error('XR 컨트롤러가 없습니다.');
      device.position.set(hand === 'left' ? -.34 : .34, 1.26, -.24);
      const direction = aimPoint(name, x, y).sub(device.position).normalize();
      const pose = new T.Quaternion().setFromUnitVectors(forward, direction);
      device.quaternion.set(pose.x, pose.y, pose.z, pose.w);
    },
    cameraMode(mode: 'wide' | 'close' | 'mip' | 'eye') {
      defaultTilt = -.112;
      desktopPose();
      const doubledFov = T.MathUtils.radToDeg(2 * Math.atan(Math.tan(T.MathUtils.degToRad(horizontalFov / 2)) / 2));
      fov(mode === 'close' ? doubledFov : mode === 'eye' ? 90 : horizontalFov);
      renderer.domElement.style.imageRendering = mode === 'mip' ? 'pixelated' : '';
      if (mode === 'close') camera.quaternion.setFromEuler(rotation.set(-.024, 0, 0));
      renderWidth = stage.clientWidth;
      if (mode === 'mip') {
        renderWidth = 225;
        renderer.setPixelRatio(1);
        renderer.setSize(renderWidth, Math.round(renderWidth / camera.aspect), false);
        camera.position.z = 2;
      } else {
        renderer.setPixelRatio(1);
        renderer.setSize(renderWidth, stage.clientHeight, false);
      }
      if (mode === 'eye') {
        camera.position.x = -.032;
        camera.quaternion.setFromEuler(rotation.set(-.153, .038, 0));
      }
    },
    measureStereo() {
      return new Promise<typeof renderer.info.render>(resolve => { measureXR = resolve; });
    },
    measure() {
      if (renderer.xr.isPresenting) throw new Error('Use measureStereo inside an XR frame.');
      environment.root.visible = deck.visible = spheres.visible = false;
      renderer.render(scene, camera);
      const render = { ...renderer.info.render };
      environment.root.visible = deck.visible = spheres.visible = true;
      renderer.render(scene, camera);
      return { ...render, framebufferWidth: renderWidth, textureBytes: menu.textureBytes() };
    },
  } });
}
