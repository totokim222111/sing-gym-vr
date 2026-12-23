import * as T from 'three';
import {finish,fogUniforms,seeded,type EnvironmentPart,type Motion} from '../kit';
import {settings} from './light';

/** 풍등: a handful of paper sky lanterns drifting up far outside the walls. */
export function skyLanterns(clock:Motion):EnvironmentPart{
  const body=new T.LatheGeometry([[.36,0],[.50,.35],[.56,.85],[.50,1.25],[.30,1.48],[0,1.56]].map(([r,y])=>new T.Vector2(r,y)),8);
  const random=seeded(88),phase:number[]=[],pose=new T.Object3D(),spots=[[-31,118],[-37,150],[-44,104],[-52,170],[-27.5,190],[33,142],[41,186],[49,122],[118,150],[-128,135],[164,160]];
  const material=new T.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{time:clock.time},
    vertexShader:`attribute vec2 drift;uniform float time;varying vec2 q;varying float glow,face;
      void main(){
        float t=fract(drift.x+time*drift.y);
        vec3 centre=instanceMatrix[3].xyz;
        centre.y+=t*66.;centre.x+=5.*sin(t*5.+drift.x*20.);centre.z+=3.*cos(t*4.+drift.x*9.);
        q=vec2(position.y/1.56,drift.x);
        // It shrinks to a spark with height. Fading instead would leave a grey smudge on the sky.
        glow=.90+.10*sin(time*2.3+drift.x*40.);
        float size=1.9*smoothstep(0.,.05,t)*(1.-smoothstep(.55,1.,t));
        vec4 eye=modelViewMatrix*vec4(centre+position*size,1.);face=abs(normalize(normalMatrix*normal).z);
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader:`varying vec2 q;varying float glow,face;void main(){
        vec3 c=mix(vec3(1.,.58,.20),vec3(.62,.22,.055),smoothstep(.05,.95,q.x))*(.55+.45*face)*glow;
        gl_FragColor=vec4(c,.90);${finish}}`});
  const object=new T.InstancedMesh(body,material,spots.length);
  spots.forEach(([azimuth,range],i)=>{
    const a=azimuth*Math.PI/180;pose.position.set(Math.sin(a)*range,2,-Math.cos(a)*range);pose.updateMatrix();
    object.setMatrixAt(i,pose.matrix);phase.push(((i*.618)%1)*.9+random()*.05,1/(150+random()*60));
  });
  body.setAttribute('drift',new T.InstancedBufferAttribute(new Float32Array(phase),2));
  object.frustumCulled=false;object.name='paper-sky-lanterns';object.renderOrder=-60;
  return {object};
}

/** Low vapour behind the paving's far edge: before the terrace, beside it and along the walls. */
export function groundMist(clock:Motion):EnvironmentPart{
  const pos:number[]=[],uv:number[]=[],tone:number[]=[];
  for(const [x0,z0,x1,z1,y,h,a] of [[-30,-76.2,30,-76.2,-.7,3.4,.62],[-64,-86.5,64,-86.5,-.6,6.4,.62],
    [-18.1,-72,-18.1,8,-.5,1.5,.34],[18.1,8,18.1,-72,-.5,1.5,.34]] as const){
    const length=Math.hypot(x1-x0,z1-z0);
    for(const [u,v] of [[0,0],[1,0],[1,1],[0,0],[1,1],[0,1]]){
      pos.push(x0+(x1-x0)*u,y+h*v,z0+(z1-z0)*u);uv.push(u*length,v);tone.push(a,length);
    }
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geometry.setAttribute('tone',new T.Float32BufferAttribute(tone,2));
  const material=new T.ShaderMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
    uniforms:{...fogUniforms(settings),time:clock.time},
    vertexShader:'attribute vec2 tone;varying vec2 q,strength;void main(){q=uv;strength=tone;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:`varying vec2 q,strength;uniform float time;
      float hash(vec2 p){vec3 a=fract(vec3(p.xyx)*.1031);a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);}
      float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
      void main(){
        float bank=noise(vec2(q.x*.11+time*.035,q.y*1.2))*.65+noise(vec2(q.x*.31-time*.05,q.y*2.4+4.))*.35;
        float body=smoothstep(q.y*.72,q.y*.72+.42,bank)*smoothstep(0.,.10,q.y)*(1.-smoothstep(.55,1.,q.y));
        body*=smoothstep(0.,9.,q.x)*smoothstep(0.,9.,strength.y-q.x);
        gl_FragColor=vec4(.088,.132,.222,body*strength.x);${finish}}`});
  const object=new T.Mesh(geometry,material);object.name='low-court-mist';object.renderOrder=2;
  return {object};
}
