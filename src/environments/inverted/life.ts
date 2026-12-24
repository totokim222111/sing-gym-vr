import * as T from 'three';
import {finish,seeded,type Motion} from '../kit';
import {invertedLightGLSL} from './light';
import plan from './plan.json';

/** Cars overhead. Each one keeps to a stretch of lane that the player can see and fades at its ends. */
export function traffic(clock:Motion){
  const material=new T.ShaderMaterial({defines:{AUTHORED_NIGHT:1},transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,uniforms:{time:clock.time},
    vertexShader:`attribute vec4 lane;attribute vec4 car;uniform float time;varying vec3 vWorld;varying vec2 at;varying float fade,seed;
      void main(){
        // lane: start and end. car: corner x and y, place on the lane, seed.
        vec2 way=lane.zw-lane.xy;float l=length(way);way/=l;seed=car.w;
        float s=mod(car.z*l+time*(6.5+3.*fract(seed*7.3)),l);
        at=car.xy;vec2 p=lane.xy+way*(s+at.y*6.4+2.2)+vec2(-way.y,way.x)*at.x*1.9;
        fade=smoothstep(0.,14.,s)*smoothstep(0.,14.,l-s);
        vWorld=vec3(p.x,${(plan.ceiling-.8).toFixed(2)},p.y);gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.);
      }`,
    fragmentShader:`varying vec3 vWorld;varying vec2 at;varying float fade,seed;${invertedLightGLSL}
      float box(vec2 p,vec2 c,vec2 h){vec2 q=abs(p-c)-h,w=fwidth(p)*.6+.01;return (1.-smoothstep(-w.x,w.x,q.x))*(1.-smoothstep(-w.y,w.y,q.y));}
      void main(){
        // The body fills y -.70 to .02 of the card; the rest carries the light it throws ahead.
        vec2 m=vec2(at.x*1.9,at.y*6.4);float pick=fract(seed*13.7);
        float body=box(m,vec2(0.,-2.1),vec2(.92,2.15)),screen=box(m,vec2(0.,-1.15),vec2(.74,.45))+box(m,vec2(0.,-3.35),vec2(.72,.30));
        vec3 c=pick<.34?vec3(.70,.70,.68):pick<.60?vec3(.10,.11,.13):pick<.78?vec3(.36,.39,.43):pick<.90?vec3(.46,.17,.08):vec3(.62,.44,.16);
        c=mix(c,vec3(.05,.06,.08),clamp(screen,0.,1.));float a=body;
        if(night()){
          float head=exp(-pow(abs(abs(m.x)-.62)*3.2,2.)-pow((m.y+.05)*2.6,2.)),tail=exp(-pow(abs(abs(m.x)-.62)*3.2,2.)-pow((m.y+4.2)*2.8,2.));
          float beam=exp(-m.x*m.x*.9)*smoothstep(-.2,.9,m.y)*smoothstep(6.4,.8,m.y);
          vec3 glow=vec3(3.0,2.6,1.9)*head+vec3(2.2,.20,.07)*tail+vec3(.95,.76,.46)*beam*.55;
          c=c*.10*body+glow;a=clamp(max(body,max(max(head,tail),beam*.60)),0.,1.);
        }else c*=.62;
        gl_FragColor=vec4(cityAir(c,vWorld),a*fade);${finish}}`});
  const object=new T.Mesh(new T.BufferGeometry(),material);object.name='street-traffic';object.renderOrder=2;object.visible=false;
  return {object,load(scene:T.Group){
    const lanes=(scene.getObjectByName('lanes') as T.Mesh).geometry.getAttribute('_lane'),random=seeded(31),lane:number[]=[],car:number[]=[],index:number[]=[];
    for(let i=0;i<lanes.count;i++){
      const run=[lanes.getX(i),lanes.getY(i),lanes.getZ(i),lanes.getW(i)],l=Math.hypot(run[2]-run[0],run[3]-run[1]),n=Math.max(1,Math.round(l/30));
      for(let k=0;k<n;k++){
        const place=(k+.55*random())/n,seed=random(),v=car.length/4;
        for(const [x,y] of [[-1,-.72],[1,-.72],[1,1],[-1,1]]){lane.push(...run);car.push(x,y,place,seed);}
        index.push(v,v+1,v+2,v,v+2,v+3);
      }
    }
    const g=object.geometry;g.setAttribute('position',new T.Float32BufferAttribute(new Float32Array(car.length/4*3),3)).setAttribute('lane',new T.Float32BufferAttribute(lane,4)).setAttribute('car',new T.Float32BufferAttribute(car,4));g.setIndex(index);
    g.boundingSphere=new T.Sphere(new T.Vector3(0,plan.ceiling,0),345);object.visible=true;
  }};
}

/** Halos around the lamps of the bridge. At night only: by day they are lost in the light. */
export function halos(){
  const material=new T.ShaderMaterial({defines:{AUTHORED_NIGHT:1},transparent:true,depthWrite:false,blending:T.AdditiveBlending,uniforms:{viewport:{value:900}},
    vertexShader:`attribute float power;uniform float viewport;varying float near;
      void main(){
        vec4 v=viewMatrix*vec4(position,1.);float d=-v.z;near=smoothstep(1.4,3.,d)*(1.-smoothstep(70.,150.,d));
        v.xyz*=1.-.35/max(1.,length(v.xyz));gl_Position=projectionMatrix*v;gl_PointSize=min(280.,viewport*projectionMatrix[1][1]*1.05*sqrt(power)/max(.5,d));
      }`,
    fragmentShader:`varying float near;void main(){float r=length(gl_PointCoord-.5)*2.;if(r>1.)discard;float f=(1.-r)*(1.-r);gl_FragColor=vec4(vec3(1.,.58,.24)*f*f*.34*near,1.);${finish}}`});
  const object=new T.Points(new T.BufferGeometry(),material);object.name='lamp-halos';object.frustumCulled=false;let loaded=false,dark=false;object.visible=false;
  return {object,additiveMeshes:[object],load(scene:T.Group){
    const lamp=(scene.getObjectByName('lamps') as T.Mesh).geometry.getAttribute('_lamp'),at:number[]=[],power:number[]=[];
    for(let i=0;i<lamp.count;i++){at.push(lamp.getX(i),lamp.getY(i),lamp.getZ(i));power.push(lamp.getW(i));}
    object.geometry.setAttribute('position',new T.Float32BufferAttribute(at,3)).setAttribute('power',new T.Float32BufferAttribute(power,1));loaded=true;object.visible=dark;
  },mood(night:boolean){dark=night;object.visible=loaded&&dark;},update(_time:number,_beat:number,camera:T.Camera){
    const eye=(camera as T.ArrayCamera).cameras?.[0] as (T.Camera&{viewport?:T.Vector4})|undefined;
    if(eye?.viewport)material.uniforms.viewport.value=eye.viewport.w;else if(typeof innerHeight==='number')material.uniforms.viewport.value=(innerHeight||900)*Math.min(devicePixelRatio||1,2);
  }};
}
