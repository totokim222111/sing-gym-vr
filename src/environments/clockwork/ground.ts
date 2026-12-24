import * as T from 'three';
import {finish,seeded} from '../kit';
import {windowFilterGLSL} from '../kit/windowFilter';
import {groundUV,lightGLSL,plateGLSL,type Daylight} from './light';
import {CROSS,FLOOR,FOUNTAIN,HOURGLASS,MACHINE,PARTERRE,PAVILION,PENDULUM,PIT,PLATFORM,PLAZA,TERRACE,WALK} from './plan';

type P=[number,number];
const f=(n:number)=>n.toFixed(3);

/** Limestone flags as real slabs: each lies a little differently, so the low sun picks them out one by
 * one. Rings round the player, courses along the walk. Shadows and lamp pools come from the traced map. */
export function paving(light:Daylight){
  const sets=[0,1].map(()=>({pos:[] as number[],nor:[] as number[],stone:[] as number[]}));
  const random=seeded(1187),a=new T.Vector3(),b=new T.Vector3(),n=new T.Vector3();
  const face=(z:number,ring:number[][],stone:number[][])=>{
    a.set(ring[1][0]-ring[0][0],ring[1][1]-ring[0][1],ring[1][2]-ring[0][2]);
    b.set(ring[2][0]-ring[0][0],ring[2][1]-ring[0][1],ring[2][2]-ring[0][2]);n.crossVectors(a,b).normalize();
    const order=n.y<0?[0,2,1,0,3,2]:[0,1,2,0,2,3],s=n.y<0?-1:1,set=sets[z>PLATFORM.z?1:0];
    for(const i of order){set.pos.push(...ring[i]);set.nor.push(n.x*s,n.y*s,n.z*s);set.stone.push(...stone[i]);}
  };
  function slab(corners:P[],fine:boolean,lip:number){
    // Nothing is laid where the platform stands.
    if(corners.every(([x,z])=>Math.hypot(x,z-PLATFORM.z)<PLATFORM.radius-.1))return;
    const cx=corners.reduce((s,p)=>s+p[0],0)/4,cz=corners.reduce((s,p)=>s+p[1],0)/4,seed=random();
    // Every side moves in by the same width, whatever the shape.
    const inset=(i:number,d:number):P=>{const [x,z]=corners[i],[a0,b0]=corners[(i+3)%4],[a1,b1]=corners[(i+1)%4],l0=Math.hypot(a0-x,b0-z)||1,l1=Math.hypot(a1-x,b1-z)||1;
      const ux=(a0-x)/l0,uz=(b0-z)/l0,vx=(a1-x)/l1,vz=(b1-z)/l1,s=Math.max(.35,Math.abs(ux*vz-uz*vx));return [x+(ux+vx)*d/s,z+(uz+vz)*d/s];};
    const gap=fine?.005+random()*.006:.003,edge=fine?.010+random()*.014:0,heights=corners.map(()=>(random()-.5)*2*lip);
    const crown=corners.map((_,i)=>{const [x,z]=inset(i,gap+edge);return [x,heights[i],z];});
    face(cz,crown,crown.map(()=>[cx,cz,seed,0]));
    if(!fine)return;
    const rim=corners.map((_,i)=>{const [x,z]=inset(i,gap);return [x,heights[i]-.026,z];});
    for(let i=0;i<4;i++){const j=(i+1)%4;face(cz,[rim[i],rim[j],crown[j],crown[i]],[1,1,0,0].map(e=>[cx,cz,seed,e]));}
  }
  for(let r=PLATFORM.radius-.55,row=0;r<PLAZA.radius-.05;row++){ // Rings of the round court.
    const next=Math.min(PLAZA.radius,r+[1.02,.44,1.10,.92,1.0][row%5]),count=Math.round(2*Math.PI*next/(row%5===1?.62:1.18)),turn=random();
    for(let i=0;i<count;i++){const p=(q:number,s:number):P=>{const t=(i+q+turn)/count*2*Math.PI;return [Math.sin(t)*s,PLAZA.z+Math.cos(t)*s];};
      slab([p(0,r),p(1,r),p(1,next),p(0,next)],true,.0045);}
    r=next;
  }
  /** Courses across the walk: a long border stone each side, joints pulled off the line between them. */
  function field(x0:number,x1:number,zFrom:number,zTo:number,near:(z:number)=>boolean){
    let z=zFrom,row=0;
    while(z>zTo+.05){
      const fine=near(z),end=Math.max(zTo,z-(.74+random()*.42)*(fine?1:1.7)),edge=.62,cuts=[x0,x0+edge];
      const inner=x1-edge,count=fine?3+(row%2):3;for(let i=1;i<count;i++)cuts.push(x0+edge+(inner-x0-edge)*(i+(random()-.5)*.16)/count);
      cuts.push(inner,x1);
      const starts=(x:number)=>Math.abs(x)<PLAZA.radius?PLAZA.z+(zFrom>0?1:-1)*Math.sqrt(PLAZA.radius**2-x*x):0;
      for(let i=0;i+1<cuts.length;i++){const l=cuts[i],r=cuts[i+1];
        if(z===zFrom)slab([[l,starts(l)],[r,starts(r)],[r,end],[l,end]],fine,.004);
        else slab([[l,z],[r,z],[r,end],[l,end]],fine,fine?.005:.003);}
      z=end;row++;
    }
  }
  const mouth=Math.sqrt(PLAZA.radius**2-WALK.half**2);
  field(-WALK.half,WALK.half,PLAZA.z-mouth-.02,WALK.front,z=>z>-24);field(-WALK.half,WALK.half,WALK.back,PLAZA.z+mouth+.4,z=>z<21);
  // Bedding under the joints.
  const bed=(x0:number,x1:number,z0:number,z1:number)=>face((z0+z1)/2,[[x0,-.030,z0],[x1,-.030,z0],[x1,-.030,z1],[x0,-.030,z1]],Array.from({length:4},()=>[0,0,.5,2]));
  bed(-WALK.half,WALK.half,-6.2,WALK.front);bed(-WALK.half,WALK.half,WALK.back,9.0);
  for(const s of [0,1]){const m=24;for(let i=0;i<m;i++){const p=(q:number,r:number)=>{const t=((i+q)/m+.5+s)*Math.PI;return [Math.sin(t)*r,-.031,PLAZA.z+Math.cos(t)*r];};
    face(s?PLAZA.z+1:PLAZA.z-1,[p(0,PLATFORM.radius-.6),p(1,PLATFORM.radius-.6),p(1,PLAZA.radius),p(0,PLAZA.radius)],Array.from({length:4},()=>[0,0,.5,2]));}}
  const material=new T.ShaderMaterial({defines:{AUTHORED_NIGHT:1},
    uniforms:{...light.uniforms,plate:{value:light.plate},surface:{value:light.surface},ground:{value:light.ground}},
    vertexShader:`attribute vec4 stone;varying vec4 slab;varying vec3 vWorld,vNormal;
      void main(){slab=stone;vWorld=(modelMatrix*vec4(position,1.)).xyz;vNormal=normal;gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.);}`,
    fragmentShader:`varying vec4 slab;varying vec3 vWorld,vNormal;uniform sampler2D surface,ground;${lightGLSL}${plateGLSL}
      void main(){
        vec2 p=vWorld.xz;vec3 v=cameraPosition-vWorld;float range=length(v);v/=range;
        vec3 n=normalize(vNormal);
        bool bed=slab.w>1.5;
        float edge=bed?0.:slab.w,settle=smoothstep(9.,30.,range);
        n=normalize(mix(n,vec3(0.,1.,0.),.80*settle));edge*=1.-.75*settle;
        vec4 traced=texture2D(ground,${groundUV('p')});
        float open=smoothstep(.06,.92,traced.r),ao=mix(.20,1.,smoothstep(.12,.92,traced.g)),pool=traced.b*traced.b*2.;
        // After dark the shadow of a lantern would lie in the lane like a stain.
        open=mix(open,1.,night*.75*exp(-p.x*p.x*.09));
        float turn=slab.z*6.2831;vec2 q=mat2(cos(turn),sin(turn),-sin(turn),cos(turn))*(p-slab.xy);vec2 cut=q*.36+slab.z*7.;
        vec3 t1=texture2D(surface,cut).rgb;
        float broad=texture2D(surface,p*.031).r,middle=texture2D(surface,p*.11+.37).b;
        float grain=t1.g,near=1.-smoothstep(3.,16.,range);
        // Cream limestone from a few beds of one quarry. Feet have polished the middle paler.
        float pick=fract(slab.z*7.31),pick2=fract(slab.z*23.7);
        vec3 pigment=mix(vec3(.335,.285,.205),vec3(.470,.415,.318),pick);
        pigment=mix(pigment,vec3(.372,.352,.300),step(.66,pick2)*.7);
        pigment=mix(pigment,vec3(.440,.335,.215),step(pick2,.12)*.55);
        float trodden=exp(-p.x*p.x*.16);
        pigment*=(.70+.58*grain)*(.68+.64*middle)*(.88+.16*trodden);
        // Rain gathers where the paving has sunk; after dark the stone is still wet.
        float hollow=broad*.58+middle*.46+(.5-grain)*.26-abs(slab.z-.5)*.05-.100+.145*night;
        float wet=smoothstep(mix(.500,.535,night),mix(.700,.650,night),hollow),pond=smoothstep(.632,mix(.780,.715,night),hollow)*(1.-edge);
        // Moss keeps to the joints and spreads from them on the side away from the feet.
        vec3 moss=mix(vec3(.060,.075,.026),vec3(.115,.120,.044),grain);
        float creep=smoothstep(.50,.72,texture2D(surface,p*.19+.71).b+.22*(grain-.5)-.16*trodden);
        if(bed)pigment=mix(vec3(.100,.082,.052),moss,.35+.6*creep)*(.6+.7*grain);
        else pigment=mix(pigment,moss,(edge*.62*creep+.10*creep*(1.-edge)*(1.-trodden))*(1.-pond));
        pigment*=mix(1.,.50,wet);
        // Grain as relief, drowned where water stands. Beyond sixteen metres it is lost in the pixel.
        vec2 dx=dFdx(cut),dy=dFdy(cut),relief=vec2(0.);
        if(near>0.){
          vec2 ex=textureGrad(surface,cut+vec2(.007,0.),dx,dy).gb,ez=textureGrad(surface,cut+vec2(0.,.007),dx,dy).gb;
          relief=(grain-vec2(ex.x,ez.x))*mix(.11,.20,smoothstep(2.,7.,range))+(t1.b-vec2(ex.y,ez.y))*.45;
        }
        relief=mat2(cos(turn),-sin(turn),sin(turn),cos(turn))*relief;
        n=normalize(n+vec3(relief.x,0.,relief.y)*near*(1.-pond)*(bed?.4:1.));
        float rake=clamp((dot(n,keyDir)-keyDir.y)*2.3,-.55,.75);
        // A sun this low rakes: every lip and tilt counts more than its angle alone suggests.
        float lit=max(0.,keyDir.y+.12+rake*.62)*open;
        vec3 c=pigment*(keyLight*lit*mix(1.45,.98,night)+fill(n)*ao+LAMPLIGHT*lamp*pool*(.75+.5*n.y)*mix(1.,1.7,night));
        // Low sun and lamps drawn towards the eye over worn crowns.
        vec3 h=normalize(v+discDir);float graze=pow(1.-max(0.,v.y),3.);
        float shine=pow(max(0.,dot(n,h)),mix(26.,190.,wet));
        c+=keyLight*shine*open*(.030+.95*graze)*(.30+1.5*grain*grain)*mix(.40,1.05,wet)*(1.-edge*.7);
        c+=LAMPLIGHT*lamp*pool*graze*mix(.10,.85,wet)*.42;
        vec3 r=reflect(-v,normalize(mix(n,vec3(0.,1.,0.),.55+.45*pond)));r.y=abs(r.y)+.02;
        float fresnel=(.025+.90*pow(1.-max(0.,v.y),5.))*mix(.13+.10*trodden,1.,wet);
        float share=clamp(fresnel*(.25+.75*max(wet,settle*.5)),0.,.9)*(1.-.7*edge);
        // The plate measures its own footprint, so it must never be read inside a branch.
        vec3 mirror=skyAt(normalize(r),mix(5.,1.5,pond));if(r.y>.66)mirror=skyUp*.6;
        c=mix(c,mirror*mix(.55,1.,ao),share);
        c*=mix(1.,bed?.50:.66,bed?1.-settle:edge*(1.-settle*.6));
        gl_FragColor=vec4(aerial(roll(c),vWorld),1.);${finish}}`});
  const object=new T.Group();
  for(const [i,set] of sets.entries()){
    const geometry=new T.BufferGeometry();
    for(const [name,data,size] of [['position',set.pos,3],['normal',set.nor,3],['stone',set.stone,4]] as const)
      geometry.setAttribute(name,new T.Float32BufferAttribute(data,size));
    const mesh=new T.Mesh(geometry,material);mesh.name=i?'rear-paving':'front-paving';mesh.renderOrder=1;mesh.position.y=FLOOR;object.add(mesh);
  }
  return {object};
}

