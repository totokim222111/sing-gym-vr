import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {finish,imageAsset,type EnvironmentPart,type Motion} from '../kit';
import {boxView} from '../kit/boxView';
import {islesLightGLSL} from './light';

/** One draw per direction. Everything in a sector leaves the view together. */
const SECTORS=['hubF','hubL','hubR','hubB','rigging','span','crown','west','westNear','east','eastNear','port','portFar','garden','gardenHigh','gate','rear','rearL','rearR'];
const BOAT='boat';
// Neighbouring sectors share material and sight lines. Keep the four directions
// independent for turning, and the moving boat independent of the stonework.
const stereoGroups=[['hubF','rigging'],['hubL'],['hubR'],['hubB'],['span','crown'],
  ['west','westNear'],['east','eastNear'],['port','portFar'],['garden','gardenHigh'],['gate'],['rear','rearL'],['rearR'],[BOAT]];

/** Shared wind: cloth travels in waves, leaves and grass lean, nothing jumps. */
const vertexShader=`
  attribute vec4 pigment,meta,baked;
  varying vec3 vWorld,vNormal,vPigment;varying vec4 vBaked;varying vec2 vUv;varying float own,seed;
  flat varying float kind;flat varying vec3 plane;varying vec3 still;
  uniform float time;
  void main(){
    kind=floor(meta.x+.5);seed=meta.w/255.;own=pigment.a;vPigment=pigment.rgb*pigment.rgb;vBaked=baked;vUv=uv/256.;
    vec3 p=position,n=normal;still=position;
    float sway=meta.y/255.;
    if(sway>0.){
      float gust=.72+.28*sin(time*.41+p.x*.09+p.z*.07);
      if(kind>14.5){
        float a=vUv.y*1.75+vUv.x*1.3-time*1.55+p.x*.6+p.z*.5,w=sway*gust;
        vec3 side=normalize(vec3(n.x,0.,n.z)+1e-4);
        p+=side*w*(.20+.17*sin(a)+.05*sin(a*2.3+1.))*(dot(side,vec3(.42,0.,-.91))<0.?-1.:1.);p.x+=w*.13;
        n=normalize(n+vec3(0.,.30*w*cos(a),0.)+vec3(.16,0.,0.)*w*cos(a));
      }else{
        float a=time*(kind>8.5?1.9:1.15)+p.x*1.1+p.z*.9+seed*2.;
        p+=vec3(.105+.05*sin(a),-.02,-.03+.035*cos(a*.83))*sway*gust*(kind>8.5?1.:.62);
      }
    }
    vec3 a=abs(normal);plane=a.y>max(a.x,a.z)*.95?vec3(0.,1.,0.):a.x>a.z?vec3(1.,0.,0.):vec3(0.,0.,1.);
    vec4 world=modelMatrix*vec4(p,1.);vWorld=world.xyz;vNormal=normalize(mat3(modelMatrix)*n);
    gl_Position=projectionMatrix*viewMatrix*world;
  }`;

