import * as T from 'three';
import {finish,seeded} from '../kit';
import {windowFilterGLSL} from '../kit/windowFilter';
import {groundUV,lightGLSL,plateGLSL,type Daylight} from './light';
import {BASTION,FLOOR,LEDGE,PLATFORM,WALK} from './plan';

type P=[number,number];

/** Worn granite flags as real slabs: each lies a little differently, so the low sun picks them out
 * one by one. The long shadows, contact shade and lamp pools come from the traced ground map. */
export function paving(light:Daylight){
  const sets=[0,1].map(()=>({pos:[] as number[],nor:[] as number[],stone:[] as number[]}));
  const random=seeded(1187),a=new T.Vector3(),b=new T.Vector3(),n=new T.Vector3();
  const face=(z:number,ring:number[][],stone:number[][])=>{
    a.set(ring[1][0]-ring[0][0],ring[1][1]-ring[0][1],ring[1][2]-ring[0][2]);
    b.set(ring[2][0]-ring[0][0],ring[2][1]-ring[0][1],ring[2][2]-ring[0][2]);n.crossVectors(a,b).normalize();
    const order=n.y<0?[0,2,1,0,3,2]:[0,1,2,0,2,3],s=n.y<0?-1:1,set=sets[z>4?1:0];
    for(const i of order){set.pos.push(...ring[i]);set.nor.push(n.x*s,n.y*s,n.z*s);set.stone.push(...stone[i]);}
  };
  function slab(corners:P[],y:number,fine:boolean,lip:number,cramp:boolean){
    // Nothing is laid where the platform stands.
    if(corners.every(([x,z])=>Math.hypot(x,z-PLATFORM.z)<PLATFORM.radius-.1))return;
    const cx=corners.reduce((s,p)=>s+p[0],0)/4,cz=corners.reduce((s,p)=>s+p[1],0)/4,seed=random();
    const inset=([x,z]:P,d:number):P=>[x+Math.sign(cx-x)*d,z+Math.sign(cz-z)*d];
    const gap=fine?.006+random()*.008:.003,edge=fine?.022+random()*.026:0,heights=corners.map(()=>y+(random()-.5)*2*lip);
    const crown=corners.map((p,i)=>{const [x,z]=inset(p,gap+edge);return [x,heights[i],z];});
    face(cz,crown,crown.map(()=>[cx,cz,seed,0]));
    if(!fine)return;
    const rim=corners.map((p,i)=>{const [x,z]=inset(p,gap);return [x,heights[i]-.038,z];});
    for(let i=0;i<4;i++){const j=(i+1)%4;face(cz,[rim[i],rim[j],crown[j],crown[i]],[1,1,0,0].map(e=>[cx,cz,seed,e]));}
    if(cramp){ // Iron cramp let into two neighbours across the far joint.
      const x=cx+(random()-.5)*.3,z=corners[2][1],w=.022,l=.15;
      face(cz,[[x-w,y+.0045,z-l],[x+w,y+.0045,z-l],[x+w,y+.0045,z+l],[x-w,y+.0045,z+l]],Array.from({length:4},()=>[cx,cz,seed,3]));
    }
  }
  /** Courses across the walk, joints pulled off the line, now and then a course split in two. */
  function field(x0:number,x1:number,zFrom:number,zTo:number,y:number,near:(z:number)=>boolean){
    let z=zFrom;
    while(z>zTo+.05){
      const fine=near(z),end=Math.max(zTo,z-(.78+random()*.62)*(fine?1:1.35)),cuts=[x0];
      while(cuts.at(-1)!<x1-1.5)cuts.push(cuts.at(-1)!+(.82+random()*1.05)*(fine?1:1.3));
      cuts.push(x1);
      for(let i=0;i+1<cuts.length;i++){
        const l=cuts[i],r=cuts[i+1];
        if(fine&&r-l>1.25&&random()<.30){const m=z+(end-z)*(.4+random()*.2);slab([[l,z],[r,z],[r,m],[l,m]],y,fine,.007,false);slab([[l,m],[r,m],[r,end],[l,end]],y,fine,.007,random()<.2);}
        else slab([[l,z],[r,z],[r,end],[l,end]],y,fine,fine?.008:.004,fine&&random()<.16);
      }
      z=end;
    }
  }
  const kerb=.56;
  field(BASTION.left+kerb,BASTION.right,BASTION.back,BASTION.front,0,()=>true);
  field(WALK.left+kerb-.02,WALK.right,BASTION.front,WALK.end+1.2,0,z=>z>-27);
  field(WALK.left+kerb-.02,WALK.right,WALK.back+.2,BASTION.back,0,z=>z<25);
  field(LEDGE.left+.5,WALK.left+.03,LEDGE.back,LEDGE.end,LEDGE.y,z=>z>-21);
  // Bedding under the joints.
  const bed=(x0:number,x1:number,z0:number,z1:number,y:number)=>face((z0+z1)/2,[[x0,y,z0],[x1,y,z0],[x1,y,z1],[x0,y,z1]],Array.from({length:4},()=>[0,0,.5,2]));
  bed(BASTION.left+.1,BASTION.right+.1,BASTION.back,4,-.030);bed(BASTION.left+.1,BASTION.right+.1,4,BASTION.front,-.030);
  bed(WALK.left+.1,WALK.right+.1,BASTION.front,-74,-.030);bed(WALK.left+.1,WALK.right+.1,WALK.back+.3,BASTION.back,-.030);
  bed(LEDGE.left+.1,WALK.left+.05,LEDGE.back,LEDGE.end,LEDGE.y-.030);
  const material=new T.ShaderMaterial({defines:{AUTHORED_NIGHT:1},
    uniforms:{...light.uniforms,plate:{value:light.plate},surface:{value:light.surface},ground:{value:light.ground}},
    vertexShader:`attribute vec4 stone;varying vec4 slab;varying vec3 vWorld,vNormal;
      void main(){slab=stone;vWorld=(modelMatrix*vec4(position,1.)).xyz;vNormal=normal;gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.);}`,
    fragmentShader:`varying vec4 slab;varying vec3 vWorld,vNormal;uniform sampler2D surface,ground;${lightGLSL}${plateGLSL}${windowFilterGLSL}
      void main(){
        vec2 p=vWorld.xz;vec3 v=cameraPosition-vWorld;float range=length(v);v/=range;
        vec3 n=normalize(vNormal);
        bool bed=slab.w>1.5&&slab.w<2.5,iron=slab.w>2.5;
        float edge=bed||iron?0.:slab.w,settle=smoothstep(9.,30.,range);
        n=normalize(mix(n,vec3(0.,1.,0.),.80*settle));edge*=1.-.75*settle;
        vec4 traced=texture2D(ground,${groundUV('p')});
        float open=smoothstep(.06,.92,traced.r),ao=mix(.20,1.,smoothstep(.12,.92,traced.g)),pool=traced.b*traced.b*2.;
        float turn=slab.z*6.2831;vec2 q=mat2(cos(turn),sin(turn),-sin(turn),cos(turn))*(p-slab.xy);vec2 cut=q*.43+slab.z*7.;
        vec3 t1=texture2D(surface,cut).rgb;
        float broad=texture2D(surface,p*.031).r,middle=texture2D(surface,p*.13+.37).r;
        float grain=t1.g,near=1.-smoothstep(3.,16.,range);
        // Warm greys from several quarries. Foot traffic has polished the middle paler.
        float pick=fract(slab.z*7.31),pick2=fract(slab.z*23.7);
        vec3 pigment=mix(vec3(.225,.205,.182),vec3(.372,.345,.305),pick);
        pigment=mix(pigment,vec3(.262,.268,.272),step(.68,pick2)*.75);
        pigment=mix(pigment,vec3(.335,.262,.200),step(pick2,.13)*.60);
        float trodden=exp(-p.x*p.x*.16);
        pigment*=(.58+.80*grain)*(.60+.78*middle)*(.88+.18*trodden);
        // Rain and spray gather where the paving has sunk.
        float hollow=broad*.62+middle*.46+(.5-grain)*.30-abs(slab.z-.5)*.05;
        hollow+=.10*smoothstep(3.0,5.6,abs(p.x+.0))+.05*exp(-pow((p.x-3.3)*1.4,2.));
        float wet=smoothstep(.515,.640,hollow),pond=smoothstep(.612,.700,hollow)*(1.-edge);
        vec3 sand=vec3(.34,.268,.180)*(.55+.9*grain);
        float drift=smoothstep(.50,.72,texture2D(surface,p*.083+.71).r+.25*(grain-.5))*(1.-wet);
        if(bed)pigment=mix(vec3(.105,.090,.070),sand,.25+.6*drift)*(.6+.7*grain);
        pigment=mix(pigment,bed?pigment:sand,(edge*.75+.34*drift*(1.-edge))*(1.-pond)*.72);
        // Quarry rails let in flush with the flags, polished on the crown.
        vec2 wide=fwidth(p);float track=min(abs(p.x-2.72),abs(p.x-3.88));
        float band=(1.-smoothstep(.027-wide.x*.5,.027+wide.x*.5+.002,track))*clamp(.054/max(.054,wide.x),0.,1.);
        float slot=(1.-smoothstep(.043-wide.x*.5,.047+wide.x*.5,track))*clamp(.09/max(.09,wide.x),0.,1.);
        float rail=step(-73.,p.y)*step(p.y,60.)*step(-1.,vWorld.y*9.);
        band*=rail;slot*=rail;
        pigment=mix(pigment,vec3(.050,.040,.032),slot*.85);
        if(iron)pigment=vec3(.155,.085,.050)*(.55+.9*grain);
        pigment=mix(pigment,vec3(.115,.088,.070)*(.6+.8*grain),band);
        pigment*=mix(1.,.44,wet);
        // Grain and pits as relief, drowned where water stands.
        // Broad wear carries the shape; the crystals only roughen it, least of all right at the feet.
        // Beyond sixteen metres relief is lost in the pixel, so it is not read either.
        vec2 dx=dFdx(cut),dy=dFdy(cut),relief=vec2(0.);
        if(near>0.){
          vec2 ex=textureGrad(surface,cut+vec2(.007,0.),dx,dy).rg,ez=textureGrad(surface,cut+vec2(0.,.007),dx,dy).rg;
          relief=(grain-vec2(ex.y,ez.y))*mix(.28,.62,smoothstep(2.,7.,range))+(t1.r-vec2(ex.x,ez.x))*2.6;
        }
        relief=mat2(cos(turn),-sin(turn),sin(turn),cos(turn))*relief;
        n=normalize(n+vec3(relief.x,0.,relief.y)*near*(1.-pond)*(bed?.4:1.));
        float gloss=mix(.10+.20*trodden*grain,.62,wet);gloss=mix(gloss,.8,band);
        // A sun this low rakes: every lip and tilt counts more than its angle alone suggests.
        float rake=clamp((dot(n,keyDir)-keyDir.y)*2.3,-.55,.75);
        float lit=max(0.,keyDir.y+.12+rake*.62)*open;
        vec3 c=pigment*(keyLight*lit*mix(1.55,.98,night)+fill(n)*ao+LAMPLIGHT*lamp*pool*(.75+.5*n.y)*mix(1.,1.7,night));
        // Low sun and lamps drawn towards the eye over worn crowns.
        vec3 h=normalize(v+discDir);float graze=pow(1.-max(0.,v.y),3.);
        float shine=pow(max(0.,dot(n,h)),mix(26.,190.,wet));
        c+=keyLight*shine*open*(.035+1.05*graze)*(.30+1.5*grain*grain)*mix(.40,1.05,wet)*(1.-edge*.7);
        c+=LAMPLIGHT*lamp*pool*graze*mix(.10,.85,wet)*.42;
        vec3 r=reflect(-v,normalize(mix(n,vec3(0.,1.,0.),.55+.45*pond)));r.y=abs(r.y)+.02;
        float fresnel=(.025+.90*pow(1.-max(0.,v.y),5.))*mix(.13+.10*trodden,1.,wet);
        float share=clamp(fresnel*(.25+.75*max(wet,settle*.5)),0.,.9)*(1.-.7*edge);
        // The plate measures its own footprint, so it must never be read inside a branch.
        vec3 mirror=skyAt(normalize(r),mix(5.,1.5,pond));if(r.y>.64)mirror=skyUp*.42;
        c=mix(c,mirror*mix(.55,1.,ao),share);
        c*=mix(1.,bed?.42:.62,bed?1.-settle:edge*(1.-settle*.6));
        gl_FragColor=vec4(aerial(roll(c),vWorld),1.);${finish}}`});
  const object=new T.Group();
  for(const [i,set] of sets.entries()){
    const geometry=new T.BufferGeometry();
    for(const [name,data,size] of [['position',set.pos,3],['normal',set.nor,3],['stone',set.stone,4]] as const)
      geometry.setAttribute(name,new T.Float32BufferAttribute(data,size));
    const mesh=new T.Mesh(geometry,material);mesh.name=i?'rear-mole-paving':'mole-paving';mesh.renderOrder=1;mesh.position.y=FLOOR;object.add(mesh);
  }
  return {object};
}