/** Lawn, gravel and the forecourt: one plane with a hole for the pit. The borders are drawn as distances,
 * so the grass can creep over them. */
export function lawn(light:Daylight){
  const shape=(front:boolean)=>{
    const z0=front?-80:PLATFORM.z,z1=front?PLATFORM.z:TERRACE.back+.1,X=TERRACE.half+.1,ring=[[-X,z0],[X,z0],[X,z1],[-X,z1]].map(p=>new T.Vector2(p[0],p[1]));
    const c=Math.cos(MACHINE.yaw),s=Math.sin(MACHINE.yaw),hole=front?[[PIT.x0,PIT.z0],[PIT.x0,PIT.z1],[PIT.x1,PIT.z1],[PIT.x1,PIT.z0]].map(([u,w])=>new T.Vector2(MACHINE.x+u*c+w*s,MACHINE.z-u*s+w*c)):undefined;
    const all=[...ring,...(hole??[])],index:number[]=[];
    for(const [i,j,k] of T.ShapeUtils.triangulateShape(ring,hole?[hole]:[])){
      const [a,b,d]=[all[i],all[j],all[k]],up=(b.y-a.y)*(d.x-a.x)-(b.x-a.x)*(d.y-a.y)>0;index.push(...(up?[i,j,k]:[i,k,j]));
    }
    const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.Float32BufferAttribute(all.flatMap(p=>[p.x,0,p.y]),3));geometry.setIndex(index);return geometry;
  };
  const material=new T.ShaderMaterial({defines:{AUTHORED_NIGHT:1},
    uniforms:{...light.uniforms,surface:{value:light.surface},plants:{value:light.plants},ground:{value:light.ground}},
    vertexShader:`varying vec3 vWorld;void main(){vWorld=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.);}`,
    fragmentShader:`varying vec3 vWorld;uniform sampler2D surface,plants,ground;${lightGLSL}${windowFilterGLSL}
      float box(vec2 p,vec2 c,vec2 h){vec2 d=abs(p-c)-h;return length(max(d,0.))+min(0.,max(d.x,d.y));}
      void main(){
        vec2 p=vWorld.xz;vec3 v=cameraPosition-vWorld;float range=length(v);v/=range;
        vec4 traced=texture2D(ground,${groundUV('p')});
        float open=smoothstep(.06,.92,traced.r),ao=mix(.16,1.,smoothstep(.10,.92,traced.g)),pool=traced.b*traced.b*2.;
        vec3 far=texture2D(surface,p*.027).rgb,mid=texture2D(surface,p*.12+.3).rgb,fine=texture2D(surface,p*.61).rgb;
        vec3 leaf=texture2D(plants,p*.62).rgb,small=texture2D(plants,mat2(.8,.6,-.6,.8)*p*.215).rgb;
        // Distance to the nearest path or court, negative inside it.
        vec2 w=mat2(${f(Math.cos(MACHINE.yaw))},${f(Math.sin(MACHINE.yaw))},${f(-Math.sin(MACHINE.yaw))},${f(Math.cos(MACHINE.yaw))})*(p-vec2(${f(MACHINE.x)},${f(MACHINE.z)}));
        float d=max(abs(p.y-${f(CROSS.z)})-${f(CROSS.half)},abs(p.x)-${f(TERRACE.half)});
        d=min(d,length(p-vec2(${f(FOUNTAIN.x)},${f(FOUNTAIN.z)}))-${f(FOUNTAIN.ring)});
        d=min(d,box(p,vec2(${f(PARTERRE.x)},${f(PARTERRE.z)}),vec2(${f(PARTERRE.w/2+.1)},${f(PARTERRE.d/2+.1)})));
        d=min(d,box(w,vec2(${f((PIT.x0+PIT.x1)/2)},${f((PIT.z0+PIT.z1)/2)}),vec2(${f((PIT.x1-PIT.x0)/2+1.9)},${f((PIT.z1-PIT.z0)/2+1.9)})));
        d=min(d,length(p-vec2(${f(HOURGLASS.x)},${f(HOURGLASS.z)}))-3.9);d=min(d,length(p-vec2(${f(-HOURGLASS.x)},${f(HOURGLASS.z)}))-3.2);
        d=min(d,length(p-vec2(${f(PAVILION.x)},${f(PAVILION.z)}))-${f(PAVILION.ring)});d=min(d,length(p-vec2(${f(PENDULUM.x)},${f(PENDULUM.z)}))-4.6);
        d=min(d,p.y+${f(-TERRACE.front-2)});d=min(d,max(abs(p.y-19.2)-1.1,abs(p.x+7.)-5.));
        d=min(d,max(abs(p.x-11.)-1.0,abs(p.y+21.)-5.5));
        float ragged=(mid.b-.5)*.30+(leaf.g-.5)*.13;float turf=smoothstep(-.02,.045+.01*range,d+ragged*.55);
        // Grass: mown in broad stripes that lean away and towards the eye, thin where it is trodden.
        float stripe=(boxLine(p.x/3.8,fwidth(p.x)/3.8,.25,.25)*2.-1.);
        float blade=mix(leaf.g,small.g,smoothstep(6.,20.,range));
        vec3 grass=mix(vec3(.052,.078,.020),vec3(.170,.205,.058),clamp(.42+(blade-.5)*1.7,0.,1.));
        grass*=(1.+.17*stripe)*(.76+.48*far.b)*(.84+.32*small.b);
        grass=mix(grass,vec3(.235,.195,.075)*(.6+.8*blade),smoothstep(.60,.82,far.r+.35*(mid.b-.5))*.55);
        // Daisies in loose drifts.
        vec2 cell=floor(p*5.2),q=fract(p*5.2)-.5-.6*(vec2(hash(cell),hash(cell+9.2))-.5);
        float drift=smoothstep(.52,.66,texture2D(surface,p*.041+.6).b),daisy=step(.80,hash(cell+3.7))*drift*(1.-smoothstep(16.,34.,range));
        float rr=length(q),px=fwidth(rr)+.001;grass=mix(grass,mix(vec3(.62,.60,.50),vec3(.52,.33,.045),1.-smoothstep(.03,.05,rr)),daisy*(1.-smoothstep(.105-px,.105+px,rr))*clamp(.12/px,0.,1.));
        // Gravel: rolled buff stone, raked in the courts.
        vec3 gravel=mix(vec3(.255,.205,.130),vec3(.455,.385,.270),clamp(fine.g*1.6-.35,0.,1.))*(.66+.44*mid.b+.22*far.r);
        gravel*=.86+.28*mix(texture2D(surface,p*2.3).g*1.6-.3,.5,smoothstep(5.,16.,range));
        float bank=smoothstep(-.42,.02,d);gravel*=1.-.30*bank*bank*(1.-turf);
        vec3 pigment=mix(gravel,grass,turf);
        float rake=mix((fine.g-.5)*.5,(blade-.5)*1.15,turf)*(1.-smoothstep(8.,40.,range))+.14*stripe*turf;
        // Light through the blades towards a low sun gives the lawn its glow.
        float through=turf*pow(max(0.,dot(-v,normalize(vec3(discDir.x,0.,discDir.z)))),2.)*(.5+blade);
        float lit=max(0.,keyDir.y+.13+rake*.55)*open;
        vec3 n=normalize(vec3((mid.g-.5)*.2,1.,(fine.g-.5)*.2));
        vec3 c=pigment*(keyLight*lit*mix(1.5,1.,night)+fill(n)*ao*mix(1.,.92,turf)+LAMPLIGHT*lamp*pool*1.1);
        c+=grass*vec3(1.25,1.15,.45)*keyLight*through*open*.34*turf;
        gl_FragColor=vec4(aerial(roll(c),vWorld),1.);${finish}}`});
  const object=new T.Group();
  for(const front of [true,false]){const mesh=new T.Mesh(shape(front),material);mesh.name=front?'front-lawn':'rear-lawn';mesh.position.y=FLOOR-.034;mesh.renderOrder=2;object.add(mesh);}
  return {object};
}
