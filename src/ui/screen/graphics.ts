import * as T from 'three';
import { C,ScreenAtlas } from './atlas';
import type { Tile } from './atlas';
import { glassDepth, glassFragment, glassScale, GlassPanorama } from '../glass';
import { callBrightness } from '../../coach/rig/callBrightness';

export type Frame={x:number;y:number;z:number;ry:number;scale:number;open:number;radius:number};
export const frame=(x=0,y=0,z=0,ry=0):Frame=>({x,y,z,ry,scale:1,open:1,radius:0});
export const screenUniforms=()=>({uTime:{value:0},uEnergy:{value:0},uProgress:{value:0},uNext:{value:0},uFailure:{value:-100},uScoreAt:{value:-100},uHand:{value:new T.Color(C.mint)},uPower:{value:0},uFx:{value:1}});
export type Uniforms=ReturnType<typeof screenUniforms>;
const vertex=`
attribute vec4 tile;attribute vec4 oldTile;attribute vec4 ink;attribute vec4 data;attribute vec4 extra;attribute vec2 dimensions;
varying vec3 world;varying vec2 p;varying vec4 rect;varying vec4 previous;varying vec4 tint;varying vec4 d;varying vec4 e;varying vec2 size;
void main(){p=uv;rect=tile;previous=oldTile;tint=ink;d=data;e=extra;size=dimensions;world=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`;
const fragment=`
#ifdef COACH_CALL
uniform float artGain;
#endif
uniform sampler2D atlas,coachArt;uniform float uTime,uEnergy,uProgress,uNext,uFailure,uScoreAt,uPower,uFx;uniform vec3 uHand;
varying vec3 world;varying vec2 p;varying vec4 rect;varying vec4 previous;varying vec4 tint;varying vec4 d;varying vec4 e;varying vec2 size;
const vec3 navy=vec3(.004,.016,.03),dark=vec3(.002,.008,.013),cream=vec3(.905,.965,1.),yellow=vec3(1.,.658,.102),mint=vec3(.04971,.67244,.43415),coral=vec3(1.,.19462,.0999),gold=yellow;
${glassFragment}
vec3 stage(){return uEnergy>3.5?gold:uEnergy>2.5?coral:uEnergy>1.5?mint:uEnergy>.5?yellow:cream;}
vec2 glyphMask(vec4 r,vec2 q,vec2 dx,vec2 dy){
  if(any(lessThan(q,vec2(0.)))||any(greaterThan(q,vec2(1.))))return vec2(0.);
  vec2 texels=vec2(textureSize(atlas,0))*r.zw;
  float footprint=max(length(dx*texels),length(dy*texels));
  // Cells and their empty gutters are aligned to 16 px mip blocks.
  float lod=clamp(log2(max(1.,footprint)),0.,4.);
  return textureLod(atlas,r.xy+q*r.zw,lod).rg;
}
vec4 glyphColor(vec2 mask,vec4 ink,float glow){
  float fill=mask.g,outline=mask.r*(.28+.16*glow),coverage=min(1.,fill+outline);
  return vec4((fill*ink.rgb+outline*mix(dark,arEdge,.27))/max(coverage,.0001),coverage*ink.a);
}
void main(){vec4 outColor=vec4(tint.rgb,tint.a);float age=uTime-d.y;
  vec2 dx=dFdx(p),dy=dFdy(p);
  if(d.x<.5){outColor=glyphColor(glyphMask(rect,p,dx,dy),tint,e.w);}
  else if(d.x>17.5){
    vec2 mask=glyphMask(rect,p,dx,dy);
    float coverage=min(1.,mask.r+mask.g);
    for(int i=0;i<4;i++){
      vec2 offset=i==0?vec2(.018,0.):i==1?vec2(-.018,0.):i==2?vec2(0.,.018):vec2(0.,-.018);
      vec2 nearMask=glyphMask(rect,p+offset,dx,dy);
      coverage=max(coverage,min(1.,nearMask.r+nearMask.g));
    }
    outColor=vec4(mix(dark,tint.rgb,mask.g/max(.0001,coverage)),coverage*tint.a);
  }
  else if(d.x>16.5){float sd=arRoundBox((p-.5)*size,size*.5-.002,size.y*.42);outColor.a*=1.-smoothstep(-fwidth(sd),fwidth(sd),sd);}
  else if(d.x>15.5){outColor.a*=1.-smoothstep(.39,.50,length(p-.5));}
  else if(d.x<1.5||d.x>14.5){ // Round or rectangular etched glass, one frost sample.
    vec2 q=(p-.5)*size,halfSize=size*.5-d.z;
    bool circle=d.x>14.5;
    float radius=min(halfSize.y-.002,mix(.021,.046,step(.45,halfSize.x)));
    if(e.x>4.5)radius=halfSize.y-.001;
    float sd=circle?length(q)-halfSize.y:arRoundBox(q,halfSize,radius);
    if(sd>.05)discard;
    float alert=e.x>5.5?1.:e.x<3.5?max(0.,1.-(uTime-uFailure)/.3):0.;
    vec3 edge=mix(arEdge,coral,alert*.75);
    if(e.x>.5&&e.x<1.5){
      float a=uTime-uScoreAt;
      float sweep=exp(-pow((p.x-fract(a*3.5))*14.,2.))*step(a,.3)*step(0.,a)*uFx;
      edge=mix(edge,uHand,sweep);
    }
    outColor=arGlass(q,halfSize,sd,world,uTime,1.,tint.a,circle?0.:1.,edge);
    if(e.x>.5&&e.x<1.5&&p.y<.17&&p.x>.065&&p.x<.935){
      float t=(p.x-.065)/.87,track=step(.116,p.y)*step(p.y,.126);
      outColor=arOver(vec4(mix(navy,mint,step(t,uProgress)),track*.8),outColor);
    }
    outColor.a*=e.y;
  }
  else if(d.x<2.5){ // Two atlas samples in a clipped digit cell; rightmost starts first.
    float duration=e.y>0.?e.y:.12;
    float t=clamp((age-d.w)/duration,0.,1.);float roll=1.-pow(1.-t,3.);roll+=sin(t*3.14159)*.055;
    vec2 mask=glyphMask(previous,p+vec2(0.,roll),dx,dy)+glyphMask(rect,p+vec2(0.,roll-1.),dx,dy);
    outColor=glyphColor(mask,tint,e.w);
    outColor.a*=smoothstep(.04,.075,min(p.y,1.-p.y));
    float flash=max(0.,1.-age/.18);outColor.rgb=mix(outColor.rgb,vec3(1.),flash*.7);
  }
  else if(d.x<3.5){ // Quantized flowing cel flame: split tongues, three hard color bands.
    vec2 q=vec2((p.x-.5)*2.,p.y);float t=floor(uTime*16.)/16.;
    float tongue=.47+.12*sin(q.x*17.+t*7.)+.13*sin(q.x*27.-t*5.);
    float edge=(1.-pow(abs(q.x),1.8))*tongue+.2;
    float wav=.04*sin(q.y*19.-t*9.+q.x*6.);if(q.y>edge+wav||abs(q.x)>.94||q.y<.02)discard;
    vec3 outer=uEnergy>2.5?coral:mint;
    vec3 inner=uEnergy>2.5?yellow:mint;
    float core=(1.-abs(q.x))*.52;outColor=vec4(q.y<core*.55?yellow:q.y<core?inner:outer,.20);
    if(q.y<.09)outColor.rgb=mix(outColor.rgb,dark,.3);
  }
  else if(d.x<4.5){ // Circular progress / voice ripple / countdown ring.
    vec2 q=(p-.5)*2.;float r=length(q),angle=mod(atan(q.x,q.y)+6.283185,6.283185)/6.283185;
    float thickness=e.y;float a=1.-smoothstep(thickness,thickness+.015,abs(r-.88));
    if(e.x>.5&&e.x<1.5)outColor.rgb=angle<uNext?stage():navy;
    outColor.a*=a;
  }
  else if(d.x<5.5){
    float phase=p.y*10.,gap=fract(phase),aa=fwidth(phase)*.5;
    outColor.a*=smoothstep(.13-aa,.13+aa,gap)*(1.-smoothstep(.87-aa,.87+aa,gap));
    outColor.rgb=mix(tint.rgb*.15,tint.rgb,step(p.y,uPower));
  }
  else if(d.x<6.5){ // Opaque, sparse sun rays, no full-panel additive overdraw.
    vec2 q=(p-.5)*2.;float r=length(q);float a=atan(q.y,q.x)+uTime*.18;
    float ray=step(.72,fract(a/6.283185*14.));if(r>.95||r<.46||ray<.5)discard;outColor.a*=1.-smoothstep(.65,.96,r);
  }
  else if(d.x<7.5){vec2 q=abs((p-.5)*2.);float dist=q.x+q.y;if(dist>1.)discard;outColor.rgb=dist>.75?navy:tint.rgb;}
  else if(d.x<9.5){ // Four physically separated broken numeral strips.
    float strip=e.x;float seam=p.y*4.;if(abs(floor(seam)-strip)>.25)discard;outColor=glyphColor(glyphMask(rect,p,dx,dy),tint,0.);
    float crack=step(.97,fract((p.x+sin(p.y*30.)*.06)*5.));outColor.rgb=mix(outColor.rgb,dark,crack);
  }
  else if(d.x<11.5){vec2 q=(p-.5)*2.;float a=atan(q.x,q.y);float radius=.37+.60*pow(abs(cos(a*2.)),10.);if(length(q)>radius)discard;}
  else if(d.x<12.5){vec2 q=p;float x=.5+(q.y>.5?.13:-.13);if(abs(q.x-x)>.09||q.y<.07||q.y>.93)discard;}
  else if(d.x<13.5){
    vec4 art=texture2D(coachArt,rect.xy+p*rect.zw);
    // Art is filtered with premultiplied RGB. Convert back to straight alpha before blending.
    outColor=sRGBTransferEOTF(vec4(art.rgb/max(art.a,.0001),art.a))*tint;
  }
  else if(d.x<14.5){ // Flame pictogram for kcal; no platform-dependent emoji glyph.
    vec2 q=(p-.5)*2.;
    float outer=min(length((q+vec2(0.,.22))*vec2(1.,1.25))-.59, max(abs(q.x+.14*q.y)-.47*(1.-q.y),max(q.y-.91,-q.y-.24)));
    float inner=length((q+vec2(-.03,.35))*vec2(1.,1.45))-.28;
    outColor.rgb=mix(tint.rgb,yellow,1.-smoothstep(-.03,.03,inner));
    outColor.a*=1.-smoothstep(-.035,.035,outer);
  }
  if(e.z>0.)outColor.a*=smoothstep(0.,.025,age-e.z);
  if(e.x>1.5&&e.x<2.5&&(d.x<.5||d.x>1.5&&d.x<2.5)){float flash=max(0.,1.-(uTime-uScoreAt)/.18);outColor.rgb=mix(outColor.rgb,vec3(1.),flash*.7);}
  if(uEnergy>3.5&&d.x<.5&&e.w>.5&&uFx>.5){float shine=exp(-pow((p.x-fract(uTime*.65+p.y*.2))*8.,2.));outColor.rgb=mix(outColor.rgb,vec3(1.),shine*.55);}
  if(outColor.a<.01)discard;gl_FragColor=outColor;
  #include <colorspace_fragment>
  #ifdef COACH_CALL
    if(d.x>12.5 && d.x<13.5)gl_FragColor.rgb*=artGain;
    // Only covered samples reserve this HUD pixel in the shared depth buffer.
    // The following objects pass (including additive blades) still uses its real depth.
    gl_FragDepth=gl_DepthRange.near;
  #endif
}`;
/** One index-ordered translucent batch for both eyes. */
export class QuadBatch {
  readonly geometry=new T.BufferGeometry();readonly material:T.ShaderMaterial;readonly mesh:T.Mesh;
  narrowXR=false;
  private overlayGeometry=new T.BufferGeometry();private overlay:T.Mesh<T.BufferGeometry,T.ShaderMaterial>;private overlayAt=-1;
  readonly capacity=1400;count=0;peak=0;private color=new T.Color();
  private panorama=new GlassPanorama();
  private pos=new Float32Array(this.capacity*12);private uv=new Float32Array(this.capacity*8);
  private tile=new Float32Array(this.capacity*16);private old=new Float32Array(this.capacity*16);private ink=new Float32Array(this.capacity*16);private data=new Float32Array(this.capacity*16);private extra=new Float32Array(this.capacity*16);private dim=new Float32Array(this.capacity*8);
  constructor(root:T.Group,atlas:ScreenAtlas,uniforms:Uniforms){
    const attrs={position:[this.pos,3],uv:[this.uv,2],tile:[this.tile,4],oldTile:[this.old,4],ink:[this.ink,4],data:[this.data,4],extra:[this.extra,4],dimensions:[this.dim,2]} as const;
    for(const [key,[array,n]] of Object.entries(attrs))this.geometry.setAttribute(key,new T.BufferAttribute(array,n).setUsage(T.DynamicDrawUsage));
    const indices=new Uint16Array(this.capacity*6);for(let i=0;i<this.capacity;i++){indices.set([i*4,i*4+1,i*4+2,i*4,i*4+2,i*4+3],i*6);this.uv.set([0,0,1,0,1,1,0,1],i*8);}
    this.geometry.setIndex(new T.BufferAttribute(indices,1));this.geometry.setDrawRange(0,0);
    this.material=new T.ShaderMaterial({uniforms:{...uniforms,...this.panorama.uniforms,atlas:{value:atlas.texture},coachArt:{value:atlas.artTexture}},vertexShader:vertex,fragmentShader:fragment,transparent:true,depthWrite:false,depthTest:true,toneMapped:false,side:T.DoubleSide,forceSinglePass:true});
    // Index order is the same for both eyes: background first, then its translucent detail and text.
    this.mesh=new T.Mesh(this.geometry,this.material);this.mesh.name='screen:batched-quads';this.mesh.renderOrder=0;this.mesh.frustumCulled=false;root.add(this.mesh);
    // The call glass, caption, fallback and speech share a draw and one upload with the HUD.
    for(const [name,attr] of Object.entries(this.geometry.attributes))this.overlayGeometry.setAttribute(name,attr);
    this.overlayGeometry.setIndex(this.geometry.index);this.overlayGeometry.setDrawRange(0,0);
    const gain={value:1};
    const callMaterial=new T.ShaderMaterial({defines:{COACH_CALL:1},uniforms:{...this.material.uniforms,artGain:gain},
      vertexShader:vertex,fragmentShader:fragment,transparent:true,depthWrite:true,toneMapped:false,side:T.DoubleSide,forceSinglePass:true});
    this.overlay=new T.Mesh(this.overlayGeometry,callMaterial);this.overlay.name='screen:call-caption';
    this.overlay.renderOrder=1;this.overlay.frustumCulled=false;this.overlay.visible=false;root.add(this.overlay);
    this.overlay.onBeforeRender=(_renderer,scene)=>{gain.value=callBrightness(scene.userData.mood);};
    this.mesh.onBeforeRender=(renderer,scene)=>{
      this.panorama.update(scene);
      this.narrowXR=renderer.xr.isPresenting&&renderer.xr.getCamera().cameras.some(eye=>eye.projectionMatrix.elements[0]>1.22);
    };
  }
  begin(){this.count=0;this.overlayAt=-1;}
  beginCaption(){this.overlayAt=this.count;}
  quad(f:Frame,x:number,y:number,z:number,w:number,h:number,t:Tile,tint:string=C.cream,kind=0,birth=-100,extraX=0,extraY=0,alpha=1,rotation=0,old=t,delay=0,reveal=0,shine=0){
    const surface=kind===1||kind===15,pad=surface ? .05 : 0;
    w+=pad*2;h+=pad*2;
    const segments=f.radius&&kind===1?Math.ceil(w/.22):1;
    const co=Math.cos(f.ry),si=Math.sin(f.ry),cz=Math.cos(rotation),sz=Math.sin(rotation);
    this.color.set(tint);
    for(let segment=0;segment<segments;segment++){
      if(this.count>=this.capacity)throw Error('screen quad capacity exceeded');
      this.writeQuad(f,x,y,z,w,h,t,kind,birth,extraX,extraY,alpha,old,delay,reveal,shine,pad,co,si,cz,sz,segment,segments);
    }
  }
  private writeQuad(f:Frame,x:number,y:number,z:number,w:number,h:number,t:Tile,kind:number,birth:number,extraX:number,extraY:number,alpha:number,old:Tile,delay:number,reveal:number,shine:number,pad:number,co:number,si:number,cz:number,sz:number,segment:number,segments:number){
    const i=this.count++;
    const scale=f.scale*glassScale(f.open),opacity=pad?alpha:alpha*f.open;
    for(let j=0;j<4;j++){
      const u=(segment+(j===1||j===2?1:0))/segments,v=j>=2?1:0;
      const dx=(u-.5)*w,dy=(v-.5)*h;
      const localX=x+dx*cz-dy*sz,xx=localX*scale,yy=(y+dx*sz+dy*cz)*scale;
      const zz=(z+(f.radius?glassDepth(localX,f.radius):0))*f.scale,o=i*12+j*3,a=i*16+j*4,b=i*8+j*2;
      this.uv[b]=u;this.uv[b+1]=v;
      this.pos[o]=f.x+xx*co+zz*si;this.pos[o+1]=f.y+yy;this.pos[o+2]=f.z-xx*si+zz*co;
      this.tile[a]=t.u;this.tile[a+1]=t.v;this.tile[a+2]=t.w;this.tile[a+3]=t.h;
      this.old[a]=old.u;this.old[a+1]=old.v;this.old[a+2]=old.w;this.old[a+3]=old.h;
      this.ink[a]=this.color.r;this.ink[a+1]=this.color.g;this.ink[a+2]=this.color.b;this.ink[a+3]=opacity;
      this.data[a]=kind;this.data[a+1]=birth;this.data[a+2]=pad;this.data[a+3]=delay;
      this.extra[a]=extraX;this.extra[a+1]=extraY;this.extra[a+2]=reveal;this.extra[a+3]=shine;this.dim[b]=w;this.dim[b+1]=h;
    }
  }
  end(){
    this.peak=Math.max(this.peak,this.count);
    const split=this.overlayAt<0?this.count:this.overlayAt;
    this.geometry.setDrawRange(0,split*6);
    this.overlayGeometry.setDrawRange(split*6,(this.count-split)*6);
    this.overlay.visible=this.count>split;
    for(const name of ['position','uv','tile','oldTile','ink','data','extra','dimensions']){
      const attr=this.geometry.getAttribute(name) as T.BufferAttribute;
      attr.clearUpdateRanges();attr.addUpdateRange(0,this.count*4*attr.itemSize);attr.needsUpdate=true;
    }
    this.mesh.visible=this.count>0;
  }
  dispose(){
    this.overlayGeometry.dispose();this.overlay.material.dispose();this.overlay.removeFromParent();
    this.geometry.dispose();this.material.dispose();this.mesh.removeFromParent();
    this.panorama.dispose();
  }
}

/** Digits keep previous UVs and one timestamp; no rerasterizing or geometry allocation. */
export class RollingNumber {
  value='';previous='';at=-100;
  /** `clock` shows whole seconds as M:SS, rounded up so the last second reads 0:01 until it ends. */
  constructor(readonly places:number,private decimals=0,private clock=false){}
  private format(value:number){
    if(this.clock){const s=Math.max(0,Math.ceil(value-1e-6));return `${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`.slice(-this.places).padStart(this.places,' ');}
    if(this.decimals===0)return Math.max(0,Math.round(value)).toString().slice(-this.places).padStart(this.places,'0');
    const max=10**(this.places-this.decimals-1)-10**-this.decimals;
    return Math.max(0,Math.min(value,max)).toFixed(this.decimals).padStart(this.places,' ');
  }
  set(value:number,time:number,animate=true){const s=this.format(value);if(s===this.value)return;this.previous=this.value||s;this.value=s;this.at=animate?time:-100;}
  reset(){this.value=this.previous=this.format(0);this.at=-100;}
}
