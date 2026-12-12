import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {finish} from '../kit';
import type {Motion} from '../kit';
import {beacon} from './breakwater';

export function lighthouseBeam(clock:Motion){
  const range=46;
  // The lens faces the viewer as the beam rotates. Reuse its additive pass.
  const ray=new T.PlaneGeometry(range,7).translate(range/2,0,0);
  const lens=new T.PlaneGeometry(7.2,7.2);
  for(let i=0;i<4;i++)lens.attributes.uv.setX(i,lens.attributes.uv.getX(i)-2);
  const geometry=mergeGeometries([ray,lens]);
  ray.dispose();lens.dispose();
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,forceSinglePass:true,side:T.DoubleSide,
    blending:T.AdditiveBlending,uniforms:{time:clock.time},
    vertexShader:`varying vec2 q;void main(){
      q=uv;
      vec4 view=q.x<0.?modelViewMatrix[3]+vec4(position.xy,1.35,0.):modelViewMatrix*vec4(position,1.);
      gl_Position=projectionMatrix*view;
    }`,
    fragmentShader:`varying vec2 q;uniform float time;void main(){
      if(q.x<0.){
        vec2 p=2.*(q-vec2(-1.5,.5));
        float d=dot(p,p);
        float ember=exp(-89.*d)+.28*exp(-4.9*d)+.15*exp(-6.5*p.x*p.x-170.*p.y*p.y);
        gl_FragColor=vec4(1.,.78,.45,ember*(.76+.14*sin(time*.24)));
      }else{
        float width=.032+.37*q.x;
        float feather=exp(-3.4*pow((q.y-.5)/width,2.));
        float taper=smoothstep(.014,.054,q.x)*(1.-smoothstep(.40,1.,q.x));
        float seaMist=.86+.14*sin(q.x*38.-time*.43);
        gl_FragColor=vec4(.52,.37,.21,feather*taper*seaMist*.19);
      }
      ${finish}
    }`,defines:{AUTHORED_NIGHT:1},
  });
  const object=new T.Mesh(geometry,material);
  object.name='lighthouse-seaward-beam';object.position.set(beacon.x,10.8*beacon.scale,beacon.z);
  return {object,additiveMeshes:[object],mood(night:boolean){object.visible=night;},
    update(time:number){object.rotation.set(0,Math.PI-.31+.58*Math.sin(time*.24),.018,'YXZ');}};
}
