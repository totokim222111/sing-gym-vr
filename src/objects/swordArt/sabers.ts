import * as T from 'three';
import {bladeGeometry,bladeShape,hiltGeometry,type BladePart} from './geometry';
import {artBatch} from './notes';
import type {ArtFinish} from './finish';
import {bladeLength,DEFAULT_BLADE,handTint,type Hand,type XYZ} from './types';
import type {SwordStrokes} from './strokes';
import {BLADE_RADIUS,DEFAULT_BLADE_STYLE,type BladeStyle} from '../swords/blades';

const mount=.117;
const up=new T.Vector3(0,1,0);
const S=bladeShape,R=BLADE_RADIUS;
/** GLSL float literal. */
const f=(x:number)=>{const s=String(+x.toFixed(6));return s.includes('.')||s.includes('e')?s:s+'.';};

/**
 * A tileable 128² noise texture (four independent gradient-noise channels, two octaves each), built once.
 * The flame scrolls it along the blade; its mipmaps filter the flame detail by pixel footprint.
 */
let noiseTexels:Uint8Array|undefined;
function noiseData(){
  if(noiseTexels)return noiseTexels;
  const size=128,out=new Uint8Array(size*size*4);
  const channel=(seed:number,periods:number[],weights:number[])=>{
    const values=new Float32Array(size*size);
    periods.forEach((period,o)=>{
      let state=(seed+o*7919)>>>0;const rand=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296;};
      const grads=new Float32Array(period*period*2);
      for(let i=0;i<period*period;i++){const a=rand()*Math.PI*2;grads[i*2]=Math.cos(a);grads[i*2+1]=Math.sin(a);}
      const dot=(cx:number,cy:number,dx:number,dy:number)=>{const g=(((cy%period)+period)%period*period+((cx%period)+period)%period)*2;return grads[g]*dx+grads[g+1]*dy;};
      const fade=(t:number)=>t*t*t*(t*(t*6-15)+10);
      for(let y=0;y<size;y++)for(let x=0;x<size;x++){
        const fx=x/size*period,fy=y/size*period,ix=Math.floor(fx),iy=Math.floor(fy),tx=fx-ix,ty=fy-iy,sx=fade(tx),sy=fade(ty);
        const a=dot(ix,iy,tx,ty)+(dot(ix+1,iy,tx-1,ty)-dot(ix,iy,tx,ty))*sx;
        const b=dot(ix,iy+1,tx,ty-1)+(dot(ix+1,iy+1,tx-1,ty-1)-dot(ix,iy+1,tx,ty-1))*sx;
        values[y*size+x]+=(a+(b-a)*sy)*weights[o];
      }
    });
    let lo=Infinity,hi=-Infinity;for(const v of values){lo=Math.min(lo,v);hi=Math.max(hi,v);}
    return values.map(v=>(v-lo)/(hi-lo));
  };
  const channels=[channel(11,[4,8],[1,.5]),channel(23,[8,16],[1,.5]),channel(37,[4,8],[1,.55]),channel(51,[8,16],[1,.5])];
  for(let i=0;i<size*size;i++)for(let c=0;c<4;c++)out[i*4+c]=Math.round(channels[c][i]*255);
  return noiseTexels=out;
}
function noiseTexture(){
  const t=new T.DataTexture(noiseData(),128,128,T.RGBAFormat,T.UnsignedByteType);
  t.wrapS=t.wrapT=T.RepeatWrapping;t.magFilter=T.LinearFilter;t.minFilter=T.LinearMipmapLinearFilter;
  t.generateMipmaps=true;t.colorSpace=T.NoColorSpace;t.needsUpdate=true;return t;
}

/** Uniform objects shared by the four blade materials. Colours are display (sRGB) values: see bladeMaterial. */
function bladeUniforms(){
  const display=(c:T.Color)=>c.clone().convertLinearToSRGB();
  return {seconds:{value:0},mint:{value:display(handTint.L)},coral:{value:display(handTint.R)},
    flow:{value:[new T.Vector4(),new T.Vector4()]},swing:{value:[new T.Vector3(),new T.Vector3()]},noise:{value:noiseTexture()}};
}
type BladeUniforms=ReturnType<typeof bladeUniforms>;

