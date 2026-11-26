import * as THREE from 'three';

/**
 * 게임 전체가 공유하는 카툰 렌더링 기준.
 * - 밝은 면은 재질 색 그대로, 그림자 면은 SHADE 색을 곱한 톤(차가운 라벤더 쪽) 한 단계만 쓴다.
 * - 외곽선은 뒤집은 껍질(inverted hull) 방식. 후처리가 없어 퀘스트에서도 가볍다.
 * - 톤매핑은 쓰지 않는다(NoToneMapping). 2D 원화의 색을 그대로 맞추기 위해서다.
 */

/** 외곽선 먹색: 캐릭터 시트의 따뜻한 회갈색 선에 맞춘 값 */
export const INK = 0x3a2b31;

/** 그림자 면에 곱해지는 색(sRGB 기준 배수) */
const SHADE_SRGB: [number, number, number] = [0.8, 0.75, 0.9];

const rampCache = new Map<string, THREE.DataTexture>();

/**
 * 명암 경계 텍스처.
 * @param threshold 경계 위치. 0.5가 빛과 직각인 면, 클수록 그림자가 넓어진다.
 * @param soft 경계의 부드러운 폭(안티에일리어싱용으로 좁게)
 * @param floor 그림자 면의 최소 밝기(0이면 그림자 색 그대로, 올리면 그림자가 옅어진다)
 */
export function toonRamp(threshold = 0.56, soft = 0.012, floor = 0): THREE.DataTexture {
  const key = `${threshold}|${soft}|${floor}`;
  const cached = rampCache.get(key);
  if (cached) return cached;
  const n = 256;
  const data = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i + 0.5) / n;
    const t = THREE.MathUtils.smoothstep(x, threshold - soft, threshold + soft);
    data[i] = Math.round(255 * (floor + (1 - floor) * t));
  }
  const tex = new THREE.DataTexture(data, n, 1, THREE.RedFormat);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  rampCache.set(key, tex);
  return tex;
}

/** 피부용: 그림자를 옅고 부드럽게 해서 얼굴이 지저분해지지 않게 한다 */
export function skinRamp(): THREE.DataTexture {
  return toonRamp(0.5, 0.03, 0.55);
}

export interface ToonOpts {
  map?: THREE.Texture | null;
  vertexColors?: boolean;
  ramp?: THREE.Texture;
  side?: THREE.Side;
  steps?: 3;
  rim?: { color?: THREE.ColorRepresentation; width?: number; strength?: number };
  specular?: { color?: THREE.ColorRepresentation; threshold?: number; strength?: number };
  emissive?: THREE.ColorRepresentation;
  emissiveIntensity?: number;
}

let threeRamp:THREE.DataTexture|undefined;
function threeStepRamp() {
  if(!threeRamp) {threeRamp=new THREE.DataTexture(new Uint8Array([65,160,255]),3,1,THREE.RedFormat);threeRamp.minFilter=threeRamp.magFilter=THREE.NearestFilter;threeRamp.needsUpdate=true;}
  return threeRamp;
}

export function toonMat(color: THREE.ColorRepresentation = 0xffffff, o: ToonOpts = {}): THREE.MeshToonMaterial {
  const m=new THREE.MeshToonMaterial({
    color,
    gradientMap: o.ramp ?? (o.steps===3?threeStepRamp():toonRamp()),
    map: o.map ?? null,
    vertexColors: !!o.vertexColors,
    side: o.side ?? THREE.FrontSide,
    emissive:o.emissive??0x000000,
    emissiveIntensity:o.emissiveIntensity??0,
  });
  if(o.rim||o.specular) {
    const rim=new THREE.Color(o.rim?.color??'#ffffff'),spec=new THREE.Color(o.specular?.color??'#ffffff');
    m.onBeforeCompile=shader=>{
      shader.uniforms.toonRim={value:rim};shader.uniforms.toonSpec={value:spec};
      shader.fragmentShader='uniform vec3 toonRim; uniform vec3 toonSpec;\n'+shader.fragmentShader;
      shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
        float toonFacing = max(0.0,dot(normalize(normal),normalize(vViewPosition)));
        outgoingLight += toonRim * step(toonFacing,${(o.rim?.width??.24).toFixed(4)}) * ${(o.rim?.strength??0).toFixed(4)};
        vec3 toonHalf = normalize(normalize(vViewPosition)+vec3(-0.42,0.7,0.58));
        outgoingLight += toonSpec * step(${(o.specular?.threshold??.97).toFixed(4)},dot(normalize(normal),toonHalf)) * ${(o.specular?.strength??0).toFixed(4)};
        #include <opaque_fragment>`);
    };
    m.customProgramCacheKey=()=>`toon-${o.steps??2}-${o.rim?.width??.24}-${o.rim?.strength??0}-${o.specular?.threshold??.97}-${o.specular?.strength??0}`;
  }
  return m;
}

/**
 * 장면 조명. 주광 + 환경광의 합이 정확히 흰색이 되도록 맞춰서
 * 밝은 면 = 재질 원색, 그림자 면 = 원색 × SHADE 가 된다.
 * 조명은 이 한 쌍만 쓴다(더 넣으면 밝은 면이 날아간다).
 */
export interface ToonLightColors { ambient?:THREE.ColorRepresentation; tint?:THREE.ColorRepresentation }
export function addToonLights(scene: THREE.Object3D, toLight = new THREE.Vector3(-0.45, 0.9, 0.6), colors:ToonLightColors={}) {
  const shade = colors.ambient!==undefined?new THREE.Color(colors.ambient):new THREE.Color().setRGB(SHADE_SRGB[0], SHADE_SRGB[1], SHADE_SRGB[2], THREE.SRGBColorSpace);
  const tint=new THREE.Color(colors.tint??'#ffffff');
  const ambient = new THREE.AmbientLight(shade, Math.PI);
  const key = new THREE.DirectionalLight(new THREE.Color(Math.max(0,tint.r - shade.r), Math.max(0,tint.g - shade.g), Math.max(0,tint.b - shade.b)), Math.PI);
  key.position.copy(toLight).normalize().multiplyScalar(10);
  scene.add(ambient, key);
  return { ambient, key };
}

const outlineCache = new Map<string, THREE.MeshBasicMaterial>();

/** 뒤집은 껍질 외곽선 재질. thickness는 모델 단위(부모 스케일을 따라간다). */
export function outlineMat(thickness = 0.006, color: THREE.ColorRepresentation = INK): THREE.MeshBasicMaterial {
  const key = `${thickness}|${new THREE.Color(color).getHexString()}`;
  const cached = outlineCache.get(key);
  if (cached) return cached;
  const m = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide });
  const t = thickness.toFixed(5);
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>\n\ttransformed += normalize( normal ) * ${t};`,
    );
  };
  m.customProgramCacheKey = () => `ink-outline-${t}`;
  outlineCache.set(key, m);
  return m;
}

/** mesh와 같은 지오메트리로 외곽선 껍질을 자식으로 붙인다. 법선이 부드럽게 이어진 지오메트리에서 깔끔하다. */
export function addOutline(mesh: THREE.Mesh, thickness = 0.006, color: THREE.ColorRepresentation = INK): THREE.Mesh {
  const o = new THREE.Mesh(mesh.geometry, outlineMat(thickness, color));
  o.name = 'outline';
  mesh.add(o);
  return o;
}
