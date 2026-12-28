import * as T from 'three';
import { color, finish, mistRibbon, seeded, skyDome } from '../kit';
import type { EnvironmentPart, Motion } from '../kit';
import type { LightingPalette } from '../../render/sceneLook';

export const SUN=[-.41682,.16505,-.89388] as const;

export function dawnSky(clock:Motion,painting:T.Mesh,lighting:LightingPalette):EnvironmentPart {
  const part=skyDome({top:'#62b5f5',horizon:lighting.fog,bottom:'#8dcbe3',sunDirection:SUN,sunRadius:17,sunColor:'#ffe3a3',raySize:204,rayStrength:.145},clock);
  const disk=(part.object as T.Group).children[1] as T.Mesh;
  (disk.material as T.Material).dispose();
  // The matte is opaque and owns the skyline. Sample it at the disk's ray so
  // the sun emerges behind blue ridges, rather than floating on their faces.
  disk.material=new T.ShaderMaterial({depthWrite:false,uniforms:{map:(painting.material as T.ShaderMaterial).uniforms.map},
    vertexShader:`varying vec3 vWorld;void main(){vec4 p=modelMatrix*vec4(position,1.);vWorld=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}`,
    fragmentShader:`uniform sampler2D map;varying vec3 vWorld;void main(){
      vec2 q=vec2(.5+atan(vWorld.x,-vWorld.z)/6.283185,.5+(vWorld.y/length(vWorld.xz)*300.-55.)/230.);
      vec3 c=texture2D(map,q).rgb;if(c.r<c.b*.94)discard;
      gl_FragColor=vec4(1.,.89,.53,1.);${finish}}`});
  return part;
}

/** Local sunrise warmth; keep the existing panoramic painting and wrap seam. */
export function warmPanorama(mesh:T.Mesh):void {
  const m=mesh.material as T.ShaderMaterial;
  m.fragmentShader=m.fragmentShader.replace('gl_FragColor=vec4(c,alpha);',`
    vec2 solar=vec2((q.x-.43056)*8.2,q.y-.478);
    float glow=exp(-dot(solar,solar)*52.);
    c=mix(c,vec3(1.,.67,.27),glow*.32);
    gl_FragColor=vec4(c,alpha);`);
}

/** A veiled summer sun: a soft-edged disk melting into its own glow, in one additive card. */
export function softSun(dome:EnvironmentPart):void {
  const [,disk,halo]=dome.object.children as T.Mesh<T.BufferGeometry,T.ShaderMaterial>[];
  disk.removeFromParent();disk.geometry.dispose();(disk.material as T.Material).dispose();
  dome.daylightObjects=[halo];
  halo.material.fragmentShader=`uniform vec3 tint;uniform float pulse;varying vec2 vUv;
    void main(){
      vec2 p=vUv*2.-1.;float r=length(p);if(r>1.)discard;
      float rim=1.-r;rim*=rim;
      float core=1.-smoothstep(.040,.066,r),bloom=exp(-r*21.),veil=exp(-r*5.2)*rim;
      gl_FragColor=vec4(mix(tint*vec3(1.,.93,.78),vec3(1.,.985,.94),core),clamp(core+bloom*.62+veil*.30*pulse,0.,1.));${finish}}`;
}

