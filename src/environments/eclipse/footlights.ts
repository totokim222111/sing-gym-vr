import * as T from 'three';
import {finish,optional,type Motion} from '../kit';

// Transparent, tapering sheets on the outside of the promenade. The lit centre
// describes a wider cone as it rises and dissipates well below the sky opening.
export function footlights(clock:Motion){
  const mat=new T.ShaderMaterial({
    transparent:true,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending,
    uniforms:{time:clock.time,beat:clock.beat},
    vertexShader:`
      varying vec2 st;varying float phase,sideSign;
      uniform float time;
      void main(){
        st=uv;
        float side=sign(instanceMatrix[3].x);
        phase=.43*instanceMatrix[3].z;
        sideSign=side;
        vec3 p=position;
        p.x*=.21+.79*uv.y;
        p.x+=side*uv.y*(3.94+.72*sin(time*.32+phase));
        p.z-=uv.y*(1.64-.91*cos(time*.24+phase));
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      varying vec2 st;varying float phase,sideSign;
      uniform float time,beat;
      void main(){
        float x=abs(st.x-.5)*2.,h=st.y;
        float penumbra=pow(1.-smoothstep(.0,.99,x),2.);
        float beam=penumbra*(1.-smoothstep(.0,.94,h))*(.46+2.8*exp(-34.*h));
        float pulse=(.51+.25*cos(phase+time*1.13))*(1.+(beat-1.)*2.7);
        vec3 c=mix(vec3(.44,.27,1.),vec3(.41,.55,1.),sideSign*.5+.5);
        gl_FragColor=vec4(c,min(.49,.34*beam*pulse));${finish}}`});
  const g=new T.PlaneGeometry(2.55,8.2,1,3).translate(0,4.1,0);
  const object=new T.InstancedMesh(g,mat,20),m=new T.Matrix4();
  for(let i=0;i<object.count;i++)object.setMatrixAt(i,m.makeTranslation((i%2?1:-1)*5.78,-.17,18-7*Math.floor(i/2)));
  object.name='eclipse-stage-light';object.frustumCulled=false;object.renderOrder=1;
  return optional({object,additiveMeshes:[object]});
}
