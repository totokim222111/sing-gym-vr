import {
  BufferAttribute, BufferGeometry, Color, DoubleSide, Mesh, ShaderMaterial, SRGBColorSpace,
} from 'three';

const HEADER_BYTES = 20;
const NORMALS = 1;
const TRANSPARENT = 2;
const WIDE_INDEX = 4;
const PART_COUNT = 6;

export interface VectorGeometry {
  geometry: BufferGeometry;
  aspect: number;
  triangles: number;
  bytes: number;
  transparent: boolean;
  normals: boolean;
}

/** Decode VEC1. The mesh already contains winding, holes and triangulation. */
export function decodeVectorMesh(buffer: ArrayBuffer): VectorGeometry {
  if (buffer.byteLength < HEADER_BYTES) throw new Error('Truncated VEC1 header');
  const view = new DataView(buffer);
  if (view.getUint32(0, false) !== 0x56454331) throw new Error('Invalid VEC1 signature');
  const vertices = view.getUint32(4, true);
  const indices = view.getUint32(8, true);
  const flags = view.getUint32(12, true);
  const aspect = view.getFloat32(16, true);
  const normals = Boolean(flags & NORMALS);
  const wide = Boolean(flags & WIDE_INDEX);
  const stride = normals ? 16 : 12;
  const indexOffset = HEADER_BYTES + vertices * stride;
  if ((flags & ~7) !== 0 || !Number.isFinite(aspect) || aspect <= 0 ||
      vertices < 3 || indices < 3 || indices % 3 !== 0 || (!wide && vertices > 65_536) ||
      indexOffset + indices * (wide ? 4 : 2) !== buffer.byteLength) {
    throw new Error('Invalid VEC1 layout');
  }

  const position = new Float32Array(vertices * 3);
  const paint = new Float32Array(vertices * 4);
  const normal = normals ? new Int8Array(vertices * 3) : undefined;
  const part = new Uint8Array(vertices);
  const ink = new Uint8Array(vertices);
  // VEC1 stores sRGB palette bytes. Convert once before GPU interpolation.
  const linear = new Float32Array(256);
  const swatch = new Color();
  for (let i = 0; i < linear.length; i++) linear[i] = swatch.setRGB(i / 255, 0, 0, SRGBColorSpace).r;

  for (let i = 0; i < vertices; i++) {
    const at = HEADER_BYTES + i * stride;
    for (let axis = 0; axis < 3; axis++) {
      position[i * 3 + axis] = view.getInt16(at + axis * 2, true) / 8192;
      paint[i * 4 + axis] = linear[view.getUint8(at + 6 + axis)];
      if (normal) normal[i * 3 + axis] = view.getInt8(at + 12 + axis);
    }
    paint[i * 4 + 3] = view.getUint8(at + 9) / 255;
    part[i] = view.getUint8(at + 10);
    ink[i] = view.getUint8(at + 11);
    if (part[i] >= PART_COUNT || ink[i] > 1) throw new Error('Invalid VEC1 vertex metadata');
  }
  const index = wide ? new Uint32Array(indices) : new Uint16Array(indices);
  for (let i = 0; i < indices; i++) {
    const at = indexOffset + i * (wide ? 4 : 2);
    index[i] = wide ? view.getUint32(at, true) : view.getUint16(at, true);
    if (index[i] >= vertices) throw new Error('Invalid VEC1 triangle index');
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(position, 3));
  geometry.setAttribute('paint', new BufferAttribute(paint, 4));
  geometry.setAttribute('part', new BufferAttribute(part, 1));
  geometry.setAttribute('ink', new BufferAttribute(ink, 1));
  if (normal) geometry.setAttribute('normal', new BufferAttribute(normal, 3, true));
  geometry.setIndex(new BufferAttribute(index, 1));
  geometry.computeBoundingSphere();
  return { geometry, aspect, triangles: indices / 3, bytes: buffer.byteLength, normals, transparent: Boolean(flags & TRANSPARENT) };
}

