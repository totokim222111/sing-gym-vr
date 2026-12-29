// Step 1. Read a source GLB, bring every skinned part into one rest-pose space with one skeleton, and dump plain arrays.
// node art/hiit-coach/read.mjs <id> <source root> <work folder>
import {createHash} from 'node:crypto';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import * as T from 'three';
import { models } from './models.mjs';

const [id, source, work] = process.argv.slice(2), spec = models[id], out = join(work, id);
await mkdir(out, { recursive: true });
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
const input=await readFile(join(source,spec.file));
if(createHash('sha256').update(input).digest('hex')!==spec.sha256)throw Error('캐릭터 시트와 다른 파일 '+id);
const doc = await io.readBinary(input), root = doc.getRoot();

// Rest world matrices.
const world = new Map(), scene = root.listScenes()[0];
const walk = (n, parent) => { const m = parent.clone().multiply(new T.Matrix4().fromArray(n.getMatrix())); world.set(n, m); n.listChildren().forEach(c => walk(c, m)); };
scene.listChildren().forEach(n => walk(n, new T.Matrix4()));

// One joint list for all skins, parents first.
const inSkins = new Set(root.listSkins().flatMap(s => s.listJoints())), joints = [];
const parentOf = new Map(); for (const n of world.keys()) for (const c of n.listChildren()) parentOf.set(c, n);
for (const n of world.keys()) if (inSkins.has(n) && !spec.drop?.test(n.getName())) joints.push(n);
const slot = new Map(joints.map((n, i) => [n, i]));
const bones = joints.map(n => {
  let p = parentOf.get(n); while (p && !slot.has(p)) p = parentOf.get(p);
  const local = (p ? world.get(p).clone().invert() : new T.Matrix4()).multiply(world.get(n)), t = new T.Vector3(), q = new T.Quaternion(), s = new T.Vector3(); local.decompose(t, q, s);
  return { name: spec.rename?.[n.getName()] ?? n.getName(), parent: p ? slot.get(p) : -1, t: t.toArray(), q: q.toArray(), s: s.toArray(), world: world.get(n).toArray(), extras: n.getExtras() };
});
// Wave marks a mesh that disappears when we merge the draw calls. Carry
// that flag alongside TideDrape and TideSport on the preserved pelvis.
if (id.startsWith('deepseek') && root.listNodes().some(n => n.getName() === 'HairBack' && n.getExtras().TideWave === 1)) {
  const hips = bones.find(b => b.name === 'J_Bip_C_Hips');
  hips.extras = { ...hips.extras, TideWave: 1 };
  if (id === 'deepseek-gym') {
    const shorts = root.listNodes().find(n => n.getName() === 'WorkoutShorts');
    if (shorts?.getExtras().cut !== 'bloomers') throw Error('딥시크 운동복의 블루머 원본을 확인하세요.');
    hips.extras.cut = shorts.getExtras().cut;
  }
}

