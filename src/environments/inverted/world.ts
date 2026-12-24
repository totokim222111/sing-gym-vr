import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {finish,imageAsset,type EnvironmentPart,type Motion} from '../kit';
import {boxView} from '../kit/boxView';
import {windowFilterGLSL} from '../kit/windowFilter';
import {invertedLightGLSL} from './light';
import plan from './plan.json';

/** One draw per direction. Everything in a sector leaves the view together. */
const BRIDGE=['hubL','hubR','ahead','rigL','rigR','far','station','rear','landing','left','right'];
const CITY=['great',...Array.from({length:8},(_,i)=>'city'+i)];
const TINTS=['#d9d3c6','#c3c9cf','#cfc3ae','#aeb7c0','#e2ddd2','#b9b3a8'];
const CABINS=8,SHIPS=3,LIFTS=2,MOVERS=CABINS+SHIPS+LIFTS;

const vertexShader=`
  attribute vec4 pigment,meta,baked;
  varying vec3 vWorld,vNormal,vPigment;varying vec4 vBaked;varying vec2 vUv;varying float own,seed;
  flat varying float kind,style;varying vec3 still;
  uniform float time;
  #ifdef MOVING
  uniform vec4 movers[${MOVERS}];
  #endif
  void main(){
    kind=floor(meta.x+.5);seed=meta.w/255.;own=pigment.a;vPigment=pigment.rgb*pigment.rgb;vBaked=baked;vUv=uv/128.;
    vec3 p=position,n=normal;still=position;style=floor(meta.y+.5);
    #ifndef CITY
    float sway=kind==4.?0.:meta.y/255.;
    if(sway>0.){
      float gust=.72+.28*sin(time*.41+p.x*.09+p.z*.07);
      if(kind>9.5){ // The wind sock lifts and dips.
        float a=time*1.7-sway*4.;p+=vec3(.05*sin(a*.8),.26+.09*sin(a),.03*cos(a))*sway*sway*gust;n=normalize(n+vec3(0.,.12*cos(a),0.)*sway);
      }else{float a=time*1.15+p.x*1.1+p.z*.9;p+=vec3(.05*sin(a),-.01,.045+.03*cos(a*.83))*sway*gust;}
    }
    #endif
    #ifdef MOVING
    vec4 m=movers[int(meta.z+.5)];float c=cos(m.w),s=sin(m.w);
    p=vec3(p.x*c+p.z*s,p.y,-p.x*s+p.z*c)+m.xyz;n=vec3(n.x*c+n.z*s,n.y,-n.x*s+n.z*c);
    #endif
    vec4 world=modelMatrix*vec4(p,1.);vWorld=world.xyz;vNormal=normalize(mat3(modelMatrix)*n);
    gl_Position=projectionMatrix*viewMatrix*world;
  }`;

