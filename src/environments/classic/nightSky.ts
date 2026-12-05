import * as T from 'three';
import {finish,vertexWorld} from '../kit/core';
import {blendSky,zenithProjection} from '../kit/zenith';
import {useZenithCap} from '../zenithAssets';
import {pavingGLSL} from '../kit/neogym-scenery';

/** Stellar field, atmospheric haze and the lunar disk in one opaque sky draw. */
export function nightSky(direction:readonly [number,number,number],radius:number,desert=false,cloudSea=false){
  const capped=useZenithCap();
  const moon=new T.Vector3(...direction).normalize();
  const east=new T.Vector3(0,1,0).cross(moon).normalize();
  const north=moon.clone().cross(east);
  const material=new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,defines:{AUTHORED_NIGHT:1,DESERT_SKY:Number(desert),CLOUD_SEA_SKY:Number(cloudSea)},
    uniforms:{moon:{value:moon},east:{value:east},north:{value:north},moonRadius:{value:Math.sin(T.MathUtils.degToRad(radius))}},
    vertexShader:vertexWorld,
    fragmentShader:`
      ${pavingGLSL}
      varying vec3 vWorld;
      uniform vec3 moon,east,north;
      uniform float moonRadius;

      vec3 stars(vec2 grid,float density){
        vec2 cell=floor(grid),offset=fract(grid)-.5;
        float seed=hash21(cell);
        offset-=.55*(vec2(hash21(cell+7.1),hash21(cell-13.3))-.5);
        float magnitude=hash21(cell+72.4);
        float size=mix(.025,.078,pow(magnitude,8.));
        #if CLOUD_SEA_SKY == 1
          size=mix(.019,.14,pow(magnitude,5.2));
        #endif
        float aa=clamp(length(fwidth(grid))*.57,.009,.21);
        float point=1.-smoothstep(max(0.,size-aa),size+aa,length(offset));
        point*=pow(size/max(size,aa),1.6);
        vec3 color=mix(vec3(.51,.65,.86),vec3(.89,.76,.57),hash21(cell+35.2));
        return color*point*step(1.-density,seed)*(.04+1.20*pow(magnitude,8.));
      }

      ${capped?zenithProjection(desert?'ruins':'classic'):''}
      vec3 populations(vec2 grid,float density){
        return stars(grid,density)+stars(grid*2.+.31,density*.63)*.35;
      }
      float crater(vec2 p,vec2 center,float size){
        float d=length(p-center)/size;
        return -.15*(1.-smoothstep(.67,.95,d))+.10*exp(-pow((d-.93)*6.,2.));
      }

      void main(){
        vec3 ray=normalize(vWorld-cameraPosition);
        float h=ray.y;
        float elevation=asin(clamp(h,-.99999,.99999));
        float turn=atan(ray.x,-ray.z)/6.2831853+.5;
        float shelf=exp(-pow((h-.016)*6.,2.));
        float low=exp(-pow((h+.035)*19.,2.));
        vec3 c=vec3(.0038,.0072,.017)+vec3(.011,.017,.030)*shelf+vec3(.010,.013,.019)*low;
        vec2 cloud=mat2(.94,-.34,.34,.94)*ray.xz;
        cloud*=vec2(4.2,13.)/(.32+max(-.18,h));
        float broad=softNoise(cloud*.29);
        float cloth=.62*softNoise(cloud+vec2(broad*2.4,0.))+.24*broad+.14*softNoise(cloud*2.4);
        float wisp=smoothstep(.45,.77,cloth)*smoothstep(.26,.64,broad);
        wisp*=smoothstep(-.15,.03,h)*(1.-smoothstep(.22,.67,h));
        float toward=dot(ray,moon);
        float air=exp((toward-1.)*18.);
        #if DESERT_SKY == 1
          vec2 starGrid=vec2(turn*252.,elevation*40.);
          float density=.54;
          wisp*=.26;
        #else
          vec2 starGrid=vec2(turn*196.,elevation*31.);
          float density=.44;
        #endif
        vec3 field=${capped?blendSky('ray','populations(starGrid,density)',
          'populations(2.*ray.xz/(1.+ray.y)*'+(desert?'46.':'36.')+',density)'):'populations(starGrid,density)'};
        c+=field*smoothstep(-.01,.25,h)*(1.-.74*wisp);
        c+=vec3(.029,.041,.058)*wisp*(.40+.60*air);
        c+=vec3(.013,.018,.022)*air*smoothstep(-.12,.08,h);

        #if DESERT_SKY == 1
          c+=vec3(.015,.026,.042)*exp(-pow((h-.115)*4.4,2.));
          float farRidge=.018+.046*softNoise(ray.xz*8.2)+.017*softNoise(ray.xz*32.);
          float ridge=.013+.024*softNoise(ray.xz*14.+3.2);
          c=mix(vec3(.029,.040,.057),c,smoothstep(farRidge-.003,farRidge+.004,h));
          c=mix(vec3(.019,.028,.042),c,smoothstep(ridge-.003,ridge+.003,h));
          c=mix(c,vec3(.035,.052,.079),1.-smoothstep(-.14,-.01,h));
        #endif

        vec2 lunar=vec2(dot(ray,east),dot(ray,north))/moonRadius;
        float d=length(lunar);
        float aa=max(.009,length(fwidth(lunar))*.53);
        if(toward>0.&&d<5.){
          c+=vec3(.080,.097,.113)*exp(-d*1.30)*(1.-smoothstep(3.8,5.,d));
          if(d<1.+aa){
            vec3 n=vec3(lunar,sqrt(max(0.,1.-d*d)));
            float maria=softNoise(lunar*2.7+3.4)*.72+softNoise(lunar*5.4)*.28;
            float tone=.88-.35*smoothstep(.38,.69,maria)+.15*softNoise(lunar*18.);
            tone+=crater(lunar,vec2(.32,-.44),.24)+crater(lunar,vec2(-.48,.22),.19);
            tone+=crater(lunar,vec2(.38,.39),.13)+crater(lunar,vec2(-.19,-.55),.11);
            float light=.57+.43*dot(n,vec3(-.30,.29,.89));
            vec3 disk=vec3(.86,.87,.82)*tone*light;
            c=mix(c,disk,(1.-smoothstep(1.-aa,1.+aa,d))*(1.-.24*wisp));
          }
        }
        gl_FragColor=vec4(c,1.); ${finish}
      }`,
  });
  const object=new T.Mesh(new T.SphereGeometry(600,32,16),material);
  object.name='lunar-sky';object.renderOrder=-100;object.visible=false;
  return {object,mood(night:boolean){object.visible=night;}};
}
