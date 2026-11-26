import * as THREE from 'three';
import type { CoachAction, CoachActor, CoachExpression } from '../types';

export type CoachId = 'chatjip' | 'gemhwang' | 'claude' | 'grok' | 'deepseek';
export interface SpriteCoachOptions { id: CoachId; style: 'chibi' | 'illustration'; height: number; preload?: boolean; uploadTexture?: (texture: THREE.Texture) => void }
interface Asset { path: string; w: number; h: number }
interface Pose { id: string; file: string; w: number; h: number; heightRatio?: number }

// Relative to the HTML entry, so nested static hosting and Vite's relative base agree.
const appRoot = new URL(document.querySelector<HTMLMetaElement>('meta[name="app-base"]')?.content ?? './', document.baseURI);
const assetUrl = (path: string) => new URL(`assets/coach/${path}`, appRoot).href;
let indexPromise: Promise<Asset[]> | undefined;
function assetIndex() {
  return indexPromise ??= fetch(assetUrl('manifest.json')).then(async response => {
    if (!response.ok) throw new Error('코치 자산 목록을 읽을 수 없습니다.');
    return (await response.json() as { files: Asset[] }).files;
  });
}

export function createSpriteCoach({ id, style, height, preload = false, uploadTexture }: SpriteCoachOptions): CoachActor & { ready: Promise<void> } {
  const root = new THREE.Group();
  root.name = `${id}-${style}`;
  const facing = new THREE.Group();
  const body = new THREE.Group();
  root.add(facing); facing.add(body);
  const geometry = new THREE.PlaneGeometry(1, 1);
  // Straight-alpha PNG + straight-alpha texture upload/blend. RGB bleed in the asset
  // pipeline and trilinear mipmaps avoid a white fringe when viewed at a distance.
  const material = new THREE.MeshBasicMaterial({ transparent: true, alphaTest: .06, side: THREE.DoubleSide, depthWrite: true });
  const plane = new THREE.Mesh(geometry, material);
  body.add(plane);
  const loader = new THREE.TextureLoader();
  const textures = new Map<string, Promise<THREE.Texture | null>>();
  let disposed = false;
  function texture(path: string): Promise<THREE.Texture | null> {
    let cached = textures.get(path);
    if (!cached) {
      cached = loader.loadAsync(path).then(t => {
        t.colorSpace = THREE.SRGBColorSpace;
        t.premultiplyAlpha = false;
        t.generateMipmaps = true;
        t.minFilter = THREE.LinearMipmapLinearFilter;
        t.magFilter = THREE.LinearFilter;
        if (disposed) { t.dispose(); return null; }
        // Pose producers may use different transparent margins. Measure alpha
        // once per texture so both fronts and poses keep visible soles at y=0.
        const image = t.image as HTMLImageElement;
        const canvas = document.createElement('canvas');
        canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
        const context = canvas.getContext('2d', { willReadFrequently: true })!;
        context.drawImage(image, 0, 0);
        const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
        let top = canvas.height, bottom = -1;
        for (let y = 0; y < canvas.height; y++) {
          for (let x = 0; x < canvas.width; x++) {
            if (pixels[(y*canvas.width+x)*4+3] > 15) { top = Math.min(top,y); bottom = y; break; }
          }
        }
        t.userData.alphaBounds = bottom >= top
          ? { visibleRatio: (bottom-top+1)/canvas.height, bottomInset: (canvas.height-bottom-1)/canvas.height }
          : { visibleRatio: 1, bottomInset: 0 };
        uploadTexture?.(t);
        return t;
      }).catch(() => null);
      textures.set(path, cached);
    }
    return cached;
  }

  const frontPath = `${id}/${style}/front.png`;
  let front: { map: THREE.Texture; w: number; h: number } | undefined;
  let request = 0;
  let action: CoachAction = 'idle';
  let actionTime = 0;
  let squashTime = 10;
  let talking = false;
  let hasPose = false;
  let poseList: Pose[] = [];
  let poseChecked = -Infinity;
  let posePromise: Promise<void> | undefined;
  let clock = 0;
  let previousElapsed: number | undefined;

  function show(map: THREE.Texture, w: number, h: number, ratio = 1) {
    const worldH = height * ratio;
    const bounds = map.userData.alphaBounds as { visibleRatio: number; bottomInset: number };
    const fullH = worldH / bounds.visibleRatio;
    plane.scale.set(fullH * w / h, fullH, 1);
    plane.position.y = fullH * (.5 - bounds.bottomInset);
    material.map = map; material.needsUpdate = true;
  }
  function idle() {
    request++; action = 'idle'; hasPose = false;
    if (front) show(front.map, front.w, front.h);
  }
  async function readPoses() {
    // 포즈 그림은 치비 그림체로만 만든다. 원화 스탠딩은 그림을 바꾸지 않고 몸짓만 한다.
    if (style !== 'chibi') return;
    if (preload && poseChecked > -Infinity) return;
    if (posePromise) return posePromise;
    if (clock - poseChecked < 5) return;
    poseChecked = clock;
    posePromise = (async () => {
      try {
        const response = await fetch(assetUrl(`${id}/chibi/pose/manifest.json`), { cache: 'no-store' });
        if (!response.ok) return;
        const json = await response.json() as { poses?: Pose[] };
        poseList = (json.poses ?? []).filter(p => typeof p.id === 'string' && typeof p.file === 'string' && p.w > 0 && p.h > 0);
      } catch { /* Pose production is optional, and may be in progress at runtime. */ }
    })().finally(() => { posePromise = undefined; });
    return posePromise;
  }

  // Camera position is provided by three.js for desktop and each XR eye. Yaw only;
  // neither camera pitch nor head roll can tip the illustrated character over.
  const cameraWorld = new THREE.Vector3();
  const localCamera = new THREE.Vector3();
  const projected = new THREE.Vector3();
  plane.onBeforeRender = (_renderer, _scene, camera) => {
    camera.getWorldPosition(cameraWorld);
    root.worldToLocal(localCamera.copy(cameraWorld));
    facing.rotation.y = Math.atan2(localCamera.x, localCamera.z);
    root.getWorldPosition(projected); projected.project(camera);
    panel.position.x = (projected.x > .12 ? -1 : 1) * Math.min(height, 1.1) * .48;
    facing.updateMatrix(); facing.updateMatrixWorld(true);
  };

  // A separate white/ink reaction panel, not a replacement for the full body.
  const panel = new THREE.Group();
  panel.visible = false;
  panel.position.set(Math.min(height, 1.1) * .48, height * 1.04, .035);
  facing.add(panel);
  const panelW = Math.min(height, 1.1) * .58, panelH = Math.min(height, 1.1) * .44;
  const borderMaterial = new THREE.MeshBasicMaterial({ color: 0x30282e, side: THREE.DoubleSide });
  const paperMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });
  const exprMaterial = new THREE.MeshBasicMaterial({ transparent: true, alphaTest: .06, side: THREE.DoubleSide });
  const border = new THREE.Mesh(geometry, borderMaterial);
  border.scale.set(panelW + .014, panelH + .014, 1);
  const paper = new THREE.Mesh(geometry, paperMaterial);
  paper.scale.set(panelW, panelH, 1); paper.position.z = .002;
  const expressionMesh = new THREE.Mesh(geometry, exprMaterial); expressionMesh.position.z = .004;
  panel.add(border, paper, expressionMesh);
  let expressionTime = 10, expressionRequest = 0;

  const ready = assetIndex().then(async files => {
    const asset = files.find(f => f.path === `assets/coach/${frontPath}`);
    if (!asset) throw new Error(`코치 그림이 없습니다: ${frontPath}`);
    const map = await texture(assetUrl(frontPath));
    if (!map || disposed) return;
    front = { map, w: asset.w, h: asset.h };
    if (!hasPose) show(map, asset.w, asset.h);
  }).catch(error => {
    if (!disposed) root.dispatchEvent({ type: 'asseterror', message: String(error) } as never);
  });

  // Gameplay waits here, keeping texture decode/upload out of the first hit.
  const warmed = preload ? Promise.all([ready, readPoses(), assetIndex().then(files => Promise.all(files.filter(f => f.path.startsWith(`assets/coach/${id}/chibi/expr/`)).map(f => texture(new URL(f.path, appRoot).href))))]).then(async () => {
    await Promise.all(poseList.map(p => texture(new URL(p.file, assetUrl(`${id}/chibi/pose/`)).href)));
  }) : ready;
  return {
    ready: warmed,
    root,
    play(next) {
      if (disposed) return;
      idle();
      action = next; actionTime = 0; squashTime = 0;
      const token = ++request;
      if (next === 'idle') return;
      void (async () => {
        await ready; await readPoses();
        const pose = poseList.find(p => p.id === next);
        if (!pose || disposed || request !== token) return;
        const directory = assetUrl(`${id}/chibi/pose/`);
        const url = new URL(pose.file, directory);
        if (!url.href.startsWith(directory)) return;
        const map = await texture(url.href);
        if (!map || disposed || request !== token || actionTime >= 1.8) return;
        hasPose = true; squashTime = 0;
        show(map, pose.w, pose.h, Math.max(.2, Math.min(3, pose.heightRatio ?? 1)));
      })();
    },
    setExpression(expression: CoachExpression) {
      const token = ++expressionRequest;
      const path = `${id}/chibi/expr/${expression}.png`;
      void assetIndex().then(async files => {
        const asset = files.find(f => f.path === `assets/coach/${path}`);
        if (!asset) return;
        const map = await texture(assetUrl(path));
        if (!map || disposed || expressionRequest !== token) return;
        exprMaterial.map = map; exprMaterial.needsUpdate = true;
        const scale = Math.min((panelW-.03)/asset.w, (panelH-.025)/asset.h);
        expressionMesh.scale.set(asset.w*scale, asset.h*scale, 1);
        expressionTime = 0; panel.visible = true;
      }).catch(() => {});
    },
    setTalking(on) { talking = on; },
    update(dt, elapsed) {
      if (disposed) return;
      // Keep one-shot durations in real scene time even if the caller clamps dt
      // for a slow frame or the tab resumes after being hidden.
      const frameTime = previousElapsed === undefined ? dt : Math.max(0,elapsed-previousElapsed);
      previousElapsed = elapsed;
      clock += frameTime; actionTime += frameTime; squashTime += frameTime; expressionTime += frameTime;
      if (action !== 'idle' && actionTime >= 1.8) idle();
      const t = actionTime, envelope = Math.sin(Math.min(1, t / 1.8) * Math.PI);
      let x = Math.sin(elapsed * 1.15) * .008, y = talking ? Math.abs(Math.sin(elapsed * 19)) * .012 : 0;
      let tilt = Math.sin(elapsed * 1.3) * .009, forward = 0;
      if (!hasPose) {
        switch (action) {
          case 'greet': tilt += Math.sin(t*9)*.09*envelope; break;
          case 'cheer': y += Math.abs(Math.sin(t*7))*.13*envelope; break;
          case 'warn': x += Math.sin(t*22)*.025*envelope; forward = -.1*envelope; break;
          case 'praise': tilt += Math.sin(t*5)*.07*envelope; y += .045*envelope; break;
          case 'demoJab': forward = -.16*Math.max(0, Math.sin(t*12))*envelope; tilt -= .06*envelope; break;
          case 'demoGuard': x += Math.sin(t*8)*.045*envelope; y -= .025*envelope; break;
          case 'finish': tilt += .14*envelope; forward = -.07*envelope; break;
        }
      }
      const squash = squashTime < .48 ? -.12*Math.cos(squashTime*24)*Math.exp(-squashTime*8) : 0;
      body.scale.set(1-squash*.5, 1+Math.sin(elapsed*2.2)*.015+squash, 1);
      body.position.set(x, Math.max(0,y), forward);
      body.rotation.z = tilt;
      body.rotation.x = action === 'finish' ? .15*envelope : 0;
      if (expressionTime >= 2.15) panel.visible = false;
      if (panel.visible) {
        const enter = Math.min(1, expressionTime / .2);
        const exit = Math.min(1, (2.15-expressionTime)/.18);
        const pop = 1 + Math.sin(enter*Math.PI)*.12;
        panel.scale.setScalar(Math.max(.001, enter*exit*pop));
      }
    },
    dispose() {
      disposed = true; request++; expressionRequest++;
      root.removeFromParent();
      geometry.dispose();
      material.dispose(); borderMaterial.dispose(); paperMaterial.dispose(); exprMaterial.dispose();
      textures.forEach(p => { void p.then(t => t?.dispose()); });
      textures.clear();
    },
  };
}
