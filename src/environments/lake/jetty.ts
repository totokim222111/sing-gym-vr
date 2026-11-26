import {daylightProps,finishedWalkway} from '../kit/daylightFinish';
import {lightPatches} from '../kit/env4a-surfaces';
import type {Placement} from '../kit';
import type {EnvironmentSettings} from '../types';
import {lakeMoon,lightWalkway} from './moonlight';

const top=.004;
function width(z:number){return z>-6?5.65:z>-8?5.65-(Math.abs(z)-6)*.72:4.21;}
export function jettyFloor(x:number,z:number){return z>=-64&&z<=14&&Math.abs(x)<width(z)?top:-.5;}
export function jetty(settings:EnvironmentSettings){
  const deck=finishedWalkway('lake',settings,'oak'),places:Placement[]=[];
  // Staggered end joints over stringers. Each row has its own crook, tint and grain origin.
  for(let z=-64;z<14;){
    let d=Math.min(14-z,.205+deck.random()*.15);
    if(14-z-d<.13)d=14-z;
    const w=width(z),split=(deck.random()-.5)*4.3;
    for(const [a,b] of [[-w,split],[split,w]])deck.slab((a+b)/2,z+d/2,b-a-.012,d-.009,top,.20,.023,.94+.1*deck.random());
    z+=d;
  }
  for(const side of [-1,1]){
    for(let i=0;i<12;i++){
      const z=-7.9-i*4.6;
      places.push({model:'ropeBay',x:side*3.96,y:top,z,contact:[.38,.38]});
      if(i%3===(side>0?2:1))places.push({model:'light',x:side*3.83,y:top,z:z-.76,contact:[.24,.24]});
    }
    places.push({model:'pile',x:side*3.96,y:top,z:-63.1});
    for(const z of [12,7.4,2.8,-1.8])places.push({model:'ropeBay',x:side*5.40,y:top,z,contact:[.34,.33]});
    places.push({model:'pile',x:side*5.40,y:top,z:-6.4});
    for(let i=0;i<5;i++)places.push({model:'buoy',x:side*(8.9+.46*i+.39*Math.sin(i*3.7+side)),z:-18.4-i*8.3+(side<0?3:0),y:-.52,yaw:i*.93,scale:.78+.08*(i%3)});
  }
  places.push({model:'shelter',x:-1.36,y:top,z:11.91,yaw:-.057,contact:[2.2,1.34]},
    {model:'boat',x:6.71,y:-.49,z:-8.25,yaw:.36,scale:1.15},
    {model:'mooring',x:3.96,y:top,z:-12.5},
    {model:'boat',x:-6.20,y:-.52,z:7.7,yaw:.08},
    {model:'bench',x:-4.62,y:top,z:1.05,yaw:Math.PI,contact:[.5,1.15]},
    {model:'bench',x:3.94,y:top,z:9.2,yaw:.07,contact:[.5,1.15]});
  const lamps=places.filter(p=>p.model==='light');
  const lit=lightWalkway('lake',settings,lakeMoon,lamps,deck.build(),daylightProps('lake',settings,places,25,deck.surface),
    {reach:.67,bounce:1.15,moonGain:.91,farLampFade:[25,43]});
  const pools=lightPatches('pier-lamp-pools',lamps.map(p=>({...p,y:top+.012,width:.49,length:.48,strength:.21})),'#b89b65',true);
  const glass=lightPatches('pier-lamp-glass',lamps.map(p=>({...p,y:.55,z:p.z+.13,width:.19,length:.125,strength:.27})),'#d1b075',false);
  return [...lit,{...pools,daylightObjects:[pools.object]},{...glass,daylightObjects:[glass.object]}];
}