const fragmentShader=`
  uniform sampler2D detail;
  varying vec3 vWorld,vNormal,vPigment;varying vec4 vBaked;varying vec2 vUv;varying float own,seed;
  flat varying float kind,style;varying vec3 still;
  ${invertedLightGLSL}${windowFilterGLSL}
  float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
  // Storeys of a facade: x runs along the wall, y counts metres from the city ground. Bays and floors keep their share of
  // glass when they grow smaller than a pixel.
  void facade(vec2 at,vec3 v,vec3 n,inout vec3 p,out vec3 glow,out float glass){
    vec4 hole=vec4(.05,.95,.24,.97);vec2 cell=vec2(1.5,3.9);glow=vec3(0.);glass=0.;
    if(style>3.5)return;
    if(style>2.5){hole=vec4(.30,1.,.10,1.);cell=vec2(1.35,3.9);}
    else if(style>1.5){hole=vec4(.015,.985,.30,.86);cell=vec2(6.2,3.8);}
    else if(style>.5){hole=vec4(.20,.80,.22,.80);cell=vec2(3.1,3.5);}
    else p*=vec3(.62,.67,.74);
    vec2 q=at/cell,w=min(fwidth(q),vec2(6.));
    vec2 cover=boxBand(q,w,hole.xz,hole.yw);
    float level=floor(q.y),fine=1.-smoothstep(.40,1.1,max(w.x,w.y)),plant=mod(level+floor(seed*13.),13.)==5.?1.-smoothstep(.5,1.4,w.y):.077*smoothstep(.5,1.4,w.y);
    float lit=hash(vec2(floor(q.x)+floor(seed*311.),level+floor(seed*97.))),storey=hash(vec2(level*3.+floor(seed*53.),7.)),tone=hash(vec2(floor(lit*911.),2.));
    float limit=style>.5&&style<1.5?.34:.15+.38*storey;
    glass=cover.x*cover.y*(1.-plant);
    vec3 warm=(tone>.82?vec3(.62,.74,.95):vec3(1.05,.63,.27))*(.30+.75*tone)*step(lit,limit);
    vec3 mean=vec3(.66,.44,.26)*(.15+.38*storey)*.68;
    glow=mix(mean,warm,fine)*glass;
    vec3 louvre=vec3(.17,.18,.20)*(1.-.5*boxLine(at.y*3.2,fwidth(at.y)*3.2,.3,.22));
    p=mix(p,louvre,plant);
    vec3 pane=mix(vec3(.060,.066,.074),lit>.30?vec3(.035,.045,.058):vec3(.130,.125,.115),fine);
    // The reveal of each window throws a line of shade from its upper edge.
    p=mix(p,pane,glass);
  }
  void main(){
    int k=int(kind+.5);vec3 n=normalize(vNormal),v=normalize(cameraPosition-vWorld),p=vPigment,glow=vec3(0.);
    #ifdef CITY
      float glass=0.,depth=${plan.ceiling.toFixed(1)}-vWorld.y;
      if(k==4){
        facade(vUv,v,n,p,glow,glass);
        p*=1.+(texture2D(detail,vUv*vec2(.021,.012)).g-.5)*.34*(1.-glass);
      }else if(k==6){p*=.75+.7*texture2D(detail,still.xz*.09+still.y*.05).b;
      }else p*=1.+(texture2D(detail,still.xz*.05).r-.5)*.5;
      vec4 baked=vBaked;float open=baked.z,s=sunward(n),side=1.-abs(n.y);
      vec3 mirror=around(reflect(-v,n)),c;float fres=((night()?.20:.40)+.56*pow(1.-max(0.,dot(n,v)),4.))*glass;
      if(night()){
        vec3 wall=p*vec3(.020,.027,.046)*(.4+.6*open)+p*vec3(.035,.030,.030);
        wall+=p*vec3(1.3,.80,.42)*.55*exp(-depth/8.);
        if(k==6)wall+=vec3(.030,.032,.010)*exp(-depth/20.);
        if(k==7)glow+=vPigment*own*1.2;
        c=wall*(1.-glass)+glow*(.85+.15*open)+mirror*fres*mix(.35,1.,open);
        c+=p*MOON_FILL*max(0.,dot(n,MOON))*baked.y;
      }else{
        float w=max(0.,s);w=w*w*w;
        vec3 fill=mix(vec3(.50+.20*w,.52+.08*w,.56-.08*w),vec3(1.06,1.03,1.02),max(0.,-n.y))*mix(vec3(.20,.20,.23),vec3(1.),open);
        float lit=max(0.,dot(n,CITY_SUN))*baked.x;
        c=p*(fill+vec3(2.05,1.58,1.02)*lit);
        c=mix(c,mirror*mix(.35,1.,open),fres);
        c+=vec3(.9,.7,.42)*pow(max(0.,dot(reflect(-v,n),CITY_SUN)),60.)*glass*baked.x;
      }
      gl_FragColor=vec4(cityAir(c,vWorld),1.);
    #else
      vec3 a=abs(n);vec2 flat2=a.y>.6?still.xz:a.x>a.z?still.zy:still.xy;
      float range=length(cameraPosition-vWorld),wrap=.05,through=0.,gloss=0.,metal=0.;vec4 baked=vBaked;
      if(k==0){                                  // Cast concrete: board marks, stains under edges
        float d=texture2D(detail,flat2*.33).r-.5,w=texture2D(detail,flat2.yx*vec2(.045,.09)+.31).g-.5,b=texture2D(detail,flat2*.047).r-.5;
        p*=1.+d*.34+w*.30*(1.-a.y)+b*.26;p*=mix(vec3(.94,.96,1.),vec3(1.02,1.,.97),clamp(.5+b*2.,0.,1.));
        float joint=boxLine(still.y/3.,fwidth(still.y)/3.,.5,.006)*(1.-a.y)*step(2.5,still.y);p*=1.-.45*joint;gloss=.10;
      }else if(k==1||k==8||k==11){               // Painted steel, copper, cable
        float d=texture2D(detail,(a.y>.6?flat2:vUv)*vec2(.9,.35)).g-.5,f=texture2D(detail,flat2*.7).r-.5;
        p*=1.+d*.34+f*.20;gloss=k==8?.85:k==11?.35:.55;metal=k==8?.80:.35;
        if(k==8)p=mix(p,p*vec3(.62,.70,.78),smoothstep(.05,.3,f+d*.6)*.6);
      }else if(k==2){gloss=.35;p*=1.+(texture2D(detail,flat2*.6).r-.5)*.3;
      }else if(k==3||k==13){                     // Glass; the lift shafts show their landings through it
        vec3 r=reflect(-v,n);float f=.24+.66*pow(1.-max(0.,dot(n,v)),4.);
        vec3 deep=night()?vec3(.15,.105,.062)*(k==13?.8:1.)*(.55+.45*texture2D(detail,vUv*.11).b*2.):vec3(.105,.120,.132);
        if(k==13){float landing=boxLine(vUv.y/3.9,fwidth(vUv.y)/3.9,.5,.05);deep=mix(deep,night()?vec3(.42,.29,.16):vec3(.33,.34,.34),landing);}
        vec3 c=mix(deep*mix(.6,1.,baked.z),around(r)*mix(.55,1.,baked.z),f);
        if(!night())c+=vec3(1.,.82,.56)*pow(max(0.,dot(r,SUN)),160.)*baked.x*1.4;
        gl_FragColor=vec4(bridgeAir(c,vWorld),1.);${finish}return;
      }else if(k==4||k==5){p*=1.+(texture2D(detail,flat2*.3).r-.5)*.3;
      }else if(k==6){                            // Leaves
        float d=texture2D(detail,flat2*mix(.55,.16,smoothstep(14.,70.,range))).b-.5;p*=1.+d*1.05;p+=p*vec3(.35,.25,0.)*smoothstep(.10,.30,d);p*=.86+.28*seed;wrap=.30;through=.55;
      }else if(k==7){                            // Lamps
        glow=p*own*(night()?2.3:.55);p*=.4;baked.w=0.;
      }else if(k==9){float d=texture2D(detail,flat2.yx*vec2(.4,1.9)).g-.5;p*=1.+d*.75;gloss=.12;
      }else if(k==10){                           // Cloth and the skin of the airships: panels between ribs
        wrap=.35;through=.35;float seam=max(boxLine(vUv.x/3.2,fwidth(vUv.x)/3.2,.5,.012),boxLine(vUv.y,fwidth(vUv.y),.5,.02))*step(3.,vUv.x+vUv.y);p*=1.-.30*seam;
      }else if(k==12){p*=1.+(texture2D(detail,vUv*vec2(1.3,.4)).g-.5)*.8;}
      vec3 c=bridgeLight(p,n,v,baked,wrap,through,gloss,metal)+glow;
      gl_FragColor=vec4(bridgeAir(c,vWorld),1.);
    #endif
    ${finish}}`.replace('MOON_FILL','vec3(.16,.21,.32)');

