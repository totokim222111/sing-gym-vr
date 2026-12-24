import * as T from 'three';
import {finish,type EnvironmentPart,type Motion} from '../kit';
import {f,groundGLSL,hallGLSL,lightUniforms,plan,vec,WATER,type Show,type Surfaces} from './light';

/** Black still water. The hall is folded back exactly, as the mirrored eye sees it; now and then a drop
 * from the roof sends three slow rings over it. */
export function lake(maps:Surfaces,clock:Motion,show:Show):EnvironmentPart{
  const material=new T.ShaderMaterial({uniforms:{...lightUniforms(maps,clock,show),groundMap:{value:maps.ground.texture}},
    vertexShader:`varying vec3 vWorld;void main(){vWorld=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.);}`,
    fragmentShader:`varying vec3 vWorld;${hallGLSL}${groundGLSL}
      vec2 rings(vec2 p,vec2 at,float start){
        vec2 d=p-at;float r=length(d),t=mod(pulse-start+960.,32.)-3.;if(t<0.||r>9.)return vec2(0.);
        float x=(r-t*.42)*9.;return d/max(r,.05)*sin(x)*exp(-x*x*.018)*exp(-t*.16)*smoothstep(0.,.25,r);
      }
      void main(){
        vec2 p=vWorld.xz;vec3 to=vWorld-cameraPosition;float d=length(to);vec3 ray=to/d;
        vec4 l=bakedGround(p,vec4(0.,1.,0.,.35));
        // Three slow swells of a closed room; finer ones fade with distance.
        vec3 s1=texture2D(stoneMap,p*vec2(.055,.040)+vec2(pulse/480.,pulse/320.)).rgb-.5,s2=texture2D(stoneMap,p.yx*vec2(.013,.011)-vec2(pulse/960.,0.)).rgb-.5;
        float near=1.-smoothstep(10.,60.,d);
        vec2 slope=s1.gb*.055*near+s2.gb*.030;
        slope+=.10*(${plan.drips.map(([x,z],i)=>`rings(p,${vec([x,z])},${f(i*11)})`).join('+')})*near;
        vec3 n=normalize(vec3(slope.x,1.,slope.y));vec3 r=reflect(ray,n);r.y=abs(r.y);
        float facing=max(.02,-ray.y),fresnel=.07+.88*pow(1.-facing,3.3);
        // Reflections stretch towards the eye where the surface is uneven.
        vec3 seen=hallAt(r,.6)*.6+hallAt(normalize(r+vec3(0.,.045*(1.-facing),0.)),2.)*.4;
        // The water itself: black, faintly lit from inside where the sun goes in, paler over the shallows.
        float shore=1.-smoothstep(.45,.95,l.y);
        vec3 body=vec3(.0030,.0032,.0055)+vec3(.105,.074,.036)*l.x*(.75+.5*s1.r)+vec3(.012,.011,.011)*l.w*l.w*1.6+localHue(vWorld)*l.z*l.z*.05;
        body+=vec3(.020,.017,.016)*shore*l.w;
        vec3 c=mix(body,seen*(.42+.58*smoothstep(.25,.75,l.y)),fresnel);
        c+=vec3(1.,.80,.54)*l.x*.05;
        gl_FragColor=vec4(mix(c,airAt(ray),(1.-exp(-max(0.,d-30.)*.0026))*.6),1.);${finish}}`});
  const object=new T.Mesh(new T.RingGeometry(2.6,150,64,3).rotateX(-Math.PI/2),material);
  object.name='black-lake';object.position.y=WATER;object.renderOrder=4;object.frustumCulled=false;
  return {object};
}
