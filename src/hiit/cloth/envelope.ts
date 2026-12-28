import * as T from 'three';
import type {CoachRig} from '../rig';

/** Mark only the fabric influenced by the pleat chain, once at load time.
 * The game exporter packs skin and clothes together in the same primitive. */
export function pleatMask(mesh:T.SkinnedMesh){
  const panels=mesh.skeleton.bones.map(b=>/^J_Sec_Skirt_\d+_[1-4]$/.test(b.name));
  if(!panels.some(Boolean))return false;
  const {skinIndex,skinWeight}=mesh.geometry.attributes;
  const flags=new Uint8Array(skinIndex.count);
  let any=false;
  for(let i=0;i<flags.length;i++){
    for(let j=0;j<4;j++){
      if(!panels[skinIndex.getComponent(i,j)]||skinWeight.getComponent(i,j)<.001)continue;
      flags[i]=1;any=true;break;
    }
  }
  if(any)mesh.geometry.setAttribute('_pleat',new T.BufferAttribute(flags,1));
  return any;
}

// These are the existing joint vectors in model space. The IK solver mutates them in place.
export function legUniforms(rig:CoachRig){
  return {
    legR:{value:rig.joint('R_UpperLeg').at},bendR:{value:rig.joint('R_LowerLeg').at},ankleR:{value:rig.joint('R_Foot').at},
    legL:{value:rig.joint('L_UpperLeg').at},bendL:{value:rig.joint('L_LowerLeg').at},ankleL:{value:rig.joint('L_Foot').at},
  };
}

// The four-row bone lattice supplies gravity and inertia. Interpolation between
// adjacent folds can still cut a corner through a bent leg. Correct those points
// on the GPU after morphing and skinning, in the same space as the skinned mesh.
export const contactGLSL=`
  uniform vec3 legR,bendR,ankleR,legL,bendL,ankleL;
  vec3 outsideLeg(vec3 p,vec3 hip,vec3 knee,vec3 ankle) {
    vec3 axis=knee-hip;
    float t=clamp(dot(p-hip,axis)/dot(axis,axis),0.,1.);
    vec3 d=p-(hip+t*axis);
    float r=mix(.128,.106,smoothstep(.10,.94,t));
    float dist=length(d);
    // A sideways lunge can put one fold exactly on the thigh axis. Project
    // the fold over the thigh instead of splitting it between front and back.
    float side=smoothstep(.14,.26,abs(axis.x))*(1.-smoothstep(.07,.24,abs(axis.z)));
    if(side>0. && dist<r*1.45){
      vec3 up=vec3(0.,1.,0.);
      vec3 pole=normalize(up-axis*(axis.y/dot(axis,axis)));
      float along=smoothstep(.025,.26,t)*(1.-smoothstep(.61,.97,t));
      float w=side*along*(1.-smoothstep(.65,1.45,dist/r));
      d+=pole*(w*max(0.,.6*r-dot(d,pole)));
      p=hip+t*axis+d;
      dist=length(d);
    }
    if(dist<r){
      vec3 outward=d/max(dist,.0001);
      p+=outward*(r-dist);
    }
    vec3 shin=ankle-knee;
    float f=clamp(dot(p-knee,shin)/dot(shin,shin),0.,.5);
    vec3 offset=p-knee-f*shin;
    float gap=length(offset);
    return p+offset*(max(0.,.095-gap)/max(.0001,gap));
  }
  vec3 drapeCloth(vec3 p) {
    p=outsideLeg(p,legR,bendR,ankleR);
    return outsideLeg(p,legL,bendL,ankleL);
  }`;