// Keep the emitter, axis and tip at the measured pose. A fixed 8.25 cm tube only
// 35 cm away would cover 13 degrees. Fit the light to about 2.3 degrees instead.
// Scale by the centreline depth (shared by both eyes for parallel views), never
// by a rim vertex or one eye's horizontal distance to the controller.
const focusVarying='varying vec4 focus;';
const vertexShader=`attribute float handIndex;
varying vec3 W,A,X;varying float L,h;
${focusVarying}
#ifdef FLAME
uniform vec4 flow[2];uniform vec3 swing[2];varying vec4 F;varying vec3 V;
#endif
void main(){
  mat4 m=modelMatrix*instanceMatrix;
  L=max(1e-4,length(m[1].xyz));X=m[1].xyz/L;A=m[3].xyz;h=handIndex;
  vec3 p=position;p.y=(p.y<.5?p.y:L-1.+p.y)/L;
  vec3 centre=(viewMatrix*vec4(A+X*(p.y*L),1.)).xyz;
  focus=vec4(centre.xy,-centre.z,clamp(-centre.z*.49,.115,1.));
  p.xz*=focus.w;
  vec4 w=m*vec4(p,1.);W=w.xyz;
  #ifdef FLAME
  F=handIndex<.5?flow[0]:flow[1];V=mat3(modelMatrix)*(handIndex<.5?swing[0]:swing[1]);
  #endif
  gl_Position=projectionMatrix*viewMatrix*w;
}`;
// Every blade fragment finds where its view ray passes the blade axis: u metres above the emitter and s metres
// to the side (signed). Radii are then exact for any view, so edges, glow and flame need no fine mesh.
const frameGLSL=`uniform vec3 mint,coral;uniform float seconds;
varying vec3 W,A,X;varying float L,h;
${focusVarying}
// Broad, continuous falloff near the line of sight. Read the incoming note
// through both beams when the hands cross. No extra mask, texture or draw.
float visibility(){
  float z=max(.04,focus.z);
  float eccentricity=dot(focus.xy,focus.xy)/(z*z);
  float centre=1.-smoothstep(.032,.28,eccentricity);
  return smoothstep(.065,.29,z)*(1.-.71*centre*(1.-smoothstep(.54,1.42,z)));
}
vec3 side;
void frame(out float u,out float s){
  vec3 v=normalize(W-cameraPosition),w0=cameraPosition-A;
  float b=dot(v,X),d=dot(v,w0),e=dot(X,w0),k=1./max(1e-4,1.-b*b);
  u=(e-b*d)*k;
  side=cross(X,v);side*=inversesqrt(max(1e-8,dot(side,side)));
  s=dot(w0+v*((b*e-d)*k),side)/focus.w;
}
// Beam core radius: the bloom from the emitter, then a slight taper to the rounded tip.
float coreRadius(float u){
  float tip=L-${f(S.tipRadius)};
  return u<${f(S.bodyStart)}?${f(S.rootRadius)}+${f(R-S.rootRadius)}*smoothstep(${f(S.bloomStart)},${f(S.bloomEnd)},u)
    :mix(${f(R)},${f(S.tipRadius)},clamp((u-${f(S.bodyStart)})/(tip-${f(S.bodyStart)}),0.,1.));
}
float shellRadius(float u,float outer){return ${f(S.shellRootRadius)}+(outer-${f(S.shellRootRadius)})*smoothstep(${f(S.shellStart)},${f(S.shellBloomEnd)},u);}
`;
const flickerGLSL=`(.985+.015*sin(seconds*28.+u*9.))`;

