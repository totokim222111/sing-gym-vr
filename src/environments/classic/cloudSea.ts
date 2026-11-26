import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {finish,seeded,vertexWorld} from '../kit';
import type {Motion} from '../kit';
import {pavingGLSL} from '../kit/neogym-scenery';

export const sunDirection=[-.65,.55,-.44] as const;
export const moonDirection=[.38,.31,-1] as const;

// The undercast extends past the geometry banks. Its distant tops collapse into a
// blue atmospheric shelf, with the same low-contrast horizon around the whole deck.
export function cloudSea(clock:Motion){
  const uniforms={time:clock.time,night:{value:0},key:{value:new T.Vector3(...sunDirection).normalize()}};
  const material=new T.ShaderMaterial({
    defines:{AUTHORED_NIGHT:1},uniforms,transparent:true,depthWrite:false,vertexShader:vertexWorld,
    fragmentShader:`varying vec3 vWorld;uniform float time,night;uniform vec3 key;
      ${pavingGLSL}
      float deck(vec2 p){
        return .60*softNoise(p)+.29*softNoise(p*2.08+2.7)+.11*softNoise(p*4.13-3.);
      }
      void main(){
        vec3 ray=normalize(vWorld-cameraPosition);
        float angle=max(.017,-ray.y),dist=(cameraPosition.y-vWorld.y)/angle;
        vec2 p=(cameraPosition.xz+ray.xz*dist)*.036+time*vec2(.009,-.004);
        float rise=deck(p),lit=rise-deck(p+key.xz*.25);
        float terraces=smoothstep(.33,.49,rise)+.52*smoothstep(.51,.67,rise);
        vec3 shadow=mix(vec3(.29,.34,.55),vec3(.011,.022,.049),night);
        vec3 cream=mix(vec3(.74,.72,.70),vec3(.045,.072,.133),night);
        vec3 c=mix(shadow,cream,terraces*.53);
        c+=mix(vec3(.24,.18,.095),vec3(.055,.068,.097),night)*smoothstep(-.006,.10,lit);
        float sunward=pow(max(0.,dot(normalize(ray.xz+vec2(.001,0.)),normalize(key.xz))),4.);
        vec3 shelf=mix(vec3(.53,.67,.81),vec3(.028,.047,.083),night);
        shelf+=sunward*mix(vec3(.14,.083,.038),vec3(.032,.040,.062),night);
        c=mix(c,shelf,1.-smoothstep(.033,.25,angle));
        float mask=smoothstep(.019,.088,-ray.y);
        gl_FragColor=vec4(c,mask);${finish}
      }`,
  });
  const object=new T.Mesh(new T.PlaneGeometry(3600,3600).rotateX(-Math.PI/2),material);
  // Place the atmospheric sheet below the opaque banks so it cannot tint their overlap.
  object.position.y=-31;
  object.name='distant-undercast';object.renderOrder=-90;
  return {object,mood(night:boolean){
    uniforms.night.value=Number(night);
    const [x,y,z]=night?moonDirection:sunDirection;
    uniforms.key.value.set(x,y,z).normalize();
  }};
}

// A closed surface for a whole bank keeps neighbouring lobes joined through
// the shoulders. Differentiate that surface before applying the instance scale.
function bankGeometry(near:boolean,random:()=>number){
  const geo=near?new T.SphereGeometry(1,20,48):new T.SphereGeometry(1,11,16);
  const {position,normal,uv}=geo.attributes;
  const lobes=Array.from({length:4},(_,i)=>({
    x:(i-1.5)*.86+(random()-.5)*.20,
    radius:.69+.31*random(),
    width:.84+.29*random(),
    y:(random()-.5)*.23,
    z:(random()-.5)*.38,
  }));
  const left=Math.min(...lobes.map(p=>p.x-p.radius*p.width));
  const right=Math.max(...lobes.map(p=>p.x+p.radius*p.width));
  const point=(angle:number,arc:number,target:T.Vector3)=>{
    const x=T.MathUtils.lerp(left,right,(1+Math.cos(arc))*.5);
    let section=-100,y=0,z=0,total=0;
    for(const lobe of lobes){
      const dx=(x-lobe.x)/lobe.width;
      const radiusSq=lobe.radius*lobe.radius-dx*dx;
      // Smooth union in cross-section. The outer arcs retain their round profiles.
      const overlap=Math.max(0,.62-Math.abs(radiusSq-section));
      section=Math.max(section,radiusSq)+overlap*overlap/(4*.62);
      const weight=Math.exp(-dx*dx*2.8);
      y+=lobe.y*weight;z+=lobe.z*weight;total+=weight;
    }
    const radius=Math.sqrt(Math.max(0,section)),up=Math.cos(angle);
    return target.set(x,y/total+radius*up*(.84+.16*up),z/total+radius*Math.sin(angle));
  };
  const v=new T.Vector3(),da=new T.Vector3(),ds=new T.Vector3(),tmp=new T.Vector3();
  for(let i=0;i<position.count;i++){
    const angle=2*Math.PI*uv.getX(i),arc=Math.PI*(1-uv.getY(i));
    point(angle,arc,v);position.setXYZ(i,v.x,v.y,v.z);
    if(arc<.001||arc>Math.PI-.001)v.set(Math.cos(arc),0,0);
    else{
      point(angle+.001,arc,da).sub(point(angle-.001,arc,tmp));
      point(angle,arc+.001,ds).sub(point(angle,arc-.001,tmp));
      v.crossVectors(ds,da).normalize();
    }
    normal.setXYZ(i,v.x,v.y,v.z);
  }
  geo.computeBoundingSphere();
  return geo;
}

