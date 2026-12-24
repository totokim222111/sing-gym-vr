import * as T from 'three';
import {finish,vertexWorld} from '../kit';
import {blendSky,zenithProjection} from '../kit/zenith';
import {lightGLSL,plateGLSL,type Daylight} from './light';

/** Painted cloudscape to the horizon, drawn cirrus and stars above it, the glare of the sun or the moon's
 * face over both. Drawn after the solid scene, so whatever hides it costs no sky. */
export function sky(light:Daylight){
  const material=new T.ShaderMaterial({side:T.BackSide,depthWrite:false,vertexShader:vertexWorld,defines:{AUTHORED_NIGHT:1},
    uniforms:{...light.uniforms,plate:{value:light.plate}},
    fragmentShader:`varying vec3 vWorld;${lightGLSL}${plateGLSL}${zenithProjection('classic')}
      float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
      vec3 upper(vec3 ray){
        // The lower edge continues the flat top row of the plates.
        float rise=smoothstep(.62,1.,ray.y);
        vec3 day=mix(vec3(.0040,.0802,.3813),vec3(.0030,.0500,.2550),rise),dark=mix(vec3(.0006,.0070,.0467),vec3(.0012,.0040,.0200),rise);
        vec2 p=mat2(.80,-.60,.60,.80)*ray.xz/(.30+ray.y)*vec2(1.5,4.8)+vec2(time*.004,0.);
        // Combed ice cloud: fine threads bent by a slow drift, torn into separate tufts.
        float broad=noise(p*.42+5.3),bend=noise(p*vec2(.9,.5)+11.);
        vec2 comb=vec2(p.x*1.15,p.y*2.6+bend*3.4+p.x*.5);
        float fine=noise(comb*vec2(2.6,9.)+19.)*.55+noise(comb*vec2(4.7,23.)+31.)*.45;
        float fibre=noise(comb)*.36+noise(comb*vec2(1.9,3.1)+7.)*.28+fine*.36;
        float veil=smoothstep(.50,.80,fibre)*(.15+1.5*fine*fine)*smoothstep(.46,.78,broad+.22*(bend-.5))*smoothstep(capStart,.78,ray.y)*.62;
        return mix(day+vec3(.52,.56,.50)*veil,dark+vec3(.020,.034,.062)*veil,night);
      }
      float star(vec2 grid,float density){
        vec2 cell=floor(grid),q=fract(grid)-.5;float seed=hash(cell);
        q-=.5*(vec2(hash(cell+7.1),hash(cell-13.3))-.5);
        float size=mix(.024,.070,pow(hash(cell+72.4),7.)),aa=clamp(length(fwidth(grid))*.6,.01,.22);
        return (1.-smoothstep(max(0.,size-aa),size+aa,length(q)))*pow(size/max(size,aa),1.5)*step(1.-density,seed)*(.10+hash(cell+31.7));
      }
      void main(){
        vec3 ray=normalize(vWorld-cameraPosition);
        vec3 c=${blendSky('ray','skyAt(ray,0.)','upper(ray)')};
        float t=dot(ray,keyDir);
        if(night<.5){ // Soft white glare; the disk itself is lost in it.
          c+=vec3(.30,.25,.17)*exp((t-1.)*26.)+vec3(.55,.50,.40)*exp((t-1.)*260.)+vec3(1.6)*exp((t-1.)*5200.);
        }else{
          float air=exp((t-1.)*90.);c+=vec3(.030,.046,.074)*air+vec3(.055,.070,.090)*exp((t-1.)*700.);
          if(ray.y>.10){
            vec2 field=2.*ray.xz/(1.+ray.y);float clear=smoothstep(.10,.42,ray.y)*(1.-smoothstep(.02,.10,max(c.r,c.g*.55)));
            c+=vec3(.62,.72,.92)*(star(field*31.,.16)+.42*star(field*58.+9.,.20))*clear*(1.-air);
          }
          if(t>.9985){ // Full moon, about twice its true size.
            vec3 east=normalize(cross(vec3(0.,1.,0.),keyDir)),north=cross(keyDir,east);
            vec2 q=vec2(dot(ray,east),dot(ray,north))/.0245;float d=length(q),aa=max(.012,length(fwidth(q))*.6);
            float maria=noise(q*2.3+3.4)*.68+noise(q*5.1+1.)*.32;
            vec3 face=vec3(.96,.95,.88)*(.99-.40*smoothstep(.42,.70,maria)+.10*noise(q*15.))*(.80+.20*sqrt(max(0.,1.-d*d)));
            c=mix(c,face,1.-smoothstep(1.-aa,1.+aa,d));
          }
        }
        gl_FragColor=vec4(c,1.);${finish}}`});
  const object=new T.Mesh(new T.SphereGeometry(840,48,24),material);
  object.name='classic-sky';object.renderOrder=4;object.frustumCulled=false;
  return {object,ready:light.ready,mood:light.mood};
}
