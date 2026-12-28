import * as T from 'three';
import type {EnvironmentPart} from '../kit';
import {lightStations} from '../kit/fixtureLight';
import type {Placement} from '../kit';
import {pavingGLSL} from '../kit/neogym-scenery';
import type {EnvironmentSettings} from '../types';
import {nightPalette} from '../../render/mood';

type Direction = readonly [number,number,number];

export const lakeMoon=[.32,.37,-1] as const;
const rec709='vec3(.2126,.7152,.0722)';

// The disk is evaluated on the painted sky's view ray, in its existing draw.
// The paint keeps the clouds and mountains that give each skyline its shape.
// `cloud` is the red pigment range between open sky and cloud in the painting.
export function moonlitSky(material:T.ShaderMaterial,direction:Direction,radius:number,horizonGlow=.47,cloud:readonly [number,number]=[.16,.55]){
  const moon=new T.Vector3(...direction).normalize();
  const east=new T.Vector3(0,1,0).cross(moon).normalize();
  Object.assign(material.uniforms,{
    moonAxis:{value:moon},moonEast:{value:east},moonNorth:{value:moon.clone().cross(east)},
    moonRadius:{value:Math.sin(T.MathUtils.degToRad(radius))},
  });
  material.defines.AUTHORED_NIGHT=1;
  material.fragmentShader=pavingGLSL+`
    uniform vec3 moonAxis,moonEast,moonNorth;
    uniform float moonRadius;
    vec3 nightZenith(vec3 ray){
      // The same directional sky above both the painted skyline and its dome.
      float fade=smoothstep(.49,.97,ray.y);
      vec3 blue=mix(vec3(.014,.025,.053),vec3(.007,.014,.037),fade);
      vec2 grid=ray.xz/max(.52,ray.y+.52)*96.;
      vec2 cell=floor(grid);
      float seed=hash21(cell);
      vec2 point=vec2(hash21(cell+13.),hash21(cell-28.))*.68+.16;
      float distance=length(fract(grid)-point);
      float size=mix(.040,.107,seed*seed);
      float aa=clamp(fwidth(distance),.012,.13);
      float star=(1.-smoothstep(size,size+aa,distance))*step(.966,seed);
      return blue+star*mix(vec3(.17,.24,.40),vec3(.46,.35,.23),hash21(cell+37.))*smoothstep(.52,.84,ray.y);
    }
    // Conformal cells keep every star round from the skyline up. Below a pixel it dims, not flickers.
    vec3 nightStars(vec3 ray){
      vec2 grid=ray.xz/(1.+max(ray.y,-.2))*92.;
      vec2 cell=floor(grid);
      float seed=hash21(cell+5.);
      vec2 point=vec2(hash21(cell+41.),hash21(cell-7.))*.6+.2;
      float size=mix(.045,.105,pow(hash21(cell+19.),5.));
      float aa=clamp(length(fwidth(grid))*.5,.015,.30);
      float star=1.-smoothstep(size-aa*.4,size+aa,length(fract(grid)-point));
      float share=min(1.,size/(aa*.8));
      vec3 hue=mix(vec3(.42,.58,.95),vec3(.92,.76,.56),step(.78,hash21(cell+73.)));
      return hue*star*share*step(.935,seed)*smoothstep(.10,.27,ray.y);
    }
    vec3 withMoon(vec3 sky,vec3 ray){
      float alignment=dot(ray,moonAxis);
      vec2 p=vec2(dot(ray,moonEast),dot(ray,moonNorth))/moonRadius;
      float r=length(p),aa=clamp(fwidth(r),.007,.24);
      if(alignment<0.||r>6.)return sky;
      vec3 halo=vec3(.063,.083,.112)*exp(-r*1.27)*(1.-smoothstep(4.,6.,r));
      if(r>1.+aa)return sky+halo;
      float seas=softNoise(p*2.9+2.8)*.75+softNoise(p*6.1-1.2)*.25;
      float relief=.86-.37*smoothstep(.39,.69,seas)+.13*softNoise(p*20.);
      vec3 normal=vec3(p,sqrt(max(0.,1.-r*r)));
      float light=.61+.39*dot(normal,vec3(-.32,.24,.91));
      vec3 disk=vec3(.85,.88,.84)*relief*light;
      return mix(sky+halo,disk,1.-smoothstep(1.-aa,1.+aa,r));
    }`+material.fragmentShader.replace(/gl_FragColor=vec4\(c,(alpha|1\.)\);/, `
      if(landscapeAmount>.5){
        vec3 ray=normalize(nightRay);
        float forward=-nightRay.z/max(.0001,length(nightRay.xz));
        float cover=smoothstep(${cloud[0].toFixed(2)},${cloud[1].toFixed(2)},c.r);
        c=gradeNight(c,ray.y,forward,${horizonGlow.toFixed(2)}*smoothstep(24.,130.,length(nightRay)));
        c*=vec3(.74,.93,1.19);
        float upper=smoothstep(sin(radians(10.)),sin(radians(42.)),ray.y);
        c=mix(c,nightZenith(ray),upper*(1.-.45*cover));
        // Moonlight pools around the disk and silvers the clouds that face it.
        float toward=max(0.,dot(ray,moonAxis)),above=smoothstep(.02,.13,ray.y);
        float pool=pow(toward,26.),wide=pow(toward,5.);
        c+=above*(vec3(.013,.021,.036)*pool+cover*vec3(.030,.040,.056)*(wide*.55+pool));
        c+=nightStars(ray)*(1.-.94*cover)*(1.-.75*pool);
        c=withMoon(c,ray);
      }
      gl_FragColor=vec4(c,$1);`);
}

