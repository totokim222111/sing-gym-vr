import * as T from 'three';

export const glassColor = {
  text: '#F4FBFF', edge: '#CFF8FF', mint: '#3FD6B0', coral: '#FF7A59', yellow: '#FFD45A',
  tint: '#0C2230', dark: '#071923',
};

export const glassIntro = .15;
export const glassReveal = (age: number) => 1 - (1 - T.MathUtils.clamp(age / glassIntro, 0, 1)) ** 3;
export const glassScale = (reveal: number) => .92 + .08 * reveal;
export const glassBob = (time: number) => .003 * Math.sin(time * Math.PI / 2);
export const boardRadius = 5.5;

/** Preserve the canvas x coordinate so drawing and input use the same pixels. */
export function glassDepth(x: number, radius = boardRadius) {
  return radius - Math.sqrt(Math.max(0, radius * radius - x * x));
}

export function glassRayDistance(origin: T.Vector3Like, direction: T.Vector3Like, radius: number) {
  if (direction.z >= -.0001) return Infinity;
  if (!radius) return -origin.z / direction.z;
  const z = origin.z - radius;
  const a = direction.x ** 2 + direction.z ** 2;
  const b = origin.x * direction.x + z * direction.z;
  const discriminant = b ** 2 - a * (origin.x ** 2 + z ** 2 - radius ** 2);
  if (discriminant < 0) return Infinity;
  const distance = (Math.sqrt(discriminant) - b) / a;
  return z + distance * direction.z <= 0 ? distance : Infinity;
}

const panoramas = {
  lake: { kind: 1, radius: 300, height: 230, center: 55 },
  coast: { kind: 2, radius: 570, height: 0, center: 0 },
  isles: { kind: 1, radius: 340, height: 330, center: 65 },
};

type Panorama = keyof typeof panoramas;
type CachedTexture = { texture: T.Texture; users: number; loaded: boolean };
const cache = new Map<Panorama, CachedTexture>();
const empty = new T.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
empty.needsUpdate = true;

function acquire(id: Panorama) {
  let entry = cache.get(id);
  if (!entry) {
    const image = new Image();
    const texture = new T.Texture(image);
    texture.name = 'glass:frost-' + id;
    texture.colorSpace = T.SRGBColorSpace;
    texture.wrapS = T.RepeatWrapping;
    texture.generateMipmaps = false;
    texture.minFilter = T.LinearFilter;
    const pending = { texture, users: 0, loaded: false };
    image.onload = () => {
      if (!pending.users) return;
      pending.loaded = true;
      texture.needsUpdate = true;
    };
    image.src = new URL(`ui/glass/${id}.webp`, document.baseURI).href;
    entry = pending;
    cache.set(id, entry);
  }
  entry.users++;
  return entry;
}

/** A scene-local selection with shared GPU textures. Observe the live scene so VR
 * environment switches and level reloads use the same source without host plumbing. */
export class GlassPanorama {
  private id?: Panorama;
  private entry?: CachedTexture;
  readonly uniforms = {
    uGlassPanorama: { value: empty as T.Texture },
    uGlassProjection: { value: new T.Vector4() },
    uGlassDaylight: { value: 0 },
  };

  update(scene: T.Scene) {
    this.uniforms.uGlassDaylight.value=Number(scene.userData.flowDay===true);
    let id: Panorama | undefined;
    for (const object of scene.children) {
      const name = object.name;
      if (name.startsWith('environment-') && Object.hasOwn(panoramas, name.slice(12))) {
        id = name.slice(12) as Panorama;
        break;
      }
    }
    if (id !== this.id) {
      this.dispose();
      if (id) this.entry = acquire(id);
      this.id = id;
    }
    if (id && this.entry?.loaded) {
      const { kind, radius, height, center } = panoramas[id];
      this.uniforms.uGlassProjection.value.set(kind, radius, height, center);
      this.uniforms.uGlassPanorama.value = this.entry.texture;
    }
  }

  dispose() {
    if (this.entry && this.id && --this.entry.users === 0) {
      this.entry.texture.dispose();
      cache.delete(this.id);
    }
    this.entry = undefined;
    this.id = undefined;
    this.uniforms.uGlassProjection.value.set(0, 0, 0, 0);
    this.uniforms.uGlassPanorama.value = empty;
  }
}

