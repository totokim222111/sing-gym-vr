// From totokim222111/ai-character-sheets 3d-models/physics/motion.mjs, cast-3d-20261226.2, Unlicense.
// Physics subset. Accept the common J_Bip joint names used by the game exporter.
import {createTide} from './tide.mjs';
import {createLap} from './lap.mjs';
// viewer/sleeve.mjs
function sleeveDriver(T, root, id) {
  if (id !== "claude" || root.getObjectByName("WorkoutTop")) return null;
  const get = (k) => root.getObjectByName(k), arms = [], saved = [];
  for (const side of ["L", "R"]) {
    const upper = get("J_Bip_" + side + "_UpperArm"), lower = get("J_Bip_" + side + "_LowerArm");
    const elbow = get("Finish_Elbow_" + side), fans = [1, 2, 3].map((i) => get("Fan_Arm_" + side + "_" + i));
    if (!upper || !lower || !fans.every((b) => b && b.parent === upper.parent)) continue;
    const inverse = upper.quaternion.clone().invert();
    const outward = new T.Vector3(side === "L" ? 1 : -1, 0, 0).applyQuaternion(root.getWorldQuaternion(new T.Quaternion())).applyQuaternion(upper.parent.getWorldQuaternion(new T.Quaternion()).invert());
    const guides = fans.map((b, i) => {
      saved.push([b.position, b.position.clone()], [b.quaternion, b.quaternion.clone()]);
      return { b, fraction: [0.81, 0.96, 1][i], clearance: [0.042, 0.022, 6e-3][i], offset: b.position.clone().sub(upper.position).applyQuaternion(inverse), rotation: inverse.clone().multiply(b.quaternion) };
    });
    if (elbow) saved.push([elbow.quaternion, elbow.quaternion.clone()]);
    arms.push({ upper, lower, elbow, guides, outward, bind: upper.quaternion.clone(), rot: new T.Quaternion(), rest: lower.quaternion.clone() });
  }
  if (!arms.length) return null;
  let active = false;
  function restore() {
    if (!active) return;
    for (const [slot, copy] of saved) slot.copy(copy);
    active = false;
  }
  function apply() {
    if (!active) for (const [slot, copy] of saved) copy.copy(slot);
    active = true;
    for (const { upper, lower, elbow, guides, outward, bind, rot, rest } of arms) {
      const spread = Math.min(1, bind.angleTo(upper.quaternion) / 0.68);
      for (const { b, offset, rotation, clearance, fraction } of guides) {
        rot.copy(bind).slerp(upper.quaternion, fraction);
        b.position.copy(offset).applyQuaternion(rot).add(upper.position).addScaledVector(outward, spread * clearance);
        b.quaternion.copy(rot).multiply(rotation);
      }
      if (elbow) elbow.quaternion.copy(rest).slerp(lower.quaternion, 0.5);
    }
  }
  return { apply, restore };
}

// viewer/arm-contact.mjs
var clamp = (x) => Math.min(1, Math.max(0, x));
function armContact(T, root, chest, lookup, sides) {
  const fit = chest.userData.armFit;
  if (!fit) return null;
  const surfaces = [], points = fit.surface, rad = fit.radii, origin = fit.origin;
  root.traverse((o) => {
    const i = o.morphTargetDictionary?.ArmPress_L;
    if (i != null) surfaces.push({ o, i, old: new Float32Array(4) });
  });
  if (!surfaces.length) return null;
  const pose = [0, 1].map((i) => {
    const side = i ? "R" : "L";
    return {
      arm: lookup("UpperArm", side),
      elbow: lookup("LowerArm", side),
      hand: lookup("Hand", side),
      a: new T.Vector3(),
      b: new T.Vector3(),
      c: new T.Vector3(),
      side: 0,
      front: 0,
      s: 0,
      f: 0
    };
  });
  const base = new T.Vector3();
  const offset = (v, b, q, s) => v.setFromMatrixPosition(b.matrixWorld).sub(base).applyQuaternion(q).multiplyScalar(s);
  let checks = 0;
  function segment(k, a, b, r0, r1, sign, dy, dz) {
    const minZ = Math.min(a.z, b.z), maxZ = Math.max(a.z, b.z);
    const R = Math.max(r0, r1) + 4;
    if (maxZ + R < -10 || minZ - R > origin[2] + 127 || Math.min(a.x * sign, b.x * sign) > origin[0] + 93 + R || Math.max(a.y, b.y) < origin[1] - 80 - R || Math.min(a.y, b.y) > origin[1] + 80 + R) return;
    const x = a.x * sign, y = a.y, z = a.z, vx = (b.x - a.x) * sign, vy = b.y - a.y, vz = b.z - a.z;
    const invLength = 1 / (vx * vx + vy * vy + vz * vz + 1e-8);
    for (let i = 0; i < points.length; i++) {
      const sample = points[i], sx = sample[0], sy = sample[1] + dy, sz = sample[2] + dz;
      const t = clamp(((sx - x) * vx + (sy - y) * vy + (sz - z) * vz) * invLength);
      const dx = x + t * vx - sx, ey = y + t * vy - sy, ez = z + t * vz - sz;
      const d2 = dx * dx + ey * ey + ez * ez, r = r0 + (r1 - r0) * t + 3.3;
      if (d2 > r * r) continue;
      checks++;
      const gap = Math.sqrt(d2), overlap = r - gap;
      const ax = Math.max(0, dx), az = Math.max(0, ez);
      const dot = Math.sqrt(ax * ax + az * az);
      if (dot < 1.5) continue;
      const nx = ax / dot, nz = az / dot;
      const depth = overlap * overlap / (overlap + 1.3);
      const side = sample[3] * nx, front = sample[4] * nz;
      const denom = side * side + front * front + 9;
      k.s = Math.max(k.s, depth * side / denom);
      k.f = Math.max(k.f, depth * front / denom);
    }
  }
  function update(dt, scale, snap, gain) {
    base.setFromMatrixPosition(chest.matrixWorld);
    const inv = sides[0].probe.inv;
    const release = snap ? 0 : Math.exp(-dt * 21.5);
    checks = 0;
    for (let i = 0; i < 2; i++) {
      const k = pose[i], sign = i ? -1 : 1, factor = 1e3 / scale;
      offset(k.a, k.arm, inv, factor);
      offset(k.b, k.elbow, inv, factor);
      offset(k.c, k.hand, inv, factor);
      const dy = sides[i].low.y * 735, dz = sides[i].low.z * 740;
      k.s = 0;
      k.f = 0;
      segment(k, k.a, k.b, rad[0], rad[1], sign, dy, dz);
      segment(k, k.b, k.c, rad[1], rad[2], sign, dy, dz);
      const ns = clamp(k.s * gain), nf = clamp(k.f * gain);
      k.side = ns + Math.max(0, k.side - ns) * release;
      k.front = nf + Math.max(0, k.front - nf) * release;
      if (k.side < 1e-4) k.side = 0;
      if (k.front < 1e-4) k.front = 0;
    }
    for (let j = 0; j < surfaces.length; j++) {
      const e = surfaces[j], i = e.i, w = e.o.morphTargetInfluences;
      for (let a = 0; a < 4; a++) e.old[a] = w[i + a];
      w[i] = pose[0].side;
      w[i + 1] = pose[1].side;
      w[i + 2] = pose[0].front;
      w[i + 3] = pose[1].front;
    }
  }
  function restore() {
    for (let j = 0; j < surfaces.length; j++) {
      const e = surfaces[j], w = e.o.morphTargetInfluences;
      for (let k = 0; k < 4; k++) w[e.i + k] = e.old[k];
    }
  }
  function reset() {
    for (const k of pose) {
      k.side = k.front = k.s = k.f = 0;
    }
  }
  return { restore, reset, update, pose, count: points.length, checks: () => checks };
}

// viewer/long-dress.mjs
function longDress(T, root, hips) {
  const v = () => new T.Vector3(), q = () => new T.Quaternion(), find = (n) => root.getObjectByName(n) ?? root.getObjectByName(n.replace(/^left/, "J_Bip_L_").replace(/^right/, "J_Bip_R_"));
  const feet = ["leftFoot", "rightFoot"].map(find), knees = ["leftLowerLeg", "rightLowerLeg"].map(find);
  const rows = [];
  for (let i = 0; i < 16; i++) {
    const name = i.toString().padStart(2, "0"), j = Math.min(i, 16 - i), a = i * Math.PI / 8;
    const bones = ["skirt" + name + "_1", "skirt" + name + "_2", "skirt" + name + "_3", "apron" + name, "petti" + name].map(find);
    if (!bones[0]) continue;
    const save = bones.map((b) => b && [b.position.clone(), b.quaternion.clone()]);
    rows.push({ j, a, bones, save });
  }
  const x = v().set(1, 0, 0), temp = q(), dir = v();
  let active = false;
  const clamp4 = (a) => Math.min(1, Math.max(0, a));
  const wave = hips.userData.TideWave === 1;
  const inv = new T.Matrix4(), hip = v(), K = [v(), v()], F = [v(), v()];
  // The Wave apron sits higher and its skirt is shorter. Anchor the side
  // seams on the raised thigh and let the centre and back hang down.
  const lifts = wave ? [76, 79, 81, 70, 25, 3, 0, 0, 0] : [91, 94, 93, 71, 8, 2, 0, 0, 0];
  const folds = wave ? [15, 21, 29, 21, 8, 0, 0, 0, 0] : [19, 22, 24, 20, 8, 0, 0, 0, 0];
  const flare = wave ? [0, 0, 1, 4, 6, 4, 2, 0, 0] : [0, 0, 2, 8, 24, 31, 32, 31, 29];
  const frontWeight = [1, 1, 1, 0.74, 0.065, 0, 0, 0, 0];
  const hemAngle = [3, 4, 7, 8, 2, 0, 0, 0, 0];
  // The short skirt is bound mostly to row one. As a thigh turns up,
  // move the side seam around it instead of lifting the rear skirt.
  const clearance = [0, .005, .036, .079, .064, .018, .003, 0, 0];
  const wrap = [0, .018, .057, .060, .032, .001, 0, 0, 0];
  const flex = [0, 0];
  return {
    restore() {
      if (active) for (const { bones, save } of rows) for (let k = 0; k < bones.length; k++) {
        const b = bones[k];
        if (b) {
          b.position.copy(save[k][0]);
          b.quaternion.copy(save[k][1]);
        }
      }
      active = false;
    },
    update() {
      if (!rows.length) return;
      inv.copy(wave ? hips.matrixWorld : root.matrixWorld).invert();
      // In hip space the flexion angle stays the same on a miniature song stage.
      if (!wave) hip.setFromMatrixPosition(hips.matrixWorld).applyMatrix4(inv);
      for (let i = 0; i < 2; i++) {
        const knee = K[i].setFromMatrixPosition(knees[i].matrixWorld).applyMatrix4(inv);
        if (wave) flex[i] = Math.min(1.18, Math.max(0, (Math.atan2(knee.z, -knee.y) - .49) / 1.35));
        else F[i].setFromMatrixPosition(feet[i].matrixWorld).applyMatrix4(inv);
      }
      const t = wave ? 0 : clamp4((0.785 - hip.y + Math.min(F[0].y, F[1].y)) / 0.374);
      const bend = wave ? 0 : clamp4((Math.min(K[0].z, K[1].z) - hip.z - 0.075) / 0.117);
      const peak = Math.max(flex[0], flex[1]);
      if ((wave ? peak : t * bend) < 1e-5) return;
      const centre = wave ? .65 * peak + .35 * Math.min(flex[0], flex[1]) : t ** 0.74 * bend;
      active = true;
      for (const { j, a, bones, save } of rows) {
        const side = a > Math.PI ? 1 : 0;
        const p = wave && j !== 0 ? flex[side] : centre;
        const delta = clamp4((K[side].z - hip.z - 0.19) * 4);
        const front = frontWeight[j];
        const contact = wave ? p : clamp4((t - 0.29) / 0.71) * bend;
        const tilt = lifts[j] * p;
        const drop = folds[j] * p;
        const base = hemAngle[j] * p;
        const fan = flare[j] * contact;
        dir.set(-Math.cos(a), 0, Math.sin(a));
        const rad = Math.PI / 180;
        for (let k = 0; k < bones.length; k++) {
          const b = bones[k];
          if (!b) continue;
          save[k][0].copy(b.position);
          save[k][1].copy(b.quaternion);
          const first = k === 0, upper = k === 1 || k === 3;
          const rot = first ? -tilt : upper ? tilt - drop : drop - base;
          const spread = fan * (first ? 0.62 : upper ? 0.46 : 0.21);
          b.quaternion.premultiply(temp.setFromAxisAngle(x, rot * rad)).premultiply(temp.setFromAxisAngle(dir, spread * rad));
          if (first) {
            if (wave) {
              const compression = clamp4((p - .4) / .64), deep = clamp4((p - .79) / .31);
              b.position.x += (side ? -1 : 1) * (clearance[j] * compression + wrap[j] * deep);
              b.position.y += wrap[j] * deep * .75;
              b.position.z += wrap[j] * deep * .45;
            }
            b.position.y += 0.031 * front * p;
            b.position.z += 0.025 * front * p * (0.68 + delta * 0.48);
          }
        }
      }
    }
  };
}