type Proto={position:Float32Array;normal:Int8Array;color:Uint8Array;meta:Uint8Array;uv:Int16Array;index:ArrayLike<number>;count:number};
function read(mesh:T.Mesh):Proto{
  const g=mesh.geometry,p=g.getAttribute('position'),count=p.count,position=new Float32Array(count*3);
  for(let i=0;i<count;i++){position[i*3]=p.getX(i)*mesh.scale.x+mesh.position.x;position[i*3+1]=p.getY(i)*mesh.scale.y+mesh.position.y;position[i*3+2]=p.getZ(i)*mesh.scale.z+mesh.position.z;}
  const bytes=(name:string,size:number,scale:number)=>{const a=g.getAttribute(name),out=new Float32Array(count*size);for(let i=0;i<count;i++)for(let k=0;k<size;k++)out[i*size+k]=Math.round(a.getComponent(i,k)*scale);return out;};
  return {position,normal:Int8Array.from(bytes('normal',3,127)),color:Uint8Array.from(bytes('color',4,255)),meta:Uint8Array.from(bytes('_meta',4,1)),
    uv:Int16Array.from(bytes('uv',2,1)),index:g.index!.array,count};
}
/** pose: x, y, z, yaw, scale (negative hangs head down), tint of the walls or -1, seed, group. */
type Placed={proto:Proto;pose:number[]};
const paint=TINTS.map(hex=>{const c=new T.Color(hex);return [c.r,c.g,c.b].map(v=>Math.round(Math.sqrt(v)*255));});
/** Writes copies of prototypes into one buffer. `seen` holds a bit per triangle and `light` a value per vertex that is left. */
function fill(target:T.BufferGeometry,parts:Placed[],seen:Uint8Array,light:Uint8Array){
  const plans:{map:Int32Array;tris:number[]}[]=[];let count=0,size=0,word=0;
  for(const {proto} of parts){
    const n=proto.index.length/3,map=new Int32Array(proto.count).fill(-1),tris:number[]=[];
    for(let t=0;t<n;t++)if(seen[word+(t>>3)]>>(t&7)&1){tris.push(t);for(let i=0;i<3;i++)map[proto.index[t*3+i]]=0;}
    word+=Math.ceil(n/32)*4;size+=tris.length*3;
    for(let i=0;i<proto.count;i++)if(!map[i])map[i]=count++;
    plans.push({map,tris});
  }
  const position=new Float32Array(count*3),normal=new Int8Array(count*4),color=new Uint8Array(count*4),meta=new Uint8Array(count*4),baked=new Uint8Array(count*4),uv=new Int16Array(count*2),index=count<65536?new Uint16Array(size):new Uint32Array(size);
  let out=0;
  for(const [part,{proto,pose:[x,y,z,yaw,size2,tint,seed,group=0]}] of parts.entries()){
    const {map,tris}=plans[part],c=Math.cos(yaw),s=Math.sin(yaw),{position:P,normal:N}=proto,scale=Math.abs(size2),h=size2<0?-1:1;
    for(let i=0;i<proto.count;i++){
      const o=map[i];if(o<0)continue;
      const a=P[i*3]*scale,b=P[i*3+1]*scale*h,d=P[i*3+2]*scale*h,nx=N[i*3],nz=N[i*3+2]*h;
      position[o*3]=a*c+d*s+x;position[o*3+1]=b+y;position[o*3+2]=-a*s+d*c+z;
      normal[o*4]=nx*c+nz*s;normal[o*4+1]=N[i*3+1]*h;normal[o*4+2]=-nx*s+nz*c;
      const wall=proto.meta[i*4]===4&&tint>=0;
      for(let k=0;k<4;k++){color[o*4+k]=wall&&k<3?paint[tint][k]:proto.color[i*4+k];meta[o*4+k]=proto.meta[i*4+k];baked[o*4+k]=light[o*4+k];}
      if(wall)meta[o*4+3]=Math.round(seed*255);if(group)meta[o*4+2]=group;
      uv[o*2]=proto.uv[i*2];uv[o*2+1]=proto.uv[i*2+1];
    }
    for(const t of tris)for(let i=0;i<3;i++)index[out++]=map[proto.index[t*3+i]];
  }
  target.setAttribute('position',new T.BufferAttribute(position,3)).setAttribute('normal',new T.BufferAttribute(normal,4,true)).setAttribute('pigment',new T.BufferAttribute(color,4,true))
    .setAttribute('meta',new T.BufferAttribute(meta,4)).setAttribute('baked',new T.BufferAttribute(baked,4,true)).setAttribute('uv',new T.BufferAttribute(uv,2));
  target.setIndex(new T.BufferAttribute(index,1));target.computeBoundingSphere();target.computeBoundingBox();
}

