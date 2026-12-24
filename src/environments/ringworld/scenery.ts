import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {finish,imageAsset,type EnvironmentPart,type Motion} from '../kit';
import {plates,snow} from './field';
import {built,halo,ice} from './finish';
import {dish,lightGLSL,sectors} from './light';

/** Loads the traced set once. Each kind is cut into sectors around the player, so most of it is culled. */
export function scenery(clock:Motion):EnvironmentPart{
  const load=(name:string,tiled:boolean)=>{
    const asset=imageAsset('environments/ringworld/'+name+'.webp'),t=asset.texture;t.colorSpace=T.NoColorSpace;
    t.wrapS=T.RepeatWrapping;t.wrapT=tiled?T.RepeatWrapping:T.ClampToEdgeWrapping;t.anisotropy=tiled?4:2;return asset;
  };
  const surface=load('surface',true),relief=load('relief',false),glow=load('glow',false);
  const shared={surface:{value:surface.texture}},maps={...shared,relief:{value:relief.texture},glow:{value:glow.texture}};
  const materials={ground:snow(maps),walk:plates(maps),ice:ice(shared),built:built({...shared,time:clock.time,beat:clock.beat}),halos:halo()};
  const object=new T.Group(),yoke=new T.Group(),meshes=new Map<string,T.Mesh>();object.name='ice-station';
  const add=(name:string,kind:keyof typeof materials,parent:T.Object3D=object)=>{
    const mesh=new T.Mesh(new T.BufferGeometry(),materials[kind]);mesh.name=name;mesh.visible=false;meshes.set(name,mesh);parent.add(mesh);return mesh;
  };
  // Near things first: they hide most of the snow and ice behind them.
  for(const kind of ['built','ice','ground'] as const){
    if(kind==='ice')add('walk','walk');
    for(let i=0;i<sectors;i++)add(kind+'-'+i,kind).renderOrder=kind==='built'?-3:kind==='ice'?-1:0;
  }
  meshes.get('walk')!.renderOrder=-2;
  yoke.position.set(dish.pivot[0],dish.pivot[1],dish.pivot[2]);object.add(yoke);add('reflector','built',yoke);
  const halos=add('halos','halos');halos.renderOrder=6;
  const ready=new GLTFLoader().loadAsync(new URL('models/env/ringworld/scenery.glb',document.baseURI).href).then(asset=>{
    const unused=new Set<T.Material>();
    try{
      for(const [name,mesh] of meshes){
        const source=asset.scene.getObjectByName(name);
        if(!(source instanceof T.Mesh))throw Error('ringworld: missing '+name);
        mesh.geometry.copy(source.geometry);mesh.geometry.computeBoundingBox();mesh.geometry.computeBoundingSphere();
        mesh.position.copy(source.position);mesh.scale.copy(source.scale);mesh.visible=true;
      }
    }finally{
      asset.scene.traverse(node=>{if(node instanceof T.Mesh){node.geometry.dispose();for(const m of Array.isArray(node.material)?node.material:[node.material])unused.add(m);}});
      for(const m of unused)m.dispose();
    }
  });
  return {object,additiveMeshes:[halos],
    // The big dish sweeps back and forth once in a minute and a half.
    update(time){yoke.rotation.y=dish.axis*2+.55*Math.sin(time*.07);},
    ready:Promise.all([surface.ready,relief.ready,glow.ready,ready]).then(()=>{})};
}

/** Three geysers far beyond the ice, lit from behind. Their steam climbs for half a minute. */
export function geysers(clock:Motion):EnvironmentPart{
  const material=new T.ShaderMaterial({uniforms:{time:clock.time},defines:{AUTHORED_NIGHT:1},transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
    vertexShader:`varying vec2 q;varying vec3 vWorld;varying float seed;attribute float offset;
      void main(){q=uv;seed=offset;vec4 w=modelMatrix*vec4(position,1.);vWorld=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
    fragmentShader:`varying vec2 q;varying vec3 vWorld;varying float seed;uniform float time;${lightGLSL}
      float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash12(i),hash12(i+vec2(1,0)),f.x),mix(hash12(i+vec2(0,1)),hash12(i+1.),f.x),f.y);}
      float puff(vec2 p){return noise(p)*.52+noise(p*2.1+7.)*.30+noise(p*4.3+3.)*.18;}
      void main(){
        float h=q.y,rise=time*.055;
        float bend=.20*h*h+.030*sin(h*5.+seed*9.-time*.05)*h,wide=.022+.20*pow(h,.72);
        float x=(q.x-.34-bend)/wide;
        float body=puff(vec2(x*1.25+seed*30.,h*7.5-rise*3.4)),fine=puff(vec2(x*2.9-seed*11.,h*19.-rise*7.2));
        float mass=exp(-x*x*1.25)*(1.-smoothstep(.34,.98,h));
        float a=smoothstep(.20,.78,mass*(.50+.95*body)+.20*(fine-.5)*smoothstep(0.,.12,mass))*(.96-.40*h);
        a*=smoothstep(0.,.03,h);
        // Sun from the left: that flank glows, the other keeps the colour of the air.
        float side=clamp(.5-x*.42+(body-.5)*1.1,0.,1.);vec3 ray=normalize(vWorld-cameraPosition);
        vec3 veil=skyTone(normalize(vec3(ray.x,.06,ray.z)));
        vec3 c=dark()?mix(vec3(.016,.020,.040),vec3(.082,.080,.128),side):mix(veil*vec3(.80,.86,.93),vec3(1.05,.93,.76),side*side*(.55+.45*max(0.,dot(ray,SUN))));
        gl_FragColor=vec4(shoulder(mix(c,veil,.22)),a*(dark()?.62:.86));${finish}}`});
  const position:number[]=[],uv:number[]=[],offset:number[]=[];
  for(const [azimuth,range,height] of [[-16.5,235,92],[37,250,86],[159,205,76]]){
    const a=azimuth*Math.PI/180,x=Math.sin(a)*range,z=-Math.cos(a)*range,w=height*.48;
    for(const [u,v] of [[0,0],[1,0],[1,1],[0,0],[1,1],[0,1]]){
      position.push(x+Math.cos(a)*(u*2-1)*w,v*height-1,z+Math.sin(a)*(u*2-1)*w);uv.push(u,v);offset.push(azimuth*.037);
    }
  }
  const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.Float32BufferAttribute(position,3));
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geometry.setAttribute('offset',new T.Float32BufferAttribute(offset,1));
  const object=new T.Mesh(geometry,material);
  object.name='far-geysers';object.renderOrder=-90;return {object};
}
