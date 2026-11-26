import {
  Mesh, MeshBasicMaterial, PerspectiveCamera, PlaneGeometry, Scene,
  SRGBColorSpace, TextureLoader, WebGLRenderer,
} from 'three';
import { loadVectorMesh, makeVectorMesh } from '../vector/mesh';
import type { VectorGeometry, VectorMode } from '../vector/mesh';
import './vectorLab.css';

type Metadata = { bytes: number; gzipBytes: number; triangles: number; generationMs: number };
type Entry = {
  id: string;
  source: string;
  size: [number, number];
  sourceBytes: number;
  variants: Record<'flat' | 'pillow' | 'bevel', Metadata> & { blink?: Metadata };
};
type AssetManifest = { version: 1; assets: Entry[] };
type CoachCard = {
  entry: Entry;
  flat: VectorGeometry;
  pillow: VectorGeometry;
  bevel: VectorGeometry;
  blink?: VectorGeometry;
  loadMs: Record<string, number>;
};
type Slot = {
  scene: Scene;
  camera: PerspectiveCamera;
  view: HTMLDivElement;
  vector?: ReturnType<typeof makeVectorMesh>;
  mode?: VectorMode;
  label: string;
  stats: HTMLElement;
  bytes: number;
};

const $ = <E extends HTMLElement>(id: string) => document.getElementById(id) as E;
const grid = $('grid');
const stage = $('stage');
const status = $('lab-status');
const coachControls = $('coach-controls');
const lakeControls = $('lake-controls');
const pose = $<HTMLSelectElement>('pose');
const mode = $<HTMLSelectElement>('mode');
const angle = $<HTMLInputElement>('angle');
const distance = $<HTMLSelectElement>('distance');
const animate = $<HTMLInputElement>('animate');
const outline = $<HTMLInputElement>('outline');
const shift = $<HTMLInputElement>('shift');
const choices = [...document.querySelectorAll<HTMLButtonElement>('[data-scene]')];
const coachBase = 'assets/coach-vector/';
const lakeBase = 'environments-vector/';
const asset = (path: string) => new URL(import.meta.env.BASE_URL + path, document.baseURI).href;
const labels: Record<VectorMode, string> = {
  flat: '평면 벡터', layers: '레이어 2.5D', pillow: '필로 3D', bevel: '돌출 + 베벨',
};
const nearHeight = .61;
const lakeLayout = [
  { id: 'cloud', x: .30, y: .60, z: -9.2, height: 1.05 },
  { id: 'snow', x: .03, y: .13, z: -7.8, height: 1.41 },
  { id: 'cliff', x: -.20, y: -.07, z: -5.9, height: 1.70 },
  { id: 'islet', x: .28, y: -.30, z: -3.9, height: 1.19 },
];

const renderer = new WebGLRenderer({ antialias: true, alpha: true });
renderer.setClearColor(0, 0);
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.outputColorSpace = SRGBColorSpace;
renderer.domElement.setAttribute('aria-hidden', 'true');
stage.prepend(renderer.domElement);

let sceneKind = 'coach';
let slots: Slot[] = [];
let request = 0;
let activeCard: CoachCard | undefined;
let frameInfo: Record<string, { triangles: number; calls: number; bytes: number }> = {};
let blinkActive = false;
const runStarted = performance.now();

const manifests = new Map<string, Promise<AssetManifest>>();
function manifest(base: string) {
  const cached = manifests.get(base);
  if (cached) return cached;
  const pending = fetch(asset(base + 'manifest.json')).then(async response => {
    if (!response.ok) throw Error(`Manifest ${response.status}`);
    const data = await response.json() as AssetManifest;
    if (data.version !== 1) throw Error('Unsupported vector manifest');
    return data;
  });
  manifests.set(base, pending);
  void pending.catch(() => manifests.delete(base));
  return pending;
}

async function timedLoad(url: string) {
  const start = performance.now();
  const data = await loadVectorMesh(asset(url));
  return { data, loadMs: performance.now() - start };
}

