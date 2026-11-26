import * as T from 'three';
import {finish} from '../kit';
import type {Motion} from '../kit';
import {beacon} from './breakwater';

export function lighthouseBeam(clock:Motion){
  const range=46;
  const geometry=new T.PlaneGeometry(range,7).translate(range/2,0,0);
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,forceSinglePass:true,side:T.DoubleSide,
    blending:T.AdditiveBlending,uniforms:{time:clock.time},
    vertexShader:`varying vec2 q;void main(){q=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 q;uniform float time;void main(){
      float width=.032+.37*q.x;
      float feather=exp(-3.4*pow((q.y-.5)/width,2.));
      float taper=smoothstep(.014,.054,q.x)*(1.-smoothstep(.40,1.,q.x));
      float seaMist=.86+.14*sin(q.x*38.-time*.43);
      gl_FragColor=vec4(.52,.37,.21,feather*taper*seaMist*.19);${finish}
    }`,defines:{AUTHORED_NIGHT:1},
  });
  const object=new T.Mesh(geometry,material);
  object.name='lighthouse-seaward-beam';object.position.set(beacon.x,10.8*beacon.scale,beacon.z);
  return {object,additiveMeshes:[object],mood(night:boolean){object.visible=night;},
    update(time:number){object.rotation.set(0,Math.PI-.31+.58*Math.sin(time*.24),.018,'YXZ');}};
}
