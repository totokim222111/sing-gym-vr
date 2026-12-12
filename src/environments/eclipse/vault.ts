import * as T from 'three';
import {eclipseFiles} from '../eclipseAssets';
import {finish,imageAsset,vertexWorld,type Motion} from '../kit';

// The two panoramas subtend different angles. Longitude derivatives are explicitly
// wrapped across the rear seam. Close the upper cap before reaching either pole.
export const skyline=`
  uniform sampler2D firmament,shoreline;
  uniform float time;
  const float capEnd=1.26;
  vec4 longitudeStrip(sampler2D strip,vec2 uv,float footprint) {
    vec2 dx=dFdx(uv),dy=dFdy(uv);
    dx.x-=floor(dx.x+.5);dy.x-=floor(dy.x+.5);
    return textureGrad(strip,uv,dx*footprint,dy*footprint);
  }
  vec3 nightSky(vec3 ray,float footprint) {
    float elevation=asin(clamp(ray.y,-1.,1.));
    vec3 zenith=vec3(.0024,.0040,.0204);
    if(abs(elevation)>capEnd)return zenith;
    float u=.5+atan(ray.x,-ray.z)*.159154943;
    vec3 clouds=longitudeStrip(firmament,vec2(u,(elevation+.17)/1.46),footprint).rgb;
    vec3 sky=mix(clouds,zenith,smoothstep(1.03,capEnd,elevation));
    sky+=vec3(.008,.005,.024)*exp(-abs(elevation)*4.7);
    vec3 centre=vec3(0.,.40227,-.91552);
    float r=length(ray-centre),distanceToRim=r-.138;
    float aa=max(.0009,min(.008,footprint*fwidth(r)));
    float heat=smoothstep(-.14,.14,-ray.x-.75*(ray.y-centre.y));
    float arc=1.-smoothstep(.0014,.0025+aa,abs(distanceToRim));
    float glow=exp(-abs(distanceToRim)*92.)*(.39+heat*.51);
    float body=1.-smoothstep(-aa,aa,distanceToRim);
    vec3 umbra=vec3(.004,.004,.016)+vec3(.034,.008,.030)*pow(min(1.,r/.138),5.)*(.45+heat*.55);
    sky=mix(sky,umbra,body);
    sky+=vec3(1.,.39,.14)*glow;
    sky+=mix(vec3(1.,.51,.45),vec3(1.,.94,.72),heat)*arc;
    vec2 glint=ray.xy-vec2(-.111,.324);
    sky+=vec3(.95,.58,.23)*.0015*smoothstep(.5,.8,-ray.z)/max(.0015,dot(glint,glint)*18.+.0006);
    return sky;
  }
  vec3 harbour(vec3 sky,vec3 ray,float footprint){
    float elevation=asin(clamp(ray.y,-1.,1.));
    if(elevation>.4)return sky;
    float u=.5+atan(ray.x,-ray.z)*.159154943;
    vec4 coast=longitudeStrip(shoreline,vec2(u,(elevation+.038)/.442),footprint);
    float mist=exp(-abs(elevation)*14.);
    vec3 district=coast.rgb+mist*vec3(.008,.01,.036);
    return mix(sky,district,coast.a);
  }
`;

export function vault(clock:Motion){
  const sky=imageAsset(eclipseFiles.sky),city=imageAsset(eclipseFiles.city);
  for(const {texture} of [sky,city])texture.wrapS=T.RepeatWrapping;
  const uniforms={firmament:{value:sky.texture},shoreline:{value:city.texture},time:clock.time};
  const mat=new T.ShaderMaterial({uniforms,side:T.BackSide,depthWrite:false,vertexShader:vertexWorld,
    fragmentShader:`varying vec3 vWorld;
    ${skyline}
    void main(){
      vec3 ray=normalize(vWorld-cameraPosition);
      vec3 c=nightSky(ray,1.);
      c=harbour(c,normalize(ray*174.+cameraPosition-vec3(0.,1.63,0.)),1.);
      gl_FragColor=vec4(c,1.);${finish}}`});
  const object=new T.Mesh(new T.SphereGeometry(398,48,22),mat);
  object.name='eclipse-harbour';object.frustumCulled=false;object.renderOrder=-7;
  return {object,ready:Promise.all([sky.ready,city.ready]).then(()=>{}),uniforms};
}
