import * as T from 'three';
import {finish,type Motion} from '../kit';
import {islesLightGLSL} from './light';

/** Every fall, stream and pool in one blended draw. Kind 0 falls, 1 runs or stands, 2 is mist at the foot. */
export function fallingWater(clock:Motion){
  const material=new T.ShaderMaterial({defines:{AUTHORED_NIGHT:1},transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,uniforms:{time:clock.time},
    vertexShader:`attribute vec4 color,_meta;varying vec3 vWorld,vNormal;varying vec2 vUv;varying float alpha,seed,width;flat varying float kind;
      void main(){kind=_meta.x;width=_meta.y/255.*4.;seed=_meta.w/255.;alpha=color.a;vUv=uv/256.;vec4 w=modelMatrix*vec4(position,1.);vWorld=w.xyz;vNormal=normal;gl_Position=projectionMatrix*viewMatrix*w;}`,
    fragmentShader:`varying vec3 vWorld,vNormal;varying vec2 vUv;varying float alpha,seed,width;flat varying float kind;${islesLightGLSL}
      float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
      float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
      void main(){
        vec3 c;float a;
        if(kind<.5){
          float slow=noise(vec2(vUv.x*3.2+seed*40.,vUv.y*.30-time*.62)),fine=noise(vec2(vUv.x*8.5+seed*90.,vUv.y*.75-time*1.35));
          float fineWeight=1.-smoothstep(.35,1.1,length(fwidth(vUv*vec2(8.5,.75))));
          float strand=slow*.62+mix(.5,fine,fineWeight)*.38;
          float side=abs(vUv.x)/max(.05,width),foam=smoothstep(.40,.62,strand);
          c=mix(vec3(.30,.60,.90),vec3(1.,1.,1.),clamp(foam+.45*smoothstep(.45,1.,side)+.35*(1.-alpha),0.,1.));
          a=alpha*(1.-smoothstep(.70,1.02,side+(strand-.5)*.55))*smoothstep(.02,.34,strand+alpha*.34);
        }else if(kind<1.5){
          vec2 q=vWorld.xz*1.7;float r=noise(q+vec2(time*.21,-time*.13))+noise(q*2.3-vec2(time*.17,time*.25))*.5;
          vec3 v=normalize(cameraPosition-vWorld);float glance=pow(1.-max(0.,v.y),3.);
          c=mix(vec3(.030,.200,.235),vec3(.33,.60,.86),.18+.72*glance+.16*(r-.75));c+=vec3(.75)*smoothstep(1.10,1.24,r)*.5;a=.90;
        }else{
          float d=length(vUv),puff=noise(vUv*1.8+vec2(seed*30.,-time*.10))*.65+noise(vUv*4.1+vec2(seed*70.,-time*.17))*.35;
          c=vec3(.86,.93,1.);a=(1.-smoothstep(.15,1.,d))*smoothstep(.20,.75,puff)*.52;
        }
        if(night())c=c*vec3(.150,.205,.330)+vec3(.05,.07,.11)*step(kind,1.5)*c.g;
        gl_FragColor=vec4(islesAir(c,vWorld),a);${finish}}`});
  const object=new T.Mesh(new T.BufferGeometry(),material);object.name='island-water';object.visible=false;object.renderOrder=3;
  return {object,load(scene:T.Group){
    const mesh=scene.getObjectByName('water') as T.Mesh,g=mesh.geometry;
    const from=g.getAttribute('position'),position=new Float32Array(from.count*3);
    for(let i=0;i<from.count;i++)position.set([from.getX(i)*mesh.scale.x+mesh.position.x,from.getY(i)*mesh.scale.y+mesh.position.y,from.getZ(i)*mesh.scale.z+mesh.position.z],i*3);
    object.geometry.setAttribute('position',new T.BufferAttribute(position,3));
    for(const name of ['normal','color','_meta','uv'])object.geometry.setAttribute(name,g.getAttribute(name));
    object.geometry.setIndex(g.index);object.geometry.computeBoundingSphere();object.visible=true;
  }};
}
