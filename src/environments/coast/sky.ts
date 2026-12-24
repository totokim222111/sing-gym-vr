import * as T from 'three';
import {finish,vertexWorld} from '../kit';
import {blendSky,zenithProjection} from '../kit/zenith';
import {lightGLSL,plateGLSL,type Daylight} from './light';

/** Painted sunset or moonlit horizon below, drawn cirrus and stars above it. Drawn after the solid
 * scene, so the mole and the town hide it instead of being painted over it. */
export function sky(light:Daylight){
  const material=new T.ShaderMaterial({side:T.BackSide,depthWrite:false,vertexShader:vertexWorld,defines:{AUTHORED_NIGHT:1},
    uniforms:{...light.uniforms,plate:{value:light.plate}},
    fragmentShader:`varying vec3 vWorld;${lightGLSL}${plateGLSL}${zenithProjection('coast')}
      float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
      vec3 upper(vec3 ray){
        // The lower edge continues the flat top row of the plates.
        vec3 day=mix(vec3(.0578,.1119,.1946),vec3(.0290,.0610,.1230),smoothstep(.60,1.,ray.y));
        vec3 dark=mix(vec3(.0006,.0176,.0630),vec3(.0020,.0090,.0330),smoothstep(.60,1.,ray.y));
        vec2 p=mat2(.87,-.49,.49,.87)*ray.xz/(.30+ray.y)*vec2(1.7,5.6)+vec2(time*.005,0.);
        // Combed ice cloud: fine threads bent by a slow drift, torn into separate tufts.
        float broad=noise(p*.40+3.1),bend=noise(p*vec2(.9,.5)+11.);
        vec2 comb=vec2(p.x*1.15,p.y*2.6+bend*3.4+p.x*.5);
        float fibre=noise(comb)*.40+noise(comb*vec2(1.9,2.7)+7.)*.32+noise(comb*vec2(3.1,6.3)+19.)*.28;
        float veil=smoothstep(.42,.86,fibre)*smoothstep(.40,.78,broad+.22*(bend-.5))*smoothstep(capStart,.80,ray.y);
        return mix(day+vec3(.33,.235,.20)*veil*(.55+.45*dot(ray.xz,discDir.xz)),dark+vec3(.030,.046,.078)*veil,night);
      }
      float star(vec2 grid,float density){
        vec2 cell=floor(grid),q=fract(grid)-.5;float seed=hash(cell);
        q-=.5*(vec2(hash(cell+7.1),hash(cell-13.3))-.5);
        float size=mix(.026,.066,pow(hash(cell+72.4),7.)),aa=clamp(length(fwidth(grid))*.6,.01,.22);
        return (1.-smoothstep(max(0.,size-aa),size+aa,length(q)))*pow(size/max(size,aa),1.5)*step(1.-density,seed)*(.10+hash(cell+31.7));
      }
      void main(){
        vec3 ray=normalize(vWorld-cameraPosition);
        vec3 c=${blendSky('ray','skyAt(ray,0.)','upper(ray)')};
        if(ray.y<0.)c=farSea(ray);
        float t=dot(ray,discDir);
        // The painting cannot hold the glare. Only the air beside the disk is lifted.
        c+=mix(vec3(.34,.135,.030)*exp((t-1.)*70.)+vec3(.95,.52,.17)*exp((t-1.)*1500.)*step(0.,ray.y),
          vec3(.050,.066,.085)*exp((t-1.)*160.)+vec3(.16,.17,.16)*exp((t-1.)*2600.),night);
        if(night>.5&&ray.y>.40){
          vec2 field=2.*ray.xz/(1.+ray.y);
          c+=vec3(.55,.66,.86)*(star(field*33.,.17)+.40*star(field*61.+9.,.19))*smoothstep(.40,.66,ray.y);
        }
        gl_FragColor=vec4(c,1.);${finish}}`});
  const object=new T.Mesh(new T.SphereGeometry(840,48,24),material);
  object.name='coast-sky';object.renderOrder=4;object.frustumCulled=false;
  return {object,ready:light.ready,mood:light.mood};
}
