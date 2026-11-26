// Planet radii in the same tangent frame as the slowly pulsing ring ice.
export const ringPlanetGLSL=`
uniform sampler2D planetClouds;
const vec3 ringAxis=vec3(-.2588,.515,-.818);
const vec3 ringEye=vec3(0.,0.,3.94);
float ringlet(float r,float frequency,float footprint){
  float width=min(12.,frequency*footprint);
  return cos(r*frequency)*exp(-.16*width*width);
}
float ringDust(float r,float aa){
  float span=smoothstep(1.24-aa,1.34+aa,r)*(1.-smoothstep(2.277-aa,2.322+aa,r));
  float cassini=smoothstep(.018,.043+aa,abs(r-1.934));
  float encke=smoothstep(.002,.012+aa,abs(r-2.182));
  float bands=.55+.22*ringlet(r+.004*sin(r*51.),134.,aa)+.12*ringlet(r,391.,aa)+.07*ringlet(r,789.,aa);
  float bRing=smoothstep(1.44,1.59,r)*(1.-smoothstep(1.89,1.93,r));
  float column=.32+.73*bRing+.25*smoothstep(1.99,2.05,r);
  return span*column*bands*mix(.08,1.,cassini)*mix(.46,1.,encke)*mix(.65,1.,smoothstep(1.40,1.61,r));
}
vec3 drawPlanet(vec3 sky,vec3 ray,float skyline,bool night){
  vec3 axis=normalize(ringAxis);
  vec3 east=normalize(cross(axis,vec3(0.,1.,0.)));
  vec3 up=cross(east,axis);
  vec3 d=vec3(dot(ray,east),dot(ray,up),-dot(ray,axis));
  // The outer ring can only appear within this cone. Run the derivative-based
  // intersections in one coherent region larger than its silhouette.
  if(d.z>-.78)return sky;
  vec3 pole=normalize(vec3(-.245,.93,.27));
  vec3 light=night?normalize(vec3(-.76,.32,-.61)):normalize(vec3(-.81,.14,.62));
  float projection=dot(d,ringEye);
  float discriminant=projection*projection-(dot(ringEye,ringEye)-1.);
  float limbWidth=max(.0003,fwidth(discriminant)*.56);
  float coverage=smoothstep(-limbWidth,limbWidth,discriminant);
  float sphereT=-projection-sqrt(max(0.,discriminant));
  vec3 point=normalize(ringEye+d*sphereT);
  vec3 eq=normalize(cross(vec3(0.,0.,1.),pole)),seam=cross(pole,eq);
  float latitude=asin(clamp(dot(point,pole),-1.,1.));
  float longitude=atan(dot(point,eq),dot(point,seam));
  vec3 clouds=texture2D(planetClouds,vec2(.5+longitude*.15915494,.5+latitude*.31830989)).rgb;
  float luma=dot(clouds,vec3(.21,.72,.07));
  float facing=max(0.,dot(point,-d));
  float nl=dot(point,light);
  float shadeT=-dot(point,pole)/dot(light,pole);
  float shadowRadius=length(point+light*shadeT);
  float ringsInSun=ringDust(shadowRadius,max(fwidth(shadowRadius),.016))*smoothstep(0.,.025,shadeT);
  // Thin ammonia clouds trace latitude. The map supplies turbulent edges and storms.
  float belt=latitude+.024*(luma-.38)+.005*sin(longitude*7.+latitude*19.);
  float ochre=smoothstep(-.4,.45,cos(belt*20.+.72*sin(belt*9.)));
  vec3 albedo=mix(vec3(.94,.77,.54),vec3(.49,.263,.142),ochre*.71);
  albedo=mix(albedo,clouds*vec3(1.29,1.13,.92),.44);
  albedo*=.71+.72*luma+.037*cos(belt*74.)+.018*cos(belt*143.);
  float irradiance=smoothstep(-.14,.18,nl)*(.38+.68*sqrt(max(nl,0.)));
  float limb=.69+.31*sqrt(facing);
  float transmission=1.-.83*clamp(ringsInSun*1.55,0.,1.);
  vec3 disk;
  if(night){
    disk=vec3(.004,.005,.010)+albedo*(.003+irradiance*transmission*1.10)*limb;
  }else{
    // Scattered sky fills the unlit hemisphere; preserve a quiet blue limb there.
    vec3 nightside=sky*vec3(.64,.71,.77);
    disk=mix(nightside,sky*.16+albedo*limb*transmission*1.06,irradiance);
  }
  vec3 result=mix(sky,disk,coverage);
  float denom=dot(d,pole);
  float ringT=-dot(ringEye,pole)/(abs(denom)<.0001?(denom<0.?-.0001:.0001):denom);
  vec3 ring=ringEye+d*ringT;
  float radius=length(ring);
  float footprint=max(.0001,min(.045,fwidth(radius)*.65));
  float density=ringDust(radius,footprint)*step(0.,ringT);
  float shadow=(1.-smoothstep(.965,1.048,length(cross(ring,light))))*(1.-smoothstep(-.025,.025,dot(ring,light)));
  float scatter=pow(.5+.5*dot(d,light),3.);
  vec3 ice=mix(vec3(.51,.62,.75),vec3(.93,.83,.67),.14+.67*scatter+.17*ringlet(radius,29.,footprint));
  if(night)ice=mix(vec3(.27,.28,.32),vec3(.71,.64,.55),scatter+.14*ringlet(radius,27.,footprint));
  else ice=mix(ice,vec3(.73,.65,.52),.32);
  ice*=1.-.83*shadow;
  ice=mix(ice*.77,ice,scatter)+vec3(.035,.025,.015)*ringlet(radius,83.,footprint);
  float opacity=(1.-exp(-density*(.70+1.35*scatter)/max(.39,abs(denom))))*
    (1.-coverage*step(sphereT,ringT));
  result=mix(result,ice,opacity);
  return mix(sky,result,skyline);
}
`;