// ---- What moves ----------------------------------------------------------------------
const P=plan.line.points,TRACK=plan.line.tracks[1],spans=P.slice(1).map((p,i)=>Math.hypot(...p.map((v,k)=>v-P[i][k]))),LENGTH=spans.reduce((a,b)=>a+b),TURN=Math.PI*TRACK,LOOP=2*(LENGTH+TURN);
/** Place of a cabin on the endless rope: out on one track, round the far wheel, back on the other. */
export function cableCar(metres:number,out:T.Vector4){
  const m=((metres%LOOP)+LOOP)%LOOP,home=m>=LENGTH+TURN,q=home?m-LENGTH-TURN:m,turning=Math.max(0,q-LENGTH)/TURN,swing=Math.cos(turning*Math.PI),bulge=Math.sin(turning*Math.PI)*TRACK;
  let d=home?LENGTH-Math.min(q,LENGTH):Math.min(q,LENGTH),i=0;while(i<spans.length-1&&d>spans[i]){d-=spans[i];i++;}
  const u=Math.min(1,d/spans[i]),a=P[i],b=P[i+1],dx=b[0]-a[0],dz=b[2]-a[2],n=Math.hypot(dx,dz),side=TRACK*swing*(home?-1:1),along=bulge*(home?-1:1)/n;
  return out.set(a[0]+dx*(u+along)-dz/n*side,a[1]+(b[1]-a[1])*u-4*u*(1-u)*spans[i]*.028,a[2]+dz*(u+along)+dx/n*side,Math.atan2(-dx,-dz)+(home?Math.PI:0)+turning*Math.PI);
}
/** Everything that travels: cabins on the rope, airships on wide circles, lift cars beside the great tower. */
export function travel(time:number,movers:T.Vector4[]){
  for(let i=0;i<CABINS;i++)cableCar(time*2.4+i*LOOP/CABINS+17,movers[i]);
  for(let i=0;i<SHIPS;i++){
    const a=[-.62,.95,2.55][i]+time*[.0042,-.0036,.0032][i],r=[205,170,235][i];
    movers[CABINS+i].set(Math.sin(a)*r,[9,14,6][i]+1.2*Math.sin(time*.11+i*2),-Math.cos(a)*r,(i===1?1:-1)*Math.PI/2-a);
  }
  for(let i=0;i<LIFTS;i++){const t=.5-.5*Math.cos(time*.075+i*2.2);movers[CABINS+SHIPS+i].set(i?7.4:-7.4,17+48*t,-90,0);}
}

