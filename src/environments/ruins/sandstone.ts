// The mask is isotropic. Project the same scale onto each face of the stone.
export const sandstoneGLSL=`
  vec2 bedUV(vec2 p,float salt){
    float angle=phase*6.2831853+salt*2.3;
    return mat2(cos(angle),sin(angle),-sin(angle),cos(angle))*p
      +vec2(phase*4.11+salt,phase*6.73);
  }
  vec4 sediment(vec3 local){
    vec3 weights=pow(abs(normalize(localNormal)),vec3(6.));
    weights/=max(.001,weights.x+weights.y+weights.z);
    vec3 p=local*.64;
    return texture2D(stoneSurface,bedUV(p.zy,.07))*weights.x
      +texture2D(stoneSurface,bedUV(p.xz,.41))*weights.y
      +texture2D(stoneSurface,bedUV(p.xy,.71))*weights.z;
  }
  vec3 sandSky(vec3 lit,vec3 pigment,vec3 normal,float roughness){
    float ledge=smoothstep(.16,.88,abs(normal.y));
    float joint=1.-smoothstep(.002,.007,abs(roughness-.90));
    vec3 sheltered=pigment*vec3(.61,.44,.32);
    return mix(lit,sheltered,max(.83*ledge,.75*joint));
  }
  vec3 erodedNormal(vec3 n,vec3 world,float height){
    vec3 dx=dFdx(world),dy=dFdy(world);
    vec3 u=cross(dy,n),v=cross(n,dx);
    float area=dot(dx,u);
    vec3 gradient=(u*dFdx(height)+v*dFdy(height))*sign(area)/max(1e-8,abs(area));
    return normalize(n-gradient*.032/max(1.,length(gradient)*.13));
  }
`;