// viewer/character-physics.mjs
var clamp2 = (x, a, b) => Math.max(a, Math.min(x, b));
var sat = (x) => clamp2(x, 0, 1);
var smooth = (a, b, x) => {
  const t = sat((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
var limit = (x, r) => x / Math.sqrt(1 + (x / r) ** 2);
var tau = Math.PI * 2;
var restScalar = () => ({ x: 0, v: 0 });
function spring(s, goal, force, freq, damping, dt) {
  const w = tau * freq;
  s.v += ((goal - s.x) * w * w + force) * dt;
  s.v /= 1 + 2 * w * damping * dt;
  s.x += s.v * dt;
}
function constrain(s, lo, hi) {
  if (s.x < lo) {
    s.x = lo;
    s.v = Math.max(0, s.v);
  }
  if (s.x > hi) {
    s.x = hi;
    s.v = Math.min(0, s.v);
  }
}
function createCharacterPhysics(T, root, options = {}) {
  const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z), Q = () => new T.Quaternion();
  const nodes = /* @__PURE__ */ new Map();
  root.traverse((o) => {
    if (o.name) nodes.set(o.name, o);
  });
  const find = (k) => nodes.get(k);
  function bone(k) {
    const b = find(k);
    if (!b) throw Error("Missing rig node: " + k);
    return b;
  }
  const hips = bone("J_Bip_C_Hips"), chest = bone("J_Bip_C_UpperChest"), head = bone("J_Bip_C_Head");
  const claude = !!find("Sway_Hair_B180_1"), gem = !!find("J_Sec_Hair_L_1");
  const jacketBone = find("Sway_Jacket_front_left_1");
  let jacket = false;
  if (jacketBone)
    root.traverse((o) => {
      if (!o.isSkinnedMesh || jacket) return;
      const ix = o.skeleton.bones.indexOf(jacketBone);
      if (ix < 0) return;
      const { skinIndex, skinWeight } = o.geometry.attributes;
      for (let j = 0; j < skinIndex.count && !jacket; j++)
        for (let c = 0; c < 4; c++)
          if (skinIndex.getComponent(j, c) === ix && skinWeight.getComponent(j, c) > 0) {
            jacket = true;
            break;
          }
    });
  const kind = claude ? "claude" : gem ? "gemhwang" : jacket ? "chatjip-jacket" : "chatjip-no-jacket";
  const settings = Object.assign(
    {
      jointFallback: true,
      hair: true,
      skirt: true,
      bust: true,
      jacket: true,
      air: 1,
      hairGain: 1,
      bustGain: 1,
      hemGain: 1,
      clearance: 0,
      teleport: 0.55
    },
    options
  );
  const wind = V(), temp = V(), tmp = V(), rot = Q(), inv = Q();
  const world = (b, v) => v.setFromMatrixPosition(b.matrixWorld);
  const readQ = (b, q) => q.setFromRotationMatrix(mat.extractRotation(b.matrixWorld));
  const mat = new T.Matrix4();
  root.updateWorldMatrix(true, true);
  let scale = root.getWorldScale(V()).x;
  if (!(scale > 1e-6)) throw Error("Use positive uniform scale");
  const initialRoot = root.getWorldQuaternion(Q()).invert();
  const refQ = (b) => Q().multiplyQuaternions(initialRoot, readQ(b, Q()));
  function ref(b) {
    return { b, position: V(), q: Q(), inverse: Q(), bindInv: refQ(b).invert() };
  }
  const H = ref(hips), C = ref(chest), D = ref(head);
  function sample(f) {
    world(f.b, f.position);
    readQ(f.b, f.q).multiply(f.bindInv);
    f.inverse.copy(f.q).invert();
  }
  for (const f of [H, C, D]) sample(f);
  function local(f, p, out) {
    return out.subVectors(p, f.position).multiplyScalar(1 / scale).applyQuaternion(f.inverse);
  }
  function from(f, p, out) {
    return out.copy(p).applyQuaternion(f.q).multiplyScalar(scale).add(f.position);
  }
  function rel(f, b) {
    return local(f, world(b, V()), V());
  }
  function write(a, position, q) {
    const b = a.b, par = b.parent;
    readQ(par, inv).invert();
    b.position.subVectors(position, world(par, tmp)).multiplyScalar(1 / scale).applyQuaternion(inv);
    b.quaternion.multiplyQuaternions(inv, q).normalize();
    b.updateWorldMatrix(false, false);
  }
  const owned = [], morphs = [];
  function own(name, part) {
    const b = bone(name);
    const a = {
      b,
      part,
      p: b.position.clone(),
      q: b.quaternion.clone(),
      bind: refQ(b),
      saveP: V(),
      saveQ: Q()
    };
    owned.push(a);
    return a;
  }
  function trackMorph(o, name, index) {
    const i = o.morphTargetDictionary?.[name];
    if (i !== void 0) morphs.push({ o, i, index, old: 0 });
  }
  const keys = ["Pleat_front_L", "Pleat_front_R", "Pleat_back_L", "Pleat_back_R"];
  root.traverse((o) => {
    if (!o.morphTargetDictionary || o.morphTargetDictionary.Pleat_front_L === void 0) return;
    keys.forEach((key, j) => trackMorph(o, key, j));
    if (claude) trackMorph(o, "waistOut", -2);
    for (const name of ["FabricDrape_Native", "FabricDrape_UAL"]) trackMorph(o, name, -1);
  });
  let applied = false, fresh = true, oldScale = scale, frame = 0;
  const lastPos = V(), lastQ = Q(), oldSwitches = {};
  function restore() {
    if (!applied) return;
    for (const a of owned) {
      a.b.position.copy(a.saveP);
      a.b.quaternion.copy(a.saveQ);
    }
    for (const a of morphs) a.o.morphTargetInfluences[a.i] = a.old;
    applied = false;
  }
  function reset() {
    restore();
    fresh = true;
    frame = 0;
  }
  function save() {
    for (const a of owned) {
      a.saveP.copy(a.b.position);
      a.saveQ.copy(a.b.quaternion);
      if (settings[a.part]) {
        a.b.position.copy(a.p);
        a.b.quaternion.copy(a.q);
      }
    }
    for (const a of morphs) a.old = a.o.morphTargetInfluences[a.i];
    applied = true;
  }
  const helpers = [];
  for (const side of ["L", "R"]) {
    for (const part of ["UpperLeg", "LowerLeg", "LowerArm"]) {
      const src = bone("J_Bip_" + side + "_" + part);
      for (const fraction of part === "LowerArm" ? [0.5] : [0.5, 0.75]) {
        const name = part === "LowerArm" ? "Finish_Elbow_" + side : "J_Adj_" + side + "_" + part + "Fan" + fraction * 100;
        if (find(name)) helpers.push({ a: own(name, "helper"), src, fraction });
      }
    }
    const upper2 = bone("J_Bip_" + side + "_UpperArm");
    for (const [suffix, fraction] of [["33", 2 / 3], ["67", 1 / 3]]) {
      const name = "J_Adj_" + side + "_UpperArmFan" + suffix;
      if (find(name)) helpers.push({ a: own(name, "helper"), src: upper2, fraction, rest: upper2.quaternion.clone() });
    }
  }
  function supportJoints() {
    for (const { a, src, fraction, rest } of helpers) {
      if (Math.abs(a.b.quaternion.dot(a.q)) > 1 - 1e-8) {
        if (rest) {
          rot.copy(src.quaternion).invert().multiply(rest);
          a.b.quaternion.identity().slerp(rot, fraction).multiply(a.q).normalize();
        } else a.b.quaternion.copy(a.q).slerp(src.quaternion, fraction).normalize();
      }
    }
  }
  const sensors = [];
  function sensor2(f, offset) {
    const s = { f, offset, now: V(), last: V(), vel: V(), acc: V(), delta: V(), local: V() };
    sensors.push(s);
    return s;
  }
  function sense(s, dt, snap) {
    from(s.f, s.offset, s.now);
    if (snap) {
      s.vel.setScalar(0);
      s.acc.setScalar(0);
    } else if (dt > 0) {
      const v = s.delta.subVectors(s.now, s.last).multiplyScalar(1 / (scale * dt)).clampLength(0, 14);
      temp.subVectors(v, s.vel).multiplyScalar(1 / dt).clampLength(0, 140);
      s.acc.lerp(temp, 1 - Math.exp(-42 * dt));
      s.vel.copy(v);
    }
    s.last.copy(s.now);
    s.local.copy(s.acc).applyQuaternion(s.f.inverse);
  }
  const pelvis = sensor2(H, V(0, -0.105, 0)), sternum = sensor2(C, V(0, 0, 0.096));
  const torso = [], cloth = [], legs = [], arms = [];
  const load = V();
  const supportHz = claude ? 5.45 : jacket ? 5.25 : gem ? 4.96 : 4.75;
  const settleHz = claude ? 4.15 : jacket ? 4.02 : gem ? 3.83 : 3.65;
  const damping = claude ? 0.53 : jacket ? 0.5 : gem ? 0.46 : 0.42;
  const amplitude = claude ? 0.014 : jacket ? 0.0155 : gem ? 0.017 : 0.019;
  const compliance = claude ? 0.72 : jacket ? 0.77 : gem ? 0.81 : 0.86;
  for (const [side, sign] of [
    ["L", 1],
    ["R", -1]
  ]) {
    const key = "J_Sec_" + side + "_Bust", main = own(key + "1", "bust");
    const follow2 = find(key + "2") ? own(key + "2", "bust") : null;
    torso.push({
      main,
      follow: follow2,
      sign,
      s: sensor2(C, V(sign * 0.061, gem ? -0.034 : -0.012, gem ? 0.119 : 0.098)),
      x: restScalar(),
      y: restScalar(),
      z: restScalar(),
      bend: restScalar(),
      tip: restScalar(),
      side: restScalar(),
      depth: restScalar()
    });
    const limb = (name) => bone("J_Bip_" + side + "_" + name);
    legs.push({ top: limb("UpperLeg"), knee: limb("LowerLeg"), u: V(), v: V(), dir: V(), sign });
    arms.push({ top: limb("UpperArm"), mid: limb("LowerArm"), end: limb("Hand"), u: V(), v: V(), w: V() });
    if (jacket) {
      const suffix = sign > 0 ? "left" : "right";
      for (const [name, gain] of [
        ["front_" + suffix + "_1", 0.4],
        ["front_" + suffix + "_2", 0.6],
        ["back_" + suffix + "_1", 0.82],
        ["edge_" + suffix + "_1", 0.58]
      ]) {
        const key2 = "Sway_Jacket_" + name;
        if (find(key2))
          cloth.push({
            a: own(key2, "jacket"),
            leg: legs[legs.length - 1],
            gain,
            back: name.startsWith("back"),
            side: name.startsWith("edge"),
            s: restScalar()
          });
      }
    }
  }
  function softTissue(dt, snap) {
    for (const b of torso) {
      const a = b.s.local, c = sternum.local;
      if (snap) {
        for (const s of [b.x, b.y, b.z, b.bend, b.tip, b.side, b.depth]) s.x = s.v = 0;
      }
      const ay = 0.54 * c.y + 0.46 * a.y - load.y;
      const az = 0.54 * c.z + 0.46 * a.z - load.z;
      const ax = a.x - load.x;
      const drive = -compliance * (ay + 0.1 * az);
      spring(b.x, 0, -0.36 * ax, supportHz + 0.7, 0.8, dt);
      spring(b.y, 0, drive, supportHz, 0.72, dt);
      spring(b.z, 0, -0.39 * az + 0.08 * ay, supportHz + 0.6, 0.77, dt);
      spring(b.tip, 1.46 * b.y.x, 0.34 * drive, settleHz, damping, dt);
      spring(b.side, 1.24 * b.x.x, -0.105 * ax, settleHz + 0.72, 0.64, dt);
      spring(b.depth, 1.23 * b.z.x - 0.13 * b.tip.x, -0.15 * az, settleHz + 0.65, 0.64, dt);
      spring(b.bend, b.tip.x * 2.5, 0, 9, 0.86, dt);
    }
  }
  const euler = new T.Euler();
  const lower = V(), upper = V();
  function writeTorso() {
    const gain = clamp2(settings.bustGain, 0, 1.6);
    for (const b of torso) {
      const a = b.main;
      const y = b.tip.x * gain;
      lower.set(
        limit(b.side.x * gain, 65e-4),
        limit(y, y < 0 ? amplitude : 0.87 * amplitude),
        limit(b.depth.x * gain, 75e-4)
      );
      upper.set(
        limit(b.x.x * gain, 4e-3),
        limit(b.y.x * gain, amplitude * 0.52),
        limit(b.z.x * gain, 45e-4)
      );
      if (!b.follow) upper.lerp(lower, 0.72);
      a.b.position.copy(a.p).add(temp.copy(upper).applyQuaternion(C.bindInv));
      euler.set(-limit(b.bend.x * gain, 0.042), upper.x * 2.4, b.sign * upper.y * 0.68);
      rot.setFromEuler(euler);
      a.b.quaternion.copy(C.bindInv).multiply(rot).multiply(a.bind);
      a.b.updateWorldMatrix(false, false);
      if (b.follow) {
        temp.subVectors(lower, upper).applyQuaternion(C.q).applyQuaternion(readQ(a.b, inv).invert());
        b.follow.b.position.copy(b.follow.p).add(temp);
      }
    }
  }
  function coat(dt, snap) {
    for (const c of cloth) {
      const l = c.leg;
      const lift = smooth(0.035, 0.355, l.v.z - l.u.z);
      if (snap) c.s.x = c.s.v = 0;
      spring(c.s, 0, -pelvis.local.z * 0.56 + 0.5 * airH.z, 3.7, 0.65, dt);
      const swing2 = limit(c.s.x, 0.012);
      const direction = c.back ? -1 : 1;
      temp.set(
        l.sign * (6e-3 * lift + 0.32 * Math.abs(swing2)),
        (c.back ? 6e-3 : 0.038) * lift + Math.abs(swing2) * 0.35,
        direction * (c.side ? 6e-3 : 0.017) * lift + swing2
      ).multiplyScalar(c.gain);
      temp.applyQuaternion(H.q).applyQuaternion(readQ(c.a.b.parent, inv).invert());
      c.a.b.position.copy(c.a.p).add(temp);
    }
  }
  const hair = [];
  const neck = bone("J_Bip_C_Neck");
  const headAt = V(), neckAt = V(), chestAt = V(), backAt = V(), lowAt = V();
  function lock(names, f, style) {
    const roots = names.filter(find).map((name) => own(name, "hair"));
    if (!roots.length) return;
    const bob = style === "bob", short = style === "fringe", front = style === "front";
    const pts = roots.map((a) => rel(f, a.b));
    if (bob || short || style === "tail")
      pts.push(
        pts[pts.length - 1].clone().add(V(0, bob ? -0.132 : short ? -0.042 : -0.065, bob ? -0.012 : 0))
      );
    const parts2 = [];
    for (let j = 0; j < pts.length; j++) {
      const rest = pts[j], delta = j ? rest.clone().sub(pts[j - 1]) : V();
      parts2.push({
        a: roots[j],
        p: V(),
        rest,
        delta,
        length: delta.length(),
        sensor: sensor2(f, rest),
        offset: V(),
        vel: V(),
        travel: V(),
        anchor: V(),
        dir: V(),
        target: V()
      });
    }
    const baseHz = bob ? 4.5 : short ? 6.1 : front ? 4.45 : style === "tail" ? 3.9 : 3.4;
    const range = bob ? 0.027 : short ? 8e-3 : front ? 0.031 : style === "tail" ? 0.072 : 0.154;
    hair.push({ f, parts: parts2, bob, short, front, baseHz, range, gravity: V(), air: V(), turn: V(), bend: Q() });
  }
  if (claude) {
    for (const id of ["B180", "L152", "R152", "L124", "R124", "L96", "R96", "L42", "R42"]) {
      lock(
        [1, 2, 3, 4, "end"].map((i) => "Sway_Hair_" + id + "_" + i),
        C,
        id.endsWith("42") ? "front" : "back"
      );
    }
  } else if (gem) {
    for (const s of ["L", "R"]) {
      lock(
        [1, 2, 3, 4].map((i) => "J_Sec_Hair_" + s + "_" + i),
        D,
        "tail"
      );
      lock(
        [1, 2, 3].map((i) => "J_Sec_Side_" + s + "_" + i),
        D,
        "fringe"
      );
    }
    for (const s of ["L", "C", "R"])
      lock(
        [1, 2].map((i) => "J_Sec_Bang_" + s + "_" + i),
        D,
        "fringe"
      );
  } else for (const id of ["L", "R", "Back"]) lock(["Finish_Bob_" + id], D, "bob");
  const seg = V(), sep = V();
  function outside(p, a, b, r) {
    seg.subVectors(b, a);
    sep.subVectors(p, a);
    sep.addScaledVector(seg, -sat(sep.dot(seg) / Math.max(1e-10, seg.lengthSq())));
    const len = sep.length(), radius = r * scale;
    if (len < radius && len > 1e-7) p.addScaledVector(sep, radius / len - 1);
  }
  const turn = Q(), swing = Q(), follow = Q(), current = V();
  function hairForces(dt, snap) {
    for (const g of hair) {
      const f = g.f, parts2 = g.parts;
      if (f === C) {
        follow.copy(C.inverse).multiply(D.q);
        g.bend.identity().slerp(follow, g.front ? 0.22 : 0.31);
      } else g.bend.identity();
      g.air.copy(wind).applyQuaternion(f.inverse).multiplyScalar(settings.air);
      g.gravity.set(0, -9.81, 0).applyQuaternion(f.inverse);
      g.gravity.y += 9.81;
      for (let j = 0; j < parts2.length; j++) {
        const b = parts2[j], r = j / (parts2.length - 1);
        const stiff = tau * (g.baseHz - (g.short ? 0.5 : 1.05) * r);
        const prev = parts2[j - 1], s = b.sensor;
        if (snap) {
          b.offset.setScalar(0);
          b.vel.setScalar(0);
        }
        if (f === C) {
          g.turn.subVectors(b.rest, parts2[0].rest).applyQuaternion(g.bend).sub(b.rest).add(parts2[0].rest);
          g.turn.clampLength(0, g.front ? 0.013 : 0.057);
        } else g.turn.setScalar(0);
        if (j) {
          const force = b.travel.copy(s.local).multiplyScalar(-(0.38 + 0.44 * r));
          force.addScaledVector(g.gravity, 0.78).addScaledVector(g.air, (g.short ? 0.42 : 1.8) * r);
          force.multiplyScalar(clamp2(settings.hairGain, 0, 1.8));
          force.addScaledVector(b.offset, -stiff * stiff).addScaledVector(prev.offset, stiff * stiff * 0.48);
          b.vel.addScaledVector(force, dt).multiplyScalar(1 / (1 + dt * stiff * (g.short ? 1.45 : 1.03)));
          b.offset.addScaledVector(b.vel, dt).clampLength(0, g.range * (0.14 + 0.86 * r));
        }
        b.anchor.copy(b.rest).add(g.turn).add(b.offset);
        from(f, b.anchor, b.p);
        if (!prev) continue;
        const len = b.length * scale;
        if (len < 1e-6) continue;
        for (let rep = 0; rep < 3; rep++) {
          b.dir.subVectors(b.p, prev.p).normalize();
          b.p.copy(prev.p).addScaledVector(b.dir, len);
          if (g.short || g.bob) continue;
          if (f === D) outside(b.p, headAt, neckAt, 0.107);
          outside(b.p, neckAt, chestAt, g.front ? 0.1 : 0.117);
          outside(b.p, chestAt, backAt, g.front ? 0.138 : 0.151);
          outside(b.p, backAt, lowAt, 0.148);
          for (const arm of arms) {
            outside(b.p, arm.u, arm.v, g.front ? 0.064 : 0.079);
            outside(b.p, arm.v, arm.w, 0.062);
          }
        }
        b.dir.subVectors(b.p, prev.p).normalize();
        b.p.copy(prev.p).addScaledVector(b.dir, len);
        local(f, b.p, current).sub(b.rest).sub(g.turn);
        if (dt > 0 && !snap)
          b.vel.addScaledVector(temp.subVectors(current, b.offset), 0.42 / dt).clampLength(0, 3.5);
        b.offset.copy(current).clampLength(0, g.range * (0.2 + 0.95 * r));
      }
    }
  }
  function writeHair() {
    for (const g of hair) {
      const rows = g.parts, f = g.f;
      swing.identity();
      for (let j = 0; j < rows.length; j++) {
        const b = rows[j], child = rows[j + 1];
        if (!b.a) continue;
        if (child && child.length > 1e-6) {
          temp.copy(child.delta).normalize().applyQuaternion(f.q);
          current.subVectors(child.p, b.p).normalize();
          swing.setFromUnitVectors(temp, current);
          const mx = g.short ? 0.135 : g.bob ? 0.21 : g.front ? 0.36 : 0.65;
          const angle = 2 * Math.acos(clamp2(swing.w, -1, 1));
          if (angle > mx) swing.slerp(turn.identity(), 1 - mx / angle);
        }
        rot.copy(swing).multiply(f.q).multiply(b.a.bind);
        write(b.a, b.p, rot);
      }
    }
  }
  const rings = [[], [], [], []], panels = [], pleats = keys.map(restScalar);
  const airH = V(), gravity = V(), wave = new Float64Array(96);
  if (find("J_Sec_Skirt_00_1")) {
    for (let i = 0; i < 24; i++) {
      const title = String(i).padStart(2, "0");
      const cells = [];
      for (let j = 0; j < 4; j++) {
        const a = own("J_Sec_Skirt_" + title + "_" + (j + 1), "skirt"), p = rel(H, a.b);
        const cell = { a, p, j, s: restScalar(), floor: 0, angle: 0, point: V(), pos: V(), bindDir: V() };
        rings[j].push(cell);
        cells.push(cell);
      }
      const hem = "Hem_" + title;
      if (find(hem)) own(hem, "skirt");
      const low = cells[3].p, high = cells[0].p;
      const e = V(low.x * 0.64, 0, (low.z - 9e-3) * 1.23).normalize();
      const side = V(-e.z, 0, e.x);
      const pivot = V(high.x - e.x * 0.029, high.y + 0.071, high.z - e.z * 0.029);
      for (const b of cells) {
        b.height = pivot.y - b.p.y;
        b.lever = temp.subVectors(b.p, pivot).dot(e);
        b.bindDir.subVectors(cells[Math.min(b.j + 1, 3)].p, cells[Math.max(b.j - 1, 0)].p).normalize();
      }
      panels.push({ cells, e, side, pivot, i, twist: restScalar() });
    }
  }
  function place(panel, b, phi, out) {
    const co = Math.cos(phi), si = Math.sin(phi);
    const radial = b.height * si + b.lever * (co - 1);
    out.copy(b.p).addScaledVector(panel.e, radial);
    out.y += b.height * (1 - co) + b.lever * si;
    return out;
  }
  function legPlane(l) {
    local(H, world(l.top, temp), l.u);
    local(H, world(l.knee, temp), l.v);
    l.dir.subVectors(l.v, l.u);
    l.len = Math.max(0.05, l.dir.length());
    l.dir.multiplyScalar(1 / l.len);
    l.h = Math.hypot(l.dir.x, l.dir.z);
    l.x = l.dir.x / (l.h || 1);
    l.z = l.dir.z / (l.h || 1);
    l.c = -l.dir.y;
  }
  function gap(p, l) {
    const x = p.x - l.u.x, y = p.y - l.u.y, z = p.z - l.u.z;
    const along = x * l.x + z * l.z;
    const axial = l.h * along - l.c * y;
    const lateral = x * l.z - z * l.x;
    const radius = (gem ? 0.119 : 0.132) - (gem ? 0.029 : 0.023) * sat(axial / l.len) + clamp2(settings.clearance, -8e-3, 0.025);
    const height = l.h * y + l.c * along;
    const edge = Math.max(0, -axial, axial - l.len);
    const d = Math.hypot(lateral, edge);
    if (height >= 0) return Math.hypot(d, height) - radius;
    return d - radius + height * smooth(radius + 0.078, radius - 0.026, d);
  }
  const probe = V();
  function barrier(b, col, l) {
    const align = col.e.x * l.x + col.e.z * l.z;
    if (l.h < 0.035 || align < 0.03) return 0;
    if (gap(b.p, l) >= 0) return 0;
    let lo = 0, hi = 1.66;
    for (let j = 0; j < 8; j++) {
      const x = (lo + hi) * 0.5;
      if (gap(place(col, b, x, probe), l) < 0) lo = x;
      else hi = x;
    }
    return hi * smooth(0.03, 0.51, align) * smooth(0.025, 0.51, l.h);
  }
  function support() {
    for (const col of panels) {
      let peak = 0;
      for (const b of col.cells) {
        b.floor = Math.max(barrier(b, col, legs[0]), barrier(b, col, legs[1]));
        if (b.j === 0) b.floor *= 0.22 + 0.78 * smooth(0.59, 0.98, Math.max(legs[0].h, legs[1].h));
        peak = Math.max(peak, b.floor);
      }
      for (const b of col.cells) b.floor = Math.max(b.floor, peak * (0.4 + 0.155 * b.j));
    }
    for (let k = 0; k < 5; k++) {
      for (const b of rings)
        for (let i = 0; i < 24; i++) {
          const a = b[i], L = b[(i + 23) % 24], R = b[(i + 1) % 24];
          const x = Math.max(L.floor, R.floor);
          a.floor = Math.max(a.floor, x - (0.16 + 0.035 * a.j));
        }
    }
    for (const col of panels) {
      const e = col.e;
      col.acc = pelvis.local.dot(e);
      col.flow = airH.dot(e);
      col.gravity = gravity.dot(e);
      col.shear = airH.dot(col.side) - pelvis.local.dot(col.side) * 0.36;
    }
  }
  function solveSkirt(dt, snap) {
    const softness = gem ? 1.09 : 0.95, gain = clamp2(settings.hemGain, 0, 1.75);
    for (const col of panels) {
      const i = col.i;
      if (snap) col.twist.x = col.twist.v = 0;
      spring(col.twist, 0, col.shear * 0.8, gem ? 3.05 : 3.65, 0.61, dt);
      constrain(col.twist, -0.022, 0.022);
      for (const b of col.cells) {
        const j = b.j, r = (j + 1) * 0.25, ring = rings[j];
        if (snap) {
          b.s.x = b.floor;
          b.s.v = 0;
        }
        const left = ring[(i + 23) % 24], right = ring[(i + 1) % 24];
        const down = col.cells[Math.min(j + 1, 3)], above = col.cells[Math.max(j - 1, 0)];
        const bend = left.s.x + right.s.x - 2 * b.s.x;
        const seam = above.s.x + down.s.x - 2 * b.s.x;
        const impulse = (col.gravity * 0.67 - col.acc * 0.64 + col.flow * 1.65 + 0.3 * pelvis.local.y) * r * r;
        wave[j * 24 + i] = bend * 192 + seam * 230 + gain * impulse / Math.max(0.13, b.height);
      }
    }
    for (const col of panels)
      for (const b of col.cells) {
        const j = b.j, r = (j + 1) * 0.25;
        const hz = (5.3 - 0.75 * j) / softness;
        const tension = Math.max(0, b.floor - 0.026);
        const prev = b.s.x;
        spring(b.s, tension, wave[j * 24 + col.i], hz, 0.63 - 0.075 * j, dt);
        if (b.s.x < b.floor && dt > 0) {
          b.s.v = Math.max(b.s.v, Math.min(4.7, Math.max(0, (b.floor - prev) / dt) * r * 0.6));
          b.s.x = b.floor;
        }
        constrain(b.s, b.floor > 0 ? b.floor : -0.047 * r, 1.74);
        b.s.v = clamp2(b.s.v, -9, 9);
        b.angle = b.s.x;
      }
    for (let i = 0; i < 4; i++) {
      const l = legs[i % 2], sign = i < 2 ? 1 : -1;
      let localPress = 0;
      for (const col of panels) {
        const d = col.cells[3];
        const x = smooth(-0.05, 0.12, d.p.x * l.sign) * smooth(-0.02, 0.14, d.p.z * sign);
        localPress = Math.max(localPress, (d.floor * 0.95 + Math.abs(d.s.v) * 0.061) * x);
      }
      const s = pleats[i], target = sat(localPress + 0.18 * Math.max(0, l.dir.z * sign));
      if (snap) {
        s.x = target;
        s.v = 0;
      }
      spring(s, target, 0, 5.2, 0.6, dt);
      constrain(s, 0, 1);
    }
  }
  const aim = V();
  const lap = panels.length && !settings.authoredSeat ? createLap(T, legs, panels) : null;
  function writeSkirt(dt, snap) {
    lap?.prepare(gravity, H.position.y, scale, dt, snap);
    // A bent thigh supports the front pleats, but that pressure must not flatten
    // the free side and back panels into a horizontal disc during a squat.
    const bend = smooth(0.48, 0.93, Math.max(legs[0].dir.z, legs[1].dir.z));
    for (const col of panels) {
      const cells = col.cells;
      const drape = bend * (1 - smooth(-0.32, 0.50, col.e.z));
      for (const b of cells) {
        const r = (b.j + 1) * 0.25;
        const ring = rings[b.j];
        const adj = ring[(col.i + 1) % 24].angle + ring[(col.i + 23) % 24].angle;
        const a = Math.max(b.floor, b.angle * 0.61 + adj * 0.195);
        place(col, b, a, b.pos);
        if (drape > 0) {
          const amount = drape * r * r * (0.4 + 0.6 * r);
          const side = Math.abs(col.e.x);
          b.pos.x *= 1 - 0.20 * amount * side;
          b.pos.z += amount * (0.012 + 0.020 * col.e.z);
          b.pos.addScaledVector(gravity, amount * (0.008 + 0.006 * side));
        }
        b.pos.addScaledVector(col.side, col.twist.x * r * r * (1 - 0.64 * sat(b.floor)));
      }
      lap?.fit(col);
      for (const b of cells) {
        from(H, b.pos, b.point);
        const n = b.j;
        aim.subVectors(cells[Math.min(n + 1, 3)].pos, cells[Math.max(n - 1, 0)].pos).normalize();
        swing.setFromUnitVectors(b.bindDir, aim);
        rot.copy(H.q).multiply(swing).multiply(b.a.bind);
        write(b.a, b.point, rot);
      }
    }
    for (const m of morphs)
      m.o.morphTargetInfluences[m.i] = m.index === -2 ? m.old + Math.max(0, 1 - m.old) * 0.34 : m.index < 0 ? 0 : pleats[m.index].x;
  }
  const parts = ["hair", "bust", "skirt", "jacket"];
  function update(dt, windVelocity) {
    if (!(Number.isFinite(dt) && dt >= 0)) throw Error("dt must be elapsed seconds");
    if (applied) throw Error("Call physics.restore() before mixer/IK, then physics.update(dt)");
    if (windVelocity) wind.copy(windVelocity);
    save();
    if (settings.jointFallback) supportJoints();
    root.updateWorldMatrix(true, true);
    scale = temp.setFromMatrixScale(root.matrixWorld).x;
    if (!Number.isFinite(scale) || scale < 1e-6) {
      restore();
      fresh = true;
      return;
    }
    for (const f of [H, C, D]) sample(f);
    let snap = fresh || dt > 0.125 || lastPos.distanceTo(H.position) > settings.teleport * scale || lastQ.angleTo(H.q) > 1.7 || Math.abs(scale / oldScale - 1) > 0.05;
    for (const p of parts) {
      if (oldSwitches[p] !== settings[p]) snap = true;
      oldSwitches[p] = settings[p];
    }
    lastPos.copy(H.position);
    lastQ.copy(H.q);
    oldScale = scale;
    fresh = false;
    const elapsed = snap ? 0 : dt;
    for (const s of sensors) sense(s, elapsed, snap);
    world(head, headAt);
    world(neck, neckAt);
    world(chest, chestAt);
    from(C, temp.set(0, -0.135, -0.021), backAt);
    from(H, temp.set(0, 0.032, -0.015), lowAt);
    for (const l of legs) legPlane(l);
    for (const a of arms) {
      world(a.top, a.u);
      world(a.mid, a.v);
      world(a.end, a.w);
    }
    airH.copy(wind).applyQuaternion(H.inverse).multiplyScalar(settings.air);
    gravity.set(0, -9.81, 0).applyQuaternion(H.inverse);
    load.set(0, -9.81, 0).applyQuaternion(C.inverse);
    load.y += 9.81;
    load.clampLength(0, 9.81);
    if (settings.skirt && panels.length) support();
    const steps = Math.max(1, Math.ceil(elapsed * 120 - 1e-6)), h = elapsed / steps;
    for (let j = 0; j < steps; j++) {
      if (settings.bust) softTissue(h, snap);
      if (settings.hair) hairForces(h, snap);
      if (settings.jacket && jacket) coat(h, snap);
      if (settings.skirt && panels.length) solveSkirt(h, snap);
    }
    if (settings.bust) writeTorso();
    if (settings.hair) writeHair();
    if (settings.skirt && panels.length) {
      writeSkirt(dt, snap);
      if (settings.authoredSeat) {
        const mix = 0.84 * smooth(0.51, 0.88, Math.min(legs[0].dir.z, legs[1].dir.z));
        if (mix > 0) {
          for (const a of owned) if (a.part === "skirt") {
            a.b.position.lerp(a.saveP, mix);
            a.b.quaternion.slerp(a.saveQ, mix);
          }
          for (const m of morphs) {
            const v = m.o.morphTargetInfluences;
            v[m.i] += mix * (m.old - v[m.i]);
          }
        }
      }
    }
    root.updateMatrixWorld(true);
    frame++;
  }
  function dispose() {
    reset();
    root.updateMatrixWorld(true);
  }
  return {
    kind,
    settings,
    wind,
    restore,
    reset,
    update,
    dispose,
    get frame() {
      return frame;
    },
    counts: { hair: hair.length, skirt: panels.length * 4, bust: torso.length, jacket: cloth.length }
  };
}

// viewer/deepseek-physics.mjs
function createDeepseekPhysics(T, root, spec) {
  const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z), Q = () => new T.Quaternion(), TAU2 = Math.PI * 2, nodes = {}, rows = [], groups = [];
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    if (o.isBone) nodes[o.name] = o;
  });
  const inv = root.matrixWorld.clone().invert(), at = (b) => V().setFromMatrixPosition(b.matrixWorld).applyMatrix4(inv), rr0 = root.getWorldQuaternion(Q()).invert();
  for (const [n, r] of Object.entries(spec)) {
    const b = nodes[n];
    if (!b) continue;
    const [hz, zeta, air, kind, depth, base, ...tip] = r, len = Math.hypot(...tip), L = LIM[kind], k = kind + depth, dir = V(...tip).normalize();
    const rest = dir.clone().applyQuaternion(b.getWorldQuaternion(Q()).premultiply(rr0)).multiplyScalar(len).add(at(b));
    const o = { b, n, w: TAU2 * hz, zeta, air, kind, depth, base, len, dir, rest, d: V(), v: V(), q: Q(), spin: Q(), p0: V(), pa: V(), u: V(), tip: V(), bd: V(), bv: V(), ba: V(), ph: /^(skirt|petti|apron)/.test(n) ? +n.slice(5, 7) / 16 : kind === "hair" ? 0.55 * rest.x : (n.charCodeAt(n.length - 3) * 7 + n.charCodeAt(4) * 13) % 97 / 97, side: /L(_\d)?$/.test(n) ? 1 : -1, hi: len * (Array.isArray(L[0]) ? L[0][depth] : L[0]), lo: L[1] === void 0 ? Infinity : len * L[1], cloth: CLOTH[kind] || 0, nw: 0, of: V() };
    rows.push(o);
    let g = groups[groups.length - 1];
    if (!g || g.k !== k) groups.push(g = { k, kind, depth, rows: [], links: [] });
    g.rows.push(o);
  }
  for (const g of groups) {
    const R = g.rows, n = R.length, add = (i, j, ...a2) => {
      g.links.push([R[i], R[j], Math.max(R[i].rest.distanceTo(R[j].rest), 0.02), ...a2]);
      R[i].nw += a2[3];
      R[j].nw += a2[3];
    };
    if ((g.kind === "skirt" || g.kind === "petti") && n === 16) for (let i = 0; i < 16; i++) add(i, (i + 1) % 16, 0.78, [1.1, 1.2, 1.32][g.kind === "petti" ? 2 : g.depth], 0.5, 0.5);
    if (g.kind === "hair") for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const l = R[i].rest.distanceTo(R[j].rest);
      if (l < 0.26 && R[i].side === R[j].side) add(i, j, 0.55, l > 0.08 ? 1.35 : 1.6, 0.16, 0.5 * Math.exp(-((l / 0.13) ** 2)));
    }
  }
  const SK = [0, 1, 2].map((k) => rows.filter((r) => r.kind === "skirt" && r.depth === k).map((r) => r.rest)), CZ = SK.map((R) => R.reduce((s, p) => s + p.z, 0) / Math.max(R.length, 1));
  function shell(p) {
    if (SK[2].length !== 16) return 0;
    const Y = SK.map((R) => R[0].y), k = p.y > Y[1] ? 0 : 1, t = Math.min(Math.max((Y[k] - p.y) / (Y[k] - Y[k + 1]), 0), 1);
    if (p.y > Y[0] || p.y < Y[2] - 0.12) return 0;
    const at_ = (q) => {
      const g = (Math.atan2(p.x, p.z - CZ[q]) / TAU2 * 16 + 16) % 16, i = Math.floor(g), f2 = g - i, d = (j) => Math.hypot(SK[q][j % 16].x, SK[q][j % 16].z - CZ[q]);
      return d(i) * (1 - f2) + d(i + 1) * f2;
    };
    return at_(k) * (1 - t) + at_(k + 1) * t;
  }
  const by = Object.fromEntries(rows.map((r) => [r.n, r])), last = { p: V(), q: Q(), v: V(), w: V(), on: false }, a = V(), w = V(), al = V(), f = V(), u = V(), out = V(), t1 = V(), ax = V(), flow = V(), qi = Q(), pq = Q(), rq = Q(), up = V(0, 1, 0);
  let time = 0, held = false;
  const me = { rows, gain: 1, wind: V(), baked: 0, mood: { ear: [0, 0], ahoge: 0, tail: 0, wag: 0 }, restore, update, reset() {
    last.on = false;
    for (const r of rows) for (const k of ["d", "v", "bd", "bv", "ba"]) r[k].setScalar(0);
  } };
  function restore() {
    if (held) for (const r of rows) r.b.quaternion.copy(r.q);
    held = false;
  }
  function update(dt) {
    root.updateMatrixWorld(true);
    const rp = V().setFromMatrixPosition(root.matrixWorld), rr = root.getWorldQuaternion(Q()), ri = rr.clone().invert(), n = Math.max(1, Math.min(8, Math.ceil(dt * 120))), h = dt / n;
    a.set(0, 0, 0);
    al.set(0, 0, 0);
    if (last.on && dt > 1e-4) {
      t1.subVectors(rp, last.p).divideScalar(dt);
      if (t1.length() > 12) t1.setScalar(0);
      a.subVectors(t1, last.v).divideScalar(dt).clampLength(0, 45).applyQuaternion(ri);
      last.v.lerp(t1, 1 - Math.exp(-dt * 30));
      rq.copy(rr).multiply(last.q.clone().invert());
      if (rq.w < 0) rq.set(-rq.x, -rq.y, -rq.z, -rq.w);
      t1.set(rq.x, rq.y, rq.z).multiplyScalar(2 / dt).clampLength(0, 14).applyQuaternion(ri);
      al.subVectors(t1, last.w).divideScalar(dt).clampLength(0, 45);
      last.w.lerp(t1, 1 - Math.exp(-dt * 30));
    }
    last.p.copy(rp);
    last.q.copy(rr);
    last.on = true;
    w.copy(last.w);
    flow.copy(me.wind).sub(last.v).applyQuaternion(ri);
    flow.z += me.baked;
    const W = me.wind.length(), M = me.mood;
    inv.copy(root.matrixWorld).invert();
    time += dt;
    const share = 1 - Math.exp(-dt * 42), soft = 1 - Math.exp(-dt * 40);
    for (const r of rows) r.pa.setFromMatrixPosition(r.b.matrixWorld).applyMatrix4(inv);
    for (const g of groups) {
      for (const r of g.rows) {
        const b = r.b, L = r.len;
        r.q.copy(b.quaternion);
        b.updateWorldMatrix(false, false);
        b.parent.getWorldQuaternion(pq).premultiply(ri);
        if (r.base && by[r.base]) b.quaternion.premultiply(qi.copy(pq).invert().multiply(by[r.base].spin).multiply(pq));
        r.u.copy(r.dir).applyQuaternion(b.quaternion).applyQuaternion(pq);
        r.p0.setFromMatrixPosition(b.matrixWorld).applyMatrix4(inv);
        r.tip.copy(r.p0).addScaledVector(r.u, L);
        const p = r.tip;
        if (dt > 1e-4) {
          t1.subVectors(r.p0, r.pa).sub(r.bd).divideScalar(dt);
          r.bd.subVectors(r.p0, r.pa);
          ax.subVectors(t1, r.bv).divideScalar(dt).clampLength(0, 40);
          r.bv.copy(t1);
          r.ba.lerp(ax, soft);
        }
        f.copy(a).negate().sub(t1.crossVectors(al, p)).sub(t1.crossVectors(w, ax.crossVectors(w, p))).addScaledVector(r.ba, -0.75);
        const s1 = Math.sin(TAU2 * (0.83 * time + r.ph - 0.13 * r.depth)) + 0.5 * Math.sin(TAU2 * (1.37 * time + r.ph * 3)), s2 = Math.sin(TAU2 * (1.71 * time + r.ph * 2 - 0.17 * r.depth));
        u.copy(flow).sub(t1.crossVectors(w, p)).addScaledVector(r.bv, -0.6);
        u.x += W * 0.34 * s2;
        u.y += W * 0.12 * s2;
        u.z += W * 0.3 * s1;
        f.addScaledVector(u, r.air);
        if (r.cloth) {
          out.set(p.x, 0, p.z).normalize();
          f.addScaledVector(out, r.cloth * u.dot(out));
        }
        f.multiplyScalar(me.gain);
        if (r.kind === "fin") f.addScaledVector(up, r.w * r.w * L * (r.side > 0 ? M.ear[0] : M.ear[1]) * 0.0175 * (r.depth ? 0.6 : 1));
        if (r.kind === "ahoge") f.addScaledVector(up, r.w * r.w * L * M.ahoge * 0.0175);
        if (r.kind === "tail") {
          f.addScaledVector(up, r.w * r.w * L * M.tail * 0.0175 * (r.depth > 0));
          f.x += r.w * r.w * L * 0.085 * M.wag * Math.sin(TAU2 * (1.45 * time - 0.07 * r.depth));
        }
        for (let i = 0; i < n; i++) {
          r.v.addScaledVector(f, h).addScaledVector(r.d, -r.w * r.w * h).divideScalar(1 + h * (2 * r.zeta * r.w + r.air));
          r.d.addScaledVector(r.v, h);
        }
      }
      if (g.links.length && dt > 1e-4) {
        for (const key of ["d", "v"]) {
          for (const r of g.rows) r.of.setScalar(0);
          for (const [x, y, , , , , s] of g.links) {
            x.of.addScaledVector(y[key], s);
            y.of.addScaledVector(x[key], s);
          }
          for (const r of g.rows) if (r.nw > 0) r[key].lerp(r.of.divideScalar(r.nw), share * Math.min(0.62, r.nw));
        }
        for (let k = 0; k < 2; k++) for (const [x, y, L0, lo, hi, pw] of g.links) {
          t1.copy(y.tip).add(y.d).sub(x.tip).sub(x.d);
          const l = t1.length(), l0 = ax.subVectors(y.tip, x.tip).length(), H = Math.max(hi * L0, l0 * 1.04), S = Math.min(lo * L0, l0 * 0.96), e = l > H ? l - H : l < S ? l - S : 0;
          if (e) {
            t1.multiplyScalar(e / Math.max(l, 1e-6) * pw * 0.5 * soft);
            x.d.add(t1);
            y.d.sub(t1);
            x.v.addScaledVector(t1, 0.5 / dt);
            y.v.addScaledVector(t1, -0.5 / dt);
          }
        }
      }
      if (g.kind === "tail" && g.depth > 2 || g.kind === "fluke") for (const r of g.rows) {
        const p = r.tip, R = shell(p);
        if (!R) continue;
        const cz = CZ[1], l0 = Math.hypot(p.x, p.z - cz), x = p.x + r.d.x, z = p.z + r.d.z - cz, l = Math.hypot(x, z), m = Math.min(R + 0.085, l0);
        if (l < m) {
          const e = m / Math.max(l, 1e-4) - 1;
          r.d.x += x * e;
          r.d.z += z * e;
          const vn = (r.v.x * x + r.v.z * z) / (l * l + 1e-6);
          if (vn < 0) {
            r.v.x -= vn * x;
            r.v.z -= vn * z;
          }
        }
      }
      for (const r of g.rows) {
        const b = r.b, L = r.len, dir = r.u, p = r.tip;
        b.parent.getWorldQuaternion(pq).premultiply(ri);
        r.d.addScaledVector(dir, -r.d.dot(dir));
        r.v.addScaledVector(dir, -r.v.dot(dir));
        const hi = r.hi;
        if (r.lo < hi) {
          out.set(p.x, 0, p.z).normalize();
          out.addScaledVector(dir, -out.dot(dir));
          const ol = out.length();
          if (ol > 0.2) {
            out.divideScalar(ol);
            const o = r.d.dot(out);
            if (o < -r.lo) {
              r.d.addScaledVector(out, -r.lo - o);
              const vo = r.v.dot(out);
              if (vo < 0) r.v.addScaledVector(out, -vo);
            }
          }
        }
        const m = r.d.length();
        if (m > 1e-6) {
          const m2 = hi * Math.tanh(m / hi), an = Math.atan2(m2, L);
          ax.crossVectors(dir, r.d).normalize();
          r.spin.setFromAxisAngle(ax, an);
          b.quaternion.premultiply(qi.copy(pq).invert().multiply(r.spin).multiply(pq));
        } else r.spin.identity();
        if (m > hi * 2.2) r.d.multiplyScalar(hi * 2.2 / m);
        b.updateMatrix();
        b.matrixWorld.multiplyMatrices(b.parent.matrixWorld, b.matrix);
      }
    }
    held = true;
    root.updateMatrixWorld(true);
  }
  return me;
}
var LIM = { tail: [[0.05, 0.08, 0.12, 0.16, 0.19, 0.21, 0.23, 0.24, 0.25]], fluke: [0.44], fin: [0.44], skirt: [[0.15, 0.2, 0.25], 0.03], over: [0.13, 0], petti: [0.15, 0.05], hair: [[0.26, 0.34, 0.42, 0.48], 0.05], side: [[0.2, 0.26, 0.32], 0.03], ahoge: [0.36], bow: [0.36, 0.02], frill: [0.16, 0.03], ribbon: [0.18] };
var CLOTH = { skirt: 0.8, petti: 1, over: 0.8 };