/** Broken golden wavelets over the reflection. Physical water stays kit-owned. */
export function goldenPath(waterPart:EnvironmentPart,sun:readonly [number,number,number]=SUN,stereo=false):void {
  const surface=(waterPart.object as T.Group).children[0] as T.Mesh;
  const surfaceMat=surface.material as T.ShaderMaterial;
  surfaceMat.fragmentShader=surfaceMat.fragmentShader.replace('(.11+sparkle*.7)','(.05+sparkle*.18)');
  const highlight=(waterPart.object as T.Group).children[1] as T.Mesh;
  const material=highlight.material as T.ShaderMaterial;
  material.blending=T.NormalBlending;
  waterPart.additiveMeshes=[];
  // Bound the expensive fragment math to the widening reflection path.
  const positions:number[]=[],sx=sun[0],sz=sun[2],indices:number[]=[];
  for(let i=0;i<5;i++){
    const along=[1.5,5,24,110,260][i],width=.55+along*.085;
    for(const side of [-1,1])positions.push(sx*along-sz*width*side,0,sz*along+sx*width*side);
    if(i<4){const j=i*2;indices.push(j,j+2,j+1,j+1,j+2,j+3);}
  }
  const pathGeo=new T.BufferGeometry();
  pathGeo.setAttribute('position',new T.Float32BufferAttribute(positions,3));pathGeo.setIndex(indices);
  highlight.geometry.dispose();highlight.geometry=pathGeo;material.side=T.DoubleSide;material.forceSinglePass=true;
  material.fragmentShader=`uniform float time,pulse;uniform vec3 sun;varying vec3 vWorld;
  float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
  float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);}
  void main(){vec2 q=vWorld.xz;float d=length(q);vec2 s=normalize(sun.xz);
    float across=dot(q,vec2(-s.y,s.x));float along=dot(q,s);float width=.3+d*.055;
    float lateral=across/width;
    float path=exp(-lateral*lateral*1.8)*smoothstep(1.5,5.,along);
    float fine=noise(vec2(across*2.2,along*14.+time*.22));
    float broad=noise(vec2(across*.7,along*3.-time*.18));
    float shard=smoothstep(.62,.86,fine)*smoothstep(.32,.64,broad)*(1.-smoothstep(.4,1.4,14.*fwidth(along)));
    float a=path*(.35+shard*.5)*pulse*(1.-smoothstep(180.,260.,along));
    vec3 gold=mix(vec3(1.,.55,.12),vec3(1.,.94,.55),shard);
    gl_FragColor=vec4(gold,a);${finish}}`;
  highlight.name='broken-golden-dawn-path';
  // Uneven, individually breathing glints avoid a regular striped carpet.
  const geo=new T.PlaneGeometry(1,1);geo.rotateX(-Math.PI/2);
  const count=480,phases=new Float32Array(count),rand=seeded(287);
  for(let i=0;i<count;i++)phases[i]=rand()*Math.PI*2;
  geo.setAttribute('glintPhase',new T.InstancedBufferAttribute(phases,1));
  const mat=new T.ShaderMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
    uniforms:{time:material.uniforms.time},
    vertexShader:`uniform float time;attribute float glintPhase;varying float shine;varying vec2 vUv;
      void main(){vUv=uv;shine=.1+.9*pow(max(0.,sin(time*1.2+glintPhase)),3.);
      gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 vUv;varying float shine;void main(){
      vec2 q=abs(vUv-.5)*2.;float a=(1.-q.x)*(1.-q.y)*shine*.92;
      a*=1.-smoothstep(.45,1.65,length(fwidth(vUv)));
      gl_FragColor=vec4(1.,.76,.24,a);${finish}}`});
  const glints=new T.InstancedMesh(geo,mat,count),m=new T.Object3D();
  for(let i=0;i<count;i++){
    const d=3+Math.pow(rand(),1.65)*190,across=(rand()-.5)*2*(.2+d*.031);
    m.position.set(sx*d-sz*across,-.487,sz*d+sx*across);
    m.rotation.y=-.436;m.scale.set((.08+d*.009)*(.5+rand()*1.7),1,.01+d*.0004);
    m.updateMatrix();glints.setMatrixAt(i,m.matrix);
  }
  glints.frustumCulled=false;glints.renderOrder=-19;glints.name='individual-gold-wavelet-glints';waterPart.object.add(glints);
  waterPart.daylightObjects=[highlight,glints];
  waterPart.quality=q=>{highlight.visible=q!=='low';glints.visible=q!=='low';glints.count=q==='low'?0:stereo||q==='mid'?168:count;};
}

