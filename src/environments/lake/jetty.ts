import {lightPatches} from '../kit/env4a-surfaces';
import type {imageAsset,Placement} from '../kit';
import type {EnvironmentSettings} from '../types';
import {lakeMoon,lightWalkway} from './moonlight';
import {halfWidth,PIER,pierDeck,POSTS,top} from './pier';
import {pierProps} from './props';

export function jettyFloor(x:number,z:number){return z>=PIER.bridge&&z<=PIER.rear&&Math.abs(x)<halfWidth(z)?top:-.5;}
export function jetty(settings:EnvironmentSettings,surface:ReturnType<typeof imageAsset>,stereo=false){
  const places:Placement[]=[];
  for(const side of [-1,1]){
    for(let i=0;i<12;i++){
      const z=POSTS.start-i*POSTS.bay;
      places.push({model:'ropeBay',x:side*POSTS.walk,y:top,z,contact:[.38,.38]});
      if(i%3===1)places.push({model:'light',x:side*POSTS.walk,y:top,z:z-.76,yaw:side>0?Math.PI:0,contact:[.24,.24]});
    }
    places.push({model:'pile',x:side*POSTS.walk,y:top,z:POSTS.start-12*POSTS.bay});
    for(let i=0;i<4;i++)places.push({model:'ropeBay',x:side*POSTS.landing,y:top,z:POSTS.first-i*POSTS.bay,contact:[.34,.33]});
    places.push({model:'pile',x:side*POSTS.landing,y:top,z:POSTS.first-4*POSTS.bay});
    for(let i=0;i<3;i++)places.push({model:'pile',x:side*1.62,y:top,z:-66.4-i*4.8});
    // Flowers mark the corners of the landing and the gate to the footbridge.
    for(const [x,z] of [[5.02,-5.62],[4.98,7.9],[3.44,-20.2],[3.44,-62.6]])places.push({model:'tub',x:side*x,y:top,z,yaw:side*z,contact:[.42,.42]});
  }
  places.push({model:'shelter',x:-1.36,y:top,z:11.91,yaw:-.057,contact:[2.2,1.34]},
    {model:'boat',x:6.71,y:-.49,z:-8.25,yaw:.36,scale:1.15},
    {model:'mooring',x:POSTS.walk,y:top,z:-12.5},
    {model:'boat',x:-6.20,y:-.52,z:7.7,yaw:.08},
    {model:'cargo',x:4.78,y:top,z:-2.9,yaw:-1.32,contact:[.92,.62]},
    {model:'bench',x:-4.62,y:top,z:1.05,yaw:Math.PI,contact:[.5,1.15]},
    {model:'bench',x:3.94,y:top,z:9.2,yaw:.07,contact:[.5,1.15]});
  // Keep the boats and foreground props intact. Rail fittings on the two
  // edges of the pier can share three batches along its entire length.
  if(stereo)for(const p of places)if(p.model==='ropeBay'||p.model==='light'||p.model==='pile')p.compact=true;
  const lamps=places.filter(p=>p.model==='light').map(p=>({...p,x:p.x-Math.sign(p.x)*.34}));
  const lit=lightWalkway('lake',settings,lakeMoon,lamps,pierDeck(settings,settings.lighting!.direction),pierProps(settings,places,25,surface),
    {reach:.42,bounce:1.15,moonGain:.91,farLampFade:[30,56]});
  const pools=lightPatches('pier-lamp-pools',lamps.map(p=>({...p,y:top+.012,width:.72,length:.70,strength:.21})),'#b89b65',true);
  return [...lit,{...pools,daylightObjects:[pools.object]}];
}