/** A short, rippled lunar reflection, evaluated on the same water as the wind waves. */
export function moonlitWater(material:T.ShaderMaterial,direction:Direction,strength:number,horizonGlow=.47){
  material.defines.AUTHORED_NIGHT=1;
  material.uniforms.moonAxis={value:new T.Vector3(...direction).normalize()};
  material.fragmentShader='uniform vec3 moonAxis;\n'+material.fragmentShader.replace(
    /(gl_FragColor=vec4\()([^;]+)(,1\.\);)/,
    `vec3 waterColor=$2;
    if(landscapeAmount>.5){
      vec3 ray=normalize(nightRay);
      float forward=-nightRay.z/max(.0001,length(nightRay.xz));
      waterColor=gradeNight(waterColor,ray.y,forward,${horizonGlow.toFixed(2)}*smoothstep(24.,130.,length(nightRay)));
      vec2 heading=normalize(moonAxis.xz);
      vec2 delta=vWorld.xz-cameraPosition.xz;
      float along=dot(delta,heading),across=dot(delta,vec2(heading.y,-heading.x));
      float warp=sin(vWorld.z*.84+time*.62+sin(vWorld.x*.38)*1.5);
      float width=1.15+max(0.,along)*.061;
      float lateral=(across-warp*width*.34)/width;
      float reflection=exp(-lateral*lateral);
      float phase=vWorld.z*3.3+vWorld.x*.48+time*.96+warp*2.1;
      float wave=sin(phase)*(1.-smoothstep(.55,2.3,fwidth(phase)));
      float chop=sin(vWorld.x*.65-vWorld.z*.53-time*.42);
      float ripple=smoothstep(.40,.95,wave)*(.32+.68*smoothstep(-.57,.76,chop));
      float reach=smoothstep(5.,13.,along)*(1.-smoothstep(120.,470.,along));
      waterColor+=vec3(.004,.008,.015)*(.78+.22*warp)*(1.-smoothstep(60.,440.,length(delta)));
      waterColor+=vec3(.087,.119,.175)*reflection*reach*(.17+.83*ripple)*${strength.toFixed(2)};
    }
    gl_FragColor=vec4(waterColor,1.);`);
}

export function lightWalkway(
  id:string,settings:EnvironmentSettings,direction:Direction,lamps:Placement[],
  deck:EnvironmentPart & {object:T.Mesh<T.BufferGeometry,T.ShaderMaterial>},
  props:EnvironmentPart,{reach,bounce,moonGain,farLampFade}:{reach:number;bounce:number;moonGain:number;farLampFade?:readonly [number,number]},
){
  const haze=nightPalette(id).fog;
  const route=props.object.children.find(o=>o instanceof T.InstancedMesh) as T.InstancedMesh<T.BufferGeometry,T.ShaderMaterial>;
  const surface=deck.object.material;
  const fixtures=route.material;
  const moon={value:new T.Vector3(...direction).normalize()};
  const fade=farLampFade?`1.-smoothstep(${farLampFade[0].toFixed(1)},${farLampFade[1].toFixed(1)},-z)`:'1.';
  const lampFalloff=`float lampFalloff(float z){return ${fade};}`;
  Object.assign(surface.uniforms,lightStations(lamps),{moonAxis:moon});
  surface.defines.AUTHORED_NIGHT=1;
  surface.fragmentShader=lampFalloff+`
    uniform vec2 lightsAt[${lamps.length}];
    uniform vec3 moonAxis;
    vec3 lamplight(vec2 p){
      float glow=0.;
      for(int i=0;i<${lamps.length};i++){
        vec2 d=p-lightsAt[i];
        float r=dot(d,d)*${reach.toFixed(3)};
        glow+=exp(-r)*(1.-smoothstep(3.,5.,r))*lampFalloff(lightsAt[i].y);
      }
      return vec3(.205,.117,.041)*glow*${bounce.toFixed(2)};
    }`+surface.fragmentShader.replace('gl_FragColor=vec4(aerial(lit),1.);',`
      if(landscapeAmount>.5){
        float face=max(0.,dot(n,moonAxis));
        float grain=dot(col,${rec709});
        float moon=(.015+grain*(.13+.25*face))*${moonGain.toFixed(2)};
        float contact=1.-.29*shadow*smoothstep(-.24,0.,vWorld.y);
        float distanceFade=mix(1.,.56,smoothstep(14.,58.,-p.y));
        lit=vec3(.56,.73,1.)*moon*contact*distanceFade+lamplight(p)*(.41+.85*grain);
      }
      gl_FragColor=vec4(aerial(lit),1.);`);
  fixtures.defines.AUTHORED_NIGHT=1;
  fixtures.uniforms.moonAxis=moon;
  fixtures.fragmentShader=lampFalloff+'uniform vec3 moonAxis;\n'+fixtures.fragmentShader.replace(
    'gl_FragColor=vec4(aerial(mix(lit,lamp,response.y)),1.);',`
    if(landscapeAmount>.5){
      float face=max(0.,dot(normalDetail,moonAxis));
      float albedo=dot(pigment,${rec709});
      vec3 body=vec3(.55,.72,.98)*(.006+albedo*(.12+.33*face))+pigment*.037;
      float glass=smoothstep(.28,.56,response.y);
      float lens=1.06-.28*smoothstep(.20,.78,grain.r);
      vec3 emitter=mix(body,vec3(.83,.48,.16)*lens,lampFalloff(anchor.y));
      gl_FragColor=vec4(aerial(mix(body,emitter,glass)),1.);
    }else{
      gl_FragColor=vec4(aerial(mix(lit,lamp,response.y)),1.);
    }`);
  return [
    {...deck,mood(night:boolean){surface.uniforms.haze.value.set(night?haze:settings.fog.color);}},
    {...props,mood(night:boolean){fixtures.uniforms.haze.value.set(night?haze:settings.fog.color);}},
  ];
}
