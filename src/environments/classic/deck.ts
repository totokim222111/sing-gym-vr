import * as T from 'three';
import {finish} from '../kit';
import {groundUV,picture} from './light';
import {DECK,LANDING} from './plan';

export function timber(){
  const grain=picture('assets/deck/timber.webp');
  grain.texture.colorSpace=T.NoColorSpace;grain.texture.wrapS=grain.texture.wrapT=T.RepeatWrapping;grain.texture.anisotropy=4;
  return grain;
}

/** Weathered teak in long planks with pitch in the joints. They run towards the open end of the deck and
 * across the landing. Joints and plugs are drawn in metres and averaged over the pixel, so nothing crawls. */
export const boardsGLSL=`
  uniform sampler2D surface,ground,grain;
  float stroke(float d,float halfWidth,float px){return clamp((halfWidth-d)/px+.5,0.,1.)*min(1.,2.*halfWidth/px);}
  void main(){
    vec2 p=vWorld.xz;bool low=p.x<${((DECK.left+LANDING.right)/2).toFixed(2)};vec2 q=low?p:p.yx+vec2(0.,40.); // Along, across.
    vec3 v=cameraPosition-vWorld;float range=length(v);v/=range;
    vec2 dx=dFdx(q),dy=dFdy(q),px=max(vec2(.0004),abs(dx)+abs(dy));
    const float WIDE=.158,LONG=4.4;
    float row=q.y/WIDE,line=floor(row),run=q.x/LONG+hash(vec2(line,3.7)),cell=floor(run);
    float id=hash(vec2(cell,line)),tint=hash(vec2(line,cell+9.));
    float ey=min(fract(row),1.-fract(row))*WIDE,ex=min(fract(run),1.-fract(run))*LONG;
    float gap=max(stroke(ey,.0042,px.y),stroke(ex,.0030,px.x));
    // Wooden plugs over the screws, two at every beam.
    float beam=abs(fract((q.x+.3)/1.10)-.5)*1.10;
    float plug=stroke(length(vec2(beam,ey-.036)),.0095,max(px.x,px.y));
    vec2 uv=q*.94+vec2(id*7.1,tint*5.3);
    vec3 cut=textureGrad(grain,uv,dx*.94,dy*.94).rgb;float tone=cut.b-.5;
    vec3 wear=texture2D(surface,p*.061).rgb-.5;float weather=wear.r,scuff=wear.b;
    // Oiled honey teak where feet pass, silver at the edges.
    vec3 honey=vec3(.350,.197,.094),silver=vec3(.300,.262,.215);
    vec3 c=mix(honey,silver,clamp(.34+.55*(tint-.5)+1.1*weather,0.,1.))*(.74+.46*id)*(1.+1.10*tone)*(1.+.42*scuff);
    c=mix(c,c*.62,plug*.8);
    float groove=max(0.,ey-.0042),fine=smoothstep(.7,3.2,.008/px.y);
    float ao=1.-.30*exp(-groove/.016)*min(1.,.030/px.y);
    c*=1.-.84*gap;
    vec4 traced=texture2D(ground,${groundUV('p')});
    float open=smoothstep(.06,.94,traced.r),sky=traced.g,pool=traced.b*traced.b*2.;
    vec2 tilt=(cut.rg-.5)*.80*min(1.,.006/max(px.x,px.y));
    tilt.y+=sign(fract(row)-.5)*(1.-smoothstep(0.,.008,groove))*.45*fine;
    vec3 n=normalize(low?vec3(tilt.x,1.,tilt.y):vec3(tilt.y,1.,tilt.x));
    vec3 lit=shade(c,n,v,open,sky*ao,pool,.14*(1.-gap));
    // Sky light sliding along the planks, dew and polish towards the horizon.
    float graze=pow(1.-max(0.,dot(n,v)),4.);
    lit+=(skySide*1.1+skyUp*.4)*graze*.26*sky*(1.-gap)*(.7+tone);
    lit+=LAMPLIGHT*lamp*pool*graze*.10;
    gl_FragColor=vec4(aerial(roll(lit),vWorld),1.);${finish}
  }`;