export const glassFragment = `
uniform sampler2D uGlassPanorama;
uniform vec4 uGlassProjection;
uniform float uGlassDaylight;
const vec3 arEdge=vec3(.624,.939,1.);
const vec3 arBase=vec3(.0037,.0091,.0145);

float arRoundBox(vec2 q,vec2 halfSize,float radius){
  vec2 p=abs(q)-halfSize+radius;
  return length(max(p,0.))+min(max(p.x,p.y),0.)-radius;
}
vec3 arFrost(vec3 world){
  vec3 ray=normalize(world-cameraPosition);
  vec3 result=arBase;
  if(uGlassProjection.x>.5){
    float u=.5+atan(ray.x,-ray.z+1.e-7)/6.2831853;
    float v=.115+atan(ray.y,length(ray.xz))/.95*.885;
    if(uGlassProjection.x<1.5){
      // Project from the eye to the same world cylinder as the far artwork.
      float a=dot(ray.xz,ray.xz),b=dot(cameraPosition.xz,ray.xz);
      float radius=uGlassProjection.y;
      float t=(-b+sqrt(max(0.,b*b-a*(dot(cameraPosition.xz,cameraPosition.xz)-radius*radius))))/max(.0001,a);
      vec3 distant=cameraPosition+ray*t;
      u=.5-atan(distant.x,-distant.z+1.e-7)/6.2831853;
      v=.5+(distant.y-uGlassProjection.w)/uGlassProjection.z;
    }
    result+=texture2D(uGlassPanorama,vec2(fract(u),clamp(v,.02,.98))).rgb*vec3(.012,.018,.024);
  }
  return result;
}

vec4 arGlass(vec2 q,vec2 halfSize,float sd,vec3 world,float time,float intro,float opacity,float bracket,vec3 edge){
  opacity=mix(opacity,max(opacity,.86),uGlassDaylight);
  float meter=clamp(distance(world,cameraPosition),.55,6.);
  float aa=max(fwidth(sd)*.6,.00035);
  float line=1.-smoothstep(.0006*meter,.0006*meter+aa,abs(sd));
  float corners=smoothstep(.87,.97,abs(q.x)/halfSize.x)*smoothstep(.69,.87,abs(q.y)/halfSize.y);
  float glow=max(0.,1.-abs(sd)/(.008*meter));
  glow*=glow*.21;
  float body=1.-smoothstep(-aa,aa,sd);
  float top=halfSize.y-q.y;
  float reflection=exp(-pow((top-.008*meter)/(.0027*meter),2.))*
    (1.-smoothstep(.0,halfSize.x*.92,abs(q.x+halfSize.x*.28)));
  float scanPeriod=.006*meter;
  float scan=1.-smoothstep(.09,.38,abs(fract(q.y/scanPeriod)-.5));
  scan*=1.-smoothstep(.2,.75,fwidth(q.y)/scanPeriod);
  float phase=fract(time/6.);
  float sweep=exp(-pow((q.y/halfSize.y-(phase*15.-1.3))*9.,2.))*step(phase,.17);
  float opening=exp(-pow((abs(q.y)/halfSize.y-intro)*22.,2.))*(1.-step(.999,intro));
  vec3 tint=arFrost(world)+arEdge*(scan*.007+reflection*.067+sweep*.009+opening*.12);
  vec2 corner=halfSize-abs(q)-.005*meter;
  vec2 arm=min(vec2(.022*meter),halfSize*.24);
  float elbow=min(max(abs(corner.x),max(-corner.y,corner.y-arm.y)),
    max(abs(corner.y),max(-corner.x,corner.x-arm.x)));
  float keyline=bracket*(1.-smoothstep(.0004*meter,.0004*meter+aa,elbow));
  float frame=min(1.,line*(.75+corners*.25*bracket)+glow+keyline*.62);
  float alpha=frame+body*opacity*(1.-frame);
  vec3 color=mix(tint,edge,frame/max(alpha,.001));
  return vec4(color,alpha);
}

vec4 arOver(vec4 ink,vec4 glass){
  float alpha=ink.a+glass.a*(1.-ink.a);
  return vec4((ink.rgb*ink.a+glass.rgb*glass.a*(1.-ink.a))/max(alpha,.001),alpha);
}
`;
