import * as T from 'three';
import type {HousingUniforms} from './housingMaterial';
import {lookFinish} from '../../render/sceneLook';

/** One premultiplied batch: a feathered mantle followed by camera-facing filaments. */
export function coreGuideGeometry(far=false){
  const vertices:number[]=[], uv:number[]=[], filament:number[]=[];
  function strip(a:number,b:number,inner:number,outer:number,id:number){
    for(const [angle,t,side] of [[a,inner,-1],[b,inner,1],[b,outer,1],[a,inner,-1],[b,outer,1],[a,outer,-1]]){
      vertices.push(Math.cos(angle),Math.sin(angle),t);uv.push(side,t);filament.push(id);
    }
  }
  const sides=far?8:24;
  for(let i=0;i<sides;i++){
    const a=i*2*Math.PI/sides,b=(i+1)*2*Math.PI/sides;
    if(far)strip(a,b,0,1,-1);
    else{strip(a,b,0,.32,-1);strip(a,b,.32,1,-1);}
  }
  const strands=far?5:9;
  for(let i=0;i<strands;i++)strip(i*2.39996,i*2.39996,0,1,i);
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  g.setAttribute('filament',new T.Float32BufferAttribute(filament,1));
  return g;
}

export function coreGuideMaterial(u:HousingUniforms,radius:number,lip:number,beat:{value:number}){
  return new T.ShaderMaterial({
    uniforms:{...u,radius:{value:radius},lip:{value:lip},beat},
    side:T.DoubleSide,forceSinglePass:true,transparent:true,depthWrite:false,premultipliedAlpha:true,
    vertexShader:`
      attribute vec4 guidePath,orbState;
      attribute float filament;
      uniform float radius,lip,pulse,nightAmount;
      varying vec3 tint,worldPos,surfaceNormal;
      varying vec2 coord;
      varying float strand,gain,seed;
      void main(){
        float t=position.z*(nightAmount>.5&&filament>=0.?.5:1.);
        coord=uv;strand=filament;seed=orbState.w;
        tint=instanceColor;
        mat4 frame=modelMatrix*instanceMatrix;
        vec3 d=normalize(guidePath.xyz);
        float reach=length(guidePath.xyz);
        float spread=radius+t*reach*.404026; // tan(22 degrees)
        vec3 lipRadial=vec3(position.xy,0.);
        vec3 tilt=cross(vec3(0.,0.,1.),d);
        vec3 tipRadial=lipRadial+cross(tilt,lipRadial)+cross(tilt,cross(tilt,lipRadial))/(1.+d.z);
        vec3 radial=mix(lipRadial,tipRadial,t);
        float lane=filament<0.?1.:.15+.64*fract(filament*.618);
        vec3 p=vec3(0.,0.,lip)+t*guidePath.xyz+radial*lane*spread;
        vec4 world=frame*vec4(p,1.);
        vec3 tangent=normalize(mat3(frame)*(d+radial*.404026*lane));
        vec3 toEye=cameraPosition-world.xyz;
        vec3 eye=normalize(toEye);
        if(filament>=0.){
          vec3 right=cross(eye,tangent);
          if(dot(right,right)<.0001)right=frame[0].xyz;
          // Keep a strand from dropping between pixels in the far field.
          float halfWidth=max((.0038+t*.0056)*length(frame[0].xyz),length(toEye)*.0025);
          world.xyz+=normalize(right)*uv.x*halfWidth;
        }
        worldPos=world.xyz;
        surfaceNormal=mat3(frame)*cross(vec3(-radial.y,radial.x,0.),d+radial*.404026);
        gain=orbState.x*orbState.z*(.76+.24*max(pulse,guidePath.w));
        gl_Position=projectionMatrix*viewMatrix*world;
      }`,
    fragmentShader:`
      uniform float beat,nightAmount;
      varying vec3 tint,worldPos,surfaceNormal;
      varying vec2 coord;
      varying float strand,gain,seed;
      void main(){
        // Interpolation leaves 4 at 3.9999997 in some pixels, which used to drop them at random.
        float id=floor(strand+.5);
        float t=coord.y;
        float distanceToEye=length(cameraPosition-worldPos);
        float endFade=1.-smoothstep(.57,1.,t);
        float alpha;vec3 color;
        if(id<0.){
          float facing=abs(dot(normalize(cameraPosition-worldPos),normalize(surfaceNormal)));
          alpha=(.004+.20*smoothstep(.02,.74,facing))*endFade*(1.-.44*t);
          color=mix(tint,vec3(1.),.11*(1.-t));
          if(nightAmount>.5){alpha*=.41*(1.-smoothstep(.47,.84,t));color=tint;}
        }else{
          // Increasing beat phase moves the bright head from the wide end to the lip.
          float wave=fract(t*1.65+beat+seed+id*.38197);
          float streak=smoothstep(.48,.92,wave)*(1.-smoothstep(.92,1.,wave));
          alpha=(.23+.85*streak)*endFade*(1.-smoothstep(.05,1.,abs(coord.x)));
          // Keep the hand colour in the strands; only the travelling head goes near-white.
          color=mix(tint,vec3(.97,1.,1.),.16+.57*streak*streak);
          if(nightAmount>.5){
            if(mod(id,2.)>.5)discard;
            float taper=1.-smoothstep(.14,1.,t);
            alpha=(.15+.76*streak)*taper*(1.-smoothstep(0.,max(.001,taper),abs(coord.x)));
            color=tint;
          }
        }
        if(id>4.5)alpha*=1.-smoothstep(7.1,8.35,distanceToEye);
        alpha*=gain*smoothstep(.50,.68,distanceToEye);
        if(alpha<.0039)discard;
        gl_FragColor=vec4(color*1.45,alpha);
        ${lookFinish}
        #include <premultiplied_alpha_fragment>
      }`
  });
}