const fragmentShader=`
  uniform sampler2D detail;
  varying vec3 vWorld,vNormal,vPigment;varying vec4 vBaked;varying vec2 vUv;varying float own,seed;
  flat varying float kind;flat varying vec3 plane;varying vec3 still;
  ${islesLightGLSL}
  float line(float x,float width,float w){float d=abs(fract(x+.5)-.5);return 1.-smoothstep(width,width+max(.001,w),d);}
  void main(){
    int k=int(kind+.5);vec3 n=normalize(vNormal),v=normalize(cameraPosition-vWorld),p=vPigment;
    vec2 flat2=plane.y>.5?still.xz:plane.x>.5?still.zy:still.xy;
    float range=length(cameraPosition-vWorld),wrap=.10,through=0.,gloss=0.;vec4 baked=vBaked;vec3 glow=vec3(0.);
    if(k==0||k==5||k==13){                     // Stone, plaster, soil
      float d=texture2D(detail,flat2*.31).r-.5,w=texture2D(detail,flat2*.083+.37).r-.5;
      float amount=k==5?.35:1.;
      p*=1.+amount*(d*.42+w*.40);
      if(k==0){float moss=smoothstep(.10,.34,w+.30*(1.-baked.z)+.10*n.y)*smoothstep(-.2,.6,n.y+.25);p=mix(p,vec3(.150,.215,.065)*(1.+d),moss*.62);gloss=.16;}
    }else if(k==1){                            // Cliff: strokes along the beds, broad planes above them
      vec2 q=flat2*vec2(.11,.20);float close=1.-smoothstep(14.,42.,range);
      float d=texture2D(detail,q).g-.5,w=texture2D(detail,flat2.yx*.043+.2).g-.5,f=(texture2D(detail,flat2*vec2(.47,.63)+w).r-.5)*close;
      float bed=still.y*1.15+w*1.3+still.x*.10,crack=line(bed,.018,fwidth(bed)*1.2+.03)*smoothstep(-.12,.16,d)*(1.-smoothstep(.25,.6,fwidth(bed)));
      p*=1.+d*.80+w*.62+f*.55;p*=1.-.42*crack;p=mix(p,p*vec3(.84,.92,1.14),smoothstep(-.1,.35,w));
      p=mix(p,vec3(.120,.190,.060)*(1.+d+f),smoothstep(.16,.40,w+.42*n.y+.35*d)*.75);
      n=normalize(n+vec3(d*.55+f*.3,w*.5+.45*crack,d*.55-f*.3)*(1.-abs(plane))*.9);wrap=.14;
    }else if(k==2){                            // Turf
      float d=texture2D(detail,still.xz*.21).b-.5,w=texture2D(detail,still.xz*.037).b-.5;
      p*=1.+d*.55+w*.55;p+=vec3(.05,.045,0.)*max(0.,d+w);wrap=.32;
    }else if(k==3){                            // Leaves
      // One set of leaf dabs runs over crowns and loose leaves alike and ties them together.
      float d=texture2D(detail,flat2*mix(.30,.10,smoothstep(20.,90.,range))).b-.5;p*=1.+d*1.35;p+=p*vec3(.40,.30,.0)*smoothstep(.10,.30,d);wrap=.30;through=.70;
    }else if(k==4){p*=1.+(texture2D(detail,vUv*vec2(1.2,.25)).g-.5)*.8;wrap=.2;
    }else if(k==6){                            // Glazed tile: round ribs in courses
      vec2 q=vUv*vec2(3.1,2.6),w=fwidth(q);float fade=1.-smoothstep(.22,.60,max(w.x,w.y));
      float rib=cos(q.x*6.28318),course=fract(q.y);
      p*=1.+fade*(.26*rib-.30*smoothstep(.70,1.,course));p*=1.+(texture2D(detail,vUv*.21).r-.5)*.5;
      n=normalize(n+vec3(-sin(q.x*6.28318)*.22*fade,0.,0.));gloss=.55;
    }else if(k==7||k==12){                     // Window and lantern paper
      vec2 q=vUv*vec2(4.2,3.4),w=fwidth(q);float bars=k==7?max(line(q.x,.07,w.x),line(q.y,.06,w.y))*(1.-smoothstep(.3,.8,max(w.x,w.y))):0.;
      float power=own*(night()?1.45:k==7?.10:.30);
      if(night())power*=.94+.06*sin(time*.9+seed*19.+vWorld.x);
      vec3 pane=night()?p:mix(p,vec3(.16,.20,.26),k==7?.62:0.);
      glow=vec3(1.,.63,.27)*power*(1.-.75*bars);p=mix(pane,vec3(.16,.09,.05),bars);if(k==12)baked.w=0.;
    }else if(k==8){float d=texture2D(detail,vUv*vec2(.9,.22)).g-.5;p*=1.+d*.7;gloss=.12;
    }else if(k==9){gloss=.9;p*=1.05;
    }else if(k==10||k==11){wrap=.55;through=.7;p*=.80+.40*seed;
    }else if(k==15){                           // Woven cloth: a pale scrolling wave between two bands
      wrap=.35;through=.55;
      if(vUv.x<2.){
        vec2 q=vec2(vUv.x-.51,vUv.y),w=fwidth(q)+.004;
        float border=smoothstep(.40-w.x,.40+w.x,abs(q.x))*(1.-smoothstep(.455-w.x,.455+w.x,abs(q.x)));
        float y=mod(q.y,1.5)-.75,sun2=1.-smoothstep(.215-w.x,.215+w.x,length(vec2(q.x,y)));sun2*=smoothstep(.150-w.x,.150+w.x,length(vec2(q.x-.055,y-.035)));
        float wave=1.-smoothstep(.022,.022+w.y,abs(y-.56-.045*sin(q.x*17.)));wave*=1.-smoothstep(.34,.36,abs(q.x));
        p=mix(p,vec3(.80,.70,.47),max(border,max(sun2,wave))*step(.25,q.y)*(1.-smoothstep(.05,.2,w.x)));
      }else if(vUv.x>11.){float seam=line(vUv.y/1.55,.010,fwidth(vUv.y)+.004);p*=1.-.30*seam;p*=1.+(texture2D(detail,vUv*.16).r-.5)*.30;}
    }
    vec3 c=islesLight(p,n,v,baked,wrap,through,gloss)+glow;
    gl_FragColor=vec4(islesAir(c,vWorld),1.);${finish}}`;