const coachCache = new Map<string, Promise<CoachCard>>();
function coachCard(id: string) {
  const cached = coachCache.get(id);
  if (cached) return cached;
  const pending = (async () => {
    const { assets } = await manifest(coachBase);
    const model = assets.find(entry => entry.id === id);
    if (!model) throw Error(`Missing coach: ${id}`);
    const [flat, pillow, bevel, blink] = await Promise.all([
      timedLoad(coachBase + id + '.vec'),
      timedLoad(coachBase + id + '.pillow.vec'),
      timedLoad(coachBase + id + '.bevel.vec'),
      model.variants.blink && timedLoad(coachBase + id + '.blink.vec'),
    ]);
    return {
      entry: model, flat: flat.data, pillow: pillow.data, bevel: bevel.data, blink: blink?.data,
      loadMs: { flat: flat.loadMs, pillow: pillow.loadMs, bevel: bevel.loadMs, blink: blink?.loadMs ?? 0 },
    };
  })();
  coachCache.set(id, pending);
  void pending.catch(() => coachCache.delete(id));
  return pending;
}

const textureLoader = new TextureLoader();
async function loadLake() {
  const { assets } = await manifest(lakeBase);
  return Promise.all(lakeLayout.map(async layout => {
    const entry = assets.find(row => row.id === layout.id);
    if (!entry) throw Error(`Missing lake layer: ${layout.id}`);
    const [data, texture] = await Promise.all([
      timedLoad(lakeBase + layout.id + '.vec'),
      textureLoader.loadAsync(asset(entry.source)),
    ]);
    texture.colorSpace = SRGBColorSpace;
    return { layout, entry, data: data.data, texture };
  }));
}
let lakeCache: ReturnType<typeof loadLake> | undefined;

function slot(label: string, title: string, background: string, bytes: number): Slot {
  const card = document.createElement('article');
  card.className = 'tile';
  const header = document.createElement('h2');
  header.textContent = title;
  const view = document.createElement('div');
  view.className = 'view';
  view.style.background = background;
  const stats = document.createElement('p');
  card.append(header, view, stats);
  grid.append(card);
  const scene = new Scene();
  return { scene, camera: new PerspectiveCamera(53, 1, .05, 80), view, label, stats, bytes };
}

function clearSlots() {
  for (const { scene } of slots) scene.traverse(object => {
    if (!(object instanceof Mesh)) return;
    object.material.dispose();
    if (object.geometry.type === 'PlaneGeometry') object.geometry.dispose();
  });
  grid.replaceChildren();
  slots = [];
  frameInfo = {};
}

async function redraw() {
  const token = ++request;
  clearSlots();
  status.textContent = '메시 로딩 중';
  stage.setAttribute('aria-busy', 'true');
  try {
    if (sceneKind === 'coach') {
      const id = 'chatjip/chibi/' + (pose.value === 'front' ? 'front' : 'pose/' + pose.value);
      const card = await coachCard(id);
      if (token !== request) return;
      activeCard = card;
      const modes = mode.value === 'all' ? Object.keys(labels) as VectorMode[] : [mode.value as VectorMode];
      grid.dataset.count = String(modes.length);
      slots = modes.map(method => {
        const layered = method === 'layers';
        const data = card[layered ? 'flat' : method];
        const bytes = data.bytes + (layered ? card.blink?.bytes ?? 0 : 0);
        const panel = slot(method, labels[method], '#293d4c', bytes);
        panel.mode = method;
        panel.vector = makeVectorMesh(data, method);
        panel.vector.scale.setScalar(nearHeight);
        panel.scene.add(panel.vector);
        return panel;
      });
    } else {
      lakeCache ??= loadLake().catch(error => { lakeCache = undefined; throw error; });
      const layers = await lakeCache;
      if (token !== request) return;
      activeCard = undefined;
      grid.dataset.count = '2';
      slots = [false, true].map(vector => {
        const bytes = layers.reduce((sum, item) => sum + (vector ? item.data.bytes : item.entry.sourceBytes), 0);
        const panel = slot(vector ? 'vector' : 'webp', vector ? '벡터 · 레이어 깊이' : 'WebP · 레이어 깊이', '#88afc2', bytes);
        panel.camera.fov = 37;
        for (const { layout, data, texture, entry } of layers) {
          const mesh = vector
            ? makeVectorMesh(data)
            : new Mesh(new PlaneGeometry(entry.size[0] / entry.size[1], 1),
                       new MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, toneMapped: false }));
          mesh.scale.setScalar(layout.height);
          mesh.position.set(layout.x * -layout.z, layout.y * -layout.z * .43, layout.z);
          panel.scene.add(mesh);
        }
        return panel;
      });
    }
    status.textContent = '';
    stage.setAttribute('aria-busy', 'false');
  } catch (error) {
    if (token !== request) return;
    status.textContent = error instanceof Error ? error.message : String(error);
    stage.setAttribute('aria-busy', 'false');
    console.error(error);
  }
}

