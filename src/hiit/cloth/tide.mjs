// Bone-space subset of the Wave motion driver, ai-character-sheets
// c4a60b1cb0324c408fb25f815bc00ca499ae88e9, Unlicense.
// The mobile export batches the primitives by morph support. The sheet's
// per-mesh CPU skinning and second arm IK are deliberately omitted. The
// workout's own IK keeps the wrists aligned with the contact plates.
var TAU = 2 * Math.PI;
var clamp3 = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
var amplitude = {
  hair: [0.095, 0.135, 0.164, 0.195],
  side: [0.046, 0.078, 0.117],
  tail: [0.028, 0.044, 0.061, 0.075, 0.085, 0.094, 0.103, 0.119, 0.142],
  fluke: [0.24],
  skirt: [0.142, 0.163, 0.136],
  over: [0.059, 0.085],
  petti: [0.07],
  fin: [0.2, 0.25],
  ahoge: [0.24, 0.27, 0.31],
  bow: [0.13],
  frill: [0.105],
  ribbon: [0.145]
};
export function createTide(T, root, id, options, makeBase, physics) {
  const base = makeBase?.(T, root, id, { ...options, __tide2: true });
  if (options.bake && base) return base;
  const settings = base?.settings ?? { hair: 1, cloth: 1, bust: 1, ...options };
  settings.tail ??= 1;
  const V = (...a) => new T.Vector3(...a), Q = () => new T.Quaternion(), M = () => new T.Matrix4();
  const nodes = /* @__PURE__ */ new Map(), by = (n) => nodes.get(n);
  root.updateWorldMatrix(true, true);
  root.traverse((o) => {
    if (!o.name) return;
    nodes.set(o.name, o);
    const match=/^J_Bip_([CLR])_(.+)$/.exec(o.name);
    if(match){
      const [,side,part]=match;
      nodes.set(side==='C'?part[0].toLowerCase()+part.slice(1):(side==='L'?'left':'right')+part,o);
    }
  });
  const inv = M().copy(root.matrixWorld).invert(), mat = M();
  const local = (b, out) => out.setFromMatrixPosition(b.matrixWorld).applyMatrix4(inv);
  const orient = (b, out) => out.setFromRotationMatrix(mat.multiplyMatrices(inv, b.matrixWorld)).normalize();
  const hips = by("hips"), head = by("head");
  const drape9 = hips?.userData?.TideDrape === 9;
  if (!hips || !head) throw new Error("Tide2 requires the Deepseek humanoid rig");
  // The packed rig keeps these mesh flags on the hips.
  const upper = by("upperChest");
  const waves = hips.userData.TideWave === 1 && !!upper;
  const workout = hips.userData.TideSport === 1 || !!by("WorkoutTop");
  const down = V(0, -1, 0), fall = V();
  const axisRef = waves ? down.clone().applyQuaternion(orient(upper, Q()).invert()) : null;
  const r0 = V(), lastPos = V(), q0 = Q(), lastRot = Q(), iq = Q(), scale = V();
  const x = V(), y = V(), z = V(), pa = Q(), rot = Q();
  const hipInv = M(), hipQ = Q();
  const body = [], legs = [], arms = [], trunk = [], points = /* @__PURE__ */ new Map();
  function landmark(n) {
    if (!points.has(n)) points.set(n, { b: by(n), p: V() });
    return points.get(n).p;
  }
  function add(list, a, b, r, s) {
    if (!by(a) || !by(b)) return;
    const c = { a: landmark(a), b: landmark(b), d: V(), r, s: s - r, inv: 0 };
    list.push(c);
    body.push(c);
  }
  for (const k of ["left", "right"]) {
    add(legs, k + "UpperLeg", k + "LowerLeg", 0.089, 0.059);
    add(legs, k + "LowerLeg", k + "Foot", 0.056, 0.04);
    add(arms, k + "UpperArm", k + "LowerArm", 0.06, 0.046);
    add(arms, k + "LowerArm", k + "Hand", 0.043, 0.051);
    add(arms, k + "Hand", k + "MiddleIntermediate", 0.041, 0.025);
    add(trunk, "neck", k + "UpperArm", 0.068, 0.065);
  }
  add(trunk, "hips", "spine", 0.121, 0.113);
  add(trunk, "spine", "chest", 0.106, 0.116);
  add(trunk, "chest", "upperChest", 0.118, 0.11);
  add(trunk, "upperChest", "neck", 0.099, 0.06);
  function syncBody() {
    for (const p of points.values()) local(p.b, p.p);
    for (const c of body) {
      c.d.subVectors(c.b, c.a);
      c.inv = 1 / Math.max(1e-9, c.d.lengthSq());
    }
    hipInv.copy(hips.matrixWorld).invert().multiply(root.matrixWorld);
    orient(hips, hipQ);
  }
  syncBody();
  const garment = [...legs, ...arms], hairColliders = [...arms, ...trunk, ...legs];
  const rows = [], lookup = /* @__PURE__ */ new Map(), sections = [], hair = [], tail = [], other = [], layers = [];
  const ring = Array.from({ length: 3 }, () => []);
  function probe(anchor, rest) {
    const p = rest.clone().applyMatrix4(root.matrixWorld).applyMatrix4(mat.copy(anchor.matrixWorld).invert());
    return { anchor, p, rest, old: V(), v: V(), acc: V(), now: V(), air: V() };
  }
  for (const [name, spec] of Object.entries(physics)) {
    const b = by(name);
    if (!b) continue;
    const [hz, damping, air, kind, depth, link, dx, dy, dz] = spec;
    const cloth = kind === "skirt", locks2 = kind === "hair" || kind === "side", fin = kind === "tail" || kind === "fluke";
    if (workout && !locks2 && !fin && !["fin", "ahoge", "ribbon"].includes(kind)) continue;
    const index = cloth ? Number(name.slice(5, 7)) : 0, angle = index * TAU / 16;
    const category = locks2 || kind === "ahoge" || kind === "fin" || kind === "ribbon" ? "hair" : fin ? "tail" : "cloth";
    const off = V(dx, dy, dz);
    const start = local(b, V());
    const q = orient(b, Q()), rest = off.clone().applyQuaternion(q).add(start);
    const length = off.length(), anchor = category === "hair" ? head : hips;
    const phase = (locks2 ? rest.x * 2 : cloth ? angle : rest.z) + 0.39 * depth;
    const freq = cloth ? [3.25, 2.76, 2.3][depth] : locks2 ? hz * 1.22 : fin ? hz * 1.02 : hz;
    const row = {
      b,
      name,
      kind,
      depth,
      category,
      index,
      link,
      off,
      length,
      q: Q(),
      start: V(),
      axis: V(),
      tip: V(),
      shift: V(),
      speed: V(),
      load: V(),
      spin: Q(),
      normal: V(),
      target: V(),
      correction: V(),
      rest,
      probe: probe(anchor, rest),
      phase,
      air,
      gain: cloth ? [0.82, 0.6, 0.3][depth] : locks2 ? 0.43 : fin ? 0.42 : 0.24,
      frequency: TAU * freq,
      damp: Math.max(locks2 ? 0.53 : fin ? 0.52 : 0.46, damping),
      limit: amplitude[kind]?.[depth] ?? 0.1,
      radius: kind === "side" ? 0.014 : locks2 ? 0.027 : kind === "fluke" ? 0.053 : fin ? 0.061 : 0.014,
      contacts: [],
      neighbours: [],
      power: 0
    };
    if (drape9 && kind === "hair") {
      const lane = Number(name.slice(4, 6)), side = rest.x < 0 ? -1 : 1;
      const spread = Math.sin(lane * 2.19 + 0.63 * side);
      row.frequency *= ([1.09, 0.94, 0.86, 0.83][depth] || 1) * (1 + 0.058 * spread);
      row.phase += 0.67 * lane + 0.54 * side;
      row.gain = [0.24, 0.44, 0.52, 0.59][depth] || 0.46;
      row.damp = Math.max(0.56, damping * (depth === 0 ? 1.1 : 0.97));
      row.limit *= [0.55, 0.84, 1, 1.05][depth] || 1;
      if (waves) {
        row.weighted = depth > 0;
        row.frequency *= [1, 0.88, 0.79, 0.77][depth];
        row.damp = Math.max(row.damp, [0.73, 0.68, 0.65, 0.63][depth]);
        row.air *= [1, 0.86, 0.75, 0.68][depth];
        row.gain *= [1, 0.94, 0.87, 0.84][depth];
        row.limit *= [1, 0.93, 0.9, 0.86][depth];
      }
    }
    rows.push(row);
    lookup.set(name, row);
    if (cloth) {
      ring[depth][index] = row;
      sections.push(row);
    } else if (locks2) hair.push(row);
    else if (fin) tail.push(row);
    else if (link) layers.push(row);
    else other.push(row);
    const colliders = cloth && depth === 0 ? garment : locks2 ? hairColliders : fin ? legs : null;
    if (colliders) {
      for (const t of cloth ? [0.57, 0.82, 1, 1.17, 1.31] : [0.55, 1]) {
        const pos = V().lerpVectors(start, rest, t);
        const sample = { t, limits: [], p: V() };
        for (const c of colliders) {
          const along = clamp3(x.subVectors(pos, c.a).dot(c.d) * c.inv, 0, 1);
          const dist = x.addScaledVector(c.d, -along).length();
          sample.limits.push({ c, cap: Math.max(0, dist - 2e-4), arm: arms.includes(c) });
        }
        row.contacts.push(sample);
      }
    }
  }
  const order = (a, b) => a.depth - b.depth;
  sections.sort(order);
  hair.sort(order);
  tail.sort((a, b) => (a.kind === "fluke" ? 10 : a.depth) - (b.kind === "fluke" ? 10 : b.depth));
  for (const row of rows) row.link = lookup.get(row.link);
  for (const level of ring) for (let i = 0; i < 16; i++) if (level[i]) level[i].neighbours.push(level[(i + 15) % 16], level[(i + 1) % 16]);
  for (const r of hair) {
    const near = hair.filter((s) => s !== r && s.kind === r.kind && s.depth === r.depth && r.rest.x * s.rest.x > 0 && s.rest.distanceToSquared(r.rest) < 0.045);
    near.sort((a, b) => a.rest.distanceToSquared(r.rest) - b.rest.distanceToSquared(r.rest));
    r.neighbours = near.slice(0, 3);
  }
  const stats = { samples: 0, skirt: 0, hair: 0, tail: 0, arm: 0, maxContact: 0 };

  const hands = [{palm:arms[2]}, {palm:arms[5]}];
  const gain = options.external ? 1 : .32;
  let held = false, fresh = true, elapsed = 0;
  function restore(){
    if (held) for (const r of rows) r.b.quaternion.copy(r.q);
    held=false;
    base.restore();
  }
  function reset() {
    restore();
    base?.reset();
    fresh = true;
    elapsed = 0;
  }
  function drive(r, dt, h, steps, snap, air) {
    const p = r.probe;
    p.now.copy(p.p).applyMatrix4(p.anchor.matrixWorld);
    if (gain < 1) p.now.lerp(x.copy(p.rest).applyMatrix4(root.matrixWorld), 1 - gain);
    if (snap) {
      p.v.setScalar(0);
      p.acc.setScalar(0);
      r.shift.setScalar(0);
      r.speed.setScalar(0);
    } else {
      x.subVectors(p.now, p.old).multiplyScalar(1 / (dt * scale.x)).clampLength(0, 14);
      p.acc.lerp(y.subVectors(x, p.v).divideScalar(dt), 1 - Math.exp(-dt * 34)).clampLength(0, 142);
      p.v.copy(x);
    }
    p.old.copy(p.now);
    const force = r.load.copy(p.acc).negate().applyQuaternion(iq);
    p.air.copy(air).addScaledVector(p.v, -0.72).applyQuaternion(iq);
    const wind = p.air.length();
    force.addScaledVector(p.air, r.air);
    if (wind > 2e-3) {
      const pulse = Math.sin(5.3 * elapsed + r.phase);
      force.x += wind * 0.41 * pulse;
      force.z += wind * 0.29 * Math.sin(8.24 * elapsed - r.phase);
    }
    if (r.kind === "skirt") {
      x.set(Math.sin(r.index * TAU / 16), 0, Math.cos(r.index * TAU / 16)).applyQuaternion(hipQ);
      const lift = wind * (0.68 + 0.31 * Math.sin(5.1 * elapsed - r.phase));
      force.addScaledVector(x, lift + 0.76 * p.air.dot(x));
      force.y += lift * 0.4;
    }
    if (drape9 && r.kind === "hair" && r.depth > 0) {
      const swirl = Math.min(5, wind) * (0.39 + 0.26 * r.depth) * (r.weighted ? 0.44 : 1);
      force.x += swirl * Math.sin(4.11 * elapsed + r.phase * 0.72);
      force.z += swirl * 0.64 * Math.sin(4.95 * elapsed - r.phase);
    }
    if (r.kind === "tail") force.y += 0.18 * wind;
    if (r.weighted) force.addScaledVector(fall, 2.5 + r.depth * 0.78);
    force.multiplyScalar(r.gain);
    const k = r.frequency * r.frequency, drag = 1 + h * (2 * r.damp * r.frequency + r.air * 0.31);
    for (let i = 0; i < steps; i++) {
      r.speed.addScaledVector(force, h).addScaledVector(r.shift, -k * h).divideScalar(drag);
      r.shift.addScaledVector(r.speed, h);
    }
    r.shift.clampLength(0, r.length * r.limit * 1.7);
    r.q.copy(r.b.quaternion);
    r.spin.identity();
  }
  function couple(group, dt, strength) {
    const blend = 1 - Math.exp(-dt * strength);
    for (const r of group) {
      if (!r.neighbours.length) continue;
      r.load.setScalar(0);
      r.correction.setScalar(0);
      let n = 0;
      for (const other2 of r.neighbours) if (other2) {
        r.load.add(other2.shift);
        r.correction.add(other2.speed);
        n++;
      }
      if (n) {
        r.load.divideScalar(n);
        r.correction.divideScalar(n);
      }
    }
    for (const r of group) if (r.neighbours.length) {
      const weight = r.weighted ? 1 - (1 - blend) * (1 - blend) : blend;
      r.shift.lerp(r.load, weight);
      r.speed.lerp(r.correction, weight);
    }
  }
  function contact(r, delta) {
    const cloth = r.kind === "skirt", locked = r.category === "hair";
    const tip = r.tip, d = r.axis;
    for (const sample of r.contacts) {
      const p = sample.p.copy(tip).add(delta).sub(r.start).multiplyScalar(sample.t).add(r.start);
      for (const { c, cap, arm } of sample.limits) {
        const along = clamp3(x.subVectors(p, c.a).dot(c.d) * c.inv, 0, 1);
        const h = Math.min(cap, c.r + c.s * along + r.radius);
        x.addScaledVector(c.d, -along);
        if (x.lengthSq() >= h * h) continue;
        const dist = Math.max(1e-5, x.length()), overlap = h - dist;
        x.divideScalar(dist);
        if (cloth) {
          const radial = arm ? -1 : 1;
          if (x.dot(r.normal) * radial < 0.25) x.lerp(y.copy(r.normal).multiplyScalar(radial), 0.66);
          if (!arm) x.y += 0.28;
        }
        x.addScaledVector(d, -d.dot(x));
        const room = x.length();
        if (room < 0.1) continue;
        x.divideScalar(room);
        const amount = Math.min(0.044, overlap / (sample.t * Math.max(0.58, room)));
        delta.addScaledVector(x, amount);
        p.addScaledVector(x, amount * sample.t);
        const speed = r.speed.dot(x);
        if (speed < 0) r.speed.addScaledVector(x, -speed);
        if (cloth) stats.skirt++;
        else if (locked) stats.hair++;
        else stats.tail++;
        if (arm) stats.arm++;
        stats.maxContact = Math.max(stats.maxContact, overlap);
      }
    }
    if (r.category === "tail") {
      if (r.depth >= 1 || r.kind === "fluke") {
        y.copy(tip).add(delta).applyMatrix4(hipInv);
        const rear = ring[0][8];
        if (rear && y.y < 0.06 && y.y > -0.285 && y.z < 0 && Math.abs(y.x) < 0.33) {
          const back = z.copy(rear.target).applyMatrix4(hipInv);
          const envelope = clamp3((-y.y + 0.05) / 0.215, 0, 1);
          const radius2 = 0.107 + (Math.max(0.191, -back.z) - 0.107) * envelope + 0.058;
          const distance = Math.hypot(y.x, y.z);
          if (distance < radius2 && distance > 1e-3) {
            z.set(y.x / distance, 0, y.z / distance).applyQuaternion(hipQ);
            delta.addScaledVector(z, Math.min(0.055, radius2 - distance));
            stats.tail++;
          }
        }
      }
      const floor = r.kind === "fluke" ? 0.055 : 0.066;
      if (tip.y + delta.y < floor) delta.y = floor - tip.y;
    }
  }
  function solve(r) {
    const b = r.b, power = clamp3(Number(settings[r.category] ?? 1), 0, 2);
    if (drape9 && r.kind === "hair" && r.depth === 0 && power > 0) {
      if (b.quaternion.x > 0.012) {
        b.quaternion.x = 0.012 + 0.061 * Math.tanh((b.quaternion.x - 0.012) / 0.094);
        b.quaternion.normalize();
      }
    }
    orient(b.parent, pa);
    r.start.copy(b.position).applyQuaternion(pa).add(local(b.parent, y));
    r.axis.copy(r.off).applyQuaternion(b.quaternion).applyQuaternion(pa).normalize();
    if (r.link) r.axis.applyQuaternion(r.link.spin);
    r.tip.copy(r.start).addScaledVector(r.axis, r.length);
    r.normal.copy(r.tip).applyMatrix4(hipInv);
    r.normal.y = 0;
    r.normal.normalize().applyQuaternion(hipQ);
    const delta = r.correction.copy(r.shift);
    delta.addScaledVector(r.axis, -delta.dot(r.axis));
    const len = delta.length(), cap = r.length * r.limit;
    if (len > 1e-8) delta.multiplyScalar(cap * Math.tanh(len / cap) / len);
    delta.multiplyScalar(power);
    if (r.kind === "skirt") {
      const inward = delta.dot(r.normal);
      if (inward < -0.014) delta.addScaledVector(r.normal, -0.014 - inward);
    }
    if (power > 0 && r.contacts.length) contact(r, delta);
    if (power > 0 && r.kind === "skirt" && r.depth === 0) {
      const index = Math.min(r.index, 16 - r.index);
      if (index >= 3 && index <= 5) {
        const h = hands[r.index < 8 ? 0 : 1];
        x.copy(h.palm.a).applyMatrix4(hipInv);
        const press = clamp3((0.293 - Math.abs(x.x)) / 0.09, 0, 1) * clamp3((0.124 - Math.abs(x.z)) / 0.085, 0, 1) * clamp3((0.09 - x.y) / 0.11, 0, 1);
        delta.addScaledVector(r.normal, -press * (index === 4 ? 0.037 : 0.02));
      }
      if (index === 2 || index === 3) {
        const side = r.index < 8 ? 1 : -1;
        x.copy(legs[side === 1 ? 0 : 2].b).applyMatrix4(hipInv);
        const load = clamp3((x.y + 0.125) / 0.19, 0, 1) * clamp3((side * x.x - 0.076) / 0.089, 0, 1);
        y.set(side, 0.42, 0).applyQuaternion(hipQ);
        delta.addScaledVector(y, load * (index === 2 ? 0.013 : 8e-3));
      }
    }
    delta.addScaledVector(r.axis, -delta.dot(r.axis));
    delta.clampLength(0, cap * (r.contacts.length ? 2.55 : 1.12));
    r.target.copy(r.axis).multiplyScalar(r.length).add(delta).normalize();
    if (power > 0 && (delta.lengthSq() > 1e-14 || r.link)) {
      r.spin.setFromUnitVectors(r.axis, r.target);
      if (r.link) r.spin.multiply(r.link.spin);
      rot.copy(pa).invert().multiply(r.spin).multiply(pa);
      b.quaternion.premultiply(rot).normalize();
    }
    r.target.multiplyScalar(r.length).add(r.start);
    b.updateMatrix();
    b.matrixWorld.multiplyMatrices(b.parent.matrixWorld, b.matrix);
  }
  const zero = V();
  function update(dt, air = zero) {
    if (held) throw Error("Call restore() before updating animation.");
    if (!Number.isFinite(dt) || dt < 0) dt = 0;
    if (!air) air = zero;
    if (base) base.update(dt, air);
    else root.updateWorldMatrix(true, true);
    root.matrixWorld.decompose(r0, q0, scale);
    inv.copy(root.matrixWorld).invert();
    iq.copy(q0).invert();
    const snap = fresh || dt < 1e-5 || dt > 0.125 || lastPos.distanceToSquared(r0) > 0.3025 * scale.x * scale.x || lastRot.angleTo(q0) > 1.55;
    lastPos.copy(r0);
    lastRot.copy(q0);
    fresh = false;
    if (snap) dt = 0;
    elapsed += dt;
    syncBody();
    if (waves) {
      fall.copy(down).applyQuaternion(iq).sub(x.copy(axisRef).applyQuaternion(orient(upper, pa)));
    }
    const steps = Math.max(1, Math.ceil(dt * 180 - 1e-6)), h = dt / steps;
    for (const r of rows) drive(r, dt, h, steps, snap, air);
    couple(sections, dt, 31);
    couple(hair, dt, drape9 ? 13 : 19);
    for (const r of sections) solve(r);
    for (const r of layers) solve(r);
    for (const r of hair) solve(r);
    for (const r of tail) solve(r);
    for (const r of other) solve(r);
    stats.samples++;
    held = true;
  }
  return { ...base, settings, update, restore, reset, dispose:reset };
}
