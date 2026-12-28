import * as T from 'three';
import {finish,seeded,type Motion} from '../kit';

const DRIFT=90;
/** Lamp halos, drifting seeds by day and low fireflies by night: one set of points. x is the kind, y the size, z a seed. */
export function lightsInTheAir(clock:Motion){
  const material=new T.ShaderMaterial({defines:{AUTHORED_NIGHT:1},transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    uniforms:{time:clock.time,viewport:{value:900}},
    vertexShader:`attribute vec3 spark;uniform float time,viewport;varying float kind,seed,near;
      void main(){
        kind=spark.x;seed=spark.z;vec3 p=position;
        if(kind>.5)p+=vec3(sin(time*.23+seed*40.)*.9,sin(time*.37+seed*70.)*.22,cos(time*.19+seed*55.)*.9);
        vec4 v=viewMatrix*vec4(p,1.);float d=-v.z;near=smoothstep(1.4,3.,d)*(1.-smoothstep(60.,150.,d));
        if(kind<.5)v.xyz*=1.-.55/max(1.,length(v.xyz));   // In front of its own lantern.
        float pixels=viewport*projectionMatrix[1][1]*spark.y/max(.5,d);
        near*=smoothstep(.7,2.4,pixels);
        gl_Position=projectionMatrix*v;gl_PointSize=clamp(pixels,1.,300.);
      }`,
    fragmentShader:`varying float kind,seed,near;uniform float time;
      void main(){
        float r=length(gl_PointCoord-.5)*2.;if(r>1.)discard;
        bool dark=landscapeAmount>.5;float f=(1.-r)*(1.-r);vec3 c;
        if(kind<.5)c=vec3(1.,.50,.17)*f*f*(dark?.42:.055);
        else{float pulse=.55+.45*sin(time*.55+seed*60.);c=dark?vec3(.80,.85,.30)*f*f*pulse*.9:vec3(1.,.96,.82)*f*.12;}
        gl_FragColor=vec4(c*near,1.);${finish}}`});
  const object=new T.Points(new T.BufferGeometry(),material);object.name='lamp-halos-and-fireflies';object.frustumCulled=false;object.visible=false;object.renderOrder=5;
  return {object,additiveMeshes:[object],load(scene:T.Group){
    const lamp=(scene.getObjectByName('lamps') as T.Mesh).geometry.getAttribute('_lamp'),random=seeded(77),at:number[]=[],spark:number[]=[];
    for(let i=0;i<lamp.count;i++){at.push(lamp.getX(i),lamp.getY(i),lamp.getZ(i));spark.push(0,1.15*Math.sqrt(lamp.getW(i)),random());}
    for(let i=0;i<DRIFT;i++){ // Beside and below the bridge, never in the lane at eye height.
      const s=i%2?1:-1;at.push(s*(4.6+random()*random()*15),-.1+random()*.95-(i%5===0?1.2:0),9-random()*46);spark.push(1,.020+.016*random(),random());
    }
    object.geometry.setAttribute('position',new T.Float32BufferAttribute(at,3)).setAttribute('spark',new T.Float32BufferAttribute(spark,3));object.visible=true;
  },update(_time:number,_beat:number,camera:T.Camera){
    const eye=(camera as T.ArrayCamera).cameras?.[0] as (T.Camera&{viewport?:T.Vector4})|undefined;
    if(eye?.viewport)material.uniforms.viewport.value=eye.viewport.w;else if(typeof innerHeight==='number')material.uniforms.viewport.value=(innerHeight||900)*Math.min(devicePixelRatio||1,2);
  }};
}