const textures = root.listTextures(), used = new Set(), prims = [], blobs = [];
let offset = 0;
const push = array => { const b = Buffer.from(array.buffer, array.byteOffset, array.byteLength); const at = offset; blobs.push(b); offset += b.length; return [at, array.length, array.constructor.name]; };
const read = (a, n) => { const o = new Float32Array(a.getCount() * n), e = []; for (let i = 0; i < a.getCount(); i++) { a.getElement(i, e); for (let k = 0; k < n; k++) o[i * n + k] = e[k] ?? 1; } return o; };
for (const node of world.keys()) {
  const mesh = node.getMesh(), skin = node.getSkin();
  if (!mesh || spec.drop?.test(node.getName())) continue;
  const list = skin?.listJoints(), ibm = skin?.getInverseBindMatrices(), names = mesh.getExtras().targetNames ?? [];
  const bind = list?.map((j, i) => world.get(j).clone().multiply(ibm ? new T.Matrix4().fromArray(ibm.getElement(i, [])) : new T.Matrix4()));
  for (const p of mesh.listPrimitives()) {
    const mat = p.getMaterial(); if (spec.dropMaterial?.test(mat?.getName() ?? '')) continue;
    const at = k => p.getAttribute(k), pos = read(at('POSITION'), 3), nor = read(at('NORMAL'), 3), n = pos.length / 3;
    const uv = at('TEXCOORD_0') ? read(at('TEXCOORD_0'), 2) : new Float32Array(n * 2), col = at('COLOR_0') ? read(at('COLOR_0'), 3) : new Float32Array(n * 3).fill(1);
    const J = at('JOINTS_0') && read(at('JOINTS_0'), 4), W = at('WEIGHTS_0') && read(at('WEIGHTS_0'), 4);
    const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), targets = [];
    p.listTargets().forEach((t, i) => { if (spec.keep.includes(names[i]) && t.getAttribute('POSITION')) targets.push([names[i], read(t.getAttribute('POSITION'), 3)]); });
    const m = new T.Matrix4(), v = new T.Vector3(), e = m.elements;
    for (let i = 0; i < n; i++) {
      if (J) {
        e.fill(0); let sum = 0; for (let k = 0; k < 4; k++) sum += W[i * 4 + k]; sum ||= 1;
        for (let k = 0; k < 4; k++) { const w = W[i * 4 + k] / sum; if (!w) continue; const b = bind[J[i * 4 + k]].elements; for (let x = 0; x < 16; x++) e[x] += b[x] * w; si[i * 4 + k] = slot.get(list[J[i * 4 + k]]); sw[i * 4 + k] = w; }
      } else { m.copy(world.get(node)); let a = node; while (a && !slot.has(a)) a = parentOf.get(a); si[i * 4] = a ? slot.get(a) : 0; sw[i * 4] = 1; }
      v.fromArray(pos, i * 3).applyMatrix4(m).toArray(pos, i * 3); v.fromArray(nor, i * 3).transformDirection(m).toArray(nor, i * 3);
      for (const [, d] of targets) { const [x, y, z] = [d[i * 3], d[i * 3 + 1], d[i * 3 + 2]]; d[i * 3] = e[0] * x + e[4] * y + e[8] * z; d[i * 3 + 1] = e[1] * x + e[5] * y + e[9] * z; d[i * 3 + 2] = e[2] * x + e[6] * y + e[10] * z; }
    }
    const tex = (t, info) => { if (!t) return null; used.add(t); const x = info.getExtension?.('KHR_texture_transform'); return { image: textures.indexOf(t), wrap: [info.getWrapS(), info.getWrapT()], offset: x?.getOffset() ?? [0, 0], scale: x?.getScale() ?? [1, 1], rotation: x?.getRotation() ?? 0 }; };
    prims.push({
      node: node.getName(), material: mat.getName(), color: mat.getBaseColorFactor(), emissive: mat.getEmissiveFactor(), metal: mat.getMetallicFactor(), rough: mat.getRoughnessFactor(), double: mat.getDoubleSided(), alpha: mat.getAlphaMode(),
      base: tex(mat.getBaseColorTexture(), mat.getBaseColorTextureInfo()), normal: tex(mat.getNormalTexture(), mat.getNormalTextureInfo()), glow: tex(mat.getEmissiveTexture(), mat.getEmissiveTextureInfo()),
      index: push(new Uint32Array(p.getIndices()?.getArray() ?? Uint32Array.from({ length: n }, (_, i) => i))), pos: push(pos), nor: push(nor), uv: push(uv), col: push(col), si: push(si), sw: push(sw), targets: targets.map(([name, d]) => [name, push(d)]),
    });
  }
}
const images = {}, labels = {};
for (const t of used) {
  const i = textures.indexOf(t), type = t.getMimeType(); let data = Buffer.from(t.getImage()), ext = type.split('/')[1];
  if (ext === 'ktx2') { data = await unpackKtx(data); ext = 'png'; }
  images[i] = `image-${i}.${ext}`; labels[i] = t.getName(); await writeFile(join(out, images[i]), data);
}
await writeFile(join(out, 'data.bin'), Buffer.concat(blobs)); await writeFile(join(out, 'data.json'), JSON.stringify({ bones, prims, images, labels }));
console.log(id, 'bones', bones.length, 'parts', prims.length, 'triangles', prims.reduce((s, p) => s + p.index[1] / 3, 0), 'images', Object.keys(images).length);

async function unpackKtx(data) {
  const base = 'node_modules/three/examples/jsm/libs/basis/basis_transcoder', { default: sharp } = await import('sharp');
  const { createRequire } = await import('node:module');
  const factory = new Function('require', '__dirname', await readFile(base + '.js', 'utf8') + ';return BASIS;')(createRequire(import.meta.url), process.cwd());
  const b = await factory({ wasmBinary: await readFile(base + '.wasm') }); b.initializeBasis();
  const f = new b.KTX2File(new Uint8Array(data)); if (!f.isValid() || !f.startTranscoding()) throw Error('KTX2 그림을 풀지 못했어요.');
  const width = f.getWidth(), height = f.getHeight(), rgba = new Uint8Array(f.getImageTranscodedSizeInBytes(0, 0, 0, 13));
  if (!f.transcodeImage(rgba, 0, 0, 0, 13, 0, -1, -1)) throw Error('KTX2 변환 실패'); f.close(); f.delete();
  return sharp(rgba, { raw: { width, height, channels: 4 } }).png().toBuffer();
}
