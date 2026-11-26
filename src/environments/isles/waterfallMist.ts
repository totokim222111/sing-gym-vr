import * as T from 'three';
import { finish, seeded } from '../kit/core';
import type { EnvironmentPart, Motion } from '../kit/core';

/** Small, low-alpha spray flecks drift below the painted waterfall tips. Their
 * bob uses the same island phase/period, so spray never detaches from a fall. */
export function waterfallMist(clock:Motion):EnvironmentPart {
  const rand=seeded(942),p:number[]=[],ph:number[]=[],periods:number[]=[],seeds:number[]=[];
  const ends=[[-40,-34,-76.3,.1,16],[-33.9,-34,-80.6,.1,16],[52.9,-32,-89.1,2.3,19],[-99.4,-27,94.2,1.7,17],[90,-37,83,4.7,12],[96,-37,77.6,4.7,12]];
  for(const [x,y,z,phase,period] of ends)for(let i=0;i<9;i++){
    p.push(x+(rand()-.5)*4,y-rand()*4,z+(rand()-.5)*3);ph.push(phase);periods.push(period);seeds.push(rand());
  }
  const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(p,3));geo.setAttribute('phase',new T.Float32BufferAttribute(ph,1));geo.setAttribute('period',new T.Float32BufferAttribute(periods,1));geo.setAttribute('seed',new T.Float32BufferAttribute(seeds,1));
  const mat=new T.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{time:clock.time},
    vertexShader:`uniform float time;attribute float phase,period,seed;varying float fade;void main(){float life=fract(seed+time*.055);vec3 p=position;p.y+=sin(time*6.283185/period+phase)*.6-life*4.;p.x+=sin(time*.23+seed*7.)*(1.+life*2.);vec4 q=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*q;gl_PointSize=clamp((220.+life*180.)/-q.z,2.,18.);fade=sin(life*3.14159)*.10;}`,
    fragmentShader:`varying float fade;void main(){vec2 p=(gl_PointCoord-.5)*2.;float d=dot(p,p);if(d>1.)discard;gl_FragColor=vec4(.74,.91,1.,(1.-d)*(1.-d)*fade);${finish}}`});
  const object=new T.Points(geo,mat);object.frustumCulled=false;object.name='drifting-waterfall-spray';return {object};
}