export async function loadVectorMesh(url: string, signal?: AbortSignal): Promise<VectorGeometry> {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`Vector mesh ${response.status}: ${url}`);
  return decodeVectorMesh(await response.arrayBuffer());
}

export type VectorMode = 'flat' | 'layers' | 'pillow' | 'bevel';

export function makeVectorMesh(data: VectorGeometry, mode: VectorMode = 'flat') {
  const layered = mode === 'layers';
  const material = new ShaderMaterial({
    side: DoubleSide,
    forceSinglePass: true,
    transparent: data.transparent,
    // Flat and pillowed paint are ordered inside the index buffer. Keeping
    // scene depth testing avoids self-occlusion between overlapping inks.
    depthWrite: !data.transparent && (layered || mode === 'bevel'),
    toneMapped: false,
    defines: { ...(layered && { LAYERED: 1 }), ...(data.normals && { RELIEF: 1 }) },
    uniforms: {
      time: { value: 0 },
      motion: { value: layered ? 1 : 0 },
      outline: { value: 1 },
    },
    vertexShader: `
      attribute vec4 paint;
      attribute float part;
      attribute float ink;
      uniform float time, motion;
      varying vec4 vPaint;
      varying float vInk;
      #ifdef RELIEF
        varying vec3 vViewNormal, vViewPosition;
      #endif
      float layerDepth(float id) {
        if (id < 0.5) return -0.027;
        if (id < 1.5) return -0.014;
        if (id < 2.5) return 0.003;
        if (id < 3.5) return 0.016;
        if (id < 4.5) return 0.024;
        return -0.046;
      }
      void main() {
        vPaint = paint;
        vInk = ink;
        vec3 p = position;
        #if !defined(LAYERED) && !defined(RELIEF)
          p.z = 0.0;
        #endif
        #ifdef LAYERED
          p.z += layerDepth(part) + ink * 0.007;
          float breath = sin(time * 2.05) * motion;
          p.y = -0.46 + (p.y + 0.46) * (1.0 + 0.010 * breath);
          p.x += sin(time * 1.45 + p.y * 3.0) * 0.007 * motion;
          float head = step(0.50, part) * step(part, 3.50) * step(1.50, part);
          head = max(head, step(part, 0.50));
          float tilt = sin(time * 1.32) * 0.052 * motion * head;
          vec2 pivot = vec2(0.0, -0.06);
          p.xy = mat2(cos(tilt), sin(tilt), -sin(tilt), cos(tilt)) * (p.xy - pivot) + pivot;
        #endif
        vec4 view = modelViewMatrix * vec4(p, 1.0);
        #ifdef RELIEF
          vViewNormal = normalMatrix * normal;
          vViewPosition = -view.xyz;
        #endif
        gl_Position = projectionMatrix * view;
      }
    `,
    fragmentShader: `
      uniform float outline;
      varying vec4 vPaint;
      varying float vInk;
      #ifdef RELIEF
        varying vec3 vViewNormal, vViewPosition;
      #endif
      void main() {
        if (vInk > 0.5 && outline < 0.5) discard;
        vec3 result = vPaint.rgb;
        #ifdef RELIEF
          vec3 N = normalize(vViewNormal);
          vec3 light = normalize(vec3(-0.39, 0.69, 0.88));
          float d = dot(N, light);
          float ramp = 0.63 + 0.19 * smoothstep(0.24, 0.32, d) + 0.18 * smoothstep(0.55, 0.63, d);
          float rim = smoothstep(0.50, 0.91, 1.0 - abs(dot(N, normalize(vViewPosition))));
          result = result * mix(ramp, 1.0, vInk * 0.56) + vec3(0.12, 0.22, 0.42) * rim * 0.19;
        #endif
        gl_FragColor = vec4(result, vPaint.a);
        #include <colorspace_fragment>
      }
    `,
  });
  const mesh = new Mesh(data.geometry, material);
  mesh.frustumCulled = !layered;
  return mesh;
}
