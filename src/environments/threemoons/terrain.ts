import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {finish,imageAsset,type EnvironmentPart,type Motion} from '../kit';
import {duskGLSL,moons,plan,vec} from './light';

const SCALE=.004;
const vertex=`attribute vec4 _light,color;varying vec3 vWorld,vNormal,base;varying vec4 light;flat varying float kind,seed;
  void main(){
    float code=floor(color.a*255.+.5);seed=floor(code/8.);kind=code-8.*seed;seed/=32.;
    vec4 w=modelMatrix*vec4(position,1.);vWorld=w.xyz;vNormal=mat3(modelMatrix)*normal;base=color.rgb*color.rgb;light=_light;
    gl_Position=projectionMatrix*viewMatrix*w;
  }`;
const head=`varying vec3 vWorld,vNormal,base;varying vec4 light;flat varying float kind,seed;uniform sampler2D detail;${duskGLSL}`;

/** Rock, camp and lander: light rides on the vertices, grain and relief come from one tiling picture. */
function stoneMaterial(detail:T.Texture){
  return new T.ShaderMaterial({uniforms:{detail:{value:detail}},vertexShader:vertex,
    fragmentShader:`${head}
      void main(){
        vec3 n=normalize(vNormal),v=normalize(cameraPosition-vWorld),a=abs(n),glow=vec3(0.);
        bool side=a.x>a.z;
        vec2 q=a.y>.62?vWorld.xz:side?vWorld.zy:vWorld.xy;
        float range=length(cameraPosition-vWorld);
        vec3 pigment=base;
        if(kind<.5||kind>6.5){
          vec3 d=texture2D(detail,q*.55+seed*3.1).rgb,e=texture2D(detail,q*.093+seed*1.7).rgb;
          vec2 bump=(d.gb-.5)*1.5+(e.gb-.5)*.9;
          vec3 rough=a.y>.62?vec3(bump.x,0.,bump.y):side?vec3(0.,bump.y,bump.x):vec3(bump.x,bump.y,0.);
          pigment*=(.36+1.28*d.r)*(.56+.88*e.r);
          if(kind>6.5)pigment=base*(.8+.4*d.r);
          else if(a.y<.62){ // Pipes cooled in drums: open joints at their own spacing.
            float step1=1.05+seed*1.6,y=vWorld.y/step1+seed*5.3+(e.r-.5)*.05,w=fwidth(y);
            float joint=1.-smoothstep(.004,.012+w,abs(fract(y)-.5));
            pigment*=1.-.55*joint*(1.-smoothstep(.05,.22,w));
            float drum1=fract(sin(floor(y+.5)*12.7+seed*91.)*437.5);pigment*=.86+.28*drum1;
          }
          // Wind leaves dust on every ledge.
          float ledge=smoothstep(.50,.86,n.y+.30*(e.r-.5));
          pigment=mix(pigment,vec3(.235,.122,.068)*(.62+.7*d.r),ledge*.62*step(kind,6.));
          n=normalize(n+rough*mix(1.,.55,ledge));
        }else if(kind<3.5){
          float g=texture2D(detail,q*.31).r;pigment*=.66+.68*g;
          float grime=smoothstep(1.3,-.6,vWorld.y+1.6*(g-.5))*step(-1.,vWorld.y);pigment=mix(pigment,vec3(.150,.082,.050),grime*.34);
          vec3 h=normalize(v+SUN);float gloss=kind<1.5?.24:kind<2.5?.55:.07,facing=max(0.,dot(n,SUN));
          glow+=vec3(1.,.42,.15)*light.x*pow(max(0.,dot(n,h)),kind<1.5?26.:44.)*gloss*1.5*step(.001,facing);
          vec3 r=reflect(-v,n);glow+=mix(hazeAt(vec3(r.x,max(.0,r.y),r.z)),pigment,.3)*gloss*(.10+.9*pow(1.-max(0.,dot(n,v)),3.))*light.w*.8;
        }else if(kind<4.5){
          glow=base*light.z*(.80+.28*pow(max(0.,dot(n,v)),2.));pigment=vec3(.02);
        }else if(kind<5.5){ // Rooms behind glass: brighter low down, a few dark fittings, the sky on the pane.
          float u=side?vWorld.z:vWorld.x;
          float room=.55+.45*texture2D(detail,vec2(u*.7,vWorld.y*.5)).r;
          room*=.62+.38*smoothstep(-.1,.1,sin(u*5.3+vWorld.y*.6)+.5);
          glow=base*light.z*room*1.25;vec3 r=reflect(-v,n);glow+=hazeAt(vec3(r.x,max(0.,r.y),r.z))*(.06+.6*pow(1.-max(0.,dot(n,v)),4.));pigment=vec3(.012);
        }else{glow=base*light.z*.8;}
        vec4 l=light;if(kind>3.5&&kind<6.5)l.z=0.;
        vec3 c=daylight(pigment,n,l,1.,1.,1.);
        // Edges turned to the afterglow keep a copper line, also in shade.
        c+=vec3(.30,.105,.040)*pow(1.-max(0.,dot(n,v)),4.)*max(0.,.25+.75*dot(n,AFTERGLOW))*light.w*(.35+.65*light.x)*step(kind,3.5);
        gl_FragColor=vec4(air(c,vWorld)+glow*mix(1.,.8,smoothstep(20.,110.,range)),1.);${finish}
      }`});
}

