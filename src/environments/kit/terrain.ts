import {backgroundGLSL} from './background';
import * as T from 'three';
import { color, finish, fogGLSL, fogUniforms, seeded, vertexWorld } from './core';
import type { Motion, EnvironmentPart } from './core';
import type { EnvironmentSettings } from '../types';

export interface RidgeOptions {
  points:readonly (readonly [number,number,number])[]; base?:number; depth?:number;
  low:string; high:string; snow?:string; snowLine?:number; seed?:number;
}
/** A ridgeline becomes several irregular rock shelves, not a flat triangular fan.
 * Coordinates are world metres so coast cliffs / floating island rims use it too. */
export function ridge(o:RidgeOptions,settings:EnvironmentSettings):EnvironmentPart {
  const rand=seeded(o.seed??7),positions:number[]=[],indices:number[]=[],rows=10,base=o.base??-.5;
  const points:number[][]=[];
  for(let i=0;i<o.points.length-1;i++){
    const a=o.points[i],b=o.points[i+1],steps=Math.max(1,Math.ceil(Math.hypot(b[0]-a[0],b[2]-a[2])/3));
    for(let j=0;j<steps;j++){const t=j/steps;points.push([T.MathUtils.lerp(a[0],b[0],t),T.MathUtils.lerp(a[1],b[1],t)+(j?(rand()-.5)*1.8:0),T.MathUtils.lerp(a[2],b[2],t)]);}
  }points.push([...o.points[o.points.length-1]]);const n=points.length;
  for(let row=0;row<=rows;row++)for(let i=0;i<n;i++){
    const [x,y,z]=points[i],f=row/rows;
    positions.push(x+(row&&row<rows?(rand()-.5)*1.5:0),base+(y-base)*f+(row&&row<rows?(rand()-.5)*1.5:0),z+(1-f)*(o.depth??20)+Math.sin(i*.8+row)*1.2);
    if(row<rows&&i<n-1){const a=row*n+i;indices.push(a,a+1,a+n,a+1,a+n+1,a+n);}
  }
  const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));geometry.setIndex(indices);geometry.computeVertexNormals();
  const flat=geometry.toNonIndexed();geometry.dispose();flat.computeVertexNormals();
  const heights=o.points.map(p=>p[1]);const material=new T.ShaderMaterial({side:T.DoubleSide,uniforms:{...fogUniforms(settings),low:color(o.low),high:color(o.high),snow:color(o.snow??o.high),snowLine:{value:o.snowLine??10000},height:{value:Math.max(...heights)},light:{value:new T.Vector3(...settings.lights.direction).normalize()}},vertexShader:vertexWorld,fragmentShader:`${fogGLSL}
uniform vec3 low,high,snow,light;uniform float height,snowLine;
void main(){float h=clamp(vWorld.y/height,0.,1.);vec3 n=normalize(vNormal);float d=dot(n,light)*.5+.5;
float ramp=d<.33?.8:d<.65?.91:1.;vec3 c=mix(low,high,smoothstep(0.,.8,h));
float snowEdge=snowLine+sin(vWorld.x*.12)*3.5+n.x*8.;
c=mix(c,snow,smoothstep(snowEdge-1.,snowEdge+1.,vWorld.y));c*=mix(vec3(.79,.84,1.),vec3(1.07,1.01,.92),d)*ramp;
c+=high*.1*step(.92,h)*step(.55,d);gl_FragColor=vec4(aerial(c),1.);${finish}}`});
  const object=new T.Mesh(flat,material);object.name='silhouette-ridge';return {object};
}

/** Mirror a silhouette below opaque water. Water writes no depth, allowing this
 * separate, tinted geometric pass to draw without a reflection render target. */
export function reflection(source:T.Mesh,waterY:number,clock:Motion,tint='#409bc0',opacity=.55):EnvironmentPart {
  const map=source.material instanceof T.ShaderMaterial?source.material.uniforms.map?.value as T.Texture|undefined:undefined;
  const material=new T.ShaderMaterial({side:T.DoubleSide,transparent:true,depthWrite:false,uniforms:{time:clock.time,waterLevel:{value:waterY},tint:color(tint),alpha:{value:opacity},map:{value:map??null},useMap:{value:map?1:0}},vertexShader:`uniform float time;varying vec2 vUv;varying vec3 vWorld;void main(){vUv=uv;vec4 world=modelMatrix*vec4(position,1.);world.x+=sin(world.y*.5+time*.65)*.16;vWorld=world.xyz;gl_Position=projectionMatrix*viewMatrix*world;}`,fragmentShader:`uniform float time,alpha,useMap,waterLevel;uniform vec3 tint;uniform sampler2D map;varying vec2 vUv;varying vec3 vWorld;
${backgroundGLSL(source.userData.backgroundKey??'')}
void main(){if(vWorld.y>waterLevel)discard;vec2 q=vUv;q.x+=sin(vWorld.y*.6+time*.5)*.0006;vec3 c=tint;if(useMap>.5)c=mix(sampleBackground(map,q,0.).rgb,tint,.34);
float bands=.98+.02*sin(vWorld.y*.7+time*.9);gl_FragColor=vec4(c*bands,alpha);${finish}}`});
  const object=new T.Mesh(source.geometry,material);object.position.copy(source.position);object.quaternion.copy(source.quaternion);object.scale.copy(source.scale);object.scale.y*=-1;object.position.y=waterY*2-source.position.y;object.renderOrder=-35;object.name='fake-water-reflection';return {object};
}