const pavingShader=`
  uniform sampler2D detail,ground;
  varying vec3 vWorld,vNormal,vPigment;varying vec4 vBaked;varying vec2 vUv;varying float own,seed;
  flat varying float kind;flat varying vec3 plane;varying vec3 still;
  ${islesLightGLSL}
  void main(){
    vec3 v=normalize(cameraPosition-vWorld);vec2 at=vWorld.xz,turn=mat2(.80,.60,-.60,.80)*at+seed*7.;
    vec3 g=texture2D(ground,vec2((at.x+9.)/18.,(at.y+80.)/96.)).rgb;
    float a=texture2D(detail,turn*.62).r-.5,b=texture2D(detail,turn*.17).r-.5,w=texture2D(detail,at*.031+.3,2.5).r-.5;
    float range=length(cameraPosition-vWorld),close=1.-smoothstep(5.,22.,range);
    // Fade grout and fine relief once a pixel covers more than a joint.
    float footprint=length(fwidth(at));
    float joint=mix(vBaked.x,.065,smoothstep(.025,.14,footprint));
    a*=1.-smoothstep(.018,.10,footprint);
    b*=1.-smoothstep(.06,.25,footprint);
    // Surface relief from the picture itself, only where the eye can resolve it.
    vec3 n=normalize(vNormal+vec3(a*.22,0.,b*.22)*close);
    vec3 p=mix(vec3(.430,.352,.232),vec3(.560,.475,.330),own)*(.90+.20*seed);
    p=mix(p,vec3(.385,.365,.320),smoothstep(.66,.92,seed)*.6);
    bool runner=kind>.5&&kind<1.5,band=kind>1.5;
    if(runner)p=mix(vec3(.225,.212,.196),vec3(.300,.268,.225),own)*(.86+.28*seed);
    if(band)p=mix(vec3(.205,.205,.215),vec3(.250,.235,.225),own);
    p*=1.+a*.30+b*.42+w*.22;
    float worn=1.-smoothstep(.8,3.0,abs(at.x));p*=1.+.10*worn;
    float moss=smoothstep(-.02,.42,w*1.1+b*.35+a*.20+.22*smoothstep(1.7,3.5,abs(at.x))-.08);
    p=mix(p,vec3(.150,.200,.070)*(1.+a),moss*.50*(1.-.6*worn));
    if(band){ // A running wave cut into the border stones, pale with dust.
      vec2 q=vec2(vUv.x,at.y),e=fwidth(q)+.004;float wave=abs(q.x-.055*sin(q.y*8.4))-.016,rule=abs(abs(q.x)-.115)-.007;
      float cut=(1.-smoothstep(0.,e.x,min(wave,rule)))*(1.-smoothstep(.10,.30,e.y));p=mix(p,vec3(.430,.375,.265),cut*.72*(1.-joint));
    }
    // No stones lie under the platform. Reflections and the lobby picture leave the platform out, so the bed passes for stone there.
    joint*=mix(.12,1.,smoothstep(4.75,4.95,length(at-vec2(0.,1.5))));
    p=mix(p,mix(vec3(.085,.080,.062),vec3(.115,.175,.050),smoothstep(-.12,.10,w+b)),joint);
    vec4 baked=vec4(g.r,g.g,mix(1.,.42,joint)*(.62+.38*max(g.r,g.g)),g.b);
    vec3 c=islesLight(p,n,v,baked,.05,0.,.22*(1.-joint));
    float glance=pow(1.-max(0.,dot(n,v)),4.)*(1.-joint);
    c+=(night()?vec3(.045,.070,.125):vec3(.11,.16,.23))*glance*(.35+.5*worn);
    gl_FragColor=vec4(islesAir(c,vWorld),1.);${finish}}`;