/** Dust, column tops and still water. Long shadows of the sun and both moons are read from one map. */
function groundMaterial(detail:T.Texture,map:T.Texture){
  const {x0,z0,width,depth}=plan.map,big=moons[0],r=Math.sin(plan.moons[0].size*Math.PI/360);
  return new T.ShaderMaterial({uniforms:{detail:{value:detail},shade:{value:map}},vertexShader:vertex,
    fragmentShader:`${head}uniform sampler2D shade;
      const vec3 MOON=${vec(big)};
      void main(){
        vec3 n=normalize(vNormal),v=normalize(cameraPosition-vWorld);vec2 p=vWorld.xz;
        float range=length(cameraPosition-vWorld);
        vec2 uv=(p-vec2(${x0.toFixed(1)},${z0.toFixed(1)}))/vec2(${width.toFixed(1)},${depth.toFixed(1)}),e2=min(uv,1.-uv);
        vec4 l=texture2D(shade,vec2(uv.x,1.-uv.y));
        l=mix(vec4(.8,.5,0.,1.),l,smoothstep(0.,.03,min(e2.x,e2.y)));
        vec3 c;
        if(kind>1.5){
          // Still pool: the sky, the great moon and the walls, whose outline was traced into the map.
          vec3 d=texture2D(detail,p*.17).rgb;
          vec3 m=normalize(vec3((d.g-.5)*.030,1.,(d.b-.5)*.030)),r=reflect(-v,m);r.y=max(r.y,.02);
          vec3 sky=mix(hazeAt(r)*1.12,upperSky(r)*1.4,smoothstep(.34,.70,r.y));
          float t=dot(r,MOON);
          if(t>.96){vec3 q=(r-MOON*t)/${r.toFixed(5)};float inside=1.-smoothstep(.90,1.04,length(q));
            float lit=smoothstep(-.35,.75,dot(q,normalize(SUN-MOON*dot(SUN,MOON))));
            sky=mix(sky,sky*.55+vec3(.62,.50,.36)*lit,inside);}
          vec3 wall=mix(mix(vec3(.004,.006,.010),vec3(.310,.118,.052),l.g),hazeAt(r),l.b);
          vec3 seen=mix(sky,wall,smoothstep(.25,.75,l.r));
          float f=.24+.76*pow(1.-max(0.,dot(m,v)),1.7);
          c=mix(vec3(.018,.020,.024),seen,f);
        }else{
          // Broken sides take their grain along the face, not smeared down from above.
          vec2 q=n.y>.55?p:abs(n.x)>abs(n.z)?vWorld.zy:vWorld.xy;
          vec3 d=texture2D(detail,q*.47).rgb,e=texture2D(detail,mat2(.8,-.6,.6,.8)*p*.083).rgb;
          float wet=1.-smoothstep(${(plan.water+.015).toFixed(3)},${(plan.water+.15).toFixed(3)},vWorld.y+.05*(e.r-.5));
          vec3 pigment;vec2 bump;
          if(kind<.5){
            pigment=base*(.44+1.12*d.r)*(.60+.80*e.r);bump=(d.gb-.5)*1.15+(e.gb-.5)*.5;
            float sand=smoothstep(.50,.72,e.r+.30*(d.r-.5));
            pigment=mix(pigment,vec3(.215,.112,.064)*(.7+.5*d.r),sand*.55*smoothstep(.7,.95,n.y));
            l.w*=light.w;l.x*=mix(.35,1.,light.w);
          }else{
            // Dust: soft ripples across the wind where it lies deep, grit where it is thin.
            float deep=smoothstep(.40,.62,e.r);vec2 wind=vec2(.86,.51);
            float phase=dot(p,wind)*25.+(e.g+e.b)*9.+d.r*1.5,w=fwidth(phase);
            float ripple=cos(phase)*(1.-smoothstep(.5,2.2,w))*deep;
            pigment=base*(.62+.62*e.r)*(.72+.56*d.r);pigment*=1.+.07*ripple;
            bump=(d.gb-.5)*mix(1.3,.45,deep)+(e.gb-.5)*.7-wind*ripple*.17;
          }
          pigment*=1.-.52*wet;
          n=normalize(n+vec3(bump.x,0.,bump.y)*(1.-.6*wet));
          c=daylight(pigment,n,vec4(l.x,l.y*1.05,l.z,l.w),1.9,.72,.25);
          vec3 r=reflect(-v,n);float graze=pow(1.-max(0.,dot(n,v)),4.);
          c+=hazeAt(vec3(r.x,abs(r.y),r.z))*graze*(kind<.5?.10:.035)*l.w+hazeAt(vec3(r.x,abs(r.y),r.z))*wet*(.05+.35*graze);
          // Copper sheen where the low sun skims worn stone.
          if(kind<.5)c+=vec3(1.,.40,.13)*l.x*pow(max(0.,dot(n,normalize(v+SUN))),24.)*.16;
        }
        gl_FragColor=vec4(air(c,vWorld),1.);${finish}
      }`});
}

