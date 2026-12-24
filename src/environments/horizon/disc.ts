import * as T from 'three';
import {finish,imageAsset,type EnvironmentPart,type Motion} from '../kit';
import lens from './lens.json';

/** The hole on the sky: height above the horizon and size of its shadow, in degrees. The disc
 * leans a little, so its two wings never lie level with the deck. */
export const HOLE={lift:16.6,shadow:10.2,lean:6.2} as const;
const rad=T.MathUtils.degToRad;
export const holeAxis=new T.Vector3(0,Math.sin(rad(HOLE.lift)),-Math.cos(rad(HOLE.lift)));
export const shadowRadius=Math.tan(rad(HOLE.shadow));
const across=new T.Vector3(1,0,0),upward=new T.Vector3().crossVectors(across,holeAxis);
/** Inner and outer edge of the gas, in masses of the hole. */
const INNER=5.2,OUTER=21;

/** Polar patch of sky around the hole. Each vertex knows where its line of sight meets the disc,
 * the first time and, bent right round the hole, the second (see art/env/horizon/lens.py). */
function patch(){
  const {angles,rings,places}=lens,column=angles.length,turn=column-1,position:number[]=[],place:number[]=[],at:number[]=[],index:number[]=[];
  const lean=rad(HOLE.lean),point=new T.Vector3(),span=turn*2;
  for(let ring=0;ring<rings.length;ring++)for(let i=0;i<=span;i++){
    // The table runs from straight down to straight up on the right; the left half mirrors it.
    const mirrored=i>turn,k=(ring*column+(mirrored?span-i:i))*4,side=mirrored?-1:1;
    const angle=mirrored?Math.PI-angles[span-i]:angles[i],x=rings[ring]*Math.cos(angle),y=rings[ring]*Math.sin(angle);
    place.push(places[k]*side,places[k+1],places[k+2]*side,places[k+3]);at.push(x,y);
    const u=(x*Math.cos(lean)-y*Math.sin(lean))*shadowRadius,v=(x*Math.sin(lean)+y*Math.cos(lean))*shadowRadius;
    point.copy(holeAxis).addScaledVector(across,u).addScaledVector(upward,v).normalize().multiplyScalar(505);
    position.push(point.x,point.y+1.6,point.z);
    if(ring&&i<span){const a=(ring-1)*(span+1)+i,b=a+span+1;index.push(a,b,b+1,a,b+1,a+1);}
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(position,3));
  geometry.setAttribute('place',new T.Float32BufferAttribute(place,4));
  geometry.setAttribute('at',new T.Float32BufferAttribute(at,2));
  geometry.setIndex(index);return geometry;
}

export function accretionDisc(clock:Motion):EnvironmentPart{
  const gas=imageAsset('environments/horizon/gas.webp');
  gas.texture.wrapS=T.RepeatWrapping;gas.texture.wrapT=T.ClampToEdgeWrapping;gas.texture.anisotropy=8;gas.texture.colorSpace=T.NoColorSpace;
  const material=new T.ShaderMaterial({transparent:true,premultipliedAlpha:true,depthWrite:false,side:T.DoubleSide,
    uniforms:{gas:{value:gas.texture},time:clock.time},
    vertexShader:`attribute vec4 place;attribute vec2 at;varying vec4 q;varying vec2 p;
      void main(){q=place;p=at;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec4 q;varying vec2 p;uniform sampler2D gas;uniform float time;
    const float TAU=6.2831853,INNER=${INNER.toFixed(1)},OUTER=${OUTER.toFixed(1)},SPREAD=${Math.log(OUTER/INNER).toFixed(5)};
    // Ember, orange, pale gold, white: the colours of iron in a forge.
    vec3 heat(float t){
      vec3 c=mix(vec3(.40,.070,.010),vec3(1.,.325,.062),smoothstep(.18,.64,t));
      c=mix(c,vec3(1.,.63,.27),smoothstep(.60,1.,t));return mix(c,vec3(1.,.92,.78),smoothstep(.95,1.45,t));
    }
    // Light and cover of the gas at one crossing. s is (x,z)/r^2.
    vec4 matter(vec2 s,float knots){
      float u=length(s);if(u<${(1/OUTER).toFixed(5)}||u>${(1/INNER).toFixed(5)})return vec4(0.);
      float r=1./u,out1=log(r/INNER)/SPREAD,turn=atan(s.x,s.y)/TAU,wind=.62*pow(r,-1.5);
      vec2 dx=dFdx(s),dy=dFdy(s);
      dx=vec2(s.y*dx.x-s.x*dx.y,-dot(s,dx)*TAU/SPREAD)/(u*u*TAU);dy=vec2(s.y*dy.x-s.x*dy.y,-dot(s,dy)*TAU/SPREAD)/(u*u*TAU);
      // The inner gas laps the outer. Two copies take turns before the shear winds them up.
      const float HOLD=46.;
      float a=fract(time/HOLD),b=fract(a+.5),mixed=abs(2.*a-1.);
      vec3 g=mix(textureGrad(gas,vec2(turn+wind*HOLD*(a-.5)+time*.006,out1),dx,dy).rgb,
                 textureGrad(gas,vec2(turn+.37+wind*HOLD*(b-.5)+time*.006,out1),dx,dy).rgb,mixed);
      // The inner rim is swept clean; further out the gas breaks into clouds and bare lanes.
      float body=smoothstep(0.,.16,out1)*pow(1.-out1,1.35),dense=mix(.62,.10+1.15*g.g,smoothstep(.0,.30,out1)),thread=mix(.45,g.r,smoothstep(.02,.22,out1));
      float speed=min(.62,inversesqrt(max(.6,r-2.))),toward=-s.x*r;
      float shift=.92/(1.-speed*toward*.78);
      float hot=pow(INNER*1.18/r,.62)*shift;
      float light=body*dense*(.42+.74*thread*thread)*shift*shift*(1.+knots*1.6*g.b);
      return vec4(heat(hot*(.62+.34*thread+.30*dense))*light*3.4*hot,clamp(body*(.30+1.5*dense),0.,1.));
    }
    void main(){
      vec4 near=matter(q.xy,1.),far=matter(q.zw,0.);
      float rho=length(p),aa=fwidth(rho),left=.5-.5*p.x/max(rho,.001);
      // Seen bent under the hole, the far side is faint; the lane ends there.
      vec3 c=near.rgb+far.rgb*(1.-.9*near.a)*mix(.10,.62,smoothstep(-1.0,.35,p.y));
      float ring=max(.0075,aa*.8);
      c+=vec3(1.,.80,.55)*exp(-pow((rho-1.004)/ring,2.))*(.10+.55*left*left)*(.0075/ring)*(1.-near.a)*(.35+.65*smoothstep(-.9,.1,p.y));
      c*=1.-smoothstep(3.3,4.0,rho);
      c=1.-exp(-c*1.25);
      gl_FragColor=vec4(c,near.a*.85*(1.-smoothstep(3.3,4.0,rho)));${finish}
    }`});
  const object=new T.Mesh(patch(),material);object.name='accretion-disc';object.frustumCulled=true;object.renderOrder=-90;
  return {object,ready:gas.ready};
}
