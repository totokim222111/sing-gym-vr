export const moonDirection=[-.42,.67,-.55] as const;

// Reproject the existing canopy texture along the moon's direction at night.
export const woodlandMoonGLSL=`
  const vec3 woodlandMoon=vec3(${moonDirection.join(',')});
  float canopyMoon(vec3 world){
    vec2 ground=world.xz-world.y*woodlandMoon.xz/woodlandMoon.y;
    vec2 leaves=ground*canopyProjection.z;
    // Reuse the canopy mask at the scale of the branch gaps it represents.
    float opening=texture2D(canopyMap,leaves*4.7+vec2(.19,.43)).r;
    float flecks=texture2D(canopyMap,leaves*11.2).r;
    // Filter the branch tips into penumbrae before projecting the opening.
    return smoothstep(-.15,1.08,opening*.68+flecks*.32);
  }
  vec3 canopyMoonlight(vec3 world,float pigment){
    float outside=max(smoothstep(2.4,4.2,abs(world.x)),
      max(smoothstep(27.,31.,-world.z),smoothstep(0.,3.,world.z)));
    float opening=canopyMoon(world)*outside;
    return vec3(.73,.71,.68)*(.008+.20*pigment)*(.43+.65*opening);
  }`;