/** The static world arrives as twelve rock sectors and six ground sectors, near triangles first. */
export function plateau(clock:Motion):EnvironmentPart{
  const detail=imageAsset('environments/threemoons/basalt.webp'),map=imageAsset('environments/threemoons/ground-light.webp');
  detail.texture.colorSpace=map.texture.colorSpace=T.NoColorSpace;
  detail.texture.wrapS=detail.texture.wrapT=T.RepeatWrapping;detail.texture.anisotropy=4;map.texture.anisotropy=4;
  const stone=stoneMaterial(detail.texture),floor=groundMaterial(detail.texture,map.texture);
  const object=new T.Group(),sectors:{mesh:T.Mesh;boxes:T.Box3[]}[]=[];
  const add=(name:string,material:T.Material,order:number)=>{
    const mesh=new T.Mesh(new T.BufferGeometry(),material);mesh.name=name;mesh.visible=false;mesh.frustumCulled=false;mesh.renderOrder=order;object.add(mesh);return mesh;};
  const two=(i:number)=>String(i).padStart(2,'0');
  for(let i=0;i<12;i++)sectors.push({mesh:add('world-'+two(i),stone,1),boxes:[]});
  for(let i=0;i<6;i++)sectors.push({mesh:add('ground-'+two(i),floor,2),boxes:[]});
  const dish=add('dish',stone,0);dish.position.set(plan.dish[0],plan.dish[1],plan.dish[2]);
  const ready=new GLTFLoader().loadAsync(new URL('models/env/threemoons/scenery.glb',document.baseURI).href).then(asset=>{
    const spare=new Set<T.Material>();
    const fill=(mesh:T.Mesh)=>{
      const source=asset.scene.getObjectByName(mesh.name);if(!(source instanceof T.Mesh))throw Error('threemoons: missing '+mesh.name);
      // Hand the buffers over instead of copying them. This part then owns and frees them.
      for(const [key,value] of Object.entries(source.geometry.attributes))mesh.geometry.setAttribute(key,value as T.BufferAttribute);
      mesh.geometry.setIndex(source.geometry.index);mesh.scale.copy(source.scale);mesh.updateMatrixWorld();mesh.visible=true;
    };
    fill(dish);
    for(const {mesh,boxes} of sectors){
      fill(mesh);const {position}=mesh.geometry.attributes,index=mesh.geometry.index!,point=new T.Vector3(),parts=6;
      for(let k=0;k<parts;k++){
        const box=new T.Box3();
        for(let i=Math.floor(index.count/3*k/parts)*3;i<Math.floor(index.count/3*(k+1)/parts)*3;i++)box.expandByPoint(point.fromBufferAttribute(position,index.getX(i)).multiplyScalar(SCALE));
        if(box.isEmpty())continue;
        boxes.push(box.expandByScalar(.3+.06*Math.hypot(box.getCenter(point).x,point.z)));
      }
    }
    asset.scene.traverse(o=>{if(o instanceof T.Mesh)for(const m of [o.material].flat())spare.add(m);});for(const m of spare)m.dispose();
  });
  const frusta=[new T.Frustum(),new T.Frustum()],projection=new T.Matrix4();
  return {object,ready:Promise.all([detail.ready,map.ready,ready]).then(()=>{}),update(_time,_beat,camera){
    dish.rotation.y=.9+Math.sin(clock.time.value*.055)*1.15;
    const stereo=(camera as T.ArrayCamera).isArrayCamera?(camera as T.ArrayCamera).cameras:undefined;
    const count=!camera.projectionMatrix?0:stereo?.length===2?2:1;
    if(count===1)camera.updateWorldMatrix(true,false);
    for(let i=0;i<count;i++){const view=count===2?stereo![i]:camera;frusta[i].setFromProjectionMatrix(projection.multiplyMatrices(view.projectionMatrix,view.matrixWorldInverse));}
    for(let s=0;s<sectors.length;s++){
      const {mesh,boxes}=sectors[s];if(!boxes.length)continue;
      let seen=count===0;
      for(let i=0;i<count&&!seen;i++)for(let b=0;b<boxes.length;b++)if(frusta[i].intersectsBox(boxes[b])){seen=true;break;}
      mesh.visible=seen;
    }
  }};
}
