import { Vector3 } from 'three';

// Refine only the existing skinned surface. A normal map cannot round a
// silhouette. Work in bind space at export, never tessellate in WebXR.
const parts = { claude: 'stockings/stockings PBR', gemhwang: 'stockings/stockings PBR', 'gemhwang-gym': 'Body/Body' };
export const legSurface = (id, p) => parts[id] === p.name;

// On the other outfits the knee may be split across multiple materials,
// or share a draw with the upper body. Do not change visibility culling
// for the entire draw, or put the hands through the leg subdivision pass.
// Values give the material path and the number of subdivision passes.
const knees = {
  chatjip: ['Outfit/Chatjip cutout', 1],
  'chatjip-gym': ['JipiSkin/JipiSkin', 2],
  grok: ['Stockings/Stocking', 0],
  'grok-gym': ['Body/Skin', 0],
  'claude-gym': ['WorkoutLeggings/WorkoutLeggings', 1],
  deepseek: ['Tights/Tide | Stockings', 1],
  'deepseek-gym': ['WorkoutSocks/Tide | Ribbed ivory knee socks', 0],
};

function storeSkin(si, sw, i, weights) {
  const top = [...weights].sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, 4);
  const sum = top.reduce((s, [, w]) => s + w, 0);
  if (!(sum > 0)) throw Error('Missing skin weights in leg surface');
  sw.fill(0, 4 * i, 4 * i + 4);
  top.forEach(([id, w], k) => { si[4 * i + k] = id; sw[4 * i + k] = w / sum; });
}

function refine(p, influence) {
  // Weld for geometry and skinning, but keep separate UV and colour charts.
  const n = p.pos.length / 3, root = new Uint32Array(n), ids = new Map();
  const links = new Map(), edges = new Map(), split = new Map();
  for (const i of p.index) {
    const key = p.pos.subarray(i * 3, i * 3 + 3).join();
    if (!ids.has(key)) ids.set(key, i);
    root[i] = ids.get(key);
  }
  const key = (a, b) => Math.min(a, b) * n + Math.max(a, b);
  const triangles = [], next = [];
  function edge(i, j, k) {
    const a = root[i], b = root[j], e = key(a, b);
    if (!links.has(a)) links.set(a, new Set());
    if (!links.has(b)) links.set(b, new Set());
    links.get(a).add(b); links.get(b).add(a);
    if (!edges.has(e)) edges.set(e, []);
    edges.get(e).push(root[k]);
    const uv = key(i, j);
    if (!split.has(uv)) { split.set(uv, n + next.length); next.push([i, j]); }
    return split.get(uv);
  }
  for (let i = 0; i < p.index.length; i += 3) {
    const a = p.index[i], b = p.index[i + 1], c = p.index[i + 2];
    if (!influence[a] && !influence[b] && !influence[c]) {
      triangles.push(a, b, c);
      continue;
    }
    const ab = edge(a, b, c), bc = edge(b, c, a), ca = edge(c, a, b);
    triangles.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
  }
  const count = n + next.length;
  const grow = (array, size) => { const data = new array.constructor(count * size); data.set(array); return data; };
  const pos = grow(p.pos, 3), nor = grow(p.nor, 3), si = grow(p.si, 4), sw = grow(p.sw, 4);
  const uv = grow(p.uv, 2), col = grow(p.col, 3);
  const targets = p.targets.map(([name, d]) => [name, grow(d, 3)]);
  const active = grow(influence, 1);
  function sample(i, weights) {
    const joint = new Map();
    pos.fill(0, 3 * i, 3 * i + 3); nor.fill(0, 3 * i, 3 * i + 3);
    for (const [j, w] of weights) {
      for (let k = 0; k < 3; k++) {
        pos[3 * i + k] += w * p.pos[3 * j + k];
        nor[3 * i + k] += w * p.nor[3 * j + k];
      }
      for (let k = j * 4; k < j * 4 + 4; k++) {
        const id = p.si[k];
        if (p.sw[k]) joint.set(id, (joint.get(id) ?? 0) + w * p.sw[k]);
      }
    }
    const length = Math.hypot(...nor.subarray(i * 3, i * 3 + 3)) || 1;
    for (let k = 0; k < 3; k++) nor[i * 3 + k] /= length;
    storeSkin(si, sw, i, joint);
  }
  // Loop subdivision. Pin open boundaries at the socks and under the waistband.
  for (let i = 0; i < n; i++) {
    const a = root[i], ring = links.get(a);
    if (!influence[i] || !ring || [...ring].some(b => edges.get(key(a, b)).length !== 2)) continue;
    const beta = ring.size === 3 ? 3 / 16 : 3 / (8 * ring.size);
    sample(i, [[a, 1 - beta * ring.size], ...Array.from(ring, b => [b, beta])]);
  }
  next.forEach(([u, v], k) => {
    const i = n + k, a = root[u], b = root[v], other = edges.get(key(a, b));
    active[i] = influence[u] || influence[v];
    sample(i, other.length === 2 ? [[a, .375], [b, .375], [other[0], .125], [other[1], .125]] : [[a, .5], [b, .5]]);
    for (const [array, size] of [[uv, 2], [col, 3], ...targets.map(([, d]) => [d, 3])]) {
      for (let j = 0; j < size; j++) array[i * size + j] = .5 * (array[u * size + j] + array[v * size + j]);
    }
  });
  Object.assign(p, { index: Uint32Array.from(triangles), pos, nor, si, sw, uv, col, targets });
  return active;
}

