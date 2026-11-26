export const islesMoon=[-.51,.45,-1] as const;

export const cloudLightGLSL=`
vec3 moonlitCloud(vec3 cloud,vec3 ray){
  vec3 moon=normalize(vec3(${islesMoon.join(',')}));
  float forward=-ray.z/max(.001,length(ray.xz));
  float shape=smoothstep(.21,.85,dot(cloud,vec3(.2126,.7152,.0722)));
  float wash=pow(max(0.,dot(normalize(ray.xz),normalize(moon.xz))),9.);
  float lane=1.-.70*smoothstep(.948,.993,forward);
  return vec3(.009,.018,.039)+vec3(.051,.081,.136)*shape*(.45+wash*.80)*lane;
}`;