const fragment:Record<BladePart,string>={
  // White-hot centre, a saturated band to the edge (never darker toward it), a white-hot root at the emitter.
  beam:`${frameGLSL}
void main(){
  float u,s;frame(u,s);
  float tip=L-${f(S.tipRadius)},over=max(0.,u-tip);
  float a=clamp(length(vec2(s,over))/(over>0.?${f(S.tipRadius)}:coreRadius(u)),0.,1.);
  vec3 dye=mix(mint,coral,h),hot=mix(vec3(1.,1.,.97),dye,.08);
  vec3 c=mix(hot,min(dye*1.06+.03,1.),smoothstep(.30,.84,a));
  c=mix(c,hot,(1.-smoothstep(.012,.075,u))*(1.-a*a)*.85);
  gl_FragColor=vec4(c*${flickerGLSL},visibility());
}`,
  // Coloured light around the core, premultiplied: dense enough to tint a bright sky, falling off smoothly, and
  // gone before the shell's polygon edge, its narrow start at the emitter and the dome past the tip.
  halo:`${frameGLSL}
void main(){
  float u,s;frame(u,s);
  float tip=L-${f(S.tipRadius)},over=max(0.,u-tip);
  float dist=length(vec2(s,over)),edge=over>0.?${f(S.tipRadius)}:coreRadius(u);
  float shell=over>0.?${f(S.haloRadius)}:shellRadius(u,${f(S.haloRadius)});
  float glow=exp(-2.5*max(0.,dist-edge)/${f(R)})*smoothstep(.55,1.,dist/edge)
    *(1.-smoothstep(.66,.88,dist/shell))*smoothstep(-.006,.004,u);
  vec3 dye=mix(mint,coral,h);
  gl_FragColor=vec4(dye*(.82*glow)*${flickerGLSL},.74*glow)*visibility();
}`,
  // The white-hot rod inside the flame; the plasma shell covers its edge.
  flameCore:`${frameGLSL}
void main(){
  float u,s;frame(u,s);
  vec3 dye=mix(mint,coral,h);
  gl_FragColor=vec4(mix(vec3(1.,1.,.97),dye,.14),visibility());
}`,
  // Plasma: tongues scroll from the hilt to the tip and lick past the outline, dark gaps open and close in the
  // outer layer, the white core ripples. The swing shifts the flame toward the trailing side and speeds the flow.
  flame:`${frameGLSL}
uniform sampler2D noise;varying vec4 F;varying vec3 V;
void main(){
  float u,s;frame(u,s);
  // Saturated, luminous colours only: white-hot core, the hand colour, and its deeper hue (dye²) for the thin
  // outer plasma and the gaps, so coral never turns to brown soot and mint stays mint.
  vec3 dye=mix(mint,coral,h),deep=dye*dye,hotc=mix(vec3(1.,1.,.97),dye,.10);
  float env=mix(${f(.32*R)},${f(R)},smoothstep(-.004,.075,u))*mix(1.,.86,clamp(u/L,0.,1.));
  // The part of the swing seen across the view, growing from the grip. Behind the swing the tongues stream
  // longer and stretch out; ahead of it they are pressed flat. The white core stays centred on the axis.
  float lean=clamp(dot(V,side)*(u+${f(mount)})/(L+${f(mount)})/3.2,-1.,1.);
  float trail=max(0.,-lean*sign(s)),lead=max(0.,lean*sign(s));
  float capU=L-${f(.25*R)},over=max(0.,u-capU)*1.25;
  float dist=length(vec2(s,over)),a=dist/env;
  float fa=fwidth(a),detail=1.-smoothstep(.10,.42,fa);
  // Fire that rises outward from the core: noise scrolls outward (F.z, F.w) and toward the tip (F.x, F.y), and
  // tilts toward the tip as it leaves the core, so tongues are born at the core, lick past the outline and break
  // off. Each side of the blade reads its own half of the tile; the seam lies inside the white core.
  // Tongues are taller (outward) than wide; around the rounded end the along-blade coordinate wraps over the cap,
  // so tongues radiate from the tip instead of forming rings. One side reads the other half of the tile, reached
  // by a ramp inside the white heart rather than a jump, so no seam shows past the tip.
  float pick=.5*smoothstep(0.,${f(.3*R)},-s),stretch=1.-.45*trail;
  float along=min(u,capU)+atan(over,abs(s)+1e-5)*env;
  // The outward phase also climbs along the blade (a diagonal flow toward the tip), so tongues along the blade grow
  // and fall out of step and the blade's total light stays steady.
  vec4 na=texture2D(noise,vec2(along*4.0-F.x+pick-a*.14,a*.12*stretch+along*1.6-F.z));
  vec4 nb=texture2D(noise,vec2(along*9.0-F.y+pick-a*.30,a*.35*stretch+along*3.4-F.w));
  // A calm plasma sheath around the core, tongues outside it; the white core wavers along the blade.
  float edge=smoothstep(.22,.70,a)*detail;
  float heat=1.-a*.92+max(0.,a-.45)*(.40*trail-.18*lead)+((na.r*.68+nb.g*.32)-.5)*1.5*edge*(1.+.4*trail-.3*lead);
  float gap=smoothstep(.58,.72,na.b*.7+nb.a*.3)*smoothstep(.48,.78,a)*(1.-smoothstep(1.,1.3,a))*detail;
  heat-=gap*.34;
  float hot=heat+(na.g-.5)*.34*detail*(1.-smoothstep(.35,.75,a));
  // Luminance ramp so tongues read in mint as in coral: dim translucent tips, the plain hand colour, white core.
  vec3 c=mix(dye*.70,dye,smoothstep(.0,.30,hot));
  c=mix(mix(c,deep*.8,gap*.5),hotc,smoothstep(.58,.86,hot));
  float w=max(.03,fwidth(heat));
  float body=smoothstep(-w,w+.14,heat);
  float alpha=body*mix(.52,1.,smoothstep(.10,.45,hot))*(1.-gap*.35);
  float glow=exp(-3.*max(0.,-heat))*.24*(1.-body);
  // Nothing reaches the shell's polygon edge: its narrow start at the emitter, its side and the plume's ellipse.
  float plume=L-${f(S.plumeBase)};
  float shell=length(vec2(s/(u>plume?${f(S.flameRadius)}:shellRadius(u,${f(S.flameRadius)})),max(0.,u-plume)/${f(S.plumeLength)}));
  float fade=(1.-smoothstep(.68,.86,shell))*smoothstep(-.006,.006,u);
  gl_FragColor=vec4((c*alpha+dye*(glow+.18*body*(1.-alpha)))*fade,alpha*fade)*visibility();
}`,
};

/** One instanced mesh of a blade part for both hands; all parts share one instance matrix buffer. */
function bladeBatch(part:BladePart,uniforms:BladeUniforms,matrices:T.InstancedBufferAttribute){
  const g=bladeGeometry(part),solid=part==='beam'||part==='flameCore';
  const m=new T.ShaderMaterial({uniforms,vertexShader,fragmentShader:fragment[part],
    defines:part==='flame'||part==='flameCore'?{FLAME:''}:{},
    transparent:true,depthWrite:false,
    // Glow and plasma are premultiplied display colours: they can tint a bright sky and add light at once.
    blending:solid?T.NormalBlending:T.CustomBlending,blendSrc:T.OneFactor,blendDst:T.OneMinusSrcAlphaFactor,
    blendSrcAlpha:T.OneFactor,blendDstAlpha:T.OneMinusSrcAlphaFactor});
  // Each part is its own program, never shared by accident with another part or another style.
  m.customProgramCacheKey=()=>'sword-blade-'+part;
  g.setAttribute('handIndex',new T.InstancedBufferAttribute(new Float32Array([0,1]),1));
  const mesh=new T.InstancedMesh(g,m,2);mesh.instanceMatrix=matrices;mesh.frustumCulled=false;mesh.name='blade-'+part;
  mesh.renderOrder=solid?2:3;return mesh;
}