type Proto={position:Float32Array;normal:Int8Array;color:Uint8Array;meta:Uint8Array;uv:Int16Array;index:ArrayLike<number>;count:number};
function read(mesh:T.Mesh):Proto{
  const g=mesh.geometry,p=g.getAttribute('position'),count=p.count,position=new Float32Array(count*3);
  for(let i=0;i<count;i++){position[i*3]=p.getX(i)*mesh.scale.x+mesh.position.x;position[i*3+1]=p.getY(i)*mesh.scale.y+mesh.position.y;position[i*3+2]=p.getZ(i)*mesh.scale.z+mesh.position.z;}
  const bytes=(name:string,size:number,scale:number)=>{const a=g.getAttribute(name),out=new Float32Array(count*size);for(let i=0;i<count;i++)for(let k=0;k<size;k++)out[i*size+k]=Math.round(a.getComponent(i,k)*scale);return out;};
  return {position,normal:Int8Array.from(bytes('normal',3,127)),color:Uint8Array.from(bytes('color',4,255)),meta:Uint8Array.from(bytes('_meta',4,1)),
    uv:Int16Array.from(bytes('uv',2,1)),index:g.index!.array,count};
}
type Placed={proto:Proto;pose:number[];end?:number};
/** Writes copies of prototypes into one buffer. `seen` holds a bit per triangle and `light` a value per vertex that is left. */
function fill(target:T.BufferGeometry,parts:Placed[],seen?:Uint8Array,light?:Uint8Array){
  const plans:{map:Int32Array;tris:number[]}[]=[];let count=0,size=0,word=0;
  for(const {proto} of parts){
    const n=proto.index.length/3,map=new Int32Array(proto.count).fill(-1),tris:number[]=[];
    for(let t=0;t<n;t++)if(!seen||seen[word+(t>>3)]>>(t&7)&1){tris.push(t);for(let i=0;i<3;i++)map[proto.index[t*3+i]]=0;}
    word+=Math.ceil(n/32)*4;size+=tris.length*3;
    for(let i=0;i<proto.count;i++)if(!map[i])map[i]=count++;
    plans.push({map,tris});
  }
  const position=new Float32Array(count*3),normal=new Int8Array(count*4),color=new Uint8Array(count*4),meta=new Uint8Array(count*4),baked=new Uint8Array(count*4),uv=new Int16Array(count*2),index=count<65536?new Uint16Array(size):new Uint32Array(size);
  let out=0;
  for(const [part,{proto,pose:[x,y,z,yaw,scale,stretch,tint]}] of parts.entries()){
    const {map,tris}=plans[part],c=Math.cos(yaw),s=Math.sin(yaw),{position:P,normal:N}=proto,cool=(tint-.5)*.22;
    for(let i=0;i<proto.count;i++){
      const o=map[i];if(o<0)continue;
      const a=P[i*3]*scale,b=P[i*3+1]*scale*stretch,d=P[i*3+2]*scale;
      position[o*3]=a*c+d*s+x;position[o*3+1]=b+y;position[o*3+2]=-a*s+d*c+z;
      const nx=N[i*3],ny=N[i*3+1]/stretch,nz=N[i*3+2],l=127/(Math.hypot(nx,ny,nz)||1);
      normal[o*4]=(nx*c+nz*s)*l;normal[o*4+1]=ny*l;normal[o*4+2]=(-nx*s+nz*c)*l;
      const kind=proto.meta[i*4],vary=kind===3||kind===10?cool:cool*.25;
      color[o*4]=Math.min(255,proto.color[i*4]*(1+vary));color[o*4+1]=proto.color[i*4+1];color[o*4+2]=Math.min(255,proto.color[i*4+2]*(1-vary));color[o*4+3]=proto.color[i*4+3];
      for(let k=0;k<4;k++){meta[o*4+k]=proto.meta[i*4+k];baked[o*4+k]=light?light[o*4+k]:k===0?proto.meta[i*4+1]:255;}
      uv[o*2]=proto.uv[i*2];uv[o*2+1]=proto.uv[i*2+1];
    }
    for(const t of tris)for(let i=0;i<3;i++)index[out++]=map[proto.index[t*3+i]];
    parts[part].end=out;
  }
  target.setAttribute('position',new T.BufferAttribute(position,3)).setAttribute('normal',new T.BufferAttribute(normal,4,true)).setAttribute('pigment',new T.BufferAttribute(color,4,true))
    .setAttribute('meta',new T.BufferAttribute(meta,4)).setAttribute('baked',new T.BufferAttribute(baked,4,true)).setAttribute('uv',new T.BufferAttribute(uv,2));
  target.setIndex(new T.BufferAttribute(index,1));target.computeBoundingSphere();target.computeBoundingBox();
}