/** Expands the packed prototypes into one mesh per direction. `loaded` hands the lamps and the lanes on. */
export function bridgeAndCity(clock:Motion,loaded:(scene:T.Group)=>void):EnvironmentPart&{detail:T.Texture}{
  const detail=imageAsset('environments/inverted/detail.webp');
  detail.texture.colorSpace=T.NoColorSpace;detail.texture.wrapS=detail.texture.wrapT=T.RepeatWrapping;detail.texture.anisotropy=4;
  const object=new T.Group();object.name='bridge-and-city';
  const movers=Array.from({length:MOVERS},()=>new T.Vector4());travel(0,movers);
  const make=(extra:Record<string,number>,more={})=>new T.ShaderMaterial({defines:{AUTHORED_NIGHT:1,...extra},vertexShader,fragmentShader,uniforms:{detail:{value:detail.texture},time:clock.time,...more}});
  const bridge=make({}),city=make({CITY:1}),moving=make({MOVING:1},{movers:{value:movers}});
  const meshes=new Map([...BRIDGE,...CITY,'movers'].map(name=>{const m=new T.Mesh(new T.BufferGeometry(),name==='movers'?moving:CITY.includes(name)?city:bridge);m.name=name;m.visible=false;object.add(m);return [name,m] as const;}));
  const box=new T.Box3(),view=boxView(),still=[...meshes.values()].filter(m=>m.name!=='movers');meshes.get('movers')!.frustumCulled=false;
  const ready=Promise.all([detail.ready,new GLTFLoader().loadAsync(new URL('models/env/inverted/scenery.glb',document.baseURI).href).then(({scene})=>{
    const cache=new Map<string,Proto>(),proto=(name:string)=>{let p=cache.get(name);if(!p){p=read(scene.getObjectByName(name) as T.Mesh);cache.set(name,p);}return p;};
    for(const [name,mesh] of meshes){
      const bytes=(kind:string)=>{const a=(scene.getObjectByName(kind+'-'+name) as T.Mesh).geometry.getAttribute(kind==='seen'?'_seen':'_light'),out=new Uint8Array(a.count*4),k=a.normalized?255:1;for(let i=0;i<a.count;i++)for(let j=0;j<4;j++)out[i*4+j]=Math.round(a.getComponent(i,j)*k);return out;};
      const g=(scene.getObjectByName('set-'+name) as T.Mesh).geometry,place=g.getAttribute('_place'),pose=g.getAttribute('_pose');
      const parts:Placed[]=Array.from({length:place.count},(_,i)=>({proto:proto('p'+place.getX(i)),pose:[place.getY(i),place.getZ(i),place.getW(i),pose.getX(i),pose.getY(i),pose.getZ(i),pose.getW(i)]}));
      const seen=bytes('seen'),light=bytes('light');
      if(name!=='movers')fill(mesh.geometry,parts,seen,light);
      else{ // One copy for every cabin, ship and lift car, each with the number of its own path.
        const copies:Placed[]=[],a:number[]=[],b:number[]=[];let from=0,base=0;
        for(const [i,part] of parts.entries()){
          const word=Math.ceil(part.proto.index.length/3/32)*4,size=part.proto.count*4,n=[CABINS,SHIPS,LIFTS][i],first=[0,CABINS,CABINS+SHIPS][i];
          for(let c=0;c<n;c++){copies.push({proto:part.proto,pose:[0,0,0,0,1,-1,.5,first+c]});a.push(...seen.subarray(from,from+word));b.push(...light.subarray(base,base+size));}
          from+=word;base+=size;
        }
        fill(mesh.geometry,copies,Uint8Array.from(a),Uint8Array.from(b));
      }
      mesh.visible=true;
    }
    loaded(scene);
  })]).then(()=>{});
  return {object,detail:detail.texture,ready,update(time,_beat,camera){
    travel(time,movers);
    if(!view.aim(camera))return;
    for(const mesh of still){
      if(!mesh.geometry.boundingBox)continue;
      box.copy(mesh.geometry.boundingBox).expandByScalar(.4);mesh.visible=view.sees(box);
    }
  }};
}
