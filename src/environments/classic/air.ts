import * as T from 'three';
import type {Motion} from '../kit';
import {fixtureLight,type LightCard} from '../kit/fixtureLight';
import {settings} from './light';
import {LAMPS,MASTS,TOWER} from './plan';

/** Faint glow in the damp air around each lantern; at night it carries the lamps of the far tower too. */
export function halos(clock:Motion){
  const spots=[...LAMPS.map(([x,y,z,power])=>[x,y,z,.62*Math.sqrt(power)]),...MASTS.map(([x,,z])=>[x-Math.sign(x)*.72,1.78,z,.75]),[TOWER.x,15.3,TOWER.z,5.2]];
  const cards:LightCard[]=spots.map(([x,y,z,size])=>{
    const range=Math.hypot(x,z)||1,fade=1-T.MathUtils.smoothstep(range,30,95)*.45;
    return {center:[x,y,z] as const,across:[size*z/range,0,-size*x/range] as const,up:[0,size,0] as const,color:[1.05*fade,.60*fade,.24*fade] as const,shape:2};
  });
  const part=fixtureLight(cards,settings,clock);part.object.name='classic-lamp-halos';part.object.renderOrder=6;
  part.object.material.defines={AUTHORED_NIGHT:1};
  return part;
}
