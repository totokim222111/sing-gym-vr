import * as T from 'three';
import {finish,imageAsset,vertexWorld,type EnvironmentPart,type Motion} from '../kit';

export const sunDirection=[-.65,.55,-.44] as const;
export const moonDirection=[.38,.31,-1] as const;

/** Directional irradiance precomputed offline. Red is sunlight, green is
 * moonlight, blue is coverage. Both moods share the same WebGL allocations. */
export function stratus(clock:Motion):EnvironmentPart{
  const load=(id:string)=>typeof document==='undefined'
    ?{texture:new T.Texture(),ready:Promise.resolve()}:imageAsset('environments/classic/'+id+'.webp');
  const texture=load('clouds'),below=load('lower');
  texture.texture.colorSpace=T.NoColorSpace;
  below.texture.colorSpace=T.NoColorSpace;
  texture.texture.wrapS=T.RepeatWrapping;
  const uniforms={weather:{value:texture.texture},below:{value:below.texture},night:{value:0},time:clock.time};
  const material=new T.ShaderMaterial({
    uniforms,defines:{AUTHORED_NIGHT:1},transparent:true,side:T.BackSide,depthWrite:false,
    vertexShader:vertexWorld,fragmentShader:`
      uniform sampler2D weather,below;
      uniform float time,night;
      varying vec3 vWorld;
      const float capEnd=.922;
      void main(){
        vec3 ray=normalize(vWorld-cameraPosition);
        float h=asin(clamp(ray.y,-1.,1.));
        if(h>capEnd)discard;
        vec2 uv=vec2(.5+atan(ray.x,-ray.z+.000001)*.15915494,(h+.352)*.776);
        uv.x+=sin(time*.012)*.004+time*.000049;
        vec2 dx=dFdx(uv),dy=dFdy(uv);
        dx.x-=floor(dx.x+.5);dy.x-=floor(dy.x+.5);
        vec3 field=vec3(0.);
        if(h>-.343)field=textureGrad(weather,uv,dx,dy).rgb;
        // The near bank uses a pole-free stereographic projection. Both eyes
        // see the same drifting cloud features about 38 metres below the deck.
        vec3 local=normalize(ray*38.+cameraPosition-vec3(0.,1.62,0.));
        vec2 nadir=.5+local.xz*vec2(.54,-.54)/max(.95,1.-local.y);
        nadir+=vec2(.009,-.006)*sin(time*.031);
        vec2 ddx=dFdx(nadir),ddy=dFdy(nadir);
        float under=1.-smoothstep(-.343,-.116,h);
        if(under>0.)field=mix(field,textureGrad(below,nadir,ddx,ddy).rgb,under);
        float alpha=max(under,smoothstep(.008,.965,field.b));
        float radiance=mix(field.r,field.g,night)/max(.10,field.b);
        float front=1.-smoothstep(.028,.20,abs(h));
        float sun=pow(max(0.,dot(ray,vec3(-.681,.569,-.462))),3.);
        vec3 shade=mix(vec3(.32,.395,.66),vec3(.014,.026,.068),night);
        vec3 body=mix(vec3(.72,.764,.932),vec3(.035,.070,.165),night);
        vec3 peak=mix(vec3(1.,.93,.805),vec3(.26,.395,.60),night);
        vec3 c=mix(shade,body,smoothstep(.07,.52,radiance));
        c=mix(c,peak,smoothstep(.41,.93,radiance));
        c+=sun*vec3(.21,.089,.019)*(1.-night);
        c=mix(c,mix(vec3(.72,.84,1.),vec3(.036,.060,.123),night),front*.62);
        alpha*=1.-smoothstep(.58,capEnd,h);
        gl_FragColor=vec4(c,alpha);
        ${finish}
      }`,
  });
  const object=new T.Mesh(new T.SphereGeometry(532,44,21,0,Math.PI*2,.37,Math.PI-.37),material);
  object.name='illuminated-cumulus';object.renderOrder=-88;
  return {object,ready:Promise.all([texture.ready,below.ready]).then(()=>{}),
    mood(night:boolean){uniforms.night.value=Number(night);}};
}
