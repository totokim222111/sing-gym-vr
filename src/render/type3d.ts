import * as T from 'three';
import { FontLoader } from 'three/addons/loaders/FontLoader.js';
import { toonMat } from './toon';
import data from './fredoka-bold.json';

const font=new FontLoader().parse(data as unknown as Parameters<FontLoader['parse']>[0]);
const glyphs=new Map<string,{p:Float32Array;n:Float32Array;width:number}>();
let capacity=0;
for(const ch of Object.keys(data.glyphs)){
  const g=new T.ExtrudeGeometry(font.generateShapes(ch,1),{depth:.105,bevelEnabled:true,bevelThickness:.018,bevelSize:.012,bevelSegments:1,steps:1,curveSegments:2});
  const p=g.getAttribute('position').array as Float32Array,n=g.getAttribute('normal').array as Float32Array;
  glyphs.set(ch,{p,n,width:(data.glyphs as Record<string,{ha:number}>)[ch].ha/1000});capacity=Math.max(capacity,p.length);g.dispose();
}
export function textGeometry(value:string,height:number,width?:number){
  const positions:number[]=[],normals:number[]=[];let advance=0;
  for(const ch of value.toUpperCase()){const g=glyphs.get(ch)||glyphs.get(' ')!;for(let j=0;j<g.p.length;j+=3){positions.push(g.p[j]+advance,g.p[j+1],g.p[j+2]);normals.push(g.n[j],g.n[j+1],g.n[j+2]);}advance+=g.width+.035;}
  const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));geo.setAttribute('normal',new T.Float32BufferAttribute(normals,3));geo.scale(width?width/advance:height/.72,height/.72,height/.72);geo.computeBoundingBox();const box=geo.boundingBox!;geo.translate(-(box.max.x+box.min.x)/2,-(box.max.y+box.min.y)/2,0);return geo;
}
/** A fixed vertex arena per display, two draw calls regardless of digit count.
 * Glyph copies happen only on text changes. Slot flip/bounce runs in the vertex shader. */
export class Type3D extends T.Group {
  private geometry=new T.BufferGeometry();private p:Float32Array;private n:Float32Array;private born:Float32Array;private slots:Float32Array;
  private shineAmount={value:0};private old='';private time={value:0};private color:T.Color;private face:T.MeshToonMaterial;
  constructor(readonly maxChars:number,readonly height:number,color:T.ColorRepresentation='#fff7e8',readonly width?:number){
    super();this.p=new Float32Array(capacity*maxChars);this.n=new Float32Array(this.p.length);this.born=new Float32Array(this.p.length/3).fill(-100);this.slots=new Float32Array(this.born.length);
    for(const [key,array,size] of [['position',this.p,3],['normal',this.n,3],['digitBorn',this.born,1],['digitSlot',this.slots,1]] as const)this.geometry.setAttribute(key,new T.BufferAttribute(array,size).setUsage(T.DynamicDrawUsage));
    this.geometry.setDrawRange(0,0);this.face=toonMat(color,{steps:3,rim:{width:.12,strength:.06},emissive:color,emissiveIntensity:.16});this.color=this.face.color;
    const ink=new T.MeshBasicMaterial({color:'#2b2f4a',side:T.BackSide});
    for(const material of [this.face,ink]){const previous=material.onBeforeCompile.bind(material);material.onBeforeCompile=(shader,renderer)=>{previous(shader,renderer);shader.uniforms.textTime=this.time;shader.uniforms.textShine=this.shineAmount;shader.fragmentShader='uniform float textTime;uniform float textShine;varying vec2 textPoint;\n'+shader.fragmentShader;shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`float sweep=mod(textTime,5.);float center=-1.4+sweep*4.7;float shine=(1.-smoothstep(.015,.055,abs(textPoint.x-textPoint.y*.55-center)))*step(sweep,.6)*textShine;outgoingLight+=vec3(.65,.52,.27)*shine;\n#include <opaque_fragment>`);shader.vertexShader='varying vec2 textPoint;uniform float textTime;attribute float digitBorn;attribute float digitSlot;\n'+shader.vertexShader;shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
      textPoint=position.xy;float a=clamp((textTime-digitBorn-digitSlot*.02)/.25,0.,1.);
      float spin=(1.-a)*6.2831853;
      transformed.y=position.y*cos(spin)-position.z*sin(spin)+sin(a*3.14159265)*${(height*.26).toFixed(4)};
      transformed.z=position.y*sin(spin)+position.z*cos(spin);
      ${material===ink?`transformed+=normal*${(height*.0085).toFixed(5)};`:''}`);};material.customProgramCacheKey=()=>`arena-type-${height}-${material===ink}`;}
    for(const material of [ink,this.face]){const mesh=new T.Mesh(this.geometry,material);mesh.frustumCulled=false;this.add(mesh);}
  }
  set(value:string,time=-100,animate=true){
    value=value.toUpperCase().slice(0,this.maxChars);if(value===this.old)return;
    let advance=0,offset=0;const scale=this.height/.72;let width=0;for(const ch of value)width+=(glyphs.get(ch)||glyphs.get(' ')!).width+.035;
    const sx=this.width?this.width/width:scale;
    for(let i=0;i<value.length;i++){const g=glyphs.get(value[i])||glyphs.get(' ')!,stamp=animate&&value[i]!==this.old[i]?time:-100;
      for(let j=0;j<g.p.length;j+=3){const k=offset+j,v=k/3;this.p[k]=(g.p[j]+advance-width/2)*sx;this.p[k+1]=(g.p[j+1]-.36)*scale;this.p[k+2]=g.p[j+2]*scale;this.n[k]=g.n[j];this.n[k+1]=g.n[j+1];this.n[k+2]=g.n[j+2];this.born[v]=stamp;this.slots[v]=value.length-1-i;}
      offset+=g.p.length;advance+=g.width+.035;
    }
    this.old=value;this.geometry.setDrawRange(0,offset/3);for(const key of ['position','normal','digitBorn','digitSlot'])this.geometry.getAttribute(key).needsUpdate=true;
  }
  shine(value=true){this.shineAmount.value=value?1:0;}
  tint(color:T.ColorRepresentation){this.color.set(color);this.face.emissive.copy(this.color);}
  update(time:number){this.time.value=time;}
  dispose(){this.geometry.dispose();for(const m of this.children as T.Mesh[])(m.material as T.Material).dispose();}
}
