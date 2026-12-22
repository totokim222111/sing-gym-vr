import {skyProbe} from '../zenithAssets';
import * as T from 'three';
import {scree} from './scree';
import {assemble,color,finish,imageAsset,motion,pairedRow,seeded} from '../kit';
import {lightPatches,revisedGround,revisedRoute,revisedSky} from '../kit/env4a-surfaces';
import {pavingGLSL} from '../kit/neogym-scenery';
import type {EnvironmentContext,EnvironmentSettings} from '../types';

export const meta={id:'threemoons',title:'세 개의 달',description:'세 달의 그림자가 엇갈리는 황혼의 현무암 고원입니다.',thumb:'environments/threemoons/thumb.webp'};
const direction=[-.94,.27,.22] as const;
const settings:EnvironmentSettings={
  lighting:{direction,key:'#ffcea1',sky:'#8baeb4',ground:'#66556f',rim:'#f2ba8b',fog:'#403b4a',
    deck:{material:'hull',pigment:'#655d56',ring:'#a38c70'}},
  lights:{direction,ambient:'#948d98',tint:'#f1cfac'},fog:{color:'#403b4a',near:20,far:96},
  floor:()=>-.22,exposure:1,laneContrast:1,probe:skyProbe('threemoons')
};

// Separate erosion ridges leave the stations and the entire flight corridor on flat ground.
const ridges=[
  [-18,-19,7,14,1.41,.57], [18,-27,6,13,1.66,-.52], [-30,-42,9,13,1.77,.48],
  [30,-48,7,14,1.42,-.69], [23,16,6,14,1.05,.48],
];
function ridgeHeight(x:number,z:number){
  let height=0;
  for(const [cx,cz,width,length,crest,yaw] of ridges){
    const dx=x-cx,dz=z-cz,c=Math.cos(yaw),s=Math.sin(yaw);
    const along=(dx*s+dz*c)/length;
    const across=(dx*c-dz*s)/width+.21*Math.sin(along*3.1);
    const shoulder=Math.max(0,1-Math.abs(across)/(across<0?1:.69));
    const ends=Math.max(0,1-along*along);
    height+=crest*shoulder**1.45*ends**2*(.88+.12*Math.sin(7*along));
  }
  return height;
}

