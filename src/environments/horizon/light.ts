import * as T from 'three';
import {HOLE,holeAxis,shadowRadius} from './disc';

const v3=(v:T.Vector3)=>`vec3(${v.toArray().map(n=>n.toFixed(6)).join(',')})`;
const lean=T.MathUtils.degToRad(HOLE.lean),up=new T.Vector3(1,0,0).cross(holeAxis);

/** All the light on the ship: the disc ahead (traced shadows arrive as `sun`), starlight from
 * the blue side of the sky and the ship's own lamps. */
export const shipLightGLSL=`
  const vec3 AXIS=${v3(holeAxis)},ABOVE=${v3(up)},EMBER=vec3(1.,.62,.32),LAMP=vec3(1.,.84,.62);
  // The disc as a mirror of the given roughness would show it: two wings, an arch and a dark eye.
  // A floor seen at a low angle draws the picture out towards the viewer: the last number says how far.
  float discMirror(vec3 r,float rough,float pull){
    float f=dot(r,AXIS);if(f<.12)return 0.;
    vec2 p=vec2(r.x,dot(r,ABOVE)/pull)/(f*${shadowRadius.toFixed(5)});
    p=vec2(${Math.cos(lean).toFixed(5)}*p.x+${Math.sin(lean).toFixed(5)}*p.y,${Math.cos(lean).toFixed(5)}*p.y-${Math.sin(lean).toFixed(5)}*p.x);
    float b=rough*rough*5.,q=length(p)-1.55;
    float wing=exp(-(p.y+.12)*(p.y+.12)/(.10+b)-(p.x+.8)*(p.x+.8)/(5.+2.*b))*sqrt(.10/(.10+b))*1.5;
    float arch=exp(-q*q/(.11+b))*smoothstep(-1.1,.5,p.y)*sqrt(.11/(.11+b));
    return (wing+arch)*smoothstep(.12,.4,f);
  }
  vec3 shipLight(vec3 pigment,vec3 n,vec3 v,float metal,float rough,float sun,float lamp,float pull,float gain){
    float nv=max(.001,dot(n,v)),facing=pow(1.-nv,5.);
    vec3 sky=mix(vec3(.030,.026,.030),vec3(.066,.092,.160),.5+.5*n.y)+vec3(.050,.027,.012)*max(0.,-n.z);
    vec3 c=pigment*(1.-.75*metal)*(sky+EMBER*3.1*sun+LAMP*2.6*lamp);
    vec3 f0=mix(vec3(.045),pigment*1.5+.04,metal),r=reflect(-v,n);
    vec3 f=f0+(1.-f0)*facing*(1.-rough);
    // What is not the disc is night, a little blue overhead.
    vec3 around=mix(vec3(.012,.011,.014),vec3(.050,.072,.125),smoothstep(-.25,.75,r.y+.25*r.z));
    // Edges against the light carry a thin rim of it.
    float rim=pow(1.-nv,4.)*smoothstep(.25,.95,-dot(v,AXIS))*(1.-smoothstep(.45,.92,n.y));
    return c+f*(around+EMBER*gain*discMirror(r,rough,pull)*smoothstep(0.,.10,sun)+LAMP*lamp*.55*(1.-rough))+EMBER*rim*.30;
  }`;