// viewer/deep.json
var deep_default = { expressions: { question: { name: "\uAC38\uC6C3", w: { smallO: 1, browUp: 0.45, wide: 0.15 } }, gentle: { name: "\uC628\uD654", w: { smile: 0.95, browJoy: 0.2 } }, smile: { name: "\uD65C\uC9DD", w: { joyL: 1, joyR: 1, laugh: 1, browJoy: 0.7 } }, anger: { name: "\uBC84\uB7ED", w: { shout: 1, browAngry: 1, lidAngry: 0.55 } }, resolve: { name: "\uB2E8\uD638", w: { browAngry: 0.9, frown: 0.8, pout: 0.6, lidAngry: 0.6 } }, wince: { name: "\uACE4\uB780", w: { blinkL: 0.2, joyL: 0.8, blinkR: 0.2, joyR: 0.8, grit: 1, frown: 0.25, browSad: 1 } }, surprise: { name: "\uB180\uB78C", w: { oh: 1, browUp: 1, wide: 1, irisSmall: 0.6 } }, worry: { name: "\uAC71\uC815", w: { browSad: 1, lidSad: 0.5, lidDown: 0.85, frown: 0.9, pout: 0.55, lookR: 0.35, lookDown: 0.3 } }, annoyed: { name: "\uC9DC\uC99D", w: { browAngry: 1, grit: 1, frown: 0.3, lidAngry: 0.65, lowerUp: 0.25 } }, shy: { name: "\uC218\uC90D\uC74C", w: { browSad: 0.75, lidSad: 0.35, lookR: 0.6, lookDown: 0.25, frown: 0.6, pout: 0.9, blush: 1 } }, idea: { name: "\uBC88\uB729", w: { oh: 0.95, aa: 0.2, browUp: 1, wide: 0.8, irisSmall: 0.25 } }, sideglance: { name: "\uACC1\uB208\uC9C8", w: { lookR: 1, lookDown: 0.2, smallO: 0.2, pout: 0.7, frown: 0.35, browUp: 0.35, lidDown: 0.15 } } }, animations: { curtsy: { name: "\uBB34\uB98E \uC778\uC0AC(\uCE58\uB9C8 \uB4E4\uAE30)", seconds: 4, loop: false }, explain: { name: "\uC124\uBA85", seconds: 3.2, loop: false }, glance: { name: "\uACC1\uB208\uC9C8", seconds: 3.5, loop: false }, greet: { name: "\uACF5\uC190\uD55C \uC778\uC0AC", seconds: 3.5, loop: false }, happy: { name: "\uAE30\uC068(\uAF2C\uB9AC \uD754\uB4E4\uAE30)", seconds: 1.6, loop: true }, idea: { name: "\uBC88\uB729", seconds: 2.8, loop: false }, idle: { name: "\uB300\uAE30", seconds: 4, loop: true }, run: { name: "\uB2EC\uB9AC\uAE30", seconds: 0.733, loop: true }, shy: { name: "\uC218\uC90D\uC74C", seconds: 4, loop: false }, stand: { name: "\uC6D0\uD654 \uD3EC\uC988", seconds: 4, loop: true }, surprise: { name: "\uAE5C\uC9DD \uB180\uB78C", seconds: 2.6, loop: false }, talk: { name: "\uB9D0\uD558\uAE30", seconds: 2.5, loop: true }, twirl: { name: "\uD55C \uBC14\uD034 \uB3CC\uAE30", seconds: 3, loop: false }, walk: { name: "\uAC77\uAE30", seconds: 1.067, loop: true }, wave: { name: "\uC190 \uD754\uB4E4\uAE30", seconds: 2.8, loop: false } }, morphs: ["blinkL", "blinkR", "joyL", "joyR", "lidDown", "lidAngry", "lidSad", "wide", "lowerUp", "lookL", "lookR", "lookUp", "lookDown", "irisSmall", "irisBig", "browUp", "browDown", "browSad", "browAngry", "browJoy", "browUpL", "browUpR", "aa", "ih", "ou", "ee", "oh", "smile", "grin", "frown", "pout", "smallO", "grit", "laugh", "shout", "blush"], rules: ["L\xB7R\uC740 \uCE90\uB9AD\uD130 \uAE30\uC900(L=\uCE90\uB9AD\uD130\uC758 \uC67C\uCABD)", "\uD55C\uCABD \uB208\uC5D0\uC11C blink\uC640 joy\uC758 \uD569\uC774 1\uC744 \uB118\uC9C0 \uC54A\uAC8C \uD55C\uB2E4(\uBC18\uBC18\uC774\uBA74 \uACE7\uC740 \uC120\uC73C\uB85C \uAC10\uAE34\uB2E4)", "\uB208\uC744 \uAC10\uC744\uC218\uB85D wide\xB7lidDown\xB7lidAngry\xB7lidSad\xB7lowerUp\uC744 0\uC73C\uB85C \uC904\uC778\uB2E4", "\uC785 \uC5F4\uAE30 \uD0A4(aa ih ou ee oh grin smallO grit)\uB294 \uD569\uC774 1.4\uB97C \uB118\uC9C0 \uC54A\uAC8C \uD55C\uB2E4. smile\xB7frown\uC740 \uB354\uD574 \uC4F4\uB2E4", "lookL/R/Up/Down 1\uC740 \uB208\uB3D9\uC790\uAC00 \uD770\uC790 \uC548\uC5D0\uC11C \uC6C0\uC9C1\uC774\uB294 \uB05D\uC774\uB2E4"], physics: { tail_1: [8.5, 0.95, 0.9, "tail", 0, null, -1e-4, -0.0484, -0.1523], tail_2: [6.6, 0.88, 0.9, "tail", 1, null, 16e-4, -0.0985, -0.1262], tail_3: [5.2, 0.8, 0.9, "tail", 2, null, -0.0135, -0.1339, -0.0863], tail_4: [4.2, 0.72, 0.9, "tail", 3, null, 0.0342, -0.1289, -0.084], tail_5: [3.5, 0.65, 0.9, "tail", 4, null, 0.1008, -0.0776, -0.0967], tail_6: [3, 0.59, 0.9, "tail", 5, null, 0.13, -0.0203, -0.0902], tail_7: [2.65, 0.54, 0.9, "tail", 6, null, 0.1339, 0.044, -0.0745], tail_8: [2.4, 0.5, 0.9, "tail", 7, null, 0.1015, 0.111, -0.0497], tail_9: [2.2, 0.46, 0.9, "tail", 8, null, 0.0295, 0.1177, -92e-4], flukeL: [2.3, 0.38, 2.6, "fluke", 0, null, 0.1509, 0.149, -0.1209], flukeR: [2.3, 0.38, 2.6, "fluke", 0, null, -0.1402, 0.1616, 0.0911], finL_1: [4.4, 0.36, 1.8, "fin", 0, null, 0.0555, -0.0232, -0.0665], finL_2: [3.1, 0.3, 1.8, "fin", 1, null, 0.0635, -0.0229, -0.0909], finR_1: [4.4, 0.36, 1.8, "fin", 0, null, -0.0557, -0.0254, -0.067], finR_2: [3.1, 0.3, 1.8, "fin", 1, null, -0.0634, -0.0217, -0.0906], skirt00_1: [2.5, 0.38, 1.8, "skirt", 0, null, 0, -0.24, 0.1013], skirt01_1: [2.5, 0.38, 1.8, "skirt", 0, null, 0.0505, -0.24, 0.0997], skirt02_1: [2.7, 0.44, 1.1, "skirt", 0, null, 0.1086, -0.24, 0.0864], skirt03_1: [2.7, 0.44, 1.1, "skirt", 0, null, 0.1593, -0.24, 0.0437], skirt04_1: [2.7, 0.44, 1.1, "skirt", 0, null, 0.177, -0.24, -0.0222], skirt05_1: [2.7, 0.44, 1.1, "skirt", 0, null, 0.156, -0.24, -0.0869], skirt06_1: [2.7, 0.44, 1.1, "skirt", 0, null, 0.1037, -0.24, -0.126], skirt07_1: [6.5, 0.75, 0.4, "skirt", 0, null, 0.0488, -0.24, -0.1401], skirt08_1: [6.5, 0.75, 0.4, "skirt", 0, null, 0, -0.24, -0.1474], skirt09_1: [6.5, 0.75, 0.4, "skirt", 0, null, -0.0488, -0.24, -0.14], skirt10_1: [2.7, 0.44, 1.1, "skirt", 0, null, -0.1027, -0.24, -0.1249], skirt11_1: [2.7, 0.44, 1.1, "skirt", 0, null, -0.1551, -0.24, -0.0865], skirt12_1: [2.7, 0.44, 1.1, "skirt", 0, null, -0.1792, -0.24, -0.0222], skirt13_1: [2.7, 0.44, 1.1, "skirt", 0, null, -0.1589, -0.24, 0.0436], skirt14_1: [2.7, 0.44, 1.1, "skirt", 0, null, -0.1066, -0.24, 0.0844], skirt15_1: [2.5, 0.38, 1.8, "skirt", 0, null, -0.0503, -0.24, 0.0992], skirt00_2: [1.6, 0.28, 1.8, "skirt", 1, null, 0, -0.26, 0.086], skirt01_2: [1.6, 0.28, 1.8, "skirt", 1, null, 0.0406, -0.26, 0.0827], skirt02_2: [1.8, 0.33, 1.1, "skirt", 1, null, 0.0841, -0.26, 0.0687], skirt03_2: [1.8, 0.33, 1.1, "skirt", 1, null, 0.1252, -0.26, 0.0365], skirt04_2: [1.8, 0.33, 1.1, "skirt", 1, null, 0.1416, -0.26, -0.0154], skirt05_2: [1.8, 0.33, 1.1, "skirt", 1, null, 0.1226, -0.26, -0.0662], skirt06_2: [1.8, 0.33, 1.1, "skirt", 1, null, 0.079, -0.26, -0.0944], skirt07_2: [5.5, 0.7, 0.4, "skirt", 1, null, 0.0384, -0.26, -0.108], skirt08_2: [5.5, 0.7, 0.4, "skirt", 1, null, 0, -0.26, -0.1099], skirt09_2: [5.5, 0.7, 0.4, "skirt", 1, null, -0.037, -0.26, -0.1047], skirt10_2: [1.8, 0.33, 1.1, "skirt", 1, null, -0.0761, -0.26, -0.0915], skirt11_2: [1.8, 0.33, 1.1, "skirt", 1, null, -0.1178, -0.26, -0.0642], skirt12_2: [1.8, 0.33, 1.1, "skirt", 1, null, -0.1471, -0.26, -0.0154], skirt13_2: [1.8, 0.33, 1.1, "skirt", 1, null, -0.122, -0.26, 0.0351], skirt14_2: [1.8, 0.33, 1.1, "skirt", 1, null, -0.0811, -0.26, 0.0657], skirt15_2: [1.6, 0.28, 1.8, "skirt", 1, null, -0.0405, -0.26, 0.0824], skirt00_3: [1.18, 0.22, 1.8, "skirt", 2, null, 0, -0.26, 0.061], skirt01_3: [1.18, 0.22, 1.8, "skirt", 2, null, 0.0266, -0.26, 0.0581], skirt02_3: [1.32, 0.26, 1.1, "skirt", 2, null, 0.0526, -0.26, 0.0464], skirt03_3: [1.32, 0.26, 1.1, "skirt", 2, null, 0.0738, -0.26, 0.0244], skirt04_3: [1.32, 0.26, 1.1, "skirt", 2, null, 0.0835, -0.26, -62e-4], skirt05_3: [1.32, 0.26, 1.1, "skirt", 2, null, 0.0525, -0.26, -0.0279], skirt06_3: [1.32, 0.26, 1.1, "skirt", 2, null, 0.0588, -0.26, -0.0649], skirt07_3: [5, 0.65, 0.4, "skirt", 2, null, 0.0294, -0.26, -0.0771], skirt08_3: [5, 0.65, 0.4, "skirt", 2, null, 0, -0.26, -0.0782], skirt09_3: [5, 0.65, 0.4, "skirt", 2, null, -0.0275, -0.26, -0.0724], skirt10_3: [1.32, 0.26, 1.1, "skirt", 2, null, -0.0543, -0.26, -0.0605], skirt11_3: [1.32, 0.26, 1.1, "skirt", 2, null, -0.0635, -0.26, -0.0325], skirt12_3: [1.32, 0.26, 1.1, "skirt", 2, null, -0.0925, -0.26, -62e-4], skirt13_3: [1.32, 0.26, 1.1, "skirt", 2, null, -0.0728, -0.26, 0.024], skirt14_3: [1.32, 0.26, 1.1, "skirt", 2, null, -0.0514, -0.26, 0.0452], skirt15_3: [1.18, 0.22, 1.8, "skirt", 2, null, -0.0266, -0.26, 0.0582], petti00: [2.05, 0.2, 2.8, "petti", 0, "skirt00_3", 0, -0.26, 0.061], petti01: [2.05, 0.2, 2.8, "petti", 0, "skirt01_3", 0.0266, -0.26, 0.0581], petti02: [2.05, 0.2, 2.8, "petti", 0, "skirt02_3", 0.0526, -0.26, 0.0464], petti03: [2.05, 0.2, 2.8, "petti", 0, "skirt03_3", 0.0738, -0.26, 0.0244], petti04: [2.05, 0.2, 2.8, "petti", 0, "skirt04_3", 0.0835, -0.26, -62e-4], petti05: [2.05, 0.2, 2.8, "petti", 0, "skirt05_3", 0.0525, -0.26, -0.0279], petti06: [2.05, 0.2, 2.8, "petti", 0, "skirt06_3", 0.0588, -0.26, -0.0649], petti07: [2.05, 0.2, 2.8, "petti", 0, "skirt07_3", 0.0294, -0.26, -0.0771], petti08: [2.05, 0.2, 2.8, "petti", 0, "skirt08_3", 0, -0.26, -0.0782], petti09: [2.05, 0.2, 2.8, "petti", 0, "skirt09_3", -0.0275, -0.26, -0.0724], petti10: [2.05, 0.2, 2.8, "petti", 0, "skirt10_3", -0.0543, -0.26, -0.0605], petti11: [2.05, 0.2, 2.8, "petti", 0, "skirt11_3", -0.0635, -0.26, -0.0325], petti12: [2.05, 0.2, 2.8, "petti", 0, "skirt12_3", -0.0925, -0.26, -62e-4], petti13: [2.05, 0.2, 2.8, "petti", 0, "skirt13_3", -0.0728, -0.26, 0.024], petti14: [2.05, 0.2, 2.8, "petti", 0, "skirt14_3", -0.0514, -0.26, 0.0452], petti15: [2.05, 0.2, 2.8, "petti", 0, "skirt15_3", -0.0266, -0.26, 0.0582], apron14: [2.35, 0.28, 2.1, "over", 0, "skirt14_2", -0.0811, -0.26, 0.0657], apron15: [2.35, 0.28, 2.1, "over", 0, "skirt15_2", -0.0405, -0.26, 0.0824], apron00: [2.35, 0.28, 2.1, "over", 0, "skirt00_2", 0, -0.26, 0.086], apron01: [2.35, 0.28, 2.1, "over", 0, "skirt01_2", 0.0406, -0.26, 0.0827], apron02: [2.35, 0.28, 2.1, "over", 0, "skirt02_2", 0.0841, -0.26, 0.0687], sash06_1: [2.2, 0.3, 2.4, "over", 0, "skirt06_1", 0.1037, -0.24, -0.126], sash07_1: [2.2, 0.3, 2.4, "over", 0, "skirt07_1", 0.0488, -0.24, -0.1401], sash09_1: [2.2, 0.3, 2.4, "over", 0, "skirt09_1", -0.0488, -0.24, -0.14], sash10_1: [2.2, 0.3, 2.4, "over", 0, "skirt10_1", -0.1027, -0.24, -0.1249], sash06_2: [1.55, 0.24, 2.4, "over", 1, "skirt06_2", 0.079, -0.26, -0.0944], sash07_2: [1.55, 0.24, 2.4, "over", 1, "skirt07_2", 0.0384, -0.26, -0.108], sash09_2: [1.55, 0.24, 2.4, "over", 1, "skirt09_2", -0.037, -0.26, -0.1047], sash10_2: [1.55, 0.24, 2.4, "over", 1, "skirt10_2", -0.0761, -0.26, -0.0915], hair00L_1: [2.52, 0.58, 1.25, "hair", 0, null, 0.0419, -0.1968, -0.047], hair00R_1: [2.52, 0.58, 1.25, "hair", 0, null, -0.0395, -0.1961, -0.0468], hair01L_1: [3.17, 0.58, 1.25, "hair", 0, null, 0.0224, -0.0962, -85e-4], hair01R_1: [3.17, 0.58, 1.25, "hair", 0, null, -0.0235, -0.0969, -0.0109], hair02L_1: [3.02, 0.58, 1.25, "hair", 0, null, 0.0554, -0.0994, -0.0348], hair02R_1: [3, 0.58, 1.25, "hair", 0, null, -0.0593, -0.0978, -0.0362], hair03L_1: [2.49, 0.58, 1.25, "hair", 0, null, 0.0781, -0.1648, -0.0532], hair03R_1: [2.48, 0.58, 1.25, "hair", 0, null, -0.0797, -0.1652, -0.0533], hair04L_1: [2.42, 0.58, 1.25, "hair", 0, null, 0.0784, -0.2047, -0.0538], hair04R_1: [2.42, 0.58, 1.25, "hair", 0, null, -0.0804, -0.2041, -0.0542], hair05L_1: [2.65, 0.58, 1.25, "hair", 0, null, 0.0364, -0.1639, -0.0718], hair05R_1: [2.66, 0.58, 1.25, "hair", 0, null, -0.0373, -0.1642, -0.0721], hair06L_1: [2.45, 0.58, 1.25, "hair", 0, null, 0.0713, -0.1865, -0.0504], hair06R_1: [2.46, 0.58, 1.25, "hair", 0, null, -0.07, -0.1849, -0.0509], hair07L_1: [2.46, 0.58, 1.25, "hair", 0, null, 0.0414, -0.2103, -0.0396], hair07R_1: [2.45, 0.58, 1.25, "hair", 0, null, -0.0413, -0.2102, -0.0415], hair08L_1: [2.73, 0.58, 1.25, "hair", 0, null, 0.0101, -0.1526, 0.0164], hair08R_1: [2.71, 0.58, 1.25, "hair", 0, null, -9e-3, -0.1548, 0.0147], hair09L_1: [3.14, 0.58, 1.25, "hair", 0, null, 0.0511, -0.0832, -0.0511], hair09R_1: [3.12, 0.58, 1.25, "hair", 0, null, -0.0551, -0.0817, -0.0512], hair10L_1: [2.75, 0.58, 1.25, "hair", 0, null, 0.0465, -0.1301, -0.0454], hair10R_1: [2.75, 0.58, 1.25, "hair", 0, null, -0.0474, -0.1304, -0.0463], hair00L_2: [1.89, 0.5, 1.25, "hair", 1, null, 0.1402, -0.123, -0.115], hair00R_2: [1.89, 0.5, 1.25, "hair", 1, null, -0.1384, -0.122, -0.1165], hair01L_2: [2.38, 0.5, 1.25, "hair", 1, null, 0.0606, -0.0661, -0.0466], hair01R_2: [2.38, 0.5, 1.25, "hair", 1, null, -0.0623, -0.0661, -0.0464], hair02L_2: [2.26, 0.5, 1.25, "hair", 1, null, 0.0944, -0.049, -0.0789], hair02R_2: [2.25, 0.5, 1.25, "hair", 1, null, -0.0956, -0.0481, -0.0791], hair03L_2: [1.87, 0.5, 1.25, "hair", 1, null, 0.134, -0.0953, -0.1253], hair03R_2: [1.86, 0.5, 1.25, "hair", 1, null, -0.1337, -0.0976, -0.1252], hair04L_2: [1.82, 0.5, 1.25, "hair", 1, null, 0.0925, -0.1859, -0.1274], hair04R_2: [1.81, 0.5, 1.25, "hair", 1, null, -0.0937, -0.1862, -0.1268], hair05L_2: [1.99, 0.5, 1.25, "hair", 1, null, 0.1051, -0.1646, 31e-4], hair05R_2: [1.99, 0.5, 1.25, "hair", 1, null, -0.1032, -0.1662, 29e-4], hair06L_2: [1.84, 0.5, 1.25, "hair", 1, null, 0.1117, -0.1617, -0.1039], hair06R_2: [1.84, 0.5, 1.25, "hair", 1, null, -0.1093, -0.1602, -0.1044], hair07L_2: [1.84, 0.5, 1.25, "hair", 1, null, 0.0999, -0.185, -0.0692], hair07R_2: [1.84, 0.5, 1.25, "hair", 1, null, -0.0977, -0.1858, -0.0705], hair08L_2: [2.04, 0.5, 1.25, "hair", 1, null, 0.0807, -0.1294, -0.0362], hair08R_2: [2.03, 0.5, 1.25, "hair", 1, null, -0.0819, -0.1309, -0.0361], hair09L_2: [2.35, 0.5, 1.25, "hair", 1, null, 0.0887, -0.064, -0.0376], hair09R_2: [2.34, 0.5, 1.25, "hair", 1, null, -0.0905, -0.0636, -0.0392], hair10L_2: [2.06, 0.5, 1.25, "hair", 1, null, 0.1052, -0.1078, -0.038], hair10R_2: [2.06, 0.5, 1.25, "hair", 1, null, -0.1041, -0.1094, -0.0359], hair00L_3: [1.45, 0.43, 1.25, "hair", 2, null, -0.0301, -0.1946, -81e-4], hair00R_3: [1.45, 0.43, 1.25, "hair", 2, null, 0.0325, -0.1937, -64e-4], hair01L_3: [1.83, 0.43, 1.25, "hair", 2, null, 0.0541, -0.0724, -0.0425], hair01R_3: [1.83, 0.43, 1.25, "hair", 2, null, -0.0544, -0.0735, -0.0427], hair02L_3: [1.74, 0.43, 1.25, "hair", 2, null, 0.0907, -0.0355, -0.0917], hair02R_3: [1.73, 0.43, 1.25, "hair", 2, null, -0.0889, -0.0386, -0.0924], hair03L_3: [1.44, 0.43, 1.25, "hair", 2, null, 0.1266, -0.0843, -0.1368], hair03R_3: [1.43, 0.43, 1.25, "hair", 2, null, -0.1232, -0.0866, -0.1394], hair04L_3: [1.4, 0.43, 1.25, "hair", 2, null, 0.0182, -0.2031, 0.0753], hair04R_3: [1.4, 0.43, 1.25, "hair", 2, null, -0.0157, -0.2057, 0.0737], hair05L_3: [1.53, 0.43, 1.25, "hair", 2, null, 0.0297, -0.1646, -0.0152], hair05R_3: [1.53, 0.43, 1.25, "hair", 2, null, -0.0278, -0.1645, -0.0174], hair06L_3: [1.41, 0.43, 1.25, "hair", 2, null, 0.1112, -0.1656, -0.0846], hair06R_3: [1.42, 0.43, 1.25, "hair", 2, null, -0.1094, -0.1636, -0.0855], hair07L_3: [1.42, 0.43, 1.25, "hair", 2, null, -0.0162, -0.2098, -0.0567], hair07R_3: [1.41, 0.43, 1.25, "hair", 2, null, 0.0181, -0.2109, -0.0547], hair08L_3: [1.57, 0.43, 1.25, "hair", 2, null, 0.0863, -0.1273, -0.0271], hair08R_3: [1.57, 0.43, 1.25, "hair", 2, null, -0.0883, -0.1281, -0.0288], hair09L_3: [1.81, 0.43, 1.25, "hair", 2, null, 0.0882, -0.0506, -0.0631], hair09R_3: [1.8, 0.43, 1.25, "hair", 2, null, -0.0866, -0.0544, -0.0639], hair10L_3: [1.58, 0.43, 1.25, "hair", 2, null, 0.1085, -0.076, -0.1004], hair10R_3: [1.58, 0.43, 1.25, "hair", 2, null, -0.1054, -0.0778, -0.1027], hair00L_4: [1.16, 0.38, 1.25, "hair", 3, null, 0.1146, -0.0753, -72e-4], hair00R_4: [1.16, 0.38, 1.25, "hair", 3, null, -0.118, -0.072, -73e-4], hair01L_4: [1.46, 0.38, 1.25, "hair", 3, null, -0.0316, -0.0939, -0.0173], hair01R_4: [1.46, 0.38, 1.25, "hair", 3, null, 0.0279, -0.0959, -0.0186], hair02L_4: [1.39, 0.38, 1.25, "hair", 3, null, -0.0177, -0.0951, 0.0127], hair02R_4: [1.39, 0.38, 1.25, "hair", 3, null, 0.0244, -0.0972, 0.0123], hair03L_4: [1.15, 0.38, 1.25, "hair", 3, null, -0.0815, -0.1485, 0.0596], hair03R_4: [1.15, 0.38, 1.25, "hair", 3, null, 0.0858, -0.1474, 0.0593], hair04L_4: [1.12, 0.38, 1.25, "hair", 3, null, 0.1032, -0.0895, -0.0625], hair04R_4: [1.12, 0.38, 1.25, "hair", 3, null, -0.0975, -0.0939, -0.0641], hair05L_4: [1.22, 0.38, 1.25, "hair", 3, null, 0.0407, -0.1118, -0.0158], hair05R_4: [1.23, 0.38, 1.25, "hair", 3, null, -0.0377, -0.1087, -0.0149], hair06L_4: [1.13, 0.38, 1.25, "hair", 3, null, -0.1053, -0.1127, 0.0679], hair06R_4: [1.13, 0.38, 1.25, "hair", 3, null, 0.1012, -0.1131, 0.068], hair07L_4: [1.13, 0.38, 1.25, "hair", 3, null, 0.1044, -0.1015, -0.0379], hair07R_4: [1.13, 0.38, 1.25, "hair", 3, null, -0.1107, -0.1007, -0.04], hair08L_4: [1.26, 0.38, 1.25, "hair", 3, null, 0.0552, -0.1422, -0.0276], hair08R_4: [1.25, 0.38, 1.25, "hair", 3, null, -0.0594, -0.1424, -0.0283], hair09L_4: [1.45, 0.38, 1.25, "hair", 3, null, -0.0248, -0.0866, -0.0154], hair09R_4: [1.44, 0.38, 1.25, "hair", 3, null, 0.0328, -0.0884, -0.0159], hair10L_4: [1.27, 0.38, 1.25, "hair", 3, null, -11e-4, -0.1382, -0.0374], hair10R_4: [1.27, 0.38, 1.25, "hair", 3, null, 4e-3, -0.1372, -0.0389], sideHairL_1: [2.9, 0.46, 1.3, "side", 0, null, -0.0203, -0.0477, 0.064], sideHairL_2: [2.2, 0.38, 1.3, "side", 1, null, 0.0195, -0.0524, 0.0579], sideHairL_3: [1.7, 0.32, 1.3, "side", 2, null, -88e-4, -0.0524, 0.0493], sideHairR_1: [2.9, 0.46, 1.3, "side", 0, null, 0.0208, -0.0522, 0.06], sideHairR_2: [2.2, 0.38, 1.3, "side", 1, null, -0.0204, -0.0461, 0.0636], sideHairR_3: [1.7, 0.32, 1.3, "side", 2, null, 9e-3, -0.0521, 0.0501], ahoge_1: [6.2, 0.17, 0.35, "ahoge", 0, null, -0.0457, 0.0582, 0.0402], ahoge_2: [5.4, 0.15, 0.35, "ahoge", 1, null, -0.061, -0.0431, 0.0679], ahoge_3: [4.6, 0.14, 0.35, "ahoge", 2, null, 7e-4, -0.0707, -84e-4], neckBowL: [3.4, 0.3, 1.3, "bow", 0, null, 0.02, -0.06, 0.054], frillL: [4.6, 0.24, 1.6, "frill", 0, null, 0.06, -0.035, -0], ribL: [4.2, 0.26, 1.5, "ribbon", 0, null, 0.049, -3e-3, -2e-3], neckBowR: [3.4, 0.3, 1.3, "bow", 0, null, -0.02, -0.06, 0.054], frillR: [4.6, 0.24, 1.6, "frill", 0, null, -0.06, -0.035, -0], ribR: [4.2, 0.26, 1.5, "ribbon", 0, null, -0.049, -3e-3, -2e-3] } };