/** Expands the packed prototypes into one mesh per direction. `loaded` hands the lamps and the water on. */
export function islands(clock:Motion,loaded:(scene:T.Group)=>void,stereo=false):EnvironmentPart{
  const detail=imageAsset('environments/isles/detail.webp'),ground=imageAsset('environments/isles/bridge-light.webp');
  detail.texture.colorSpace=ground.texture.colorSpace=T.NoColorSpace;detail.texture.wrapS=detail.texture.wrapT=T.RepeatWrapping;detail.texture.anisotropy=ground.texture.anisotropy=4;
  const object=new T.Group();object.name='sky-islands';
  const material=new T.ShaderMaterial({defines:{AUTHORED_NIGHT:1},vertexShader,fragmentShader,uniforms:{detail:{value:detail.texture},time:clock.time}});
  const stone=new T.ShaderMaterial({defines:{AUTHORED_NIGHT:1},vertexShader,fragmentShader:pavingShader,uniforms:{detail:{value:detail.texture},ground:{value:ground.texture},time:clock.time}});
  const groups=stereo?stereoGroups:[...SECTORS,BOAT].map(name=>[name]);
  const meshes=new Map(groups.map(([name])=>{const m=new T.Mesh(new T.BufferGeometry(),material);m.name=name;m.visible=false;object.add(m);return [name,m] as const;}));
  const paving=new T.Mesh(new T.BufferGeometry(),stone);paving.name='bridge-paving';paving.visible=false;object.add(paving);
  // A venue built before the headset session can still receive stereo
  // cameras. Keep identical visibility rules for both packing layouts.
  const box=new T.Box3(),view=boxView(true);
  const ranges=new Map<T.Mesh,{box:T.Box3;start:number;end:number}[]>();
  const cull=(camera:T.Camera)=>{
    if(!view.aim(camera))return;
    for(const mesh of object.children as T.Mesh[]){
      if(!mesh.geometry.boundingBox)continue;
      const slices=ranges.get(mesh);
      if(!slices){
        box.copy(mesh.geometry.boundingBox).expandByScalar(.6).applyMatrix4(mesh.matrixWorld);mesh.visible=view.sees(box);
        continue;
      }
      // Only submit the contiguous part of the batch seen by either eye.
      // No buffer edits or allocations during a head turn.
      let start=Infinity,end=0;
      for(const slice of slices){
        if(!view.sees(box.copy(slice.box).applyMatrix4(mesh.matrixWorld)))continue;
        start=Math.min(start,slice.start);end=slice.end;
      }
      mesh.visible=end>start;
      if(mesh.visible)mesh.geometry.setDrawRange(start,end-start);
    }
  };
  const boat=meshes.get(BOAT)!,berth=new T.Vector3();let heading=0;
  const ready=Promise.all([detail.ready,ground.ready,new GLTFLoader().loadAsync(new URL('models/env/isles/scenery.glb',document.baseURI).href).then(({scene})=>{
    const cache=new Map<string,Proto>(),proto=(name:string)=>{let p=cache.get(name);if(!p){p=read(scene.getObjectByName(name) as T.Mesh);cache.set(name,p);}return p;};
    function sector(name:string){
      const bytes=(kind:string)=>{const a=(scene.getObjectByName(kind+'-'+name) as T.Mesh).geometry.getAttribute(kind==='seen'?'_seen':'_light'),out=new Uint8Array(a.count*4),k=a.normalized?255:1;for(let i=0;i<a.count;i++)for(let j=0;j<4;j++)out[i*4+j]=Math.round(a.getComponent(i,j)*k);return out;};
      const g=(scene.getObjectByName('set-'+name) as T.Mesh).geometry,place=g.getAttribute('_place'),pose=g.getAttribute('_pose');
      const parts=Array.from({length:place.count},(_,i)=>({proto:proto('p'+place.getX(i)),pose:[place.getY(i),place.getZ(i),place.getW(i),pose.getX(i),pose.getY(i),pose.getZ(i),pose.getW(i)]}));
      if(name===BOAT){const [x,y,z,yaw]=parts[0].pose;berth.set(x,y,z);heading=yaw;parts[0].pose=[0,0,0,0,1,1,.5];}
      return {parts:parts as Placed[],seen:bytes('seen'),light:bytes('light')};
    }
    const join=(chunks:Uint8Array[])=>{
      if(chunks.length===1)return chunks[0];
      const merged=new Uint8Array(chunks.reduce((n,c)=>n+c.length,0));
      let i=0;for(const chunk of chunks){merged.set(chunk,i);i+=chunk.length;}
      return merged;
    };
    for(const names of groups){
      const mesh=meshes.get(names[0])!,pieces=names.map(sector);
      fill(mesh.geometry,pieces.flatMap(p=>p.parts),join(pieces.map(p=>p.seen)),join(pieces.map(p=>p.light)));
      if(pieces.length>1){
        const index=mesh.geometry.index!,position=mesh.geometry.attributes.position,point=new T.Vector3();
        let cursor=0;
        ranges.set(mesh,pieces.map(piece=>{
          const start=cursor,end=piece.parts.at(-1)!.end!,box=new T.Box3();
          for(;cursor<end;cursor++)box.expandByPoint(point.fromBufferAttribute(position,index.getX(cursor)));
          return {box:box.expandByScalar(.6),start,end};
        }));
      }
      // The expanded two-eye box test already handles wind. Do not cull it
      // a second time against a smaller, static rest-pose sphere.
      mesh.frustumCulled=!stereo;mesh.visible=true;
    }
    fill(paving.geometry,[{proto:proto('paving'),pose:[0,0,0,0,1,1,.5]}]);paving.frustumCulled=!stereo;paving.visible=true;
    loaded(scene);
  })]).then(()=>{});
  return {object,ready,update(time,_beat,camera){
    // The moored boat breathes with the air: two slow periods, never a jolt.
    boat.position.set(berth.x+.10*Math.sin(time*.23),berth.y+.16*Math.sin(time*.39)+.05*Math.sin(time*.61),berth.z);
    boat.rotation.set(.012*Math.sin(time*.31+1),heading+.014*Math.sin(time*.19),.030*Math.sin(time*.39+.8));boat.updateMatrixWorld();cull(camera);
  }};
}
