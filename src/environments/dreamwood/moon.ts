export const direction=[.31,.73,-.61] as const;

export const moonGLSL=`
const vec3 moonKey=normalize(vec3(${direction.join(',')}));
float gap(vec2 spot,vec2 center,vec2 scale){
  vec2 p=(spot-center)*scale;
  return exp(-dot(p,p));
}
float moonGaps(vec3 world){
  vec2 p=world.xz-(world.y+.22)*moonKey.xz/moonKey.y;
  vec2 q=mat2(.88,-.48,.48,.88)*p;
  float shade=sin(q.x*3.3+.76*sin(q.y*2.1))*.37+sin(q.y*2.75+q.x*.91)*.30+
    sin(q.y*6.13-q.x*3.72)*.15;
  float aperture=
    gap(q,mat2(.88,-.48,.48,.88)*vec2(-.95,-4.65),vec2(.47,.36))+
    .88*gap(p,vec2(3.25,-9.9),vec2(.61,.34))+
    .78*gap(p,vec2(4.8,-12.),vec2(.34,.30))+
    .70*gap(p,vec2(-3.25,-14.2),vec2(.47,.29))+
    .55*gap(p,vec2(-9.2,-23.),vec2(.22,.27))+
    .81*gap(p,vec2(1.50,5.72),vec2(.38,.35));
  float shape=smoothstep(.12,.83,aperture+shade*aperture*.53);
  return min(1.,shape*(.82+.18*smoothstep(-.17,.47,shade)));
}`;

// Filter two projected sprays to soften the edges of their overlapping shadows.
export const leafMaskGLSL=`
uniform sampler2D leafMask;
float leafOpening(vec3 world){
  vec2 ground=world.xz-(world.y+.22)*moonKey.xz/moonKey.y;
  vec2 uv=ground*vec2(.38,.28);
  float first=textureLod(leafMask,fract(uv),4.).a;
  float second=textureLod(leafMask,fract(mat2(.8,-.6,.6,.8)*uv+vec2(.38,.13)),4.).a;
  return (1.-smoothstep(.12,.66,first))*(1.-smoothstep(.14,.61,second));
}`;
