// Step 3. Simplify every part to one shared error, split what morphs from what does not, and write the game GLB.
// node art/hiit-coach/pack.mjs <id> <work folder> <output folder>
// ASIDE=<triangles> packs the lighter model that boxes beside the player in a song. She can be seen from behind there, so only what round.bin calls hidden from every side is left out.
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression, EXTTextureWebP, KHRMeshQuantization } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier as S } from 'meshoptimizer';
import { mkdir, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import * as T from 'three';
import { models } from './models.mjs';
import {liner,lining} from './lining.mjs';
import { legSurface, prepareLegSurface, fitLegWeights, bendCoordinates } from './leg-surface.mjs';

const [id, work, output] = process.argv.slice(2), spec = models[id], src = join(work, id);
await Promise.all([S.ready, MeshoptEncoder.ready, MeshoptDecoder.ready]); S.useExperimentalFeatures = true;
const aside = +(process.env.ASIDE ?? 0); if (aside) spec.budget = aside;
const full = process.env.FULL === '1'; // Every triangle in its order, for the visibility pass.
const { bones, parts } = JSON.parse(await readFile(join(src, 'baked.json'), 'utf8')), file = await readFile(join(src, 'baked.bin'));
const kinds = { Float32Array, Uint32Array, Uint16Array }, get = ([at, n, kind]) => new kinds[kind](file.buffer.slice(file.byteOffset + at, file.byteOffset + at + n * kinds[kind].BYTES_PER_ELEMENT));

for (const p of parts) {
  for (const k of ['index', 'pos', 'nor', 'uv', 'col', 'si', 'sw']) p[k] = get(p[k]);
  p.targets = p.targets.map(([name, a]) => [name, get(a)]);
  if (spec.outward?.test(p.name)) for (let i = 0; i < p.pos.length; i += 3) {
    const r = Math.hypot(p.pos[i], p.pos[i + 2]) || 1; if ((p.nor[i] * p.pos[i] + p.nor[i + 2] * p.pos[i + 2]) / r < 0) for (let k = 0; k < 3; k++) p.nor[i + k] *= -1;
  }
  // Equal vertices share an index, so an edge collapse does not open the surface.
  const n = p.pos.length / 3, seen = new Map(), to = new Uint32Array(n);
  for (let i = 0; i < n; i++) {
    const key = [...p.pos.subarray(i * 3, i * 3 + 3)].map(v => Math.round(v * 2e4)).join() + '|' + [...p.nor.subarray(i * 3, i * 3 + 3)].map(v => Math.round(v * 12)).join() + '|' + [...p.uv.subarray(i * 2, i * 2 + 2)].map(v => Math.round(v * 4096)).join() + '|' + p.si[i * 4];
    if (!seen.has(key)) seen.set(key, i); to[i] = seen.get(key);
  }
  p.index = p.index.map(i => to[i]);
  const box = new T.Box3().setFromArray(p.pos), size = box.getSize(new T.Vector3()); p.extent = Math.max(size.x, size.y, size.z, .01);
}
// seen.bin has one byte per triangle of the baked file: 0 was never in view in any exercise pose.
if (!full) {
  const seen = await readFile(join(src, aside ? 'round.bin' : 'seen.bin')).catch(() => null); let at = 0, dropped = 0;
  if (seen) for (const p of parts) {
    const n = p.index.length / 3, own = seen.subarray(at, at + n); at += n; if (p.face || liner.test(p.name) || spec.whole?.test(p.name) || legSurface(id, p)) continue;
    // Standing and sampled visibility can both miss a seam exposed in a
    // deep squat. Keep the neighbourhood of the whole bending region.
    const near = new Uint8Array(p.pos.length / 3);
    // Grok's stockings already replace the leg surface underneath.
    const covered = id === 'grok' && p.name.startsWith('Body/');
    if (p.flex && !covered) for (let i = 0; i < near.length; i++) {
      const y = p.pos[3 * i + 1];
      if (y >= p.flex[0] && y <= p.flex[1]) near[i] = 1;
    }
    for (let t = 0; t < n; t++) if (own[t]) for (let k = 0; k < 3; k++) near[p.index[t * 3 + k]] = 1;
    p.index = p.index.filter((_, i) => { const t = (i / 3 | 0) * 3; return near[p.index[t]] || near[p.index[t + 1]] || near[p.index[t + 2]]; }); dropped += n - p.index.length / 3;
  }
  if (seen && at !== seen.length) throw Error((aside ? 'round.bin' : 'seen.bin') + '은 다른 파일의 결과예요.');
  console.log(id, 'never seen', dropped);
}
// The lining of a flat layer sits about 1 mm behind its face and comes through once both are simplified.
// It always lies on the cloth below, so drop every inward triangle that has an outward one right in front of it.
if (!full && spec.single) for (const p of parts.filter(p => spec.single.part.test(p.name))) {
  const [bottom, top] = spec.single.height, cell = .006, grid = new Map(), info = [], before = p.index.length / 3;
  const at = i => new T.Vector3().fromArray(p.pos, i * 3), key = (x, y, z) => x + ',' + y + ',' + z;
  for (let t = 0; t < before; t++) {
    const A = at(p.index[t * 3]), B = at(p.index[t * 3 + 1]), C = at(p.index[t * 3 + 2]), normal = B.clone().sub(A).cross(C.clone().sub(A)).normalize(), middle = A.clone().add(B).add(C).divideScalar(3);
    if (middle.y < bottom || middle.y > top || middle.z < 0) continue;
    const facing = normal.dot(middle.clone().setY(0).normalize()), item = { t, A, B, C, normal, middle, facing }; info.push(item);
    // The front is sampled over its whole surface, not only at its centre.
    if (facing > .1) for (let u = 0; u <= 4; u++) for (let v = 0; u + v <= 4; v++) {
      const q = A.clone().multiplyScalar(u / 4).addScaledVector(B, v / 4).addScaledVector(C, 1 - (u + v) / 4), k = key(...q.toArray().map(x => Math.floor(x / cell)));
      if (!grid.has(k)) grid.set(k, []); grid.get(k).push(q);
    }
  }
  const drop = new Set();
  for (const { t, middle, facing } of info) if (facing < -.1) {
    const c = middle.toArray().map(x => Math.floor(x / cell)); let near = false;
    for (let x = -1; x < 2 && !near; x++) for (let y = -1; y < 2 && !near; y++) for (let z = -1; z < 2 && !near; z++) near = (grid.get(key(c[0] + x, c[1] + y, c[2] + z)) ?? []).some(q => q.distanceTo(middle) < cell);
    if (near) drop.add(t);
  }
  p.index = p.index.filter((_, i) => !drop.has(i / 3 | 0)); console.log(id, p.name, 'inward', info.filter(x => x.facing < -.1).length, 'lining dropped', drop.size);
}
// The boots are double sided. Their shallow black lining uses different
// ankle weights, which made it poke through the outer shaft in lunges.
if (!full && id === 'grok') {
  const lining = parts.findIndex(p => p.name === 'Boots/Lining');
  if (lining >= 0) parts.splice(lining, 1);
  // The shaft reaches 0.27 m and overlaps the stocking. The hidden
  // ankle uses different weights and can escape through the side wall.
  const body = parts.find(p => p.name === 'Body/Skin');
  if (body) {
    const keep = [];
    for (let t = 0; t < body.index.length; t += 3) {
      const tri = body.index.subarray(t, t + 3);
      if (tri.some(i => body.pos[3 * i + 1] >= .226)) keep.push(...tri);
    }
    body.index = Uint32Array.from(keep);
  }
}
// Wave's skirt and its flat interlining are nearly coincident and use
// different weights. Draw the continuous satin shell double-sided and
// retain the separate gathered ruffle, which extends below the hem.
if (!full && id === 'deepseek' && parts.some(p => p.name === 'Skirt/Tide | Ink silk')) {
  const lining = parts.find(p => p.name === 'Petticoat/Tide | Underskirt');
  if (lining) parts.splice(parts.indexOf(lining), 1);
}
// Workout models: fine cloth keeps less, hair keeps more, and parts with many picture islands do not merge across them.
const gym = id.endsWith('-gym') && id !== 'grok-gym', islands = /hair|white|dress|workout|body/i;
const detail = p => gym && !p.face && /hair|workouttop|sneakers/i.test(p.name) ? (/hair/i.test(p.name) ? (id === 'deepseek-gym' ? 1.6 : .9) : /top/i.test(p.name) ? .7 : 1.3) : gym && /socks/i.test(p.name) ? .12 : gym && /skirt|inner|body/i.test(p.name) ? .45 : p.face ? .1 : /glasses|print|star|nacre|vermeil|silver|braid/i.test(p.name) ? .3 : /hair/i.test(p.name) ? 1.4 : /workouttop/i.test(p.name) ? .4 : 1;
// Keep knuckles and fingertips distinct when posed, even on small song companions.
const fingers = bones.map(b=>/Hand|Index|Middle|Thumb|Ring[1-3]|Little/.test(b.name));
for (const p of parts) {
  if (!full) prepareLegSurface(id, p, bones);
  if (!full && id === 'gemhwang-gym' && p.name.startsWith('WorkoutShorts/')) fitLegWeights(p, bones);
  const n = p.pos.length / 3;
  p.weights = [.004, .004, .004, .35, .35, .02, .02, .02];
  if (p.leg) p.weights.push(.36, .36, .75, .75);
  const stride = p.weights.length;
  p.attributes = new Float32Array(n * stride);
  for (let i = 0; i < n; i++) {
    p.attributes.set(p.nor.subarray(i * 3, i * 3 + 3), i * stride);
    p.attributes.set(p.uv.subarray(i * 2, i * 2 + 2), i * stride + 3);
    p.attributes.set(p.col.subarray(i * 3, i * 3 + 3), i * stride + 5);
  }
  p.priority=Uint8Array.from({length:p.pos.length/3},(_,i)=>fingers[p.si[4*i]]?2:0);
  // The buckles and the pale toe box sit on adjacent atlas islands.
  // Do not let a collapse stretch the white leather across the ankle.
  if (id === 'chatjip' && p.name === 'Outfit/Chatjip outfit') for (const i of p.index) {
    const y = p.pos[3 * i + 1];
    if (y > .228 && y < .285) p.priority[i] = 1;
  }
  if (p.leg) bendCoordinates(p, bones);
}
// A low error on a flat panel can still produce a long diagonal across
// two independently moving folds. Reserve more vertices there without
// raising the per-character triangle cap.
function tolerance(p) {
  if (id === 'grok' && p.name === 'Boots/Boots') return .61;
  if (id === 'deepseek-gym' && p.leg) return .12;
  if (p.leg && /Shorts\//.test(p.name)) return .42;
  if (p.leg) return .60;
  if (p.flex) {
    if (id === 'deepseek-gym' && p.name.startsWith('WorkoutShorts/')) return .24;
    if (/^Skirt\//.test(p.name)) return .18;
    if (/^(SkirtGold|PetticoatRuffle|Apron|ApronFrill|Dress|Stockings|Tights)\//.test(p.name)) return .46;
    if (/^skirt\//.test(p.name)) return .68;
  }
  return detail(p);
}
const reduce = (p, error) => S.simplifyWithAttributes(p.index, p.pos, 3, p.attributes, p.weights.length, p.weights.map(w => w / p.extent), p.priority, 0, error * tolerance(p), p.flex ? ['ErrorAbsolute', 'Permissive'] : gym && islands.test(p.name) ? ['ErrorAbsolute', 'Prune'] : ['ErrorAbsolute', 'Prune', 'Permissive'])[0];
let low = 0, high = .05, best = parts.map(p => p.index); const total = list => list.reduce((s, x) => s + x.length / 3, 0), before = total(best);
if (!full && before > spec.budget) for (let i = 0; i < 13; i++) { const middle = (low + high) / 2, list = parts.map(p => reduce(p, middle)); if (total(list) > spec.budget) low = middle; else { high = middle; best = list; } }
console.log(id, 'triangles', before, '->', total(best), 'error mm', (high * 1000).toFixed(1));
if (process.env.PARTS) parts.forEach((p, i) => console.log('  ', p.name.padEnd(34), p.index.length / 3, '->', best[i].length / 3));

// Thin layers of cloth cross each other once they are simplified. Give the layers named in models.mjs a little more air.
for (const p of parts) for (const [match, distance] of spec.air ?? []) for (let i = 0; i < p.pos.length / 3; i++) {
  let w = 0; for (let k = 0; k < 4; k++) if (match.test(bones[p.si[i * 4 + k]].name)) w += p.sw[i * 4 + k];
  const x = p.pos[i * 3], z = p.pos[i * 3 + 2], r = Math.hypot(x, z) || 1; p.pos[i * 3] += x / r * distance * w; p.pos[i * 3 + 2] += z / r * distance * w;
}

// The Wave cuffs rise toward the outer thighs. Open each cuff around
// its own leg so the white binding clears the thigh on a raised knee.
if (!full && id === 'deepseek-gym') {
  const shorts = parts.find(p => p.name === 'WorkoutShorts/Wave | Navy athletic bloomers');
  const hips = bones.filter(b => /^J_Bip_[LR]_UpperLeg$/.test(b.name)).map(b => b.world);
  if (!shorts || hips.length !== 2) throw Error('딥시크 운동복의 밑단과 허벅지 연결을 확인하세요.');
  for (let i = 0; i < shorts.pos.length; i += 3) {
    const x = shorts.pos[i], y = shorts.pos[i + 1], z = shorts.pos[i + 2];
    const leg = hips.find(m => m[12] * x >= 0);
    const hem = T.MathUtils.smoothstep(leg[13] - y, 0, .056) * T.MathUtils.smoothstep(Math.abs(x), 0, .042);
    shorts.pos[i] += (x - leg[12]) * .045 * hem;
    shorts.pos[i + 1] -= .002 * hem;
    shorts.pos[i + 2] += (z - leg[14]) * .045 * hem;
  }
}

// Wave's apron and two rows of piping are separate shells riding the
// same bones. Separate them in bind space, including the waistband where
// there is no apron-bone influence. This also preserves stereo depth.
const layers = { SkirtGold: .004, ApronFrill: .009, Apron: .006 };
if (id === 'deepseek') for (const p of parts) {
  // The new Wave side panels meet the raised thigh just under the belt.
  // Ease the front quarters up into the waistband, keeping the hem fixed.
  if (!full && p.name === 'Skirt/Tide | Ink silk') {
    const smooth = T.MathUtils.smoothstep;
    for (let i = 0; i < p.pos.length; i += 3) {
      const x = Math.abs(p.pos[i]), y = p.pos[i + 1], z = p.pos[i + 2];
      const side = smooth(x, .023, .068) * (1 - smooth(x, .115, .153));
      const waist = smooth(y, 1.018, 1.08) * (1 - smooth(y, 1.12, 1.155));
      p.pos[i + 1] += .010 * side * waist * smooth(z, .01, .05);
    }
  }
  const gap = layers[p.name.split('/')[0]];
  if (!gap) continue;
  for (let i = 0; i < p.pos.length; i += 3) {
    const x = p.pos[i], z = p.pos[i + 2], r = Math.hypot(x, z) || 1;
    p.pos[i] += x / r * gap;
    p.pos[i + 2] += z / r * gap;
  }
}

const doc = new Document(), buffer = doc.createBuffer(), scene = doc.createScene('coach');
doc.createExtension(KHRMeshQuantization).setRequired(true);
const nodes = bones.map(b => doc.createNode(b.name).setTranslation(b.t).setRotation(b.q).setScale(b.s).setExtras(b.extras ?? {}));
const root = doc.createNode(id);
if(id.endsWith('-gym'))root.addChild(doc.createNode('WorkoutTop')); scene.addChild(root); bones.forEach((b, i) => (b.parent < 0 ? root : nodes[b.parent]).addChild(nodes[i]));
const accessor = (type, array, normalized = false) => doc.createAccessor().setType(type).setArray(array).setNormalized(normalized).setBuffer(buffer);
const inverse = new Float32Array(bones.length * 16); bones.forEach((b, i) => inverse.set(new T.Matrix4().fromArray(b.world).invert().elements, i * 16));
const skin = doc.createSkin('body').setInverseBindMatrices(accessor('MAT4', inverse)); nodes.forEach(n => skin.addJoint(n));

const meta = await sharp(join(src, 'atlas.png')).metadata();
doc.createExtension(EXTTextureWebP).setRequired(true);
const atlas=sharp(join(src,'atlas.png'));
const seam=!gym && !full ? await lining(atlas,parts) : undefined;
const texture = doc.createTexture('atlas').setMimeType('image/webp').setImage(await atlas.webp({ quality: 88, alphaQuality: 90, effort: 5 }).toBuffer());
const material = doc.createMaterial('coach').setBaseColorTexture(texture).setMetallicFactor(0).setRoughnessFactor(1).setDoubleSided(true).setAlphaMode(meta.hasAlpha ? 'MASK' : 'OPAQUE');

if (full) for (const p of parts) if (p.face) p.targets = [];
// The driver's contact, hem and drape weights are adjacent, even after merging materials.
const present = new Set(parts.flatMap(p => p.targets.map(t => t[0])));
const names = spec.keep.filter(name=>present.has(name));
for (const moving of full ? [true] : [false, true]) {
  const V = { pos: [], nor: [], uv: [], col: [], si: [], sw: [], skin: [] }, D = names.map(() => []), I = []; let count = 0;
  parts.forEach((p, k) => {
    // The lining is baked onto the tights, or entirely behind opaque
    // training shorts. A second independently weighted shell pokes through.
    if (!full && liner.test(p.name) && (id === 'gemhwang-gym' || (seam && (id === 'gemhwang' || id === 'claude')))) return;
    if (!full && id.startsWith('grok') && /^(Choker|HairAccessory)\/Enamel$/.test(p.name)) return;
    const slot = new Map(), shift = i => p.targets.some(([, d]) => Math.hypot(d[i * 3], d[i * 3 + 1], d[i * 3 + 2]) > 2e-5);
    p.shift ??= Uint8Array.from({ length: p.pos.length / 3 }, (_, i) => +shift(i));
    for (let t = 0; t < best[k].length; t += 3) {
      const tri = best[k].subarray(t, t + 3); if (!full && tri.some(i => p.shift[i]) !== moving) continue;
      // Two raised enamel pieces on the apron are separate from the fabric in the pinned release.
      if (!full && id==='deepseek' && p.name==='Dress/Dress' && tri.every(i=>{
        const x=p.pos[i*3],y=p.pos[i*3+1],z=p.pos[i*3+2];
        return x>.025&&x<.13&&y>.737&&y<.826&&z>.24;
      })) continue;
      const panel=seam&&tri.every(i=>seam(p,i));
      for (const i of tri) {
        const key=panel?~i:i;
        if (full || !slot.has(key)) {
          const cloth=panel?seam(p,i):undefined;
          slot.set(key, count++); V.pos.push(...p.pos.subarray(i * 3, i * 3 + 3)); V.nor.push(...p.nor.subarray(i * 3, i * 3 + 3));
          V.uv.push(...(cloth?.uv??p.uv.subarray(i*2,i*2+2))); V.col.push(...(cloth?.color??p.col.subarray(i*3,i*3+3)));
          V.si.push(...p.si.subarray(i * 4, i * 4 + 4)); V.skin.push(p.skin ?? 0);
          const w = Array.from(p.sw.subarray(i * 4, i * 4 + 4), v => Math.round(v * 255)); w[w.indexOf(Math.max(...w))] += 255 - w.reduce((a, b) => a + b); V.sw.push(...w);
          if (moving) names.forEach((n, j) => { const d = p.targets.find(x => x[0] === n)?.[1]; D[j].push(...(d ? d.subarray(i * 3, i * 3 + 3) : [0, 0, 0])); });
        }
        I.push(slot.get(key));
      }
    }
  });
  if (!I.length) continue;
  const [remap, unique] = full ? [Uint32Array.from({ length: count }, (_, i) => i), count] : MeshoptEncoder.reorderMesh(new Uint32Array(I), true, true), index = new Uint32Array(I.map(i => remap[i]));
  const order = (list, n, Kind, scale) => { const o = new Kind(unique * n); for (let i = 0; i < count; i++) for (let k = 0; k < n; k++) o[remap[i] * n + k] = scale ? Math.round(list[i * n + k] * scale) : list[i * n + k]; return o; };
  const pad = (list, scale, Kind) => { const o = new Kind(unique * 4); for (let i = 0; i < count; i++) for (let k = 0; k < 3; k++) o[remap[i] * 4 + k] = Math.round(list[i * 3 + k] * scale); return o; };
  const prim = doc.createPrimitive().setMaterial(material).setIndices(accessor('SCALAR', count < 65536 ? new Uint16Array(index) : index))
    .setAttribute('POSITION', accessor('VEC3', order(V.pos, 3, Float32Array))).setAttribute('NORMAL', accessor('VEC3', order(V.nor, 3, Int8Array, 127), true))
    .setAttribute('TEXCOORD_0', accessor('VEC2', order(V.uv, 2, Uint16Array, 65535), true)).setAttribute('COLOR_0', accessor('VEC3', order(V.col, 3, Uint16Array, 65535), true))
    .setAttribute('JOINTS_0', accessor('VEC4', order(V.si, 4, bones.length > 256 ? Uint16Array : Uint8Array))).setAttribute('WEIGHTS_0', accessor('VEC4', order(V.sw, 4, Uint8Array), true));
  if (parts.some(p => p.skin)) prim.setAttribute('_SKIN', accessor('SCALAR', order(V.skin, 1, Uint8Array, 255), true));
  if (full) prim.setIndices(null);
  const mesh = doc.createMesh(moving ? 'moving' : 'still').addPrimitive(prim);
  if (moving && names.length) { names.forEach((n, j) => prim.addTarget(doc.createPrimitiveTarget(n).setAttribute('POSITION', accessor('VEC3', order(D[j], 3, Int16Array, 32767), true)))); mesh.setExtras({ targetNames: names }).setWeights(names.map(() => 0)); }
  root.addChild(doc.createNode(moving ? 'moving' : 'still').setMesh(mesh).setSkin(skin)); console.log('  ', moving ? 'moving' : 'still', 'triangles', index.length / 3, 'vertices', unique);
}
if (!full) doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
await mkdir(output, { recursive: true });
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder }), out = join(output, id + '.glb');
await io.write(out, doc); console.log('  ', out, (await stat(out)).size);
