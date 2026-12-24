import * as T from 'three';
import type {Motion} from '../kit';
import {fixtureLight,type LightCard} from '../kit/fixtureLight';
import {settings} from './light';
import {LAMP_Y,LAMPS} from './plan';

/** Faint glow in the evening air around each lantern. */
export function halos(clock:Motion){
  const cards:LightCard[]=LAMPS.map(([x,z])=>{
    const range=Math.hypot(x,z)||1,fade=1-T.MathUtils.smoothstep(range,35,60)*.5,size=.90;
    return {center:[x,LAMP_Y-.05,z] as const,across:[size*z/range,0,-size*x/range] as const,up:[0,size,0] as const,color:[1.25*fade,.66*fade,.25*fade] as const,shape:2};
  });
  const part=fixtureLight(cards,settings,clock);part.object.name='clockwork-lamp-halos';part.object.renderOrder=6;
  part.object.material.defines={AUTHORED_NIGHT:1};
  return part;
}