/** Seconds of path the swing ribbon keeps behind the blade. */
export const RIBBON_LIFE=.3;
/** Path segments one hand's ribbon may use (two triangles each). */
export const RIBBON_SEGMENTS=180;
const RIBBON_SAMPLES=48,RIBBON_PAIRS=RIBBON_SEGMENTS+16,RIBBON_INNER=.15,RIBBON_OUTER=1.025;
/** Tip speeds (m/s) over which the ribbon grows in, and the path length (m) per noise tile along the tip. */
const RIBBON_QUIET=2,RIBBON_FULL=5.5,RIBBON_TILE=1/2.2;
interface PoseSample{time:number;origin:T.Vector3;axis:T.Vector3;length:number;speed:number;gain:number;distance:number;cut:boolean}
const hermite=(out:T.Vector3,a:T.Vector3,ma:T.Vector3,b:T.Vector3,mb:T.Vector3,h:number,u:number)=>{
  const u2=u*u,u3=u2*u;
  return out.copy(a).multiplyScalar(2*u3-3*u2+1).addScaledVector(ma,h*(u3-2*u2+u)).addScaledVector(b,-2*u3+3*u2).addScaledVector(mb,h*(u3-u2));
};
const ribbonVertex=`attribute vec4 ribbon;attribute float ribbonPath;
varying vec4 Rb;varying float Pth;varying vec3 Wl;
void main(){Rb=ribbon;Pth=ribbonPath;Wl=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`;
// Light left along the swing, premultiplied display colours like the blades. Brightness at a point of the path
// depends only on its age and on the swing speed when the blade passed. It starts at the blade axis.
const ribbonFragment=`uniform vec3 mint,coral;uniform sampler2D noise;uniform float flame;
varying vec4 Rb;varying float Pth;varying vec3 Wl;
void main(){
  float age=Rb.x,v=Rb.y,gain=Rb.z;
  vec3 dye=Rb.w>.5?coral:mint;
  // One lookup of the blades' noise tile, anchored to the path: the flame ribbon's tail burns away along a
  // ragged front and its light is mottled; the beam ribbon ignores it.
  float n=texture2D(noise,vec2(Pth,v*1.25)).r;
  float front=flame*.45*(1.-n),life=clamp(1.-age,0.,1.);
  float burn=clamp((life-front)/(1.-front),0.,1.),fade=smoothstep(0.,1.,burn)*(.35+.65*burn);
  float k=gain*fade*(1.+.45*exp(-age*20.))*mix(1.,.72+.56*n,flame*.7);
  // Across: soft toward the hilt and building toward the tip, where the blade moved fastest; a thin line in the
  // hand colour (hot at its centre) on the tip's path; a soft rim just past it. Opacity stays at or under 0.10 per
  // layer: where a figure-eight folds four layers over a target they still cover it by at most 0.35.
  float line=exp(-pow((v-1.)/max(.010,1.2*fwidth(v)),2.));
  float body=v*v*smoothstep(0.,.4,v)*(1.-smoothstep(.96,${f(RIBBON_OUTER)},v));
  gl_FragColor=vec4(dye*(.62*body*k)+mix(dye,vec3(1.),.3*line)*(.50*line*min(k,1.1)),min(.10,(.12*body+.04*line)*k));
}`;
/**
 * The light a swung blade leaves along its path, both hands in one draw. Each hand keeps a ring of pose samples;
 * every frame its ribbon is rebuilt as a Hermite spline through them (emitter and blade direction, with time as
 * the knot), cut into sub-segments of at most about 3° of blade turn, from 15 % of the blade to just past the tip.
 */
