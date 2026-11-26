import * as T from 'three';
import {finish,fogUniforms,fogGLSL,seeded} from '../kit';
import {daylightProps,finishedWalkway} from '../kit/daylightFinish';
import {lightPatches} from '../kit/env4a-surfaces';
import type {Motion,Placement} from '../kit';
import type {EnvironmentSettings} from '../types';
import {capeFloor} from './meadow';
import {lightWalkway} from '../lake/moonlight';
import {islesMoon} from './cloudLight';

const top=.004;
function bay(z:number){return Math.floor((9-z)/3.55);}
function halfWidth(z:number){return z>=-5.1?5.73:3.62+.63*Math.sin(bay(z)*2.3)**2;}
export function bridgeFloor(x:number,z:number){
  if(z<=9&&z>=-76&&Math.abs(x)<halfWidth(z)){
    const along=(9-z)%3.55;
    if(z< -5.2&&(along<.21||along>3.34))return;
    return top;
  }
  return capeFloor(x,z);
}
function standards(places:Placement[],settings:EnvironmentSettings,clock:Motion){
  const xyz:number[]=[],uv:number[]=[],idx:number[]=[],colors:number[]=[];
  const dyes=['#ac8844','#58768b','#b2a078','#667e72'].map(c=>new T.Color(c));
  places.forEach((p,i)=>{
    if(p.model!=='pillar')return;
    const side=Math.cos(p.yaw??0),start=xyz.length/3;
    const dye=dyes[i%dyes.length];
    for(let y=0;y<=7;y++)for(let x=0;x<=5;x++){
      const u=x/5,v=y/7;
      const hem=1.29+.19*(Math.abs(u-.5)*2)-.10*Math.cos(u*6.28);
      xyz.push(p.x+side*(.32+u*1.01+.08*v*v),p.y+2.89-hem*v,p.z+.13*Math.sin(u*6.+v*1.2+i)*(.3+.7*v));
      uv.push(u,v);colors.push(dye.r,dye.g,dye.b);
      const a=start+y*6+x;
      if(x<5&&y<7)idx.push(a,a+6,a+1,a+1,a+6,a+7);
    }
  });
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));g.setIndex(idx);
  const mat=new T.ShaderMaterial({side:T.DoubleSide,vertexColors:true,uniforms:{...fogUniforms(settings),time:clock.time},
    vertexShader:`uniform float time;varying vec3 vWorld,vNormal,dye;varying vec2 q;
    void main(){q=uv;dye=color;vWorld=position;float a=position.z*.41+uv.x*5.+uv.y*3.4+time*1.75;
    vWorld.z+=uv.y*(.19*sin(a)+.07*sin(2.1*a));vWorld.y+=.045*uv.y*cos(a);vNormal=vec3(0,0,1);
    gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.);}`,
    fragmentShader:`${fogGLSL}varying vec2 q;varying vec3 dye;
    void main(){vec2 p=q-.5;float band=min(abs(abs(p.x)-.431),abs(abs(p.x)-.385));
      float motif=abs(abs(p.x)*1.33+abs(p.y+.10)-.303);
      float embroidery=1.-smoothstep(.009,.009+max(.004,fwidth(motif)),min(motif,band));
      vec3 n=normalize(cross(dFdx(vWorld),dFdy(vWorld)));
      vec3 c=mix(dye,vec3(.68,.55,.31),embroidery*.84)*(.76+.27*abs(dot(n,vec3(-.58,.33,.71))));
      gl_FragColor=vec4(aerial(c),1.);${finish}}`});
  const object=new T.Mesh(g,mat);object.name='woven-wind-standards';return {object};
}

