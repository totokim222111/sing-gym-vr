import * as T from 'three';
import {getSceneLook, lookFinish} from './sceneLook';
import type {FloorHeight, LookQuality} from './sceneLook';

const capacity = 112;
const deckRadius = 5.1;
const deckCenterZ = 1.5;
const shadows = new WeakMap<T.Group, FloorShadows>();

/** One transparent submission shared by punch notes, body notes and the player. */
export function floorShadows(stage: T.Group) {
  let batch = shadows.get(stage);
  if (!batch?.attached) { batch = new FloorShadows(stage); shadows.set(stage, batch); }
  return batch;
}

class FloorShadows {
  private readonly styles = new T.InstancedBufferAttribute(new Float32Array(capacity * 2), 2).setUsage(T.DynamicDrawUsage);
  private readonly spill=new T.InstancedBufferAttribute(new Float32Array(capacity*3),3).setUsage(T.DynamicDrawUsage);
  private night=false;
  private readonly matrix = new T.Matrix4();
  private readonly beat = {value: 0};
  private readonly tint = {value: new T.Color('#a8dfff')};
  private readonly mesh: T.InstancedMesh;
  private count = 0;
  private quality: LookQuality = 'high';
  private floor?: FloorHeight;
  get attached() { return this.mesh.parent === this.stage; }

  constructor(private readonly stage: T.Group) {
    const geo = new T.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    geo.setAttribute('shadowStyle', this.styles);geo.setAttribute('spill',this.spill);
    const material = new T.ShaderMaterial({
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1,
      uniforms: {beat: this.beat, tint: this.tint},
      vertexShader: `
        attribute vec2 shadowStyle;attribute vec3 spill;varying vec3 lightPool;
        varying vec2 local, deck;
        varying vec2 style;
        void main() {
          local = uv * 2. - 1.;
          vec4 p = instanceMatrix * vec4(position, 1.);
          deck = p.xz - vec2(0., 1.5);
          style = shadowStyle;lightPool=spill;
          gl_Position = projectionMatrix * modelViewMatrix * p;
        }`,
      fragmentShader: `
        uniform float beat;
        uniform vec3 tint;varying vec3 lightPool;
        varying vec2 local, deck, style;
        void main() {
          float r = length(local), opacity = 0.;
          vec3 c = vec3(.028, .041, .070);
          if(style.y>2.5){c=lightPool*1.22;opacity=style.x*max(0.,.70*exp(-5.2*r*r)+.30*exp(-19.*r*r)-.004);if(opacity<.003)discard;}
          else if (style.y > 1.5) {
            float offset = abs(r - mix(.54, .93, beat));
            float ring = 1. - smoothstep(.003, .012, offset);
            float haze = 1. - smoothstep(.010, .041, offset);
            c = mix(tint, vec3(.96,.97,.89), ring * .46);
            opacity = (ring * .63 + haze * .25) * (1. - beat) * mix(.46,1.,style.x);
          } else {
            float soft = 1. - smoothstep(.13, 1., r);
            opacity = style.x * soft * soft;
          }
          if (style.y > .5) opacity *= 1. - smoothstep(4.91, 5.1, length(deck));
          gl_FragColor = vec4(c, opacity);
          ${lookFinish}
        }`,
    });
    this.mesh = new T.InstancedMesh(geo, material, capacity);
    this.mesh.name = 'contact-shadows-and-beat-ring';
    this.mesh.count = 0;
    this.mesh.visible = false;
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    this.mesh.addEventListener('removed', () => this.mesh.dispose());
    stage.add(this.mesh);
  }

  begin(phase: number, headX: number, headZ: number) {
    const look = getSceneLook(this.stage);
    this.quality = look.quality;
    this.floor = look.floor;
    this.tint.value.copy(look.lighting.lookRim.value);
    this.count = 0;this.night=!!look.lighting.nightAmount.value;
    if(this.night)return;
    this.beat.value = phase;
    this.stamp(headX, .009, headZ, .79, .68, .49, 1);
    this.stamp(headX, .011, headZ, 3.45, 3.45, this.quality === 'low' ? 0 : 1, 2);
  }

  put(x: number, y: number, z: number, halfX: number, halfZ = halfX, strength = 1, tint?:T.Color) {
    if (strength <= .01 || this.count===capacity) return;
    const deckDistance = Math.hypot(x, z - deckCenterZ);
    const onDeck = deckDistance < deckRadius + .12;
    const position = this.stage.position;
    const floor = onDeck ? 0 : this.floor?.(x + position.x, z + position.z);
    if(this.night&&(!onDeck||!tint))return;
    if (floor === undefined || (!onDeck && this.quality === 'low')) return;
    const floorY = onDeck ? floor : floor - position.y;
    const h = Math.max(0, y - floorY);
    const spread = .16 + h * .13;
    const fade = onDeck ? 1 : 1 - T.MathUtils.smoothstep(-z, 9, 21);
    if(this.night&&tint){
      // Mint and coral need different spill exposure on the graphite surface.
      const gain=tint.g>tint.r?1.30:tint.g<tint.r*.40?.70:1.;
      this.spill.setXYZ(this.count,tint.r,tint.g,tint.b);
      this.stamp(x,.008,z,(halfX+spread*1.55)*.60,(halfZ+spread*2.1)*.60,strength*gain*.67/(1+h*.23),3);
      return;
    }
    this.stamp(x, floorY + (onDeck ? .008 : .024), z, halfX + spread, halfZ + spread,
      (.47 / (1 + h * .34)) * strength * fade, onDeck ? 1 : 0);
  }

  private stamp(x: number, y: number, z: number, sx: number, sz: number, opacity: number, style: number) {
    if (this.count === capacity) return;
    this.matrix.makeScale(sx, 1, sz).setPosition(x, y, z);
    this.mesh.setMatrixAt(this.count, this.matrix);
    this.styles.setXY(this.count++, opacity, style);
  }

  end() {
    this.mesh.count = this.count;
    this.mesh.visible = this.count > 0;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.styles.needsUpdate = true;this.spill.needsUpdate=true;
  }
}