class SwingRibbon {
  readonly mesh:T.Mesh<T.BufferGeometry,T.ShaderMaterial>;
  readonly uniforms;
  private samples=[0,1].map(()=>Array.from({length:RIBBON_SAMPLES},():PoseSample=>({time:-Infinity,origin:new T.Vector3(),axis:new T.Vector3(),length:1,speed:0,gain:0,distance:0,cut:true})));
  private head=[0,0];private count=[0,0];
  private quads=[new Uint16Array(RIBBON_SEGMENTS),new Uint16Array(RIBBON_SEGMENTS)];private quadCount=[0,0];
  private position:T.BufferAttribute;private ribbon:T.BufferAttribute;private path:T.BufferAttribute;private index:T.BufferAttribute;
  private chain=new Int16Array(RIBBON_SAMPLES);private steps=new Uint8Array(RIBBON_SAMPLES);
  private tangentO=Array.from({length:RIBBON_SAMPLES},()=>new T.Vector3());private tangentD=Array.from({length:RIBBON_SAMPLES},()=>new T.Vector3());
  private o=new T.Vector3();private d=new T.Vector3();private p=new T.Vector3();private q=new T.Vector3();private pair=0;
  constructor(shared:{mint:{value:T.Color};coral:{value:T.Color};noise:{value:T.Texture}}){
    this.uniforms={mint:shared.mint,coral:shared.coral,noise:shared.noise,flame:{value:0}};
    const g=new T.BufferGeometry(),vertices=2*2*RIBBON_PAIRS;
    const attr=(size:number)=>new T.BufferAttribute(new Float32Array(vertices*size),size).setUsage(T.DynamicDrawUsage);
    g.setAttribute('position',this.position=attr(3));g.setAttribute('ribbon',this.ribbon=attr(4));g.setAttribute('ribbonPath',this.path=attr(1));
    g.setIndex(this.index=new T.BufferAttribute(new Uint16Array(2*RIBBON_SEGMENTS*6),1).setUsage(T.DynamicDrawUsage));
    g.setDrawRange(0,0);
    const m=new T.ShaderMaterial({uniforms:this.uniforms,vertexShader:ribbonVertex,fragmentShader:ribbonFragment,
      transparent:true,depthWrite:false,side:T.DoubleSide,
      blending:T.CustomBlending,blendSrc:T.OneFactor,blendDst:T.OneMinusSrcAlphaFactor,blendSrcAlpha:T.OneFactor,blendDstAlpha:T.OneMinusSrcAlphaFactor});
    m.customProgramCacheKey=()=>'sword-ribbon';
    this.mesh=new T.Mesh(g,m);this.mesh.frustumCulled=false;this.mesh.renderOrder=4;this.mesh.name='blade-ribbon';this.mesh.visible=false;
  }
  /** Stores this frame's blade pose; a tracking gap (over 0.14 s) or a jump starts a new, unconnected run. */
  record(h:number,time:number,origin:T.Vector3,axis:T.Vector3,length:number){
    const ring=this.samples[h],last=this.count[h]?ring[this.head[h]]:undefined,dt=last?time-last.time:Infinity;
    let cut=!last||!(dt>=0&&dt<=.14),travel=0;
    if(last&&!cut){
      travel=this.p.copy(origin).addScaledVector(axis,length).distanceTo(this.q.copy(last.origin).addScaledVector(last.axis,last.length));
      if(origin.distanceTo(last.origin)>.5||(dt>0&&travel/dt>45))cut=true;
    }
    if(last&&!cut&&dt<.006){last.time=time;last.origin.copy(origin);last.axis.copy(axis);last.length=length;return;}
    // A clock that runs backwards (a seek or a replay) drops the history: those samples would sit in the future.
    if(dt<0)this.count[h]=0;
    const s=ring[this.head[h]=(this.head[h]+1)%RIBBON_SAMPLES];this.count[h]=Math.min(RIBBON_SAMPLES,this.count[h]+1);
    s.time=time;s.origin.copy(origin);s.axis.copy(axis);s.length=length;s.cut=cut;
    if(cut||!last){s.speed=0;s.gain=0;s.distance=0;return;}
    s.speed=last.speed+(travel/dt-last.speed)*(1-Math.exp(-dt/.025));
    s.gain=T.MathUtils.smoothstep(s.speed,RIBBON_QUIET,RIBBON_FULL);
    // The noise coordinate follows the tip's path; it restarts while the ribbon is dark, so it stays small.
    s.distance=s.gain===0&&last.gain===0?0:last.distance+travel;
  }
  /** Tip velocity over the last 60 ms (zero without history). */
  tipVelocity(h:number,out:T.Vector3){
    const ring=this.samples[h],n=this.count[h];out.set(0,0,0);if(!n)return out;
    const newest=ring[this.head[h]];let older=newest;
    // Never across a cut: a run's first sample is the oldest one that may be used.
    if(!newest.cut)for(let j=1;j<n;j++){const s=ring[(this.head[h]-j+RIBBON_SAMPLES)%RIBBON_SAMPLES];if(newest.time-s.time>.06)break;older=s;if(s.cut)break;}
    if(older===newest||newest.time-older.time<.004)return out;
    return out.copy(newest.origin).addScaledVector(newest.axis,newest.length).sub(this.p.copy(older.origin).addScaledVector(older.axis,older.length)).divideScalar(newest.time-older.time);
  }
  clear(h:number){this.count[h]=0;this.quadCount[h]=0;this.pack();}
  /** Rebuilds hand h's ribbon for the clock `time`. */
  build(h:number,time:number){
    const ring=this.samples[h],chain=this.chain;let n=0;
    // Newest first: every sample still inside the ribbon's life, and the first one past it (to clip the tail).
    for(let j=0;j<this.count[h];j++){
      const i=(this.head[h]-j+RIBBON_SAMPLES)%RIBBON_SAMPLES;chain[n++]=i;
      if(time-ring[i].time>=RIBBON_LIFE)break;
    }
    // Tangents (per second) from the neighbours in the same run; a cut sample starts its run.
    for(let k=0;k<n;k++){
      const s=ring[chain[k]],newer=k>0&&!ring[chain[k-1]].cut?ring[chain[k-1]]:s,older=k+1<n&&!s.cut?ring[chain[k+1]]:s;
      const span=Math.max(1e-4,newer.time-older.time);
      this.tangentO[k].subVectors(newer.origin,older.origin).divideScalar(span);this.tangentD[k].subVectors(newer.axis,older.axis).divideScalar(span);
    }
    // Sub-segments per interval: about 3° of blade turn or 3 cm of emitter travel each, within the budget.
    let total=0;
    for(let k=0;k+1<n;k++){
      const a=ring[chain[k]],b=ring[chain[k+1]];
      // Nothing where the swing was too slow at both ends, where the blade did not move (no invisible fill), or
      // across a cut.
      const turn=a.axis.angleTo(b.axis),move=a.origin.distanceTo(b.origin);
      this.steps[k]=a.cut||time-a.time>=RIBBON_LIFE||(a.gain===0&&b.gain===0)||(turn<.001&&move<.001)?0
        :Math.min(12,Math.max(1,Math.ceil(turn/.052),Math.ceil(move/.03)));
      total+=this.steps[k];
    }
    if(total>RIBBON_SEGMENTS)for(let k=0;k+1<n;k++)if(this.steps[k])this.steps[k]=Math.max(1,Math.floor(this.steps[k]*RIBBON_SEGMENTS/total));
    let quads=0;const quadList=this.quads[h];this.pair=0;
    let open=false;
    for(let k=0;k+1<n&&quads<RIBBON_SEGMENTS;k++){
      if(!this.steps[k]){open=false;continue;}
      const a=ring[chain[k]],b=ring[chain[k+1]],span=a.time-b.time;
      // The older end is clipped where the ribbon's life runs out.
      const end=Math.min(1,(RIBBON_LIFE-(time-a.time))/Math.max(1e-6,time-b.time-(time-a.time)));
      if(!open){if(!this.put(h,a.origin,a.axis,a.length,time-a.time,a.gain,a.distance))break;open=true;}
      for(let step=1;step<=this.steps[k]&&quads<RIBBON_SEGMENTS;step++){
        const w=Math.min(end,step/this.steps[k]),u=1-w;// u runs from the older sample (0) to the newer (1)
        hermite(this.o,b.origin,this.tangentO[k+1],a.origin,this.tangentO[k],span,u);
        hermite(this.d,b.axis,this.tangentD[k+1],a.axis,this.tangentD[k],span,u).normalize();
        quadList[quads]=this.pair-1;
        if(!this.put(h,this.o,this.d,b.length+(a.length-b.length)*u,time-(b.time+span*u),b.gain+(a.gain-b.gain)*u,b.distance+(a.distance-b.distance)*u))break;
        quads++;
        if(w>=end)break;
      }
      if(end<1)break;
    }
    this.quadCount[h]=quads;
    this.position.needsUpdate=this.ribbon.needsUpdate=this.path.needsUpdate=true;
    this.pack();
  }
  /** Appends one path point (an inner and an outer vertex) to hand h's block; false when the block is full. */
  private put(h:number,origin:T.Vector3,axis:T.Vector3,length:number,age:number,gain:number,distance:number){
    if(this.pair>=RIBBON_PAIRS)return false;
    const v=h*RIBBON_PAIRS+this.pair,u=distance/RIBBON_TILE+h*.37,inner=length*RIBBON_INNER,outer=length*(RIBBON_INNER+(1-RIBBON_INNER)*RIBBON_OUTER);
    this.position.setXYZ(2*v,origin.x+axis.x*inner,origin.y+axis.y*inner,origin.z+axis.z*inner);
    this.position.setXYZ(2*v+1,origin.x+axis.x*outer,origin.y+axis.y*outer,origin.z+axis.z*outer);
    this.ribbon.setXYZW(2*v,age/RIBBON_LIFE,0,gain,h);this.ribbon.setXYZW(2*v+1,age/RIBBON_LIFE,RIBBON_OUTER,gain,h);
    this.path.setX(2*v,u);this.path.setX(2*v+1,u);
    this.pair++;return true;
  }
  /** Writes both hands' quads into the one index buffer. */
  private pack(){
    const index=this.index.array as Uint16Array;let i=0;
    for(let h=0;h<2;h++){
      const base=2*h*RIBBON_PAIRS,list=this.quads[h];
      for(let k=0;k<this.quadCount[h];k++){
        const a=base+2*list[k];index[i++]=a;index[i++]=a+1;index[i++]=a+2;index[i++]=a+1;index[i++]=a+3;index[i++]=a+2;
      }
    }
    this.mesh.geometry.setDrawRange(0,i);this.index.needsUpdate=true;this.mesh.visible=i>0;
  }
  /** Triangles each hand's ribbon draws now. */
  triangles(h:number){return 2*this.quadCount[h];}
  dispose(){this.mesh.removeFromParent();this.mesh.geometry.dispose();this.mesh.material.dispose();}
}

