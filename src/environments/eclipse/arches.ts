import * as T from 'three';
import {finish,type Motion} from '../kit';
import {viewBatch} from '../kit/viewBatches';

type P=[number,number,number];
type Pigment=[number,number,number,number];
const carbon:Pigment=[.022,.025,.049,0],inlay:Pigment=[.085,.11,.19,0];
const titanium:Pigment=[.34,.363,.51,0],brass:Pigment=[.65,.36,.16,0];
const lilac:Pigment=[.46,.32,1,1],amber:Pigment=[1,.58,.17,1],ice:Pigment=[.33,.66,1,1];

// Extrude a chamfered metal profile along a curved centreline, with individual
// face normals at the bevels. Independent strips leave real gaps between fins.
class Extrusion {
  private position:number[]=[];
  private indices:number[]=[];
  private ink:number[]=[];
  private joins:number[]=[];
  private quad(a:P,b:P,c:P,d:P,col:Pigment){
    const i=this.position.length/3;
    this.position.push(...a,...b,...c,...d);
    this.indices.push(i,i+1,i+2,i,i+2,i+3);
    for(let k=0;k<4;k++)this.ink.push(...col);
  }
  sweep(path:(t:number)=>P,steps:number,w:number,h:number,bevel:number,material:Pigment,taper=0){
    let previous:P[]=[];
    for(let k=0;k<=steps;k++){
      const t=k/steps,[x,y,z]=path(t);
      const a=path(Math.max(0,t-.003)),b=path(Math.min(1,t+.003));
      const angle=Math.atan2(a[0]-b[0],b[1]-a[1]);
      const co=Math.cos(angle),si=Math.sin(angle);
      const width=w*(1-t*t*t*t*taper);
      const m=Math.min(width,h)*bevel;
      const knot=(u:number,v:number):P=>[x+co*u,y+si*u,z+v];
      const poly=bevel===0?[knot(-width,-h),knot(width,-h),knot(width,h),knot(-width,h)]:[
        knot(-width+m,-h),knot(width-m,-h),knot(width,-h+m),knot(width,h-m),
        knot(width-m,h),knot(-width+m,h),knot(-width,h-m),knot(-width,-h+m),
      ];
      if(k)for(let j=0;j<poly.length;j++){
        const l=(j+1)%poly.length;
        const next=this.position.length/3;
        // Smooth along a rail, keeping the crease at the bevel across the profile.
        if(k>1){
          const prev=next-4*poly.length;
          this.joins.push(prev+1,next,prev+2,next+3);
        }
        this.quad(previous[j],poly[j],poly[l],previous[l],material);
      }
      if(k===0||k===steps){
        const cap=k?poly.slice().reverse():poly;
        this.quad(cap[0],cap[1],cap[2],cap[3],material);
        if(cap.length===8){
          this.quad(cap[0],cap[3],cap[4],cap[7],material);
          this.quad(cap[4],cap[5],cap[6],cap[7],material);
        }
      }
      previous=poly;
    }
  }
  block(x:number,y:number,z:number,w:number,h:number,d:number,material:Pigment,bevel=.12){
    this.sweep(t=>[x,y+(t-.5)*h,z],1,w/2,d/2,bevel,material);
  }
  build(){
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(this.position,3));
    g.setAttribute('ink',new T.Float32BufferAttribute(this.ink,4));
    g.setIndex(this.indices);g.computeVertexNormals();
    const n=g.attributes.normal,u=new T.Vector3(),v=new T.Vector3();
    for(let i=0;i<this.joins.length;i+=2){
      const a=this.joins[i],b=this.joins[i+1];
      u.fromBufferAttribute(n,a).add(v.fromBufferAttribute(n,b)).normalize();
      n.setXYZ(a,u.x,u.y,u.z);n.setXYZ(b,u.x,u.y,u.z);
    }
    return g;
  }
}
function rib(detailed:boolean){
  const e=new Extrusion(),n=detailed?19:10;
  const arch=(offset:number,depth:number)=>(t:number):P=>[
    4.56+offset+6.94*t-6.18*t*t*t, .03+12.6*t-2.2*t*t, depth-.6*t+1.44*t*t];
  e.sweep(arch(0,0),n,.36,.36,.23,titanium,.86);
  e.sweep(arch(.64,-.19),n,.17,.18,.21,carbon,.70);
  e.sweep(arch(-.51,.03),n,.056,.115,0,lilac,.74);
  e.sweep(arch(.075,.381),n,.066,.021,0,ice,.68);
  e.sweep(arch(.815,-.16),n,.03,.065,0,brass,.64);
  if(detailed){
    e.sweep(arch(-.11,.386),n,.04,.033,0,carbon,.6);
    const p=arch(.33,-.18);
    for(let i=0;i<9;i++){
      const t=.074+i*.083,[x,y,z]=p(t);
      e.block(x,y,z,.60,.13,.22,brass,0);
    }
  }
  // An equipment bay, insulated footing and two independent edge lights.
  e.block(4.78,-.4,0,2.03,1.03,2.43,carbon,.27);
  e.block(4.78,-.17,0,2.085,.061,2.51,lilac,.27);
  e.block(4.78,.12,0,1.61,.18,1.91,titanium,.23);
  e.block(4.78,.41,0,1.19,.62,1.48,inlay,.16);
  e.block(4.18,.41,0,.054,.09,.92,amber,0);
  if(detailed){
    e.block(4.54,-.39,1.21,1.30,.20,.046,carbon,0);
    e.block(4.54,-.38,1.245,1.15,.045,.03,ice,0);
    e.block(4.46,.36,.755,.44,.28,.086,carbon,.18);
    e.block(4.46,.36,.803,.27,.132,.022,amber,0);
    e.block(4.78,.74,.0,1.27,.08,1.57,brass);
  }
  if(detailed)for(let i=0;i<4;i++)e.block(4.2,.595,-.39+.22*i,.054,.067,.13,carbon,0);
  return e.build();
}
function alloy(clock:Motion){
  return new T.ShaderMaterial({
    side:T.DoubleSide,uniforms:{time:clock.time,beat:clock.beat},
    vertexShader:`
      attribute vec4 ink;
      varying vec3 vWorld,N,local;varying vec4 paint;
      void main(){
        mat4 f=modelMatrix*instanceMatrix;
        vWorld=(f*vec4(position,1.)).xyz;paint=ink;local=position;
        N=normalize(mat3(f)*normal);
        gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.);
      }`,
    fragmentShader:`varying vec3 vWorld,N,local;varying vec4 paint;
      uniform float time,beat;
      void main(){
        vec3 v=normalize(cameraPosition-vWorld),n=normalize(gl_FrontFacing?N:-N);
        vec3 r=reflect(-v,n);
        float rim=1.-abs(dot(v,n)),roof=smoothstep(-.34,.70,r.y);
        float range=length(vWorld-cameraPosition);
        float card=pow(max(.0,1.-abs(dot(r,normalize(vec3(.24,.94,.34)))-.24)),17.);
        float streak=pow(max(.0,1.-abs(r.y+.13)),32.);
        float key=max(0.,dot(n,normalize(vec3(-.32,.47,-.76))));
        float sun=pow(max(0.,dot(r,vec3(0.,.402,-.915))),31.);
        vec3 c=paint.rgb*(vec3(.049,.055,.127)+vec3(.106,.089,.246)*roof+vec3(.40,.185,.145)*key);
        c+=paint.rgb*(card*vec3(.52,.64,1.10)+streak*vec3(.89,.41,.64)+sun*vec3(1.,.48,.18));
        c+=vec3(.054,.061,.174)*pow(rim,4.);
        c*=mix(.51,1.,smoothstep(-.6,.39,vWorld.y));
        float segment=local.y*.627+sin(local.y*.37)*.12;
        float aa=clamp(fwidth(segment),.003,.24);
        float seam=abs(fract(segment)-.5);
        float flange=1.-smoothstep(.016-aa,.016+aa,seam);
        float fin=smoothstep(.70,.84,local.y);
        float metalStrip=pow(max(0.,1.-abs(r.x+.30*r.z-.12)),12.);
        c+=vec3(.46,.48,.97)*paint.rgb*(metalStrip+.44*pow(rim,2.));
        c*=1.-.67*flange*fin;
        c+=vec3(.069,.057,.15)*fin*(1.-smoothstep(.0,.16,abs(seam-.036)));
        float wave=.5+.5*cos(.541*vWorld.z+.456*vWorld.y+time*1.65);
        vec3 lamp=paint.rgb*mix(.52,1.24,wave*wave)*(1.+(beat-1.)*2.6);
        c=mix(c,lamp,paint.a);
        c+=vec3(.037,.024,.114)*fin*wave*smoothstep(.46,.74,rim);
        float cap=exp(-abs(vWorld.y+.17)*4.);
        c+=vec3(.062,.047,.19)*cap;
        c=mix(c,vec3(.067,.051,.163),smoothstep(7.,86.,range)*.90);
        gl_FragColor=vec4(c,1.);${finish}
      }`});
}
export function amphitheatre(clock:Motion){
  const object=new T.Group(),metal=alloy(clock);
  function row(mesh:T.BufferGeometry,name:string,positions:number[],scale:(z:number)=>number){
    const mirrored=mesh.clone().scale(-1,1,1),indices=mirrored.index!.array;
    for(let i=0;i<indices.length;i+=3)[indices[i],indices[i+2]]=[indices[i+2],indices[i]];
    for(const g of [mesh,mirrored]){
      const batch=new T.InstancedMesh(g,metal,positions.length),at=new T.Object3D();
      batch.name=name;object.add(batch);
      for(let i=0;i<positions.length;i++){
        const z=positions[i];at.position.set(0,0,z);
        at.scale.set(1+.06*Math.sin(z*.19),scale(z),1);
        at.updateMatrix();batch.setMatrixAt(i,at.matrix);
      }
      viewBatch(batch);
    }
   }
  const height=(z:number)=>.94+.17*Math.sin(z*.28+.3)+.16*Math.cos(z*.11);
  row(rib(true),'eclipse-foils',[18,11,4,-3,-10,-17,-24],height);
  row(rib(false),'eclipse-foils-far',[26,34,-32,-41,-51,-64,-79],height);
  const edging=new Extrusion();
  edging.block(3.36,-.37,0,.22,.64,6.98,inlay);
  edging.block(3.36,-.12,0,.23,.062,6.98,ice,0);
  edging.block(3.28,-.07,0,.086,.12,6.98,titanium,0);
  edging.block(3.29,.14,0,.22,.47,.42,carbon,.31);
  edging.block(3.29,.37,0,.254,.052,.46,amber,0);
  edging.block(3.29,.425,0,.247,.081,.452,brass);
  row(edging.build(),'eclipse-bollards',Array.from({length:16},(_,i)=>25-i*7),()=>1);
  return {object};
}
