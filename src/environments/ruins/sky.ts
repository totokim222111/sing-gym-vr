import * as T from 'three';
import {finish,vertexWorld,type Motion} from '../kit';
import {exposurePair} from '../kit/assets';
import {backgroundGLSL,backgroundPath} from '../kit/background';
import {blendSky,zenithProjection} from '../kit/zenith';
import {disk} from './light';

/** Painted canyon country in two exposures, a plain zenith, and the night's own moon and stars. */
export function desertSky(clock:Motion){
  const plates=exposurePair(backgroundPath('environments/ruins/panorama.webp'),backgroundPath('environments/ruins/night.webp'),true);
  plates.day.wrapS=plates.night.wrapS=T.RepeatWrapping;
  const moon=new T.Vector3(...disk).normalize(),east=new T.Vector3(0,1,0).cross(moon).normalize().negate(),north=east.clone().cross(moon).normalize().negate();
  const material=new T.ShaderMaterial({side:T.BackSide,depthWrite:false,vertexShader:vertexWorld,defines:{AUTHORED_NIGHT:1},
    uniforms:{plate:{value:plates.day},time:clock.time,moon:{value:moon},east:{value:east},north:{value:north}},
    fragmentShader:`varying vec3 vWorld;uniform sampler2D plate;uniform vec3 moon,east,north;uniform float time;
      ${backgroundGLSL('ruins/panorama')}${zenithProjection('ruins')}
      float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
      float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
      vec3 land(vec3 ray){
        float v=(degrees(asin(clamp(ray.y,-1.,1.)))+5.)/52.;
        return sampleBackground(plate,vec2(atan(ray.x,-ray.z)*.15915494+.5,clamp(v,.003,.997)),0.).rgb;
      }
      vec3 upper(vec3 ray){
        float h=smoothstep(.60,1.,ray.y);
        return landscapeAmount>.5?mix(vec3(.0050,.0135,.0420),vec3(.0022,.0058,.0215),h):mix(vec3(.0006,.0610,.1620),vec3(.0010,.0330,.1080),h);
      }
      float star(vec2 grid,float density){
        vec2 cell=floor(grid),q=fract(grid)-.5;float seed=hash(cell);
        q-=.5*(vec2(hash(cell+7.1),hash(cell-13.3))-.5);
        float size=mix(.026,.076,pow(hash(cell+72.4),7.)),aa=clamp(length(fwidth(grid))*.6,.01,.22);
        return (1.-smoothstep(max(0.,size-aa),size+aa,length(q)))*pow(size/max(size,aa),1.5)*step(1.-density,seed)*(.10+hash(cell+31.7));
      }
      float crater(vec2 p,vec2 centre,float size){float d=length(p-centre)/size;return -.10*(1.-smoothstep(.62,.95,d))+.08*exp(-pow((d-.95)*6.,2.));}
      void main(){
        vec3 ray=normalize(vWorld-cameraPosition);
        vec3 c=${blendSky('ray','land(ray)','upper(ray)')};
        if(landscapeAmount>.5){
          c*=vec3(.93,.96,1.10);
          float toward=dot(ray,moon);
          if(ray.y>.50){
            vec2 field=2.*ray.xz/(1.+ray.y);
            // A faint river of stars crosses the zenith.
            float river=exp(-pow((dot(field,vec2(.78,.62))-.16)*2.3,2.));
            c+=vec3(.62,.72,.92)*(star(field*33.,.17)+.42*star(field*61.+9.,.19+.22*river))*smoothstep(.50,.62,ray.y);
            c+=vec3(.0065,.0085,.0135)*river*(.45+.9*noise(field*5.))*smoothstep(.50,.80,ray.y);
          }
          c+=vec3(.026,.040,.066)*exp((toward-1.)*30.)+vec3(.085,.105,.130)*exp((toward-1.)*380.);
          if(toward>.996){
            vec2 q=vec2(dot(ray,east),dot(ray,north))/.052;float d=length(q),aa=max(.012,length(fwidth(q))*.6);
            float maria=noise(q*2.3+3.4)*.62+noise(q*5.1+8.)*.26+noise(q*12.)*.12;
            float tone=.92-.40*smoothstep(.40,.66,maria)+.10*(noise(q*21.)-.5);
            tone+=crater(q,vec2(.30,-.46),.20)+crater(q,vec2(-.46,.24),.16)+crater(q,vec2(.42,.36),.11)+crater(q,vec2(-.12,-.62),.13);
            float limb=sqrt(max(0.,1.-d*d));
            c=mix(c,vec3(.93,.95,.92)*tone*(.62+.38*limb),1.-smoothstep(1.-aa,1.+aa,d));
          }
        }
        gl_FragColor=vec4(c,1.);${finish}}`});
  const object=new T.Mesh(new T.SphereGeometry(420,48,24),material);
  object.name='desert-sky';object.renderOrder=1; // After the set: most of the sky's lower half is covered.
  return {object,ready:plates.ready.then(()=>{}),mood:plates.mood};
}