function ease(from, to, x) {
  const t = Math.max(0, Math.min(1, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

// A single hinge with linear weights loses volume along its outside.
// Use the half-angle helpers already animated by the sheet's motion driver.
export function fitLegWeights(p, bones, kneeOnly = false) {
  const ids = new Map(bones.map((b, i) => [b.name, i]));
  const hip = ids.get('J_Bip_C_Hips');
  for (const side of ['R', 'L']) {
    const thigh = ids.get('J_Bip_' + side + '_UpperLeg'), shin = ids.get('J_Bip_' + side + '_LowerLeg');
    const seat = ids.get('J_Adj_' + side + '_UpperLegFan50'), cap = ids.get('J_Adj_' + side + '_LowerLegFan50');
    if ([thigh, shin, hip, cap].some(i => i == null) || (!kneeOnly && seat == null))
      throw Error('Missing leg or fan joint for ' + p.name);
    const H = bones[thigh].world, K = bones[shin].world, scale = H[13] - K[13];
    for (let i = 0; i < p.pos.length / 3; i++) {
      const x = p.pos[3 * i], y = p.pos[3 * i + 1], z = p.pos[3 * i + 2];
      if ((x < 0) !== (H[12] < 0) || Math.abs(x) > .21) continue;
      const d = (K[13] - y) / scale;
      if (d < (kneeOnly ? -.44 : -1.08) || d > .68) continue;
      let a, b, mid, t, fullness, mix;
      if (d > -.5) {
        a = thigh; b = shin; mid = cap;
        const front = ease(-.14, .085, (z - K[14]) / scale);
        const span = .225 - .025 * front;
        t = ease(-span, span, d);
        // Keep the patella on the half-angle joint longer than the shin.
        // The back folds sooner so thigh and calf meet in a deep lunge.
        const patella = ease(.015, .11, (z - K[14]) / scale) * (1 - ease(.015, .133, Math.abs(d + .016)));
        fullness = 1 + .69 * patella;
        mix = .78 * (1 - ease(.37, .68, d));
        // Return to the original weights before the thigh band, holster
        // or shorts seam. Wave has knee fans but no hip fan at all.
        if (kneeOnly) {
          mix *= ease(-.44, -.24, d);
          // Retain the sculpted calf on the trailing (nearly straight)
          // leg of a lunge. The hinge must fall off before its widest ring.
          if (p.name === 'JipiSkin/JipiSkin' || p.name === 'Body/Skin')
            mix *= 1 - ease(.17, .42, d);
        }
      } else {
        a = hip; b = thigh; mid = seat;
        const back = ease(.15, -.12, (z - H[14]) / scale);
        const down = 1 + d;
        t = ease(-.14, .40 - .15 * back, down);
        fullness = .85 * back;
        mix = ease(-.08, .24, down) * (.36 + .30 * back + (.42 - .30 * back) * ease(.32, .5, down));
        if (/^(Body|WorkoutShorts)\//.test(p.name)) mix = ease(.035, .226, down);
        if (p.name.startsWith('WorkoutShorts/')) {
          // Keep the hem over the open end of the leg even when flexed.
          const hem = ease(.13, .26, down);
          p.pos[3 * i] += (x - H[12]) * .043 * hem;
          p.pos[3 * i + 1] -= .049 * hem;
          p.pos[3 * i + 2] += (z - H[14]) * .043 * hem;
        }
      }
      // Reuse vertex colours for the occlusion under the hem, on the
      // inside of the raised thigh and behind the knee. No extra sampler.
      if (!p.name.startsWith('WorkoutShorts/')) {
        const back = ease(.08, -.15, (z - K[14]) / scale);
        const inner = ease(.28, .04, Math.abs(x) / scale);
        const fold = back * (1 - ease(.01, .24, Math.abs(d)));
        const lap = kneeOnly ? 0 : ease(.24, .94, -d) * (1 - ease(.97, 1.08, -d));
        const occlusion = .25 * fold + lap * (.13 + .22 * inner + .15 * back);
        for (let k = 0; k < 3; k++) p.col[3 * i + k] *= 1 - occlusion;
      }
      const fan = 2 * Math.min(t, 1 - t, t * (1 - t) * fullness);
      const blend = new Map([[a, mix * (1 - t - fan / 2)], [mid, mix * fan], [b, mix * (t - fan / 2)]]);
      for (let j = 4 * i; j < 4 * i + 4; j++) {
        const bone = p.si[j];
        blend.set(bone, (blend.get(bone) ?? 0) + (1 - mix) * p.sw[j]);
      }
      storeSkin(p.si, p.sw, i, blend);
    }
  }
}

// Share area-weighted normals across atlas seams. Keep a fraction of the
// artist's normal to preserve the soft transition into the untouched fabric.
function smoothNormals(p, knee) {
  const groups = new Map(), smooth = [];
  for (const i of p.index) {
    if (smooth[i] || Math.abs(p.pos[3 * i + 1] - knee) > .42 || Math.abs(p.pos[3 * i]) > .2) continue;
    const key = p.pos.subarray(3 * i, 3 * i + 3).join();
    if (!groups.has(key)) groups.set(key, new Vector3());
    smooth[i] = groups.get(key);
  }
  const a = new Vector3(), b = new Vector3(), c = new Vector3();
  for (let i = 0; i < p.index.length; i += 3) {
    const v = p.index.subarray(i, i + 3);
    a.fromArray(p.pos, v[0] * 3);
    b.fromArray(p.pos, v[1] * 3).sub(a);
    c.fromArray(p.pos, v[2] * 3).sub(a);
    b.cross(c);
    for (const j of v) smooth[j]?.add(b);
  }
  smooth.forEach((direction, i) => {
    a.fromArray(p.nor, 3 * i);
    if (a.dot(direction) > 0) a.lerp(direction.normalize(), .68).normalize().toArray(p.nor, 3 * i);
  });
}

// Additional error coordinates for the reducer only. Two bend tests stop a
// long, nearly flat triangle in the bind pose becoming a corner in a squat.
export function bendCoordinates(p, bones) {
  const knee = bones.find(b => b.name === 'J_Bip_R_LowerLeg').world[13];
  // Preserve samples by distance to the joint, not by the tessellation
  // density of the original UV islands.
  const grid = new Set();
  const tests = bones.map(b => {
    const leg = /_(Upper|Lower)Leg(?:Fan(50|75))?$/.exec(b.name);
    if (!leg) return;
    const angle = (leg[1] === 'Upper' ? -1.8 : 2.1) * Number(leg[2] ?? 100) / 100;
    return { offset: leg[1] === 'Upper' ? 0 : 2, y: b.world[13], z: b.world[14], c: Math.cos(angle) - 1, s: Math.sin(angle) };
  });
  for (let i = 0; i < p.pos.length / 3; i++) {
    const x = p.pos[i * 3], y = p.pos[i * 3 + 1], z = p.pos[i * 3 + 2];
    if (Math.abs(y - knee) < .24 && Math.abs(x) < .20) {
      const band = Math.abs(y - knee) < .073 ? 0 : Math.abs(y - knee) < .16 ? 1 : 2;
      const cell = [.0115, .019, .028][band];
      const key = band + ':' + [x, y - knee, z].map(v => Math.round(v / cell)).join();
      if (!grid.has(key)) {
        p.priority[i] = 1;
        grid.add(key);
      }
    }
    for (let j = i * 4; j < i * 4 + 4; j++) {
      const t = tests[p.si[j]];
      if (!t || !p.sw[j]) continue;
      const y = p.pos[3 * i + 1] - t.y, z = p.pos[3 * i + 2] - t.z;
      const k = i * p.weights.length + 8 + t.offset;
      p.attributes[k] += (t.c * y - t.s * z) * p.sw[j];
      p.attributes[k + 1] += (t.s * y + t.c * z) * p.sw[j];
    }
  }
}

function subdivideLegs(p, bones, passes, filter = /_(?:UpperLeg|LowerLeg)/) {
  const group = bones.map(b => filter.test(b.name));
  let active = Uint8Array.from({ length: p.pos.length / 3 }, (_, i) => +group[p.si[4 * i]]);
  // Keep connected components intact, particularly where hands rest next to the hips.
  for (let changed = true; changed;) {
    changed = false;
    for (let i = 0; i < p.index.length; i += 3) {
      const a = p.index[i], b = p.index[i + 1], c = p.index[i + 2];
      if ((active[a] || active[b] || active[c]) && !(active[a] && active[b] && active[c])) {
        active[a] = active[b] = active[c] = 1; changed = true;
      }
    }
  }
  for (let pass = 0; pass < passes; pass++) {
    if (pass === 2 && p.index.length >= 15000 * 3) break;
    active = refine(p, active);
  }
}

export function prepareLegSurface(id, p, bones) {
  if (!legSurface(id, p)) {
    // The two surfaces at the top of the cutout stockings are ~1.2 mm
    // apart. Keep the backing behind the translucent edge in a deep bend.
    if (id === 'chatjip' && p.name === 'Outfit/Chatjip skin') {
      subdivideLegs(p, bones, 1);
      for (let i = 0; i < p.pos.length; i += 3) {
        if (Math.abs(p.pos[i]) > .20) continue;
        const tuck = .004 * ease(.835, .785, p.pos[i + 1]);
        for (let j = 0; j < 3; j++) p.pos[i + j] -= tuck * p.nor[i + j];
      }
      return;
    }
    if ((id === 'chatjip-gym' && p.name === 'DolphinShorts/DolphinShorts') ||
        (id === 'grok-gym' && p.name === 'WorkoutShorts/WorkoutShorts')) {
      p.leg = true;
      return;
    }
    // Match the motion of the trim to the sock without subdividing the
    // lace or changing the normals on the glass clasps.
    if (id === 'deepseek-gym' && p.name.startsWith('WorkoutSocks/Tide | ') && p.name !== knees[id][0]) {
      fitLegWeights(p, bones, true);
      return;
    }
    const profile = knees[id];
    if (!profile || p.name !== profile[0]) return;
    if (profile[1]) subdivideLegs(p, bones, profile[1]);
    fitLegWeights(p, bones, id !== 'claude-gym');
    smoothNormals(p, bones.find(b => b.name === 'J_Bip_R_LowerLeg').world[13]);
    p.leg = true;
    return;
  }
  subdivideLegs(p, bones, 3, /_(?:UpperLeg|LowerLeg|Foot|Hips|Spine|Chest)/);
  fitLegWeights(p, bones);
  smoothNormals(p, bones.find(b => b.name === 'J_Bip_R_LowerLeg').world[13]);
  if (p.name === 'Body/Body') {
    // The sports model ends in an open ring under the shorts. Cull only
    // the covered strip, with overlap above the new hem at 0.795 m.
    const keep = [];
    for (let i = 0; i < p.index.length; i += 3) {
      const tri = p.index.subarray(i, i + 3);
      if (!tri.every(j => Math.abs(p.pos[3 * j]) < .20 && p.pos[3 * j + 1] > .813 && p.pos[3 * j + 1] < .88)) keep.push(...tri);
    }
    p.index = Uint32Array.from(keep);
  }
  p.leg = true;
}
