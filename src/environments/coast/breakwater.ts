import {daylightProps,finishedWalkway} from '../kit/daylightFinish';
import {lightPatches} from '../kit/env4a-surfaces';
import type {Placement} from '../kit';
import type {EnvironmentSettings} from '../types';
import {lightWalkway} from '../lake/moonlight';

const top=.004;
export const coastMoon=[-.82,.31,-1] as const;
export const beacon={model:'tower',x:-29.2,z:-49.85,y:top,scale:1.18,contact:[2.85,2.85] as const};
function halfWidth(z:number){return z>=-7?5.85:z< -34?5.42:4.58;}
export function quayFloor(x:number,z:number){
  if(z>=-52.2&&z<=-46.3&&Math.abs(x)<=5.39)return top;
  return z>=-49&&z<=21&&Math.abs(x)<halfWidth(z)?top:undefined;
}
export function breakwater(settings:EnvironmentSettings){
  const deck=finishedWalkway('coast',settings,'granite'),places:Placement[]=[];
  for(let z=-49;z<21;){
    const boundary=z< -34?-34:z< -7?-7:21;
    const d=Math.min(boundary-z,1.09+deck.random()*.59),w=halfWidth(z+d/2),right=w-.51;
    let left=-right;
    while(left<right-.01){
      let end=Math.min(right,left+1.05+deck.random()*1.8);
      if(right-end<.6)end=right;
      deck.slab((left+end)/2,z+d/2,end-left-.015,d-.017,top,.39,.062);
      left=end;
    }
    for(const side of [-1,1]){
      deck.slab(side*(w-.25),z+d/2,.49,d-.017,.086,.49,.08,.86);
      deck.slab(side*(w-.18),z+d/2,.70,d-.011,-.31,1.80,.15,.57);
    }
    z+=d;
  }
  // Seaward face protected by irregular pitched armour blocks. The harbour side stays vertical.
  for(let i=0;i<83;i++){
    const z=20-i*.84,w=halfWidth(z),x=-w-.44-deck.random()*1.75,s=.5+deck.random();
    const points:[number,number][]=[];
    for(let j=0;j<6;j++){const a=-j*Math.PI/3+i*.83,r=(.75+deck.random()*.36)*s;points.push([x+r*Math.cos(a),z+r*Math.sin(a)]);}
    deck.block(points,-.68-deck.random()*.67,1.24,.18,.52+deck.random()*.23);
  }
  deck.slab(0,-49.26,10.78,5.9,top,2.30,.85,.87);
  deck.slab(beacon.x,beacon.z,11.4,8.7,-.47,2.28,.87,.76);
  deck.slab(beacon.x,beacon.z,7.8,6.1,top,.64,.31,.87);
  for(let i=0;i<12;i++){
    const a=i*Math.PI/6,b=1.3+deck.random()*.65;
    const x=beacon.x+6.0*Math.cos(a),z=beacon.z+4.4*Math.sin(a);
    deck.slab(x,z,b,1.38+deck.random(),-.77-deck.random()*.56,1.37,.36,.65);
  }
  for(const side of [-1,1]){
    for(let i=0;i<7;i++){
      const z=-7.6-5*i,x=side*4.29;
      places.push({model:i<6?'rail':'post',x,y:z< -34?top:.086,z});
      if((i+(side>0?2:1))%3===0)places.push({model:'streetlamp',x:side*(i>4?4.36:4.05),y:top,z:z-1.2+.5*Math.sin(i*1.6),yaw:side<0?.12:Math.PI-.17,contact:[.40,.45]});
      if(i%2===(side<0?0:1))places.push({model:'bollard',x:i===0?-5.11:side*(i===1?4.13:3.75),y:top,z:i===0?-5.85:z+1.1,contact:[.48,.48]});
    }
    for(const z of [19,14,9,4,-1])places.push({model:'rail',x:side*5.56,y:.086,z});
    places.push({model:'post',x:side*5.56,y:.086,z:-5.98});
    places.push({model:'streetlamp',x:side*5.04,y:top,z:side>0?5.7:3.25,yaw:side<0?0:Math.PI,contact:[.38,.38]},
      {model:'bollard',x:side*5.04,y:top,z:side<0?-.82:1.32,contact:[.45,.44]});
  }
  places.push(beacon,
    {model:'winch',x:4.76,z:2.9,y:top,yaw:.67,contact:[1.0,.76]},
    {model:'winch',x:-3.21,z:12,y:top,yaw:.48,contact:[1.0,.76]});
  const lanterns=places.filter(p=>p.model==='streetlamp').map(p=>({...p,x:p.x+.72*Math.cos(p.yaw??0),z:p.z-.72*Math.sin(p.yaw??0)}));
  const lit=lightWalkway('coast',settings,coastMoon,lanterns,deck.build(),daylightProps('coast',settings,places,27,deck.surface),
    {reach:.21,bounce:3.85,moonGain:.69,farLampFade:[35,51]});
  const pools=lightPatches('harbor-lamplight-on-stone',lanterns.map(p=>({...p,y:top+.012,width:.96,length:1.28,strength:.20})),'#a58156',true);
  const glass=lightPatches('harbor-lantern-glass',[
    ...lanterns.map(p=>({...p,y:2.99,z:p.z+.15,width:.25,length:.14,strength:.31})),
    {x:beacon.x,y:10.8*beacon.scale,z:beacon.z+1.02*beacon.scale,width:.90,length:.36,strength:.25},
  ],'#d1ae70',false);
  return [...lit,{...pools,daylightObjects:[pools.object]},{...glass,daylightObjects:[glass.object]}];
}

