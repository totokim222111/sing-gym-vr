import {backgroundGLSL,backgroundPath} from '../environments/kit/background';
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { horizonColor,ink,stageRing } from './tuning';

const ambientPictures = new Set(Object.keys(import.meta.glob('/public/environments/*/ambient.webp',{query:'?url'})));
export function ambientBackdropAsset(id:string) {
  const path='environments/'+id+'/ambient.webp';
  return ambientPictures.has('/public/'+path)?backgroundPath(path):undefined;
}

/** Ordered primitives share a draw in each eye. In play only the rim indices are submitted. */
export class Backdrop {
  private neutral=new T.DataTexture(new Uint8Array([0,0,0,255]),1,1);
  readonly uniforms={
    head:{value:new T.Vector3()},origin:{value:new T.Vector3()},rimOrigin:{value:new T.Vector3()},
    dark:{value:new T.Color(ink.dark)},sky:{value:new T.Color(horizonColor('lake'))},rim:{value:new T.Color(ink.mint)},
    opacity:{value:0},line:{value:0},fill:{value:-1},strength:{value:1},sweep:{value:0},day:{value:0},
    lobby:{value:0},ambientFrom:{value:this.neutral as T.Texture},ambientTo:{value:this.neutral as T.Texture},
    crossfade:{value:1},ribs:{value:Number(new URLSearchParams(globalThis.location?.search).get('ribs')==='1')},
  };
  readonly mesh:T.Mesh<T.BufferGeometry,T.ShaderMaterial>;
  private particles:T.Points<T.BufferGeometry,T.ShaderMaterial>;
  private targetId?:string;
  private pending?:AbortController;
  private uploaded=new WeakSet<T.Texture>();
  private blendAt=-Infinity;
  private starts=[0];
  constructor(){
    this.neutral.needsUpdate=true;
    const parts=[
      new T.SphereGeometry(32,32,16),
      new T.CylinderGeometry(24,24,1.6,96,1,true),
      new T.RingGeometry(stageRing.radius-stageRing.width,stageRing.radius,stageRing.segments).rotateX(-Math.PI/2),
      new T.CircleGeometry(3.38,64).rotateX(-Math.PI/2),
    ];
    parts.forEach((g,i)=>{
      g.setAttribute('kind',new T.Float32BufferAttribute(new Float32Array(g.attributes.position.count).fill(i),1));
      this.starts.push(this.starts[i]+g.index!.count);
    });
    const material=new T.ShaderMaterial({
      uniforms:this.uniforms,side:T.DoubleSide,forceSinglePass:true,transparent:true,depthTest:false,depthWrite:false,
      vertexShader:`attribute float kind;varying float part;varying vec2 coord;varying vec3 ray;
        uniform vec3 head,origin,rimOrigin;uniform float lobby;
        void main(){part=kind;coord=kind>1.5?position.xz:uv;ray=position;
          vec3 centre=kind<.5?head:(kind<1.5?origin:rimOrigin);
          vec3 p=position;
          if(kind>1.5&&kind<2.5)p.xz*=1.-.21*lobby;
          if(kind>2.5)centre.z-=1.5;
          gl_Position=projectionMatrix*viewMatrix*vec4(centre+p,1.);
        }`,
      fragmentShader:`varying float part;varying vec2 coord;varying vec3 ray;
        uniform float opacity,line,fill,strength,sweep,day,lobby,crossfade,ribs;uniform vec3 dark,sky,rim;
        uniform sampler2D ambientFrom,ambientTo;
        ${backgroundGLSL('ambient')}
        void main(){
          if(part<.5){
            float haze=exp(-abs(coord.y-.46)*14.);
            vec2 cell=floor(coord*vec2(810.,360.));
            float seed=fract(sin(dot(cell,vec2(12.9898,78.233)))*43758.5453);
            float star=step(.996,seed)*smoothstep(.45,.78,coord.y)*(1.-smoothstep(.03,.35,length(fract(coord*vec2(810.,360.))-.5)));
            float atmosphere=mix(.042*haze+.45*star,.09*haze+.036*smoothstep(.42,.88,coord.y),day);
            vec3 color=dark+sky*atmosphere*smoothstep(0.,.3,line);
            if(lobby>.5&&line>.01){
              vec3 direction=normalize(ray);
              float pitch=asin(direction.y);
              vec2 uv=vec2(atan(direction.x,-direction.z)/6.283185307+.5,pitch/3.141592654+.5);
              vec3 photo=mix(sampleBackground(ambientFrom,uv,0.).rgb,sampleBackground(ambientTo,uv,0.).rgb,crossfade);
              float floorFade=smoothstep(-.66,-.19,pitch);
              float ceilingFade=1.-.84*smoothstep(.08,.70,pitch);
              float window=floorFade*ceilingFade*smoothstep(0.,1.,line);
              float dusk=exp(-abs(pitch+.10)*3.3);
              color=dark+sky*(.027*dusk+.43*star)+photo*vec3(.086,.103,.124)*window;
              if(ribs>.5){
                float meridian=abs(fract(uv.x*12.)-.5)*cos(pitch);
                float rib=(1.-smoothstep(.001,.005,meridian))*smoothstep(-.43,-.02,pitch);
                color=mix(color,vec3(.34,.58,.67),rib*.055*line);
              }
            }
            gl_FragColor=vec4(color,opacity);
          }
          else if(part<1.5){
            float d=abs(coord.y-.5);
            gl_FragColor=vec4(sky,mix(exp(-d*88.)+.28*exp(-d*12.),.18*exp(-d*69.)+.13*exp(-d*13.),lobby)*line);
          }
          else if(part<2.5){
            float angle=atan(coord.x,-coord.y)/6.2831853+.5;
            // The same meter is readable from any quarter of the circular platform.
            float meter=mix(fract(angle*4.+.5),fract(angle+.5),sweep);
            float seam=fract(angle*96.);
            float segment=smoothstep(.02,.08,seam)*(1.-smoothstep(.93,.99,seam));
            float lit=1.-smoothstep(fill,fill+.012,meter);
            float halfWidth=smoothstep(${stageRing.radius-stageRing.width*.56},${stageRing.radius-stageRing.width*.47},length(coord));
            gl_FragColor=vec4(rim,(.13+.87*lit)*segment*strength*step(0.,fill)*mix(1.,.40*halfWidth,lobby));
          }else{
            float d=length(coord)/3.38;
            float glow=exp(-4.6*d*d)*(1.-smoothstep(.62,1.,d));
            gl_FragColor=vec4(mix(dark,sky,.22),glow*.34*lobby*line);
          }
          #include <colorspace_fragment>
        }`,
    });
    this.mesh=new T.Mesh(mergeGeometries(parts)!,material);
    this.mesh.frustumCulled=false;this.mesh.renderOrder=-10;parts.forEach(p=>p.dispose());
    const geo=new T.BufferGeometry(),points:number[]=[],seeds:number[]=[];
    let seed=439;
    const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
    for(let i=0;i<192;i++){
      const angle=random()*Math.PI*2,r=5+random()*13;
      points.push(Math.sin(angle)*r, .15+random()*8, Math.cos(angle)*r);
      seeds.push(random());
    }
    geo.setAttribute('position',new T.Float32BufferAttribute(points,3));
    geo.setAttribute('seed',new T.Float32BufferAttribute(seeds,1));
    this.particles=new T.Points(geo,new T.ShaderMaterial({
      uniforms:{time:{value:0},origin:this.uniforms.rimOrigin,sky:this.uniforms.sky},
      vertexShader:`attribute float seed;uniform float time;uniform vec3 origin;varying float alpha;
        void main(){
          float t=time*.19+seed*37.;
          vec3 p=position+origin+vec3(sin(t)*.55,cos(t*.6)*.32,sin(t*.7)*.43);
          vec4 view=viewMatrix*vec4(p,1.);
          gl_Position=projectionMatrix*view;
          gl_PointSize=clamp((18.+seed*11.)/-view.z,1.,4.);
          alpha=(.21+.40*seed)*(.66+.34*sin(t*1.4));
        }`,
      fragmentShader:`uniform vec3 sky;varying float alpha;
        void main(){
          gl_FragColor=vec4(mix(sky,vec3(.54,.87,1.),.48),alpha*(1.-smoothstep(.03,.5,length(gl_PointCoord-.5))));
          #include <colorspace_fragment>
        }`,
      transparent:true,depthTest:false,depthWrite:false,
    }));
    this.particles.frustumCulled=false;this.particles.renderOrder=-9;this.particles.visible=false;
    this.mesh.add(this.particles);
  }
  selectAmbient(id:string){
    if(this.targetId===id)return this.ambientReady;
    this.targetId=id;
    this.pending?.abort();
    if(id==='random'){this.blend(this.neutral);return;}
    const path=ambientBackdropAsset(id);
    if(!path)return;
    const request=this.pending=new AbortController();
    // A single low-priority image is requested after menu input is available.
    return this.ambientReady=fetch(new URL(path,document.baseURI),{signal:request.signal,priority:'low'})
      .then(async response=>{
        if(!response.ok)return;
        const blob=await response.blob();
        if(request.signal.aborted)return;
        const url=URL.createObjectURL(blob),image=new Image();
        try{
          image.src=url;await image.decode();
          if(request.signal.aborted)return;
          const map=new T.Texture(image);
          map.colorSpace=T.SRGBColorSpace;map.wrapS=T.RepeatWrapping;map.generateMipmaps=false;map.minFilter=T.LinearFilter;
          map.onUpdate=()=>this.uploaded.add(map);
          map.needsUpdate=true;this.blend(map);
        }finally{URL.revokeObjectURL(url);}
      }).catch(()=>{}).finally(()=>{if(this.pending===request)this.pending=undefined;});
  }
  private ambientReady?:Promise<void>;
  async prepareAmbient(id:string,renderer:T.WebGLRenderer,signal:AbortSignal){
    await this.selectAmbient(id);
    if(signal.aborted||id!==this.targetId)return;
    const map=this.uniforms.ambientTo.value;
    if(!this.uploaded.has(map))renderer.initTexture(map);
  }
  holdAmbient(){
    if(this.pending){this.pending.abort();this.pending=undefined;this.targetId=undefined;}
    const u=this.uniforms,to=u.ambientTo.value;
    if(to===this.neutral||this.uploaded.has(to))return;
    to.dispose();
    u.ambientTo.value=u.ambientFrom.value;this.blendAt=-Infinity;this.targetId=undefined;
  }
  private blend(map:T.Texture){
    const u=this.uniforms;
    const from=u.crossfade.value<.5?u.ambientFrom.value:u.ambientTo.value;
    for(const old of new Set([u.ambientFrom.value,u.ambientTo.value])){
      if(old!==from&&old!==this.neutral)old.dispose();
    }
    u.ambientFrom.value=from;u.ambientTo.value=map;u.crossfade.value=0;
    this.blendAt=performance.now();
  }
  update(head:T.Vector3,showLobby:boolean){
    const u=this.uniforms;
    u.lobby.value=Number(showLobby);
    const p=T.MathUtils.clamp((performance.now()-this.blendAt)/400,0,1);
    u.crossfade.value=p*p*(3-2*p);
    if(p===1&&u.ambientFrom.value!==u.ambientTo.value){
      if(u.ambientFrom.value!==this.neutral)u.ambientFrom.value.dispose();
      u.ambientFrom.value=u.ambientTo.value;
    }
    const first=u.opacity.value>0?0:u.line.value>0?1:2;
    const end=u.fill.value>=0?showLobby?4:3:u.line.value>0?2:u.opacity.value>0?1:0;
    this.particles.visible=showLobby&&u.opacity.value>0&&u.line.value>.9;
    this.particles.material.uniforms.time.value=performance.now()*.001;
    this.mesh.visible=end>first;
    if(this.mesh.visible){
      // The progress ring is on the floor. Respect nearer notes, hands and
      // the partner, while full-screen transitions still cover the world.
      this.mesh.material.depthTest=first===2&&!showLobby;
      this.mesh.geometry.setDrawRange(this.starts[first],this.starts[end]-this.starts[first]);
      u.head.value.copy(head);
    }
  }
  dispose(){
    this.pending?.abort();
    for(const map of new Set([this.neutral,this.uniforms.ambientFrom.value,this.uniforms.ambientTo.value]))map.dispose();
    this.mesh.geometry.dispose();this.mesh.material.dispose();
    this.particles.geometry.dispose();this.particles.material.dispose();
  }
}