/** Keep kit's small ribbon geometry, with organic low banks drifting within it. */
export function lakeMist(o:Parameters<typeof mistRibbon>[0],clock:Motion):EnvironmentPart {
  const part=mistRibbon(o,clock),mesh=part.object as T.Mesh,mat=mesh.material as T.ShaderMaterial;
  mat.forceSinglePass=true;
  mat.fragmentShader=`uniform float time,alpha;uniform vec3 tint;varying vec2 vUv;
    void main(){float x=vUv.x+time*.00035;
      float crest=.43+.11*sin(x*19.+time*.012)+.07*sin(x*47.-time*.018);
      float edge=(vUv.y-crest)/.23;float body=exp(-edge*edge);
      float puffs=.65+.2*sin(x*31.-time*.022)+.15*sin(x*73.+time*.017);
      float ends=smoothstep(0.,.09,vUv.x)*(1.-smoothstep(.91,1.,vUv.x));
      gl_FragColor=vec4(tint,alpha*body*puffs*ends);${finish}}`;
  return part;
}

export function waterfallSpray(clock:Motion):EnvironmentPart {
  const geometry=new T.PlaneGeometry(1,1),material=new T.ShaderMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,
    uniforms:{time:clock.time,tint:color('#e0f6fb')},
    vertexShader:`uniform float time;varying vec2 vUv;varying float phase;
      void main(){vUv=uv;vec4 p=instanceMatrix*vec4(position,1.);phase=instanceMatrix[3].x;
      p.y+=sin(time*.43+phase)*.22;p.x+=sin(time*.3+phase)*.25;
      gl_Position=projectionMatrix*modelViewMatrix*p;}`,
    fragmentShader:`uniform float time;uniform vec3 tint;varying vec2 vUv;varying float phase;
      void main(){vec2 q=(vUv-.5)*2.;float r=length(q);
      float billow=.78+.13*sin(q.x*7.+q.y*3.-time*.9+phase)+.09*sin(q.y*11.+time*.6);
      float a=pow(max(0.,1.-r/billow),1.5)*.3;
      gl_FragColor=vec4(tint,a);${finish}}`});
  const object=new T.InstancedMesh(geometry,material,9),m=new T.Object3D();
  for(let i=0;i<9;i++){
    m.position.set(-57+(i-4)*.85,.25+(i%3)*.5,-88+(i%2)*.3);
    m.rotation.y=.56;m.scale.set(3.8+(i%3),2.6+(i%2),1);m.updateMatrix();object.setMatrixAt(i,m.matrix);
  }
  object.frustumCulled=false;object.renderOrder=1;object.name='soft-rising-waterfall-spray';return {object,daylightObjects:[object]};
}

/** Two occasional fish disturbances. Preallocated, entirely shader timed. */
export function fishRipples(clock:Motion):EnvironmentPart {
  const geometry=new T.PlaneGeometry(1,1),material=new T.ShaderMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,
    uniforms:{time:clock.time},
    vertexShader:`uniform float time;varying vec2 vUv;varying float age;void main(){
      vUv=uv;age=mod(time+instanceMatrix[3].x,19.);vec3 p=position;p.xy*=1.+age*.52;
      gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(p,1.);}`,
    fragmentShader:`uniform float time;varying vec2 vUv;varying float age;void main(){
      if(age>5.)discard;float r=length(vUv-.5)*2.;float wave=pow(max(0.,cos(r*49.-age*1.5)),16.);
      float a=wave*smoothstep(.3,.55,r)*(1.-smoothstep(.75,1.,r))*sin(age*.628)*.17;
      gl_FragColor=vec4(.65,.87,.94,a);${finish}}`});
  const object=new T.InstancedMesh(geometry,material,2),m=new T.Object3D();
  for(let i=0;i<2;i++){m.position.set(i?7:-9,-.477,i?-13:-20);m.rotation.x=-Math.PI/2;m.scale.setScalar(1.6);m.updateMatrix();object.setMatrixAt(i,m.matrix);}
  object.frustumCulled=false;object.renderOrder=-18;object.name='occasional-fish-rings';return {object,daylightObjects:[object]};
}
