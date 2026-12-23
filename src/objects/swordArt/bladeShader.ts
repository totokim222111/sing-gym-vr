import {bladeShape} from './geometry';
import {BLADE_RADIUS} from '../swords/blades';

// GLSL shared by every blade style: the vertex placement, the near-field limits and the exact view-ray frame.
const S=bladeShape,R=BLADE_RADIUS;
/** GLSL float literal. */
export const f=(x:number)=>{const s=String(+x.toFixed(6));return s.includes('.')||s.includes('e')?s:s+'.';};

/**
 * How far a flat blade is rolled about its axis, in radians, from edge-forward (the way a fist holds a sword)
 * toward flat-forward, mirrored between the hands. The eye sits within about 35° of the wrist side of the grip in
 * the guard and through a cut, so this much roll keeps the flat turned to the player.
 */
export const BLADE_ROLL=1.13;
/** World axes of a solid blade's section: across its width (edge to edge) and out of its flat face. */
export const sectionAxes=`{
    float turn=handIndex<.5?-1.:1.;
    across=m[0].xyz/max(1e-6,length(m[0].xyz))*(turn*${f(Math.sin(BLADE_ROLL))})+m[2].xyz/max(1e-6,length(m[2].xyz))*${f(Math.cos(BLADE_ROLL))};
    face=cross(across,X);
  }`;

// Keep the emitter, axis and tip at the measured pose. Limit near-field coverage
// to about 4.25 degrees, restoring the full diameter just past the play plane.
// Scale by the centreline depth (shared by both eyes for parallel views), never
// by a rim vertex or one eye's horizontal distance to the controller.
export const focusVarying='varying vec4 focus;';
export const bladeVertex=`attribute float handIndex;
varying vec3 W,A,X;varying float L,h;
${focusVarying}
#ifdef SOLID
varying vec3 across,face;
#endif
#ifdef FLAME
uniform vec4 flow[2];uniform vec3 swing[2];varying vec4 F;varying vec3 V;
#endif
void main(){
  mat4 m=modelMatrix*instanceMatrix;
  L=max(1e-4,length(m[1].xyz));X=m[1].xyz/L;A=m[3].xyz;h=handIndex;
  vec3 p=position;p.y=(p.y<.5?p.y:L-1.+p.y)/L;
  vec3 centre=(viewMatrix*vec4(A+X*(p.y*L),1.)).xyz;
  focus=vec4(centre.xy,-centre.z,clamp(-centre.z*.90,.20,1.));
  p.xz*=focus.w;
  vec4 w=m*vec4(p,1.);W=w.xyz;
  #ifdef FLAME
  F=handIndex<.5?flow[0]:flow[1];V=mat3(modelMatrix)*(handIndex<.5?swing[0]:swing[1]);
  #endif
  #ifdef SOLID
  ${sectionAxes}
  #endif
  gl_Position=projectionMatrix*viewMatrix*w;
}`;
/** How much of a blade shows at a fragment (needs `focus`): it thins by up to `thin` near the line of sight. */
export const visibilityGLSL=(thin=.58)=>`// Broad, continuous falloff near the line of sight. Read the incoming note
// through both beams when the hands cross. No extra mask, texture or draw.
float visibility(){
  float z=max(.04,focus.z);
  float eccentricity=dot(focus.xy,focus.xy)/(z*z);
  float centre=1.-smoothstep(.032,.28,eccentricity);
  return smoothstep(.065,.29,z)*(1.-${f(thin)}*centre*(1.-smoothstep(.54,1.30,z)));
}
`;
// Every blade fragment finds where its view ray passes the blade axis: u metres above the emitter and s metres
// to the side (signed). Radii are then exact for any view, so edges, glow and flame need no fine mesh.
export const frameGLSL=`uniform vec3 mint,coral;uniform float seconds;
varying vec3 W,A,X;varying float L,h;
${focusVarying}
${visibilityGLSL()}vec3 side;
void frame(out float u,out float s){
  vec3 v=normalize(W-cameraPosition),w0=cameraPosition-A;
  float b=dot(v,X),d=dot(v,w0),e=dot(X,w0),k=1./max(1e-4,1.-b*b);
  u=(e-b*d)*k;
  side=cross(X,v);side*=inversesqrt(max(1e-8,dot(side,side)));
  s=dot(w0+v*((b*e-d)*k),side)/focus.w;
}
// Beam core radius: the bloom from the emitter, then a slight taper to the rounded tip.
float coreRadius(float u){
  float tip=L-${f(S.tipRadius)};
  return u<${f(S.bodyStart)}?${f(S.rootRadius)}+${f(R-S.rootRadius)}*smoothstep(${f(S.bloomStart)},${f(S.bloomEnd)},u)
    :mix(${f(R)},${f(S.tipRadius)},clamp((u-${f(S.bodyStart)})/(tip-${f(S.bodyStart)}),0.,1.));
}
float shellRadius(float u,float outer){return ${f(S.shellRootRadius)}+(outer-${f(S.shellRootRadius)})*smoothstep(${f(S.shellStart)},${f(S.shellBloomEnd)},u);}
`;
export const flickerGLSL=`(.985+.015*sin(seconds*28.+u*9.))`;