// viewer/motion.mjs
var TAU = 2 * Math.PI;
var sat2 = (x, cap) => cap * Math.tanh(x / cap);
var profile = {
  jipi: [6.48, 4.17, 0.42, 0.865, 0.0145],
  jacket: [6.64, 4.28, 0.5, 0.885, 0.0147],
  gem: [6.65, 4.35, 0.56, 0.91, 0.0135],
  claude: [5.96, 3.5, 0.49, 0.96, 0.018],
  grok: [5.45, 2.86, 0.4, 1.04, 0.0235],
  deepseek: [5.74, 3.21, 0.455, 0.96, 0.019]
};
var sportProfile = {
  jipi: [6.77, 4.46, 0.48, 0.905, 0.0136],
  gem: [6.91, 4.6, 0.59, 0.97, 0.014],
  claude: [6.1, 3.65, 0.5, 0.99, 0.0175],
  grok: [5.74, 3.02, 0.45, 1.07, 0.0225],
  deepseek: [6, 3.49, 0.494, 0.99, 0.0185]
};
function joint(root, id, part, side = "C") {
  let name = "J_Bip_" + side + "_" + part;
  if (id === "deepseek" && !root.getObjectByName(name)) name = side === "C" ? part[0].toLowerCase() + part.slice(1) : (side === "L" ? "left" : "right") + part;
  return root.getObjectByName(name);
}
var Osc = class {
  constructor() {
    this.reset();
  }
  reset() {
    this.x = this.v = 0;
  }
  advance(force, hz, z, h, target = 0) {
    const w = hz * TAU;
    this.v += (force + (target - this.x) * w * w) * h;
    this.v /= 1 + 2 * z * w * h;
    this.x += this.v * h;
  }
};
function sensor(T, root, node, off, reference) {
  const last = new T.Vector3(), v = last.clone(), lastV = v.clone(), a = v.clone(), vel = v.clone(), now = v.clone(), local = v.clone();
  const start = node.getWorldQuaternion(new T.Quaternion()).invert().multiply(root.getWorldQuaternion(new T.Quaternion()));
  const orient = new T.Quaternion(), inv = orient.clone(), delta = orient.clone(), grav = v.clone(), rest = off.clone();
  if (reference) rest.add(reference);
  return { local, orient, inv, vel, grav, read(dt, snap, scale) {
    orient.setFromRotationMatrix(new T.Matrix4().extractRotation(node.matrixWorld)).multiply(start);
    inv.copy(orient).invert();
    now.copy(rest).multiplyScalar(scale).applyQuaternion(orient).add(v.setFromMatrixPosition(node.matrixWorld));
    if (snap) {
      lastV.setScalar(0);
      a.setScalar(0);
    } else if (dt > 1e-6) {
      v.subVectors(now, last).multiplyScalar(1 / (scale * dt)).clampLength(0, 16);
      a.lerp(local.subVectors(v, lastV).multiplyScalar(1 / dt).clampLength(0, 100), 1 - Math.exp(-dt * 38));
      lastV.copy(v);
    }
    last.copy(now);
    local.copy(a).applyQuaternion(inv);
    vel.copy(lastV).applyQuaternion(inv);
    grav.set(0, -9.81, 0).applyQuaternion(inv);
    grav.y += 9.81;
  } };
}
function createMotion(T, root, id, options = {}) {
  if (id === 'deepseek' && !options.bake && root.getObjectByName('J_Bip_C_Hips')?.userData.TideDrape === 9)
    return createTide(T, root, id, options, createMotionBase, deep_default.physics);
  return createMotionBase(T, root, id, options);
}
function createMotionBase(T, root, id, options = {}) {
  id = id.replace(/sport$/, "");
  if (!profile[id]) throw Error("Unknown rig " + id);
  const V = (...a) => new T.Vector3(...a), Q = () => new T.Quaternion(), by = (k) => root.getObjectByName(k);
  const reactive = !!joint(root, id, "UpperChest").userData.armFit && !!by("WorkoutTop") && (id === "gem" || id === "jipi");
  const [support, lag, zeta, drive, limit2] = reactive ? id === "jipi" ? [7.08, 3.82, 0.415, 0.955, 0.0152] : [7.12, 4.04, 0.475, 0.992, 0.0148] : by("WorkoutTop") && sportProfile[id] || profile[id];
  const c = joint(root, id, "UpperChest"), head = joint(root, id, "Head"), hips = joint(root, id, "Hips");
  const bake = !!options.bake, ext = !!options.external, live = !ext && !bake;
  const sleeve = ext ? sleeveDriver(T, root, id) : null;
  const deep = id === "deepseek", grok = id === "grok", basic = !deep && !grok;
  root.updateWorldMatrix(true, true);
  const bindRoot = root.getWorldQuaternion(Q()), Cinv = c.getWorldQuaternion(Q()).invert().multiply(bindRoot);
  const settings = { hair: 1, cloth: 1, bust: 1, ...options };
  const sport = !!by("WorkoutTop");
  const coupled = deep && sport && !!c.userData.linkedPanel;
  const common = V();
  const pleats = live && (id === "gem" || id === "claude" && !sport);
  const aux = pleats ? createCharacterPhysics(T, root, { bust: false, hair: false, jacket: false, jointFallback: false, authoredSeat: true, clearance: id === "claude" ? 0.012 : 0, hemGain: 1.16, air: 1.24 }) : ext && basic ? createCharacterPhysics(T, root, { bust: false, hairGain: 1.08, clearance: id === "claude" ? 0.012 : 0, hemGain: 1.12, air: 1.1 }) : null;
  // HIIT and song poses supply the legs but do not play the sheet's skirt
  // animation. Give the Wave hem a thigh-supported pose before inertia.
  const drape = deep && ext && !sport && (!options.__tide2 || hips.userData.TideWave === 1) ? longDress(T, root, hips) : null;
  const tide = !options.__tide2 && deep && !bake ? createDeepseekPhysics(T, root, deep_default.physics) : null;
  const lookup = /* @__PURE__ */ new Map(), joints = [], shapes = [], hems = [];
  function own(b, path, kind) {
    if (!b) return;
    let row = { b, path, kind, initial: b[path].clone(), old: b[path].clone() };
    joints.push(row);
    return row;
  }
  root.traverse((o) => {
    if (o.name) lookup.set(o.name, o);
    const j = o.morphTargetDictionary?.HemRise;
    if (j != null) hems.push({ o, j, old: [0, 0], y: new Osc(), x: new Osc(), probe: sensor(T, root, hips, V(0, 0.105, 0.044)) });
    const i = o.morphTargetDictionary?.DrapeLift_L;
    if (i != null) shapes.push({ o, i, old: Array(o.morphTargetDictionary.DrapeSupport != null ? 5 : 4).fill(0) });
  });
  const rib = joint(root, id, "Chest") || c, baseOrigin = c.getWorldPosition(V()), baseScale = root.getWorldScale(V()).x;
  const [height, reach, clearance] = {
    grok: sport ? [-0.142, 0.11, 37e-4] : [-0.108, 0.113, 31e-4],
    gem: sport ? [-0.104, 0.084, 46e-4] : [-0.111, 0.087, 49e-4],
    jipi: [sport ? -0.07 : -0.065, sport ? 0.082 : 0.077, sport ? 44e-4 : 49e-4],
    jacket: [-0.068, 0.082, 56e-4],
    claude: [-0.082, 0.078, sport ? 4e-3 : 43e-4],
    deepseek: [-0.066, sport ? 0.086 : 0.091, sport ? 4e-3 : 36e-4]
  }[id];
  const origin = V(), relative = V();
  const patch = (sign, lateral, rise, slope) => {
    const off = V(sign * lateral, height + rise, reach - rise * 0.56);
    const bind = rib.worldToLocal(off.clone().multiplyScalar(baseScale).applyQuaternion(bindRoot).add(baseOrigin));
    const normal = V(sign * (lateral - 0.035) * 4, slope, 1).normalize();
    return { off, bind, normal, shift: 0 };
  };
  const sides = [1, -1].map((sign) => {
    const k = "J_Sec_" + (sign === 1 ? "L" : "R") + "_Bust", p = by(k + "1"), f = by(k + "2");
    return {
      sign,
      contact: 0,
      pads: [patch(sign, 0.036, 3e-3, 0.83), patch(sign, 0.061, 0, 1.16), patch(sign, 0.088, 6e-3, 0.91)],
      probe: sensor(T, root, c, V(0.061 * sign, id === "jipi" ? sport ? -7e-3 : -3e-3 : id === "jacket" ? -6e-3 : -0.023, grok ? 0.119 : 0.105)),
      base: own(p, "position", "bust"),
      rotation: own(p, "quaternion", "bust"),
      tip: own(f, "position", "bust"),
      x: new Osc(),
      y: new Osc(),
      z: new Osc(),
      down: new Osc(),
      slide: new Osc(),
      depth: new Osc(),
      low: V(),
      up: V()
    };
  });
  const contact = armContact(T, root, c, (part, side) => joint(root, id, part, side), sides);
  const kneeFans = [];
  if (deep) for (const s of ["L", "R"]) {
    const shin = joint(root, id, "LowerLeg", s);
    for (const pct of [50, 75]) {
      const fan = by("J_Adj_" + s + "_LowerLegFan" + pct);
      if (shin && fan) kneeFans.push({ shin, inv: shin.quaternion.clone().invert(), j: own(fan, "quaternion", "leg"), t: pct / 100 });
    }
  }
  const rows = [], anchors = /* @__PURE__ */ new Map();
  function chain(b, domain, index, count, amplitude, freq, damp, side = 0, hem = false, bob = false) {
    if (pleats && hem) return;
    const pivot = domain === "hair" ? head : hips;
    const key = domain + ":" + side;
    if (!anchors.has(key)) {
      const start = live ? root : pivot;
      const height2 = live ? domain === "hair" ? 1.49 : 0.94 : 0;
      anchors.set(key, sensor(T, root, start, V(side * (domain === "hair" ? 0.076 : 0.105), height2, domain === "hair" ? -0.059 : 0.038)));
    }
    const cell = own(b, bob ? "position" : "quaternion", domain);
    const d = index / count;
    rows.push({
      b,
      cell,
      probe: anchors.get(key),
      x: new Osc(),
      z: new Osc(),
      side,
      hem,
      bob,
      domain,
      reach: amplitude * (0.35 + 0.65 * d),
      hz: freq * (1.27 - 0.42 * d),
      damp,
      depth: d
    });
  }
  if ((!aux || pleats) && !(live && deep)) {
    for (const [n, b] of lookup) {
      let m;
      if (m = /^Finish_Bob_(L|R|Back)$/.exec(n)) chain(b, "hair", 1, 1, 0.012, 4.12, 0.57, m[1] === "Back" ? 0 : m[1] === "L" ? 1 : -1, false, true);
      else if ((m = /^Sway_Hair_([LRB])(\d+)_(\d)$/.exec(n)) && +m[3] > 1) chain(b, "hair", +m[3], 4, m[2] === "42" ? 0.024 : 0.052, 2.89, 0.5, m[1] === "B" ? 0 : m[1] === "L" ? 1 : -1);
      else if (m = /^J_Sec_(Hair|Side)_([LR])_(\d)$/.exec(n)) chain(b, "hair", +m[3], 4, m[1] === "Hair" ? 0.083 : 0.029, 3.39, 0.5, m[2] === "L" ? 1 : -1);
      else if (m = /^J_Sec_([LR])_(Tail[ABC]?|Side)(\d)/.exec(n)) chain(b, "hair", +m[3], m[2] === "Tail" ? 7 : 5, m[2] === "Tail" ? 0.048 : m[2] === "Side" ? 0.017 : 0.028, m[2] === "Side" ? 4.55 : 3.13, 0.55, m[1] === "L" ? 1 : -1);
      else if (m = /^hair\d+([LR])_(\d)/.exec(n)) chain(b, "hair", +m[2], 4, 0.044, 2.84, 0.55, m[1] === "L" ? 1 : -1);
      else if (m = /^Sway_Jacket_(front|back|edge)_(left|right)_(\d)$/.exec(n)) chain(b, "cloth", +m[3], 2, m[1] === "edge" ? 0.022 : 0.078, 3.55, 0.59, m[2] === "left" ? 1 : -1);
      else if (m = /^J_Sec_Jacket_([LR])([ABCD])([12])$/.exec(n)) chain(b, "cloth", +m[3], 2, 0.072, 3.05, 0.53, m[1] === "L" ? 1 : -1);
      else if (m = /^J_Sec_([LR])_(Sleeve|Strap|Ribbon)(\d)$/.exec(n)) chain(b, "cloth", +m[3], 2, 0.041, 3.39, 0.61, m[1] === "L" ? 1 : -1);
      else if (m = /^Sway_Ribbon_(\d)_(\d)$/.exec(n)) chain(b, "cloth", +m[2], 2, 0.085, 3.95, 0.53, +m[1] ? 1 : -1);
      else if (m = /^J_Sec_Skirt_(\d+)_(3|4)$/.exec(n)) chain(b, "cloth", +m[2] - 2, 2, +m[2] === 3 ? 0.018 : 0.044, 2.85, 0.5, Math.sin(+m[1] * TAU / 24), true);
      else if (m = /^skirt(\d+)_(3)$/.exec(n)) chain(b, "cloth", 1, 1, 0.029, 2.68, 0.54, Math.sin(+m[1] * TAU / 16), true);
      else if (m = /^neckBow([LR])$/.exec(n)) chain(b, "cloth", 1, 1, 0.053, 4.04, 0.53, m[1] === "L" ? 1 : -1);
    }
  }
  let fresh = true, held = false;
  const acc = V(), v = V(), vec = V(), tmp = V(), rot = Q(), q = Q(), parent = Q(), r0 = Q(), pos = V(), oldPos = V(), oldQ = Q(), wind = V();
  function restore() {
    if (!held) return;
    for (const k of joints) k.b[k.path].copy(k.old);
    for (const { o, i, old } of shapes) for (let j = 0; j < old.length; j++) o.morphTargetInfluences[i + j] = old[j];
    for (const { o, j, old } of hems) {
      o.morphTargetInfluences[j] = old[0];
      o.morphTargetInfluences[j + 1] = old[1];
    }
    sleeve?.restore();
    contact?.restore();
    drape?.restore();
    aux?.restore();
    tide?.restore();
    held = false;
  }
  function reset() {
    restore();
    fresh = true;
    contact?.reset();
    aux?.reset();
    tide?.reset();
  }
  function update(dt, air) {
    if (held) throw Error("Call restore() before updating animation.");
    sleeve?.apply();
    root.updateWorldMatrix(true, true);
    const scale = root.getWorldScale(tmp).x;
    pos.setFromMatrixPosition(root.matrixWorld);
    root.getWorldQuaternion(r0);
    let snap = fresh || !(dt > 1e-7) || dt > 0.125 || oldPos.distanceTo(pos) > 0.55 * scale || r0.angleTo(oldQ) > 1.55;
    oldPos.copy(pos);
    oldQ.copy(r0);
    fresh = false;
    if (snap) dt = 0;
    const steps = Math.max(1, Math.ceil(dt * 120 - 1e-5)), h = dt / steps;
    if (air) wind.copy(air);
    else wind.setScalar(0);
    if (aux) {
      aux.settings.skirt = !!settings.cloth;
      aux.settings.jacket = !pleats && !!settings.cloth;
      aux.settings.hair = !pleats && !!settings.hair;
      aux.update(dt, wind);
    }
    if (tide) {
      if (snap) tide.reset();
      tide.wind.copy(wind);
      tide.gain = 0.77;
      tide.update(dt);
      for (const r2 of tide.rows) if (!(r2.kind === "hair" || r2.kind === "side" ? settings.hair : settings.cloth)) r2.b.quaternion.copy(r2.q);
    }
    drape?.update();
    for (const k of joints) k.old.copy(k.b[k.path]);
    for (const { o, i, old } of shapes) for (let j = 0; j < old.length; j++) old[j] = o.morphTargetInfluences[i + j];
    for (const { shin, inv, j, t } of kneeFans) {
      rot.copy(shin.quaternion).multiply(inv);
      j.b.quaternion.identity().slerp(rot, t).multiply(j.initial).normalize();
    }
    held = true;
    origin.setFromMatrixPosition(c.matrixWorld);
    const sharedDrop = (sides[0].down.x + sides[1].down.x) * 0.5;
    for (const s of sides) s.probe.read(dt, snap, scale);
    if (coupled) common.addVectors(sides[0].probe.local, sides[1].probe.local).multiplyScalar(0.5);
    for (const s of sides) {
      const { x, y, z, down, slide, depth, probe: p, up, low } = s;
      if (snap) for (const t of [x, y, z, down, slide, depth]) t.reset();
      acc.copy(p.grav).sub(p.local);
      if (coupled) acc.addScaledVector(p.local, 0.78).addScaledVector(common, -0.78);
      for (const pad of s.pads) {
        relative.copy(pad.bind).applyMatrix4(rib.matrixWorld).sub(origin).multiplyScalar(1 / scale).applyQuaternion(p.inv).sub(pad.off);
        pad.shift = sat2(relative.dot(pad.normal), 0.012);
      }
      for (let i = 0; i < steps; i++) {
        y.advance(drive * (acc.y + 0.055 * acc.z), support, 0.82, h);
        x.advance(0.41 * acc.x, support + 0.68, 0.77, h);
        z.advance(0.46 * acc.z - 0.084 * acc.y, support + 0.56, 0.79, h);
        const slack = Math.min(1, Math.abs(down.x) / limit2);
        const tension = (sport ? 0.16 : 0.11) * slack ** 2;
        let fy = 0, fz = 0, fx = 0;
        s.contact = 0;
        for (const pad of s.pads) {
          const n = pad.normal;
          const overlap = pad.shift - clearance - (n.y * down.x + n.z * depth.x + n.x * slide.x);
          if (overlap <= 0) continue;
          const speed = n.y * down.v + n.z * depth.v + n.x * slide.v;
          const area = overlap / (overlap + 28e-4);
          const response = area * (overlap * (sport ? 985 : 820) - Math.min(speed, 0) * 12) / s.pads.length;
          s.contact += area / s.pads.length;
          fy += n.y * response;
          fz += n.z * response;
          fx += n.x * response;
        }
        down.advance(fy + drive * ((grok ? 0.558 : reactive ? 0.575 : 0.49) * acc.y + 0.048 * acc.z), lag * (1 + tension), zeta + 0.056 * slack, h, 1.12 * y.x + 0.12 * sharedDrop);
        slide.advance(fx + (reactive ? 0.258 : 0.21) * acc.x, lag + 0.66, 0.56, h, 1.2 * x.x);
        depth.advance(fz + 0.215 * acc.z, lag + 0.56, 0.56, h, 1.22 * z.x - 0.164 * down.x);
      }
      let gain = settings.bust;
      low.set(sat2(slide.x, 88e-4), sat2(down.x, down.x < 0 ? limit2 : 0.84 * limit2), sat2(depth.x, 72e-4)).multiplyScalar(gain);
      up.set(sat2(x.x, 36e-4), sat2(y.x, limit2 * 0.43), sat2(z.x, 4e-3)).multiplyScalar(gain * (reactive ? 0.56 : 0.68));
      if (s.base) {
        s.base.b.position.copy(s.base.initial).add(v.copy(up).applyQuaternion(Cinv));
        rot.setFromEuler(new T.Euler(-low.y * 1.28, up.x * 1.2, s.sign * up.y * 0.54));
        q.copy(Cinv).multiply(rot).multiply(parent.copy(Cinv).invert());
        s.rotation.b.quaternion.copy(q).multiply(s.rotation.initial);
        s.base.b.updateWorldMatrix(false, false);
        if (s.tip) {
          s.base.b.getWorldQuaternion(parent).invert();
          v.subVectors(low, up);
          v.x += s.sign * sat2(-low.y * 0.082, 18e-4);
          v.applyQuaternion(p.orient).applyQuaternion(parent);
          s.tip.b.position.copy(s.tip.initial).add(v);
        }
      }
    }
    for (const { o, j, old, x, y, probe: p } of hems) {
      const w = o.morphTargetInfluences;
      old[0] = w[j];
      old[1] = w[j + 1];
      p.read(dt, snap, scale);
      if (snap) {
        x.reset();
        y.reset();
      }
      vec.copy(wind).applyQuaternion(p.inv).addScaledVector(p.vel, -0.55);
      for (let i = 0; i < steps; i++) {
        y.advance(-0.68 * p.local.y - 0.19 * p.local.z + 0.87 * Math.abs(vec.z), 4.42, 0.52, h);
        x.advance(-0.52 * p.local.x + 0.99 * vec.x, 3.86, 0.56, h);
      }
      w[j] = sat2(92 * y.x, 1) * settings.cloth;
      w[j + 1] = sat2(90 * x.x, 1) * settings.cloth;
    }
    const [l, r] = sides;
    for (const { o, i } of shapes) {
      const w = o.morphTargetInfluences;
      w[i] = l.low.y / 0.018;
      w[i + 1] = r.low.y / 0.018;
      w[i + 2] = (l.low.x + r.low.x) / 0.016;
      w[i + 3] = (l.low.z + r.low.z) / 0.018;
      if (o.morphTargetDictionary.DrapeSupport != null) w[i + 4] = (l.up.y + r.up.y) / 0.02;
    }
    for (const a of anchors.values()) a.read(dt, snap, scale);
    for (const row of rows) {
      const { b, probe: p, cell, x, z, hz, damp, reach: reach2, depth: d, hem, bob, side } = row;
      if (snap) {
        x.reset();
        z.reset();
      }
      const factor = live ? 1 : ext ? 0.94 : 0.58;
      vec.copy(wind).applyQuaternion(p.inv).addScaledVector(p.vel, live ? -0.65 : -0.18);
      const fx = -p.local.x + 0.16 * side * p.local.y + vec.x * 2.6;
      const fz = -p.local.z + (0.19 + 0.18 * d) * p.local.y + vec.z * 2.2;
      for (let i = 0; i < steps; i++) {
        x.advance(factor * fx, hz, damp, h);
        z.advance(factor * fz, hz, damp, h);
      }
      const mul = settings[row.domain] * (hem ? 0.78 : 1);
      b.parent.getWorldQuaternion(parent).invert();
      if (bob) {
        tmp.set(sat2(x.x, 0.012), sat2(-0.3 * z.x, 4e-3), sat2(z.x, 0.012)).multiplyScalar(mul);
        b.position.copy(cell.old).add(tmp.applyQuaternion(p.orient).applyQuaternion(parent));
      } else {
        const angleX = sat2(-z.x * 3.9, reach2) * mul, angleZ = sat2(x.x * 3.9, reach2) * mul;
        rot.setFromEuler(new T.Euler(angleX, hem ? angleZ * 0.33 : 0, angleZ));
        parent.multiply(p.orient);
        q.copy(parent).multiply(rot).multiply(parent.invert());
        b.quaternion.copy(q).multiply(cell.old).normalize();
      }
    }
    root.updateMatrixWorld(true);
    contact?.update(dt, scale, snap, settings.pressure ?? 1);
  }
  return { contact, restore, reset, update, settings, joints, shapes, hems, sides, rows, dispose: reset };
}

export { createMotion };