/** Sparks and wisps that leave the flame blade on a fast swing, drawn into the shared strokes batch. */
interface Wisp{born:number;life:number;position:T.Vector3;velocity:T.Vector3}
const WISPS=12;

export class SwordSabers {
  readonly root=new T.Group();
  private hilt;
  private uniforms=bladeUniforms();
  private matrices=new T.InstancedBufferAttribute(new Float32Array(32),16).setUsage(T.DynamicDrawUsage);
  private blade=bladeBatch('beam',this.uniforms,this.matrices);private halo=bladeBatch('halo',this.uniforms,this.matrices);
  private flameCore=bladeBatch('flameCore',this.uniforms,this.matrices);private flame=bladeBatch('flame',this.uniforms,this.matrices);
  private ribbon=new SwingRibbon(this.uniforms);
  private form=new T.Object3D();private axis=new T.Vector3();
  private segments=[0,1].map(()=>({origin:new T.Vector3(),axis:new T.Vector3(),length:1,time:-Infinity}));
  private contact=new T.Vector3();private other=new T.Vector3();private spark=new T.Vector3();
  private normal=new T.Vector3();private spread=new T.Vector3();
  private sparkColor=new T.Color('#fff2ce');
  private measuredGrip=new T.Vector3();private measuredAxis=new T.Vector3();
  private measuredRotation=new T.Quaternion();private twist=new T.Quaternion();
  private measuredLength=1;
  private tracked=3;
  private style:BladeStyle=DEFAULT_BLADE_STYLE;
  /** Per hand: smoothed tip velocity (stage space, m/s), the clock of the last pose and the flame's four scroll offsets. */
  private velocity=[new T.Vector3(),new T.Vector3()];private lastPose=[-Infinity,-Infinity];
  private flow=[[0,0,0,0],[.21,.37,.53,.71]];
  private wisps=[0,1].map(()=>Array.from({length:WISPS},():Wisp=>({born:-Infinity,life:0,position:new T.Vector3(),velocity:new T.Vector3()})));
  private wispCursor=[0,0];private wispSeed=[0x2f6b1d,0x51c3a7];private wispDebt=[0,0];
  private scratch=new T.Vector3();private scratch2=new T.Vector3();private wispColor=new T.Color();
  /** Every blade mesh of both styles, so a loader can pre-compile them. */
  get warmMeshes():readonly T.Object3D[]{return [this.blade,this.halo,this.flameCore,this.flame,this.ribbon.mesh];}
  /** The swing ribbon (one mesh for both hands; it hides itself while it has nothing to draw). */
  get ribbonMesh():T.Object3D{return this.ribbon.mesh;}
  /** Triangles of one hand's swing ribbon in the last frame. */
  ribbonTriangles(hand:Hand){return this.ribbon.triangles(hand==='L'?0:1);}
  /** Switches the blade style; both styles' meshes exist from construction. */
  setStyle(style:BladeStyle){
    if(style!==this.style)for(const pool of this.wisps)for(const w of pool)w.born=-Infinity;
    this.style=style;this.ribbon.uniforms.flame.value=style==='flame'?1:0;this.applyVisibility();
  }
  constructor(finish:ArtFinish){
    this.hilt=artBatch(hiltGeometry(),finish,2);this.hilt.mesh.count=2;
    for(let i=0;i<2;i++){this.hilt.state.setXYZW(i,i,0,0,0);this.hilt.rotation.setXYZW(i,0,0,0,1);}
    // The beam core stays the first blade child (tests and callers read its instance matrix there).
    this.root.add(this.hilt.mesh,this.blade,this.halo,this.flameCore,this.flame,this.ribbon.mesh);
    // Hide untracked hands until the caller supplies a grip.
    this.hide('L');this.hide('R');
  }
  private applyVisibility(){
    const shown=this.tracked!==0,beam=this.style==='beam';
    this.hilt.mesh.visible=shown;
    this.blade.visible=this.halo.visible=shown&&beam;
    this.flameCore.visible=this.flame.visible=shown&&!beam;
  }
  hide(hand:Hand){
    const h=hand==='L'?0:1,o=this.form;
    const flag=1<<h;
    if(!(this.tracked&flag))return;
    this.tracked&=~flag;o.scale.setScalar(0);o.position.y=-1000;o.updateMatrix();
    this.hilt.mesh.setMatrixAt(h,o.matrix);this.blade.setMatrixAt(h,o.matrix);
    this.hilt.mesh.instanceMatrix.needsUpdate=this.matrices.needsUpdate=true;
    this.segments[h].time=-Infinity;this.ribbon.clear(h);
    this.velocity[h].set(0,0,0);this.uniforms.swing.value[h].set(0,0,0);this.lastPose[h]=-Infinity;
    for(const w of this.wisps[h])w.born=-Infinity;
    this.applyVisibility();
  }
  pose(hand:Hand,grip:XYZ,orientation:Readonly<{x:number;y:number;z:number;w:number}>,time:number,strokes:SwordStrokes,length=DEFAULT_BLADE){
    this.submit(hand,grip,orientation,time,strokes,bladeLength(length));
  }
  poseSegment(hand:Hand,base:XYZ,tip:XYZ,gripRotation:T.Quaternion,time:number,strokes:SwordStrokes){
    const axis=this.measuredAxis.subVectors(tip,base);
    this.measuredLength=axis.length();
    if(this.measuredLength<.001){this.hide(hand);return;}
    axis.multiplyScalar(1/this.measuredLength);
    this.measuredGrip.copy(base).addScaledVector(axis,-mount);
    this.twist.setFromUnitVectors(this.axis.copy(up).applyQuaternion(gripRotation),axis);
    this.measuredRotation.copy(gripRotation).premultiply(this.twist);
    this.submit(hand,this.measuredGrip,this.measuredRotation,time,strokes,this.measuredLength);
  }
  private submit(hand:Hand,grip:XYZ,orientation:Readonly<{x:number;y:number;z:number;w:number}>,time:number,strokes:SwordStrokes,len:number){
    const h=hand==='L'?0:1,o=this.form;
    this.tracked|=1<<h;
    this.applyVisibility();
    o.quaternion.set(orientation.x,orientation.y,orientation.z,orientation.w);
    this.axis.copy(up).applyQuaternion(o.quaternion);o.position.copy(grip);o.scale.setScalar(1);o.updateMatrix();
    this.hilt.mesh.setMatrixAt(h,o.matrix);this.hilt.mesh.instanceMatrix.needsUpdate=true;
    // A parked menu controller shows the grip's lit emitter. Overlapping beam
    // end caps at very short lengths would otherwise cover nearby controls.
    if(len<.19){
      o.position.y=-1000;o.updateMatrix();this.blade.setMatrixAt(h,o.matrix);this.matrices.needsUpdate=true;
      this.ribbon.clear(h);this.segments[h].time=this.lastPose[h]=-Infinity;
      this.velocity[h].set(0,0,0);this.uniforms.swing.value[h].set(0,0,0);
      return;
    }
    o.position.addScaledVector(this.axis,mount);o.scale.y=len;o.updateMatrix();
    this.blade.setMatrixAt(h,o.matrix);this.matrices.needsUpdate=true;
    this.uniforms.seconds.value=time;
    const segment=this.segments[h];
    segment.origin.copy(o.position);segment.axis.copy(this.axis);segment.length=len;segment.time=time;
    // The swing ribbon replaces the old flat trail panels (strokes now carry only wisps and crossing sparks).
    this.ribbon.record(h,time,o.position,this.axis,len);this.ribbon.build(h,time);
    this.track(h,time,len,o.position,strokes);
  }
  /** Tip velocity, flame flow and wisps for one hand. */
  private track(h:number,time:number,len:number,origin:T.Vector3,strokes:SwordStrokes){
    const v=this.ribbon.tipVelocity(h,this.scratch);
    const dt=Number.isFinite(this.lastPose[h])?T.MathUtils.clamp(time-this.lastPose[h],0,.1):0;this.lastPose[h]=time;
    const velocity=this.velocity[h];velocity.lerp(v,dt>0?1-Math.exp(-dt/.035):1);
    this.uniforms.swing.value[h].copy(velocity);
    // The flow scrolls toward the tip and runs faster with the swing; offsets wrap with the noise tile.
    const speed=Math.min(velocity.length(),9);
    // Along the blade (broad, fine) about 0.3 and 0.4 m/s at rest, outward about 5 body radii per second.
    const flow=this.flow[h],rates=[1.25+.45*speed,3.7+1.3*speed,.62+.16*speed,1.65+.42*speed];
    for(let i=0;i<4;i++)flow[i]=(flow[i]+dt*rates[i])%1;
    this.uniforms.flow.value[h].fromArray(flow);
    if(this.style!=='flame')return;
    // Fast swings shed a few wisps from the trailing side, drifting back and toward the tip.
    const pool=this.wisps[h],rand=()=>{this.wispSeed[h]=(Math.imul(this.wispSeed[h],1664525)+1013904223)>>>0;return this.wispSeed[h]/4294967296;};
    this.wispDebt[h]+=dt*42*T.MathUtils.smoothstep(speed,2.2,6.5);
    while(this.wispDebt[h]>=1){
      this.wispDebt[h]-=1;
      const w=pool[this.wispCursor[h]=(this.wispCursor[h]+1)%WISPS],along=.3+.7*rand(),lever=(along*len+mount)/(len+mount);
      const back=this.scratch2.copy(velocity).addScaledVector(this.axis,-velocity.dot(this.axis));
      const sideways=back.length();if(sideways<.2)continue;
      back.multiplyScalar(-1/sideways);
      w.position.copy(origin).addScaledVector(this.axis,along*len).addScaledVector(back,R*(.9+.4*rand()));
      w.velocity.copy(back).multiplyScalar(sideways*lever*(.22+.12*rand())).addScaledVector(this.axis,.5+.6*rand());
      w.velocity.x+=(rand()-.5)*.3;w.velocity.y+=(rand()-.5)*.3;w.velocity.z+=(rand()-.5)*.3;
      w.born=time;w.life=.15+.13*rand();
    }
    const tint=handTint[h?'R':'L'];this.wispColor.copy(tint).lerp(this.sparkColor,.25);
    for(const w of pool){
      const age=(time-w.born)/w.life;if(!(age>=0&&age<1))continue;
      const at=this.scratch.copy(w.position).addScaledVector(w.velocity,time-w.born);
      const tail=this.scratch2.copy(at).addScaledVector(w.velocity,-.06);
      strokes.line(at,tail,.0075*(1-age*.6),this.wispColor,.92*(1-age)*(1-age),.2);
    }
  }
  /** Optional. Submit once after both poses and before strokes.end(). */
  crossing(time:number,strokes:SwordStrokes){
    const [l,r]=this.segments;
    if(l.time!==time||r.time!==time)return;
    const cosine=l.axis.dot(r.axis),denom=1-cosine*cosine;
    if(denom<.03)return;
    this.other.subVectors(l.origin,r.origin);
    const dl=this.other.dot(l.axis),dr=this.other.dot(r.axis);
    const s=(cosine*dr-dl)/denom,t=dr+cosine*s;
    if(s<0||s>l.length||t<0||t>r.length)return;
    this.contact.copy(l.origin).addScaledVector(l.axis,s);this.other.copy(r.origin).addScaledVector(r.axis,t);
    // The blades touch when their axes come within two blade radii.
    if(this.contact.distanceToSquared(this.other)>(2*R)**2)return;
    this.contact.lerp(this.other,.5);
    // Sparks spray across both blades (along their common normal and the bisectors), long enough to clear them.
    this.normal.crossVectors(l.axis,r.axis).normalize();
    for(let j=0;j<6;j++){
      const a=j*2.40+.24*Math.sin(j+time*32),reach=R*(1.35+.75*(.5+.5*Math.sin(j*8+time*25)));
      this.spread.subVectors(l.axis,r.axis).normalize().multiplyScalar(Math.cos(a)*.8);
      this.spark.addVectors(l.axis,r.axis).normalize().multiplyScalar(Math.sin(a)*.8).add(this.spread).addScaledVector(this.normal,j%2?.65:-.65);
      this.spark.setLength(reach).add(this.contact);
      strokes.line(this.contact,this.spark,.0042,this.sparkColor,.91);
    }
  }
  dispose(){
    this.root.removeFromParent();this.hilt.mesh.geometry.dispose();this.hilt.mesh.dispose();
    for(const mesh of [this.blade,this.halo,this.flameCore,this.flame]){mesh.dispose();mesh.geometry.dispose();mesh.material.dispose();}
    this.ribbon.dispose();this.uniforms.noise.value.dispose();
  }
}
