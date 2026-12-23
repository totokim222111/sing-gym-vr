import * as T from 'three';
import {finish,fogGLSL,fogUniforms,seeded,type imageAsset,type Motion} from '../kit';
import {court,courtLightGLSL,RANK,settings} from './light';

type P=[number,number];

/** Real flagstones. The raised royal path, its lower side lanes and the kerbs step down to the
 * court, whose rough 박석 slabs tilt a little differently so each one catches the moon alone. */
export function courtyard(granite:ReturnType<typeof imageAsset>,clock:Motion){
  const sets=[0,1].map(()=>({pos:[] as number[],nor:[] as number[],stone:[] as number[]}));
  const random=seeded(727),a=new T.Vector3(),b=new T.Vector3(),n=new T.Vector3();
  const face=(z:number,ring:number[][],stone:number[][])=>{
    a.set(ring[1][0]-ring[0][0],ring[1][1]-ring[0][1],ring[1][2]-ring[0][2]);
    b.set(ring[2][0]-ring[0][0],ring[2][1]-ring[0][1],ring[2][2]-ring[0][2]);n.crossVectors(a,b).normalize();
    const order=n.y<0?[0,2,1,0,3,2]:[0,1,2,0,2,3],s=n.y<0?-1:1,set=sets[z>3?1:0];
    for(const i of order){set.pos.push(...ring[i]);set.nor.push(n.x*s,n.y*s,n.z*s);set.stone.push(...stone[i]);}
  };
  // A slab: flat worn crown, rounded arris and a joint that drops out of sight.
  function slab(corners:P[],y:number,{lip=.012,edge=.035,drop=.06,gap=.012,fine=true}={}){
    const cx=corners.reduce((s,p)=>s+p[0],0)/4,cz=corners.reduce((s,p)=>s+p[1],0)/4,seed=random();
    const toward=([x,z]:P,d:number):P=>{const l=Math.hypot(cx-x,cz-z)||1;return [x+(cx-x)/l*d*1.4,z+(cz-z)/l*d*1.4];};
    const tilt=corners.map(()=>y+(random()-.5)*2*lip);
    const crown=corners.map((p,i)=>{const [x,z]=toward(p,gap+(fine?edge:0));return [x,tilt[i],z];});
    const rim=corners.map((p,i)=>{const [x,z]=toward(p,gap);return [x,tilt[i]-drop,z];});
    face(cz,crown,crown.map(()=>[cx,cz,seed,0]));
    if(fine)for(let i=0;i<4;i++){const j=(i+1)%4;face(cz,[rim[i],rim[j],crown[j],crown[i]],[1,1,0,0].map(e=>[cx,cz,seed,e]));}
  }
  function lane(x0:number,x1:number,y:number,columns:number,depth:number,lip:number,zFrom=33,zTo=-74){
    let z=zFrom,cuts=Array.from({length:columns+1},(_,i)=>x0+(x1-x0)*i/columns);
    while(z>zTo){
      const d=depth*(.78+random()*.5),end=Math.max(zTo,z-d);
      cuts=cuts.map((x,i)=>i===0||i===columns?x:x0+(x1-x0)*(i+(random()-.5)*.5)/columns);
      for(let i=0;i<columns;i++)slab([[cuts[i],z],[cuts[i+1],z],[cuts[i+1],end],[cuts[i],end]],y,{lip,gap:z>-46?.007:.002,edge:.022,fine:z>-46});
      z=end;
    }
  }
  lane(-2.52,2.52,-.18,4,1.18,.003);
  for(const s of [-1,1]){
    lane(s>0?2.86:-4.36,s>0?4.36:-2.86,-.28,1,1.32,.004);
    for(const [x,w,y,d] of [[2.69,.34,-.172,.16],[4.51,.30,-.272,.20]] as const){ // Dressed kerbs carry the steps.
      let z=33;
      while(z>-74){const end=Math.max(-74,z-1.7-random()*.9);
        slab([[s*x-w/2,z],[s*x+w/2,z],[s*x+w/2,end],[s*x-w/2,end]],y,{lip:.002,gap:.004,edge:.022,drop:d,fine:z>-52});z=end;}
    }
    // Court paving: uneven courses, every corner pulled off the line.
    const inner=4.70,outer=18.72;let z=33;
    const wander=(x:number,row:number)=>.11*Math.sin(x*.42+row*2.1)+.05*Math.sin(x*1.2-row);
    for(let row=0;z>-76;row++){
      const depth=1.02+random()*.62,end=z-depth,cuts=[inner];
      while(cuts.at(-1)!<outer-1.0)cuts.push(cuts.at(-1)!+.95+random()*1.05);
      cuts[cuts.length-1]=outer;
      // Neighbours share each slanted joint, so a gap never opens into a wedge.
      const fixed=(i:number)=>i===0||i===cuts.length-1,near0=cuts.map((x,i)=>fixed(i)?x:x+(random()-.5)*.34),far0=cuts.map((x,i)=>fixed(i)?x:x+(random()-.5)*.34);
      for(let i=0;i+1<cuts.length;i++){
        const near=z>-34&&z<20;
        const at=(x:number,line:number,level:number):P=>[s*x,line+wander(x,level)];
        const ring=[at(near0[i],z,row),at(near0[i+1],z,row),at(far0[i+1],end,row+1),at(far0[i],end,row+1)],style={lip:.016,edge:.045,gap:near?.022:.010,drop:.055,fine:near};
        // Every few stones a course is filled with two shallow ones, which breaks the long joints.
        if(z>-16&&z<16&&random()<.38){
          const part=(a:P,b:P,t:number):P=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t],left=part(ring[0],ring[3],.38+random()*.24),right=part(ring[1],ring[2],.38+random()*.24);
          slab([ring[0],ring[1],right,left],court,style);slab([left,right,ring[2],ring[3]],court,style);
        }else slab(ring,court,style);
      }
      z=end;
    }
  }
  // Packed earth and moss show in the joints and carry on under the corridors.
  for(const [z0,z1] of [[60,3],[3,-60],[-60,-130]])
    face((z0+z1)/2,[[-70,court-.045,z0],[70,court-.045,z0],[70,court-.045,z1],[-70,court-.045,z1]],Array.from({length:4},()=>[0,0,.5,2]));
  const material=new T.ShaderMaterial({uniforms:{...fogUniforms(settings),granite:{value:granite.texture},time:clock.time,beat:clock.beat},
    vertexShader:`attribute vec4 stone;varying vec4 slab;varying vec3 vWorld,vNormal;
      void main(){slab=stone;vWorld=position;vNormal=normal;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`,
    fragmentShader:`${fogGLSL}${courtLightGLSL}varying vec4 slab;uniform sampler2D granite;
      // Moon shadows of the rank stones, whose rows repeat every few metres.
      float steleShadow(vec2 p){
        const vec2 reach=vec2(${(.46/.62).toFixed(4)},${(.63/.62).toFixed(4)});
        float shade=0.;
        for(int side=0;side<2;side++){
          float x=float(side)*${(RANK.x*2).toFixed(2)}-${RANK.x.toFixed(2)};
          float t=clamp((p.x-x)/reach.x,0.,1.02);
          float station=clamp(floor((${RANK.z.toFixed(2)}-(p.y-t*reach.y))/${RANK.step.toFixed(2)}+.5),0.,${RANK.count-1}.);
          vec2 q=p-vec2(x,${RANK.z.toFixed(2)}-station*${RANK.step.toFixed(2)});
          float along=clamp(dot(q,reach)/dot(reach,reach),0.,1.02),far=length(q-reach*along),soft=.05+.11*along;
          shade=max(shade,1.-smoothstep(.17-soft*.5,.17+soft,far));
        }
        return shade;
      }
      void main(){
        vec2 p=vWorld.xz;vec3 v=normalize(cameraPosition-vWorld),n=normalize(vNormal);
        float range=length(cameraPosition-vWorld),edge=min(1.,slab.w),earth=step(1.5,slab.w);
        // Joints close up with distance, before they break into dashes along the lane.
        float settle=abs(p.x)<4.7?smoothstep(6.,22.,range):smoothstep(9.,34.,range);
        edge*=1.-.86*settle;n=normalize(mix(n,vec3(0.,1.,0.),.86*settle*step(.001,slab.w)*(1.-earth)));
        float turn=slab.z*6.2831;vec2 q=mat2(cos(turn),sin(turn),-sin(turn),cos(turn))*(p-slab.xy);
        float g=texture2D(granite,q*.52+slab.z*7.).g,stain=texture2D(granite,p*.037).g;
        bool royal=abs(p.x)<2.87;
        vec3 pigment=mix(vec3(.165,.172,.185),vec3(.345,.335,.305),pow(fract(slab.z*7.31),1.3));
        if(royal)pigment=mix(pigment,vec3(.375,.365,.342),.62);
        pigment*=(.38+1.24*g)*(.62+.76*stain);
        vec3 soil=mix(vec3(.050,.052,.036),vec3(.088,.080,.060),stain*1.3-.2)*(.55+.9*g);
        pigment=mix(pigment,soil,max(earth,edge*edge*.92));
        pigment=mix(pigment,vec3(.235,.235,.232)*(.6+.8*stain),earth*smoothstep(7.,30.,range)*(royal?.92:.80));
        n=normalize(n+vec3(.30,0.,.30)*(g-.5)*(1.-smoothstep(6.,30.,range)));
        // The corridor on the moon's side darkens the paving at its foot.
        float roof=(1.-smoothstep(-17.6,-15.7,p.x-.10*sin(p.y*.8)))*step(-73.,p.y);
        float shade=1.-.74*max(roof,steleShadow(p)*(1.-smoothstep(30.,60.,range)));
        float deck=smoothstep(5.05,5.75,length(p-vec2(0.,1.5)));
        float lit=max(0.,(dot(n,KEY)+.16)/1.16)*shade;
        vec3 c=pigment*(vec3(.080,.111,.190)*(.55+.45*deck)+vec3(.50,.60,.79)*lit*(.35+.65*deck));
        // Worn crowns throw a broken silver path back towards the disk.
        float facing=max(0.,dot(n,normalize(v+MOON))),grazing=pow(1.-max(0.,v.y),3.);
        c+=vec3(.46,.58,.80)*pow(facing,30.)*(.14+1.35*grazing)*(.35+1.3*g)*shade*(1.-.8*earth*(1.-smoothstep(7.,30.,range)))*(1.-edge*(1.-smoothstep(10.,34.,range)))*(royal?.86:.62);
        c+=(pigment+.018)*lanternPool(vWorld,n)*2.5;
        c+=pigment*vec3(1.,.52,.19)*.20*exp(-(p.y+74.)*.085)*exp(-p.x*p.x*.006);
        c*=mix(1.,mix(.50,.86,smoothstep(8.,34.,range)),edge*(1.-earth));
        gl_FragColor=vec4(aerial(c),1.);${finish}}`});
  const object=new T.Group();
  for(const [i,set] of sets.entries()){
    const geometry=new T.BufferGeometry();
    for(const [name,data,size] of [['position',set.pos,3],['normal',set.nor,3],['stone',set.stone,4]] as const)
      geometry.setAttribute(name,new T.Float32BufferAttribute(data,size));
    const mesh=new T.Mesh(geometry,material);mesh.name=i?'rear-court-paving':'royal-path-paving';object.add(mesh);
  }
  return {object};
}