export function cloudBanks(clock:Motion){
  const random=seeded(419);
  const groups: [number,number,number,number,number][]=[];
  for(const [band,count,distance,altitude] of [[0,7,33,-13],[1,9,67,-17],[2,10,123,-23]]){
    for(let i=0;i<count;i++){
      const a=(i+(band===0?.50:.13)+random()*.33)/count*Math.PI*2;
      groups.push([a,distance*(.84+random()*.25),altitude-random()*3.1,4.7+band*2.6+random()*3.3,band]);
    }
  }
  groups.push([-.66,68,17,4.8,3],[.68,82,21,5.7,3],[-1.43,72,12,6.4,3],
    [1.63,67,13,4.9,3],[2.57,90,22,4.3,3],[-2.73,85,15,5.6,3]);
  const pose=new T.Object3D();
  const uniforms={time:clock.time,night:{value:0},key:{value:new T.Vector3(...sunDirection).normalize()}};
  const material=new T.ShaderMaterial({defines:{AUTHORED_NIGHT:1},uniforms,
    vertexShader:`uniform float time;attribute vec3 traits;attribute float localHeight;
      varying vec3 world,bank,bankNormal;
      varying float height;
      void main(){
        vec4 w=modelMatrix*vec4(position,1.);
        w.xz+=vec2(.86,.24)*sin(time*.025+traits.y);
        world=w.xyz;bank=traits;height=localHeight;
        bankNormal=normal;
        gl_Position=projectionMatrix*viewMatrix*w;
      }`,
    fragmentShader:`uniform float night;uniform vec3 key;varying vec3 world,bank,bankNormal;
      varying float height;
      void main(){
        vec3 normal=normalize(bankNormal),v=normalize(cameraPosition-world);
        float facing=dot(normal,key);
        float lightSide=facing+.26*height;
        float edge=max(.44,fwidth(lightSide));
        float lit=smoothstep(.14-edge,.14+edge,lightSide);
        float rim=pow(1.-max(0.,dot(normal,v)),2.6)*smoothstep(-.32,.68,facing);
        float floorAO=mix(.83,1.,smoothstep(-.68,.20,height))*bank.z;
        vec3 shadow=mix(vec3(.43,.41,.59),vec3(.013,.024,.055),night);
        vec3 light=mix(vec3(1.,.91,.72),vec3(.047,.081,.159),night);
        light*=mix(.88,1.,smoothstep(.19,.84,facing));
        shadow*=.90+.10*smoothstep(-.76,.18,facing);
        vec3 c=mix(shadow,light,lit)*floorAO;
        c+=rim*mix(vec3(.063,.050,.026),vec3(.095,.132,.209),night);
        vec3 air=mix(vec3(.49,.64,.83),vec3(.027,.046,.085),night);
        float distanceFade=smoothstep(22.,158.,length(world-cameraPosition));
        float haze=bank.x>2.5?distanceFade*.31:distanceFade*.68+bank.x*.025;
        c=mix(c,air,haze);
        gl_FragColor=vec4(c,1.);${finish}
      }`,
  });
  const banks:T.BufferGeometry[]=[];
  for(const [angle,distance,y,size,band] of groups){
    const geometry=bankGeometry(band===0,random);
    const {position}=geometry.attributes;
    const heights=new Float32Array(position.count),traits=new Float32Array(position.count*3);
    const phase=random()*Math.PI*2,shade=.91+random()*.09;
    for(let i=0;i<position.count;i++){
      heights[i]=position.getY(i);
      traits.set([band,phase,shade],i*3);
    }
    geometry.setAttribute('traits',new T.BufferAttribute(traits,3));
    geometry.setAttribute('localHeight',new T.BufferAttribute(heights,1));
    pose.position.set(Math.sin(angle)*distance,y+.18*size,-Math.cos(angle)*distance);
    pose.rotation.y=-angle+(random()-.5)*.8;
    pose.scale.set(size*(.84+.16*random()),size*(band===3?.56:.84),size*.86);
    pose.updateMatrix();geometry.applyMatrix4(pose.matrix);
    banks.push(geometry);
  }
  const object=new T.Mesh(mergeGeometries(banks),material);
  for(const bank of banks)bank.dispose();
  object.frustumCulled=false;object.name='layered-toon-cloud-banks';
  return {object,mood(night:boolean){
    uniforms.night.value=Number(night);
    const [x,y,z]=night?moonDirection:sunDirection;
    uniforms.key.value.set(x,y,z).normalize();
  }};
}
