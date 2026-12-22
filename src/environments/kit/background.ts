import layouts from '../backgroundLayouts.json';
import {useZenithCap} from '../zenithAssets';

/** Rows, front longitude, horizon height, degrees of elevation, then optionally the
 * width and the peak rows per degree at the horizon. Rows above the horizon must not
 * fall below the authored chart, or stars and spires smear into vertical streaks. */
const plates:Readonly<Record<string,number[]>>=layouts;
const ambient={height:704,u:.5,v:.5,span:180,peak:8};
const sizedCards=new Set(['coast/right-cape','coast/rear-hills','isles/cloud-bank-v2','ringworld/planet-clouds','horizon/accretion']);

export function backgroundPath(path:string){
  const key=path.match(/environments\/(.+)\.webp$/)?.[1];
  if(!key||!useZenithCap())return path;
  // The shader undoes this exact grid, so a cached picture from an older bake must not be reused.
  const plate=key.endsWith('/ambient')?[ambient.height,,,,2880]:plates[key];
  if(plate)return path.replace(/\.webp$/,`-hires.webp?grid=${plate[4]??5504}x${plate[0]}`);
  return sizedCards.has(key)?path.replace(/\.webp$/,'-hires.webp'):path;
}

export function backgroundCapPath(path:string){
  return path.replace(/\.webp$/,'-hires.webp');
}

export function backgroundGLSL(key:string,name='sampleBackground'){
  const data=plates[key];
  const layout=key==='ambient'?ambient:data&&{height:data[0],u:data[1],v:data[2],span:data[3],peak:data[5]??20};
  if(!layout)return `
    vec4 ${name}(sampler2D map,vec2 uv,float bias){return texture2D(map,uv,bias);}
  `;

  if(!useZenithCap())return `
    vec4 ${name}(sampler2D map,vec2 uv,float bias){
      vec2 dx=dFdx(uv),dy=dFdy(uv);
      dx.x-=round(dx.x);dy.x-=round(dy.x);
      return textureGrad(map,uv,dx*exp2(bias),dy*exp2(bias));
    }
  `;
  const {height,u,v,span,peak}=layout;
  const inner=(height<=480?4:5)/span, falloff=(height<=480?4:8)/span;
  const integrated=(distance:number)=>{
    const t=Math.max(0,Math.min(1,(distance-inner)/falloff));
    return Math.min(distance,inner)+falloff*(t-t**3*(1-.5*t));
  };
  const bottomArea=integrated(v);
  const area=bottomArea+integrated(1-v);
  const density=Math.max(1,Math.min(peak*span/height,.7/area));
  const boost=(density-1)/(1-density*area);
  const number=(value:number)=>value.toFixed(10);
  return `
    // Integrate a smoothstep falloff to preserve positions and slope at the wrap.
    float ${name}Area(float d,float inside,float transition){
      float t=clamp((d-inside)/transition,0.,1.);
      return min(d,inside)+transition*(t-t*t*t*(1.-.5*t));
    }
    vec4 ${name}(sampler2D map,vec2 uv,float bias){
      float u=fract(uv.x-${number(u)}+.5)-.5;
      float ru=abs(u),t=1.-smoothstep(1./6.,5./24.,ru);
      float slope=(12.+8.3*t)/15.1125;
      float position=(u*12.+sign(u)*8.3*${name}Area(ru,1./6.,1./24.))/15.1125+.5;
      vec2 dx=dFdx(uv),dy=dFdy(uv);
      // Differentiate the input chart, repair its branch cut, then apply the Jacobian.
      dx.x=(dx.x-round(dx.x))*slope;
      dy.x=(dy.x-round(dy.x))*slope;
      float v=clamp(uv.y,0.,1.)-${number(v)};
      float vSlope=(1.+${number(boost)}*(1.-smoothstep(${number(inner)},${number(inner+falloff)},abs(v))))/${number(1+boost*area)};
      float row=(v+${number(v+boost*bottomArea)}+sign(v)*${number(boost)}*${name}Area(abs(v),${number(inner)},${number(falloff)}))/${number(1+boost*area)};
      dx.y*=vSlope;dy.y*=vSlope;
      return textureGrad(map,vec2(position,row),dx*exp2(bias),dy*exp2(bias));
    }
  `;
}
