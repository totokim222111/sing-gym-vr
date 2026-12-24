import {backgroundCapPath} from './background';
import bands from '../zenithBands.json';
import {exposurePair} from './assets';

// The inscribed circle touches the blend start. The only
// stereographic singularity is -Y, outside the sampled domain.
export function zenithProjection(id:string){
  const [start,end]=(bands as Record<string,number[]>)[id]??bands.default;
  const rad=Math.PI/180;
  const scale=.5/Math.tan((90-start)*rad/2);
  return `
  const float capStart=${Math.sin(start*rad).toFixed(10)},capEnd=${Math.sin(end*rad).toFixed(10)};
  vec2 capUV(vec3 dir){return .5+${scale.toFixed(10)}*dir.xz/(1.+dir.y);}
  float capWeight(float height){return smoothstep(capStart,capEnd,height);}
`;
}

export function vaultCap(id:string){
  const pair=exposurePair(backgroundCapPath('environments/'+id+'/zenith.webp'),
    backgroundCapPath('environments/'+id+'/zenith-night.webp'),true);
  return {uniforms:{dayCap:{value:pair.day},nightCap:{value:pair.night}},ready:pair.ready,mood:pair.mood};
}

// The caller supplies expressions, so neither chart is evaluated outside its band.
export function blendSky(direction:string,lower:string,upper:string){
  return `(${direction}.y<=capStart ? ${lower} :
    (${direction}.y>=capEnd ? ${upper} : mix(${lower},${upper},capWeight(${direction}.y))))`;
}