const orbits=[
  {period:670,phase:-.82,incline:.08,elevation:.351,radius:30,distance:208,tint:'#e0d4ba'},
  {period:620,phase:1.04,incline:.024,elevation:.49,radius:10.7,distance:165,tint:'#b5ccdf',azimuth:-.33},
  {period:470,phase:2.22,incline:.022,elevation:.52,radius:6.1,distance:129,tint:'#c6a47b',azimuth:.47},
];
function orbitElevation(o:(typeof orbits)[number],i:number,azimuth:number){
  const offAxis=Math.abs(Math.atan2(Math.sin(azimuth),Math.cos(azimuth)));
  const radius=Math.asin(o.radius/o.distance);
  // Raise the apparent path before even the edge of the disc can enter the note sightline.
  const clearBelow=T.MathUtils.degToRad(35)+radius+.025;
  const edge=T.MathUtils.degToRad(50)+radius*1.65;
  const lift=1-T.MathUtils.smoothstep(offAxis,edge,edge+.13);
  const natural=o.elevation+o.incline*Math.sin(azimuth+i*.72);
  return T.MathUtils.lerp(natural,clearBelow,lift);
}
function moons(){
  const {texture,ready}=imageAsset('environments/threemoons/moon-surveys.webp');
  texture.colorSpace=T.NoColorSpace;texture.wrapS=T.RepeatWrapping;
  texture.magFilter=T.LinearFilter;texture.minFilter=T.LinearMipmapLinearFilter;texture.anisotropy=4;
  const object=new T.Group(),sphere=new T.SphereGeometry(1,56,34);
  const channels=[new T.Vector3(1,0,0),new T.Vector3(0,1,0),new T.Vector3(0,0,1)];
  const bodies=orbits.map((o,i)=>{
    const mat=new T.ShaderMaterial({uniforms:{regolith:{value:texture},channel:{value:channels[i]},albedo:color(o.tint),sun:{value:new T.Vector3(...direction).normalize()}},
      vertexShader:`varying vec2 q;varying vec3 norm,w;void main(){q=uv;norm=normalize(mat3(modelMatrix)*normal);
        w=(modelMatrix*vec4(position,1.)).xyz;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader:`varying vec2 q;varying vec3 norm,w;uniform sampler2D regolith;uniform vec3 albedo,sun,channel;
        void main(){
          float terrain=dot(texture2D(regolith,q).rgb,channel);
          vec3 n=normalize(norm),v=normalize(cameraPosition-w);
          float lambert=dot(n,sun);
          float penumbra=smoothstep(-.12,.16,lambert);
          float day=penumbra*(.105+.78*pow(max(0.,lambert),.71));
          float rim=pow(1.-max(0.,dot(n,v)),5.)*(.19+.81*smoothstep(-.27,.45,dot(n,sun)));
          vec3 rock=albedo*(.13+.83*terrain)*(day+.025);
          gl_FragColor=vec4(rock+vec3(.009,.022,.037)+rim*vec3(.046,.071,.100),1.);${finish}}`});
    const mesh=new T.Mesh(sphere,mat);mesh.name='orbital-satellite-'+(i+1);mesh.scale.setScalar(o.radius);
    mesh.rotation.set(i*.4,1.68*i,.12*i);object.add(mesh);return mesh;
  });
  function update(time:number){
    for(let i=0;i<orbits.length;i++){
      const o=orbits[i],phase=o.phase+time*Math.PI*2/o.period;
      // The two smaller moons drift above the road, so the facing view always holds them.
      // Their lower edges stay over 22 degrees up, clear of the notes and the score boards.
      const angle=o.azimuth!==undefined?o.azimuth+.05*Math.sin(phase):phase;
      const el=o.azimuth!==undefined?o.elevation+o.incline*Math.cos(phase):orbitElevation(o,i,angle);
      const horizontal=o.distance*Math.cos(el);
      bodies[i].position.set(horizontal*Math.sin(angle),1.6+o.distance*Math.sin(el),-horizontal*Math.cos(angle));
    }
  }
  update(0);return {object,ready,update};
}

function basinMist(clock:ReturnType<typeof motion>){
  const positions:number[]=[],uv:number[]=[];
  for(const [x,z,width,h,angle] of [[-18,-31,21,1.64,.22],[18,-35,23,1.35,-.54],
    [1,-61,46,1.86,.08],[-32,9,21,1.52,.85],[13,31,30,1.24,.27]]){
    for(const [u,v] of [[0,0],[1,0],[0,1],[0,1],[1,0],[1,1]]){
      positions.push(x+(u-.5)*width*Math.cos(angle),-.21+v*h,z+(u-.5)*width*Math.sin(angle));
      uv.push(u,v);
    }
  }
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  const mat=new T.ShaderMaterial({uniforms:{time:clock.time},transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
    vertexShader:`varying vec2 q;varying vec3 world;void main(){q=uv;world=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`uniform float time;varying vec2 q;varying vec3 world;void main(){
      float t=world.x*.41+world.z*.23+time*.049;
      float ridge=.28+.12*sin(t*.45)+.055*sin(t*1.86);
      float layer=(q.y-ridge)*3.95;
      float veil=exp(-layer*layer)*sin(3.14159*q.x);
      vec3 dust=vec3(.26,.18,.132);
      gl_FragColor=vec4(dust,.20*veil*(.67+.25*sin(t+q.y*3.)));${finish}}`});
  const object=new T.Mesh(g,mat);object.name='low-drifting-crater-dust';return {object};
}

export function createEnvironment(context:EnvironmentContext){
  const formations=['basalt','organ','rampart'];
  const clock=motion(),rng=seeded(771),places=pairedRow(4.7,78,5.95,(d,s,i)=>{
    const x=s*((i===0?8.15:5.9)+rng()*1.74);
    return [{model:formations[(i+(s<0?1:0))%3],x,y:-.22,z:-d+(rng()-.48)*3.1,
      scale:.70+rng()*.62,yaw:rng()*6.28,contact:[1.90,1.56]}];
  });
  const stations=pairedRow(6.3,62,13.5,(d,s,i)=>[{model:'survey',x:s*(i===0?7.96:4.65),
    y:-.22,z:-d+s*.59,yaw:s*.22,contact:[.42,.35]}]);
  places.push(...stations);
  const lander={model:'capsule',x:-16.5,y:-.22,z:-18.2,yaw:.78,scale:1.47,contact:[2.15,2.05] as const};
  places.push(lander,
    {model:'organ',x:5.3,y:-.22,z:5.8,yaw:1.65,scale:1.53,contact:[1.9,1.56]},
    {model:'survey',x:4.5,y:-.22,z:8,yaw:.42,contact:[.4,.4]},
    {model:'rampart',x:-5.3,y:-.22,z:9,yaw:-.87,scale:1.42,contact:[1.9,1.56]});
  for(let i=0;i<15;i++){
    const s=i%2?1:-1;
    places.push({model:formations[i%3],x:s*(13+rng()*16),y:-.22,z:17-rng()*74,
      scale:1.45+rng()*1.6,yaw:rng()*6.28,contact:[1.90,1.56]});
  }
  for(let i=0;i<12;i++){
    const s=i%2?1:-1,x=s*(6.6+i*2.0);
    places.push({model:formations[i%3],x,y:-.25,z:-59-rng()*17,scale:2.12+rng()*1.36,yaw:rng()*6.28,contact:[1.90,1.56]});
  }
  const sky=revisedSky(meta.id,'#101c37',clock,`
    vec2 stars=vec2(az,elevation)*450.,cell=floor(stars);
    float hash=fract(sin(dot(cell,vec2(13.7,73.2)))*4375.4);
    float star=(1.-smoothstep(.02,.30,length(fract(stars)-.5)))*step(.994,hash);
    c+=vec3(.32,.37,.39)*star*smoothstep(.20,.70,elevation);
    float horizonBand=(elevation-.06)*9.;
    float amber=exp(-horizonBand*horizonBand)*(.64-.26*cos(az));
    c+=vec3(.068,.027,.004)*amber;
    `,.31,1.22,'',`
    vec3 upperSky(vec3 d){
      vec2 grid=2.*d.xz/(1.+d.y)*450.;
      float seed=fract(sin(dot(floor(grid),vec2(13.7,73.2)))*4375.4);
      float aa=clamp(length(fwidth(grid))*.46,.04,.48);
      float star=step(.994,seed)*(1.-smoothstep(.13-aa,.13+aa,length(fract(grid)-.5)));
      return zenith+vec3(.32,.37,.39)*star*min(1.,.19/aa);
    }`);
  const dustMap=imageAsset('environments/threemoons/gravel.webp');
  dustMap.texture.colorSpace=T.NoColorSpace;dustMap.texture.anisotropy=8;
  dustMap.texture.wrapS=dustMap.texture.wrapT=T.RepeatWrapping;
  const ground=revisedGround(meta.id,clock,settings,sky,`
    float mineral=softNoise(p*.16)*.71+softNoise(rotateTile(p*.36,.46)+7.9)*.29;
    float rust=smoothstep(.45,.74,mineral);
    float ochre=smoothstep(.27,.69,softNoise(p*.103+vec2(2.3,6.1)));
    c=mix(vec3(.077,.071,.083),vec3(.167,.118,.071),ochre);
    c=mix(c,vec3(.222,.111,.069),rust*.84);
    float close=1.-smoothstep(11.,43.,distanceXZ);
    vec2 cracksUV=rotateTile(p*1.92,.31)+.12;
    float cracks=texture2D(gravel,cracksUV).r;
    float shards=dot(texture2D(surface,rotateTile(p*.96,-.68)).rgb,vec3(.42,.43,.15));
    float bed=clamp((shards-.29)*1.55+(cracks-.49)*1.52,-.66,.61);
    c*=1.+bed*close;
    c*=1.-.40*close*(1.-smoothstep(.20,.39,cracks));
    float grazing=dot(normalize(vNormal),normalize(vec3(-.94,.27,.22)));
    c*=mix(vec3(.42,.52,.72),vec3(1.34,1.11,.89),smoothstep(-.09,.56,grazing));
    float corridor=1.-smoothstep(2.6,7.9,abs(p.x));
    float value=dot(c,vec3(.2126,.7152,.0722));
    c=mix(c,value*vec3(.88,.82,1.04),corridor*(.31+.65*smoothstep(13.,43.,-p.y)));`,
    {},
    pavingGLSL+'uniform sampler2D gravel; varying vec3 vNormal;');
  const terrain=ground.object as T.Mesh<T.PlaneGeometry,T.ShaderMaterial>;
  terrain.material.uniforms.gravel={value:dustMap.texture};
  const geometry=new T.PlaneGeometry(192,208,72,64).rotateX(-Math.PI/2);
  const positions=geometry.attributes.position;
  for(let i=0;i<positions.count;i++){
    const x=positions.getX(i),z=positions.getZ(i)-12;
    positions.setY(i,ridgeHeight(x,z));
  }
  geometry.computeVertexNormals();
  terrain.geometry.dispose();terrain.geometry=geometry;
  ground.ready=Promise.all([ground.ready,dustMap.ready]).then(()=>{});
  const outcrops=revisedRoute(meta.id,settings,places,27,`
    if(rough>.90){
      float facet=smoothstep(-.18,.73,dot(n,lookKeyDirection));
      float edge=pow(1.-max(0.,dot(n,v)),2.1)*facet;
      float upward=smoothstep(.32,.93,n.y);
      float chips=smoothstep(.025,.21,luminance);
      vec3 basalt=base*(.47+1.30*chips);
      float split=abs(sin(11.*local.y+15.*luminance+.81*sin(local.z*5.2)));
      float fracture=(1.-smoothstep(.055,.18,split))*(1.-smoothstep(.12,.62,fwidth(split)));
      basalt*=1.-fracture*.36;
      vec3 light=mix(vec3(.39,.34,.56),vec3(1.40,.86,.59),facet)
        +vec3(.14,.28,.31)*upward;
      c=basalt*light*(.55+.45*smoothstep(-.07,.67,local.y));
      c+=vec3(.122,.059,.029)*(edge*.68+upward*facet*.31);
    }else{c=alloyLight(base,n,v,rough);}`);
  const pools=stations.map(p=>({...p,y:p.y+.018,width:.55,length:.46,strength:.42}));
  const cards=stations.map(p=>({...p,y:p.y+.985,z:p.z+.16,width:.27,length:.105,strength:.41}));
  for(const side of [-1,1]){
    const x=lander.x+lander.scale*(side*.62*Math.cos(lander.yaw)+2.05*Math.sin(lander.yaw));
    const z=lander.z+lander.scale*(2.05*Math.cos(lander.yaw)-side*.62*Math.sin(lander.yaw));
    pools.push({model:'capsule',x,y:-.20,z:z+.28,width:.98,length:1.14,strength:.32,yaw:lander.yaw});
    cards.push({model:'capsule',x,y:lander.y+1.75*lander.scale,z,width:.29,length:.16,strength:.32,yaw:lander.yaw});
  }
  return assemble(meta,context,settings,clock,[sky,ground,scree(settings),outcrops,moons(),basinMist(clock),
    lightPatches('survey-light-on-regolith',pools,'#947659',true),lightPatches('survey-lamp-glow',cards,'#bfa57c',false)]);
}
