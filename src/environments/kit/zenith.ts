import {backgroundCapPath,backgroundGLSL} from './background';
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
    backgroundCapPath('environments/'+id+'/zenith-night.webp'),id!=='inverted');
  return {uniforms:{dayCap:{value:pair.day},nightCap:{value:pair.night}},ready:pair.ready,mood:pair.mood};
}

// Reused for the water mirror and the city's glass. Only the transition
// band samples both maps. Above it, even the longitude lookup is bypassed.
export const vaultPlatesGLSL=(id:string)=>backgroundGLSL(id+'/panorama','daySample')+backgroundGLSL(id+'/night','nightSample');

export const vaultCapGLSL=(id:string)=>zenithProjection(id)+vaultPlatesGLSL(id)+`
  uniform sampler2D dayCap,nightCap;
  // Inverted carries the city transition in the cap itself. Switch samplers
  // while both still show the same panorama registration.
  const float skyEnd=${id==='inverted'?Math.sin(34*Math.PI/180).toFixed(10):'capEnd'};
  vec4 skySample(sampler2D plate,sampler2D cap,vec2 uv,vec3 dir,float bias,bool night){
    vec4 color=vec4(0.);
    if(dir.y<=capStart){
      color=(night?nightSample(plate,uv,bias):daySample(plate,uv,bias));
    }else{
      color=texture2D(cap,capUV(dir),bias);
      if(dir.y<skyEnd){
        ${id==='inverted'?`// Advance through the upright facade rows at the lower rim, before
        // they can turn into elongated columns. The bake uses the same registration.
        uv.y=min(.998,uv.y+(3.1/2.88)*(asin(dir.y)-${(bands.inverted[0]*Math.PI/180).toFixed(10)}));`:''}
        color=mix((night?nightSample(plate,uv,bias):daySample(plate,uv,bias)),color,smoothstep(capStart,skyEnd,dir.y));
      }
    }
    return color;
  }
`;

// The caller supplies expressions, so neither chart is evaluated outside its band.
export function blendSky(direction:string,lower:string,upper:string){
  return `(${direction}.y<=capStart ? ${lower} :
    (${direction}.y>=capEnd ? ${upper} : mix(${lower},${upper},capWeight(${direction}.y))))`;
}