function frame(now: number) {
  requestAnimationFrame(frame);
  const shell = stage.getBoundingClientRect();
  if (shell.width < 1 || shell.height < 1) return;
  const width = Math.floor(shell.width);
  const height = Math.floor(shell.height);
  if (renderer.domElement.width !== Math.floor(width * renderer.getPixelRatio()) ||
      renderer.domElement.height !== Math.floor(height * renderer.getPixelRatio())) {
    renderer.setSize(width, height, false);
  }
  renderer.setScissorTest(false);
  renderer.clear();
  renderer.setScissorTest(true);
  const time = (now - runStarted) / 1000;
  blinkActive = false;
  const yaw = Number(angle.value) * Math.PI / 180;
  const metres = Number(distance.value);
  for (const { scene, camera, view, vector, mode: method, label, bytes, stats } of slots) {
    const rect = view.getBoundingClientRect();
    const x = Math.round(rect.left - shell.left);
    const y = Math.round(shell.bottom - rect.bottom);
    const w = Math.round(rect.width);
    const h = Math.round(rect.height);
    if (!w || !h) continue;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (vector) {
      camera.position.set(Math.sin(yaw) * metres, 0, Math.cos(yaw) * metres);
      camera.lookAt(0, 0, 0);
      vector.material.uniforms.outline.value = Number(outline.checked);
      if (method === 'layers' && activeCard) {
        const playing = animate.checked;
        vector.material.uniforms.time.value = playing ? time : 0;
        vector.material.uniforms.motion.value = Number(playing);
        blinkActive = Boolean(playing && activeCard.blink && (time + 1.4) % 3.4 < .16);
        vector.geometry = blinkActive ? activeCard.blink!.geometry : activeCard.flat.geometry;
      }
    } else {
      camera.position.set(Number(shift.value), 0, 0);
      camera.lookAt(Number(shift.value), 0, -6);
    }
    renderer.setViewport(x, y, w, h);
    renderer.setScissor(x, y, w, h);
    renderer.render(scene, camera);
    const { triangles, calls } = renderer.info.render;
    frameInfo[label] = { triangles, calls, bytes };
    const line = `${triangles.toLocaleString('ko-KR')} 삼각형 · ${calls} draw · ${(bytes / 1024).toFixed(1)} KiB`;
    if (line !== stats.textContent) stats.textContent = line;
  }
}

for (const button of choices) {
  button.addEventListener('click', () => {
    if (sceneKind === button.dataset.scene) return;
    sceneKind = button.dataset.scene ?? 'coach';
    for (const choice of choices) choice.setAttribute('aria-pressed', String(choice === button));
    coachControls.hidden = sceneKind !== 'coach';
    lakeControls.hidden = sceneKind !== 'lake';
    void redraw();
  });
}
pose.addEventListener('change', () => void redraw());
mode.addEventListener('change', () => void redraw());
angle.addEventListener('input', () => { $('angle-value').textContent = `${angle.value}°`; });
shift.addEventListener('input', () => { $('shift-value').textContent = `${Number(shift.value).toFixed(2)} m`; });

const context = renderer.getContext();
Object.assign(window, {
  vectorLabState: () => ({
    scene: sceneKind, pose: pose.value, mode: mode.value, angle: Number(angle.value), distance: Number(distance.value),
    shift: Number(shift.value), blink: blinkActive, msaa: context.getParameter(context.SAMPLES) as number,
    slots: frameInfo, loadMs: activeCard?.loadMs, ready: stage.getAttribute('aria-busy') === 'false',
  }),
});
void redraw();
requestAnimationFrame(frame);