function verge(settings:EnvironmentSettings){
  const random=seeded(315),xyz:number[]=[],rgb:number[]=[];
  const grass=['#54603a','#797348','#71804b'].map(hex=>new T.Color(hex));
  for(const side of [-1,1])for(let i=0;i<36;i++){
    const bay=Math.floor(i/4),z=7.9-bay*2.17+random()*.61;
    const x=side*(halfWidth(z)-.35-random()*.17);
    for(let j=0;j<5;j++){
      const px=x+(random()-.5)*.19,pz=z+(random()-.5)*.35;
      const a=random()*Math.PI*2,h=.059+random()*.13,w=.011+random()*.013;
      const dx=Math.cos(a),dz=Math.sin(a),c=grass[Math.floor(random()*grass.length)];
      xyz.push(px-dz*w,top,pz+dx*w,px+dz*w,top,pz-dx*w,px+dx*h*.37,top+h,pz+dz*h*.37);
      rgb.push(c.r*.56,c.g*.53,c.b*.49,c.r*.63,c.g*.62,c.b*.54,c.r,c.g,c.b);
    }
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
  const material=new T.ShaderMaterial({side:T.DoubleSide,vertexColors:true,uniforms:fogUniforms(settings),
    vertexShader:`varying vec3 vWorld,vNormal,pigment;void main(){vWorld=position;pigment=color;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`${fogGLSL}varying vec3 pigment;void main(){gl_FragColor=vec4(aerial(pigment),1.);${finish}}`});
  const object=new T.Mesh(geometry,material);object.name='grass-at-stone-verge';
  return {object};
}
export function causeway(settings:EnvironmentSettings,clock:Motion){
  const deck=finishedWalkway('isles',settings,'limestone'),places:Placement[]=[];
  // Stagger the court masonry over a recessed mortar bed and leave a dressed curb.
  deck.slab(0,1.917,11.42,14.16,-.061,.27,.14,.64);
  for(let z=-5.19;z<9-.01;){
    const d=Math.min(9-z,.77+deck.random()*.45);
    let x=-5.53;
    while(x<5.52){
      let next=Math.min(5.53,x+1.07+deck.random()*.79);
      if(5.53-next<.62)next=5.53;
      deck.slab((x+next)*.5,z+d*.5,next-x-.024,d-.020,top,.25,.052,.91+.13*deck.random());
      x=next;
    }
    z+=d;
  }
  for(let i=0;i<24;i++){
    const z=9-(i+.5)*3.55,w=halfWidth(z),d=i<4?3.54:3.13;
    if(i>3){
      const split=(deck.random()-.5)*2.7,edges=[-w,split,w];
      for(let j=0;j<2;j++){
        const l=edges[j],r=edges[j+1];
        deck.slab((l+r)/2,z,r-l-.025,d,top,.62+deck.random()*.35,.25);
      }
      deck.slab(.32*Math.sin(i),z,w*1.67,d*.84,-.48,1.05,.47,.79);
      if(i%3===1)deck.slab(-.61,z+.13,w*1.08,d*.66,-1.42,1.78,.66,.75);
    }
    for(const side of [-1,1]){
      const x=side*(w-.40);
      for(const dz of [-d*.25,d*.25]){
        deck.slab(side*(w-.17),z+dz,.28,d*.5-.032,.191,.25,.055,.84+.19*deck.random());
      }
      if(i===0||i===2||i===(side<0?7:8)||i===15||i===21){
        places.push({model:'pillar',x:i===2?side*5.08:x,y:top,z:i===2?-4.17:z+.27,yaw:side>0?0:Math.PI,contact:[.54,.52]});
      }
      if((i+(side>0?1:0))%5===2)places.push({model:'lantern',x:x+side*(i>11?.15:0),y:top,z:z+(i<4?.34:-.57),yaw:i*.51,scale:.91+.09*Math.sin(i*1.91+side),contact:[.53,.54]});
    }
  }
  places.push({model:'arch',x:-.43,z:7.59,y:top,yaw:.03,contact:[2.6,.56]});
  const rocks=[[-9.1,-1.4,-5.4,1.62],[8.1,-2.3,-7.4,1.30],[14.5,1.5,-17,2.34],[-12.5,1.3,-18.8,1.35],
    [-19,3.9,-33,3.48],[9.1,-.7,-30,1.56],[26,4.1,-43,3.33],[7.3,-2.1,5.6,1.37],[-10.6,.41,7.0,2.43],
    [11.8,2.5,18,2.78],[-4,-3.15,-78.5,6.66],[4.5,-3.3,-79.1,5.16]];
  rocks.forEach(([x,y,z,scale],i)=>places.push({model:'floatingRock',x,y,z,scale,yaw:i*2.45}));
  const lanterns=places.filter(p=>p.model==='lantern');
  const walkway=deck.build();
  walkway.object.material.fragmentShader=walkway.object.material.fragmentShader.replace('float r=length(p);',`
    float tone=fract(id*.739);
    float chipped=(1.-smoothstep(.025,.067,edge+(grit-.52)*.072))*step(.018,brickSpan.x);
    float underCurb=exp(-pow((outer-border-.35)*4.7,2.));
    float mossJoint=chipped*growth*smoothstep(.49,.88,weather+.19*lamina);
    col*=mix(.72,1.19,tone)*(1.-.41*underCurb)*(1.-.36*chipped);
    col=mix(col,vec3(.071,.085,.035),mossJoint*.82);
    float r=length(p);`);
  const lit=lightWalkway('isles',settings,islesMoon,lanterns,walkway,daylightProps('isles',settings,places,26,deck.surface),
    {reach:.31,bounce:3.06,moonGain:1.09,farLampFade:[30,53]});
  const material=walkway.object.material;
  material.fragmentShader=material.fragmentShader.replace('gl_FragColor=vec4(aerial(lit),1.);',`
    if(landscapeAmount>.5){
      float cap=smoothstep(.15,.19,vWorld.y)*(1.-smoothstep(.19,.24,vWorld.y));
      lit+=vec3(.050,.081,.129)*cap*max(0.,dot(n,moonAxis))*(1.-smoothstep(21.,51.,-p.y));
    }
    gl_FragColor=vec4(aerial(lit),1.);`);
  const pools=lightPatches('stone-lantern-pools',lanterns.map(p=>({...p,y:top+.013,width:.63,length:.65,strength:.27})),'#b8955d',true);
  const glass=lightPatches('stone-lantern-glass',lanterns.map(p=>({...p,y:.79*p.scale!,z:p.z+.24,yaw:0,width:.30,length:.17,strength:.29})),'#ceb17e',false);
  return [...lit,standards(places,settings,clock),verge(settings),
    {...pools,daylightObjects:[pools.object]},{...glass,daylightObjects:[glass.object]}];
}

