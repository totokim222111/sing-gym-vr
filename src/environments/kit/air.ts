import * as T from 'three';
import {color, finish, seeded} from './core';
import type {EnvironmentPart, Motion} from './core';

type Air = 'frost' | 'coast' | 'pollen';
const profiles = {
  frost: {seed: 81, primary: '#ceefff', secondary: '#fff0c0', drift: .16, size: .054},
  coast: {seed: 32, primary: '#ffd3b7', secondary: '#f8efff', drift: .46, size: .078},
  pollen: {seed: 55, primary: '#fff1a2', secondary: '#ecfbff', drift: .28, size: .079},
};

/** Vertex-animated world-sized cards, one batch per environment. */
export function airMotes(kind: Air, clock: Motion): EnvironmentPart {
  const profile = profiles[kind], random = seeded(profile.seed), count = 78;
  const geo = new T.PlaneGeometry(1, 1);
  const variation = new Float32Array(count * 3);
  const mat = new T.ShaderMaterial({
    transparent: true, depthWrite: false,
    defines: {FROST: kind === 'frost' ? 1 : 0, PETALS: kind === 'coast' ? 1 : 0},
    uniforms: {time: clock.time, keyTint: color(profile.primary), lightTint: color(profile.secondary), drift: {value: profile.drift}},
    vertexShader: `
      uniform float time, drift;
      attribute vec3 mote;
      varying vec2 q;
      varying float light, turn, variant;
      void main() {
        float phase = mote.x + time * .73;
        vec3 centre = instanceMatrix[3].xyz;
        centre.x += sin(phase * .6) * drift * 1.8;
        centre.z += cos(phase * .37) * .7;
        centre.y += sin(phase) * .27;
        vec4 eye = modelViewMatrix * vec4(centre, 1.);
        float distanceFade = smoothstep(1.9, 4.5, -eye.z) * (1. - smoothstep(17., 33., -eye.z));
        light = distanceFade * (.43 + .57 * smoothstep(-.22, 1., sin(phase * 1.6)));
        turn = phase * .85;
        variant = mote.y;
        q = uv * 2. - 1.;
        eye.xy += position.xy * mote.z;
        gl_Position = projectionMatrix * eye;
      }`,
    fragmentShader: `
      uniform vec3 keyTint, lightTint;
      varying vec2 q;
      varying float light, turn, variant;
      void main() {
        float ca = cos(turn), sa = sin(turn);
        vec2 p = mat2(ca, -sa, sa, ca) * q;
        float a;
        #if FROST == 1
        vec2 d = abs(p);
        a = (1. - smoothstep(.4, .92, d.x + d.y)) * .6;
        a += (1. - smoothstep(.035, .22, min(d.x, d.y))) * (1. - smoothstep(.2, .95, max(d.x, d.y))) * .42;
        #elif PETALS == 1
        if (variant < .65) {
          p.y *= mix(1.8, 3.5, variant);
          a = 1. - smoothstep(.23, .9, dot(p, p) + p.x * .22);
        } else {
          vec2 spray = q * vec2(1.1, 2.6);
          float wisp = max(0., 1. - dot(spray, spray));
          a = wisp * wisp * .68;
        }
        #else
        p.x *= mix(1.35, .65, variant);
        p.y *= mix(1.05, 1.95, variant);
        float puff = max(0., 1. - dot(p,p));
        a = puff * puff;
        #endif
        gl_FragColor = vec4(mix(keyTint, lightTint, variant), a * light * .67);
        ${finish}
      }`,
  });
  const object = new T.InstancedMesh(geo, mat, count), matrix = new T.Matrix4();
  for (let i = 0; i < count; i++) {
    const side = i % 2 ? 1 : -1;
    const type = random(), depth = random(), altitude = random();
    const spray = kind === 'coast' && type >= .65;
    const z = spray ? -8 - depth * 12 : 2 - depth * 30;
    const height = spray ? -.45 + altitude * 1.55 : .48 + altitude * (kind === 'pollen' ? 5.3 : 3.5);
    matrix.makeTranslation(side * (1.6 + random() * 11), height, z);
    object.setMatrixAt(i, matrix);
    variation.set([random() * Math.PI * 2, type, profile.size * (.64 + type * 1.62)], i * 3);
  }
  geo.setAttribute('mote', new T.InstancedBufferAttribute(variation, 3));
  object.name = `air-${kind}`;
  object.frustumCulled = false;
  return {object, daylightObjects:[object], quality(q) { object.count = q === 'high' ? count : q === 'mid' ? Math.min(38,count) : 0; object.visible = object.count > 0; }};
}
