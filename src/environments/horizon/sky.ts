import {backgroundGLSL,backgroundPath} from '../kit/background';
import * as T from 'three';
import {finish,imageAsset,seeded,vertexWorld} from '../kit';
import galaxy from './galaxy.json';

import {blendSky,zenithProjection} from '../kit/zenith';
import {useZenithCap} from '../zenithAssets';
import {holeAxis,shadowRadius} from './disc';

/** Single stars as soft points, sharper than any picture of the sky could be. Those near the
 * hole stand where its gravity bends them to; a second, fainter image appears inside the ring. */
export function starPoints(count=1900){
  const random=seeded(77),position:number[]=[],light:number[]=[],size:number[]=[],ray=new T.Vector3(),flat=new T.Vector3();
  const band=new T.Vector3(...galaxy.pole),bend=shadowRadius*shadowRadius*1.12;
  const add=(v:T.Vector3,c:T.Color,bright:number,wide:number)=>{
    position.push(v.x*515,v.y*515+1.6,v.z*515);light.push(c.r*bright,c.g*bright,c.b*bright);size.push(wide);
  };
  const tint=new T.Color(),cool=new T.Color('#a9c6ff'),plain=new T.Color('#fff4e6'),warm=new T.Color('#ffc58f');
  for(let made=0,tries=0;made<count&&tries<count*12;tries++){
    const y=random()*1.16-.16,a=random()*Math.PI*2,q=Math.sqrt(1-y*y);ray.set(q*Math.sin(a),y,q*Math.cos(a));
    // Three times as many stars in the band of the galaxy.
    if(random()>.30+.70*Math.exp(-((ray.dot(band)/.20)**2)))continue;
    made++;
    const rare=Math.pow(random(),7),mix=random();
    tint.copy(mix<.55?plain:mix<.82?cool:warm);
    const bright=.10+.30*random()*random()+1.05*rare,wide=2.6+2.4*rare,forward=ray.dot(holeAxis);
    if(forward<.72){add(ray,tint,bright,wide);continue;}
    flat.copy(ray).multiplyScalar(1/forward).sub(holeAxis);
    const beta=flat.length();if(beta<.004)continue;flat.multiplyScalar(1/beta);
    const root=Math.sqrt(beta*beta+4*bend),near=(beta+root)/2,inner=(root-beta)/2,ease=T.MathUtils.smoothstep(forward,.72,.90);
    ray.copy(holeAxis).addScaledVector(flat,T.MathUtils.lerp(beta,near,ease)).normalize();
    add(ray,tint,bright*Math.min(1.5,near/Math.max(.05,beta)),wide);
    if(inner>shadowRadius*1.02&&forward>.9)add(ray.copy(holeAxis).addScaledVector(flat,-inner).normalize(),tint,bright*.5,wide);
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(position,3));
  geometry.setAttribute('light',new T.Float32BufferAttribute(light,3));
  geometry.setAttribute('size',new T.Float32BufferAttribute(size,1));
  const material=new T.ShaderMaterial({transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:'attribute vec3 light;attribute float size;varying vec3 vLight;void main(){vLight=light;gl_PointSize=size;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:`varying vec3 vLight;void main(){vec2 p=gl_PointCoord*2.-1.;float r=dot(p,p);if(r>1.)discard;gl_FragColor=vec4(vLight*exp(-r*2.6)*(1.-r),1.);${finish}}`});
  const object=new T.Points(geometry,material);object.name='bent-stars';object.renderOrder=-99;object.frustumCulled=false;return {object};
}


export function lensSky(){
  const {texture,ready}=imageAsset(backgroundPath('environments/horizon/starfield.webp'));texture.wrapS=T.RepeatWrapping;
  const capped=useZenithCap();
  const material=new T.ShaderMaterial({side:T.BackSide,depthWrite:false,uniforms:{stars:{value:texture},shadow:{value:shadowRadius}},vertexShader:vertexWorld,
    fragmentShader:`varying vec3 vWorld;uniform sampler2D stars;uniform float shadow;
    const float PI=3.14159265;
    ${capped?zenithProjection('horizon'):''}
    ${backgroundGLSL('horizon/starfield')}
    vec3 starPlate(vec3 d){
      vec2 uv=vec2(.5+atan(d.x,-d.z)/(2.*PI),.5+asin(clamp(d.y,-1.,1.))/PI);
      return sampleBackground(stars,uv,0.).rgb;
    }
    void main(){
      vec3 ray=normalize(vWorld-cameraPosition);
      const vec3 axis=vec3(${holeAxis.toArray().map(n=>n.toFixed(6)).join(',')});
      vec3 up=normalize(cross(vec3(1.,0.,0.),axis));
      float forward=dot(ray,axis);
      vec2 p=vec2(ray.x,dot(ray,up))/max(.06,forward);
      float r=length(p);
      // Thin lens equation beta = theta - theta_E^2/theta in the local tangent plane.
      vec2 beta=p*(1.-shadow*shadow*1.12/max(.0001,r*r));
      vec3 source=normalize(axis+vec3(beta.x,0.,0.)+up*beta.y);
      vec3 lensed=normalize(mix(ray,source,smoothstep(.7,.98,forward)));
      vec3 sky=${capped?blendSky('lensed','starPlate(lensed)',
        'sampleBackground(stars,vec2(.59,.84)+(capUV(lensed)-.5)*vec2(.24,.27),0.).rgb'):'starPlate(lensed)'};
      if(forward>.70){
        float rho=length(p)/shadow,aa=clamp(fwidth(rho),.002,.024);
        // Light of the gas, scattered in the thin halo around it.
        sky+=(vec3(.030,.0135,.0050)*exp(-rho*.55)+vec3(.030,.0150,.0060)*exp(-pow((p.y/shadow+.1*p.x/shadow)*1.1,2.)-rho*.35))*smoothstep(.70,.80,forward);
        sky*=smoothstep(1.-aa*.6,1.+aa*.6,rho);
      }
      gl_FragColor=vec4(sky,1.);${finish}}`});
  const object=new T.Mesh(new T.SphereGeometry(525,48,24),material);
  object.position.y=1.6;object.name='lensed-celestial-sphere';object.renderOrder=-100;return {object,ready};
}
