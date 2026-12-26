import * as T from 'three';
import {housing} from './housing';
import {BLOCK} from './session';
import type {BlockHand,ExerciseId} from './routine';
import {BLOCK_COLORS,drawMark,skinOf,type Skin} from './skins';
export {BLOCK_COLORS} from './skins';

/** One atlas for everything that changes while playing, so no texture is uploaded in the middle of a round. */
const GLYPHS=['0','1','2','3','4','5','6','7','8','9',':',',','왼','오','/','초','점','×','세','트','+',' ','L','R','左','右','.','k','c','a','l'] as const;
const COLS=8,ROWS=4,CELL=128;
let atlas:T.CanvasTexture|undefined;
function glyphAtlas(){
  if(atlas)return atlas;
  const canvas=document.createElement('canvas');canvas.width=COLS*CELL;canvas.height=ROWS*CELL;const c=canvas.getContext('2d')!;
  c.fillStyle='#000';c.fillRect(0,0,canvas.width,canvas.height);c.fillStyle='#fff';c.textAlign='center';c.textBaseline='middle';
  GLYPHS.forEach((g,i)=>{const x=(i%COLS+.5)*CELL,y=((i/COLS|0)+.5)*CELL;
    if(/[LR左右왼오]/.test(g)){drawMark(c,g,x,y,94);return;}
    c.font=/[0-9:,/×+.kcal]/.test(g)?'700 104px HiitDigits, sans-serif':'104px HiitTitle, sans-serif';const m=c.measureText(g),up=m.actualBoundingBoxAscent,down=m.actualBoundingBoxDescent;c.fillText(g,x,/[,.]/.test(g)?y:y+(up-down)/2);});
  atlas=new T.CanvasTexture(canvas);atlas.colorSpace=T.NoColorSpace;atlas.anisotropy=4;atlas.generateMipmaps=true;atlas.minFilter=T.LinearMipmapLinearFilter;return atlas;
}
export const cellOf=(g:string)=>{const i=GLYPHS.indexOf(g as never);return i<0?GLYPHS.indexOf(' '):i;};
const cellUV=`vec2 cellUV(vec2 uv,float cell){cell=floor(cell+.5);vec2 at=vec2(mod(cell,${COLS}.),floor(cell/${COLS}.+.001));return vec2((at.x+clamp(uv.x,.02,.98))/${COLS}.,1.-(at.y+1.-clamp(uv.y,.02,.98))/${ROWS}.);}`;

const colors:Record<BlockHand,T.Color>={L:new T.Color(BLOCK_COLORS.L),R:new T.Color(BLOCK_COLORS.R),B:new T.Color(BLOCK_COLORS.B)};

/** A deep target can be 65° below eye level. Point towards it inside the binocular field
 * until the player looks down. This never becomes a hit target or moves the camera. */
export class DirectionCue {
  private mesh:T.Mesh<T.BufferGeometry,T.MeshBasicMaterial>;
  private local=new T.Vector3();private rotation=new T.Quaternion();
  constructor(parent:T.Object3D){
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute([
      -.038,-.017,0, 0,.022,0, .038,-.017,0, 0,-.002,0,
      -.032,-.013,.001, 0,.017,.001, .032,-.013,.001, 0,.002,.001,
    ],3));
    g.setAttribute('color',new T.Float32BufferAttribute([.02,.03,.05,.02,.03,.05,.02,.03,.05,.02,.03,.05,...Array(12).fill(1)],3));
    g.setIndex([0,3,1,1,3,2,4,7,5,5,7,6]);
    this.mesh=new T.Mesh(g,new T.MeshBasicMaterial({vertexColors:true,fog:false,toneMapped:false,depthTest:false,depthWrite:false,transparent:true}));
    this.mesh.name='hiit-direction';this.mesh.renderOrder=7;this.mesh.visible=false;parent.add(this.mesh);
  }
  update(view:T.Camera,target?:T.Vector3,hand:BlockHand='B'){
    const mesh=this.mesh;mesh.visible=false;if(!target)return;
    this.rotation.setFromRotationMatrix(view.matrixWorld);
    mesh.position.setFromMatrixPosition(view.matrixWorld);
    const d=this.local.copy(target).sub(mesh.position).applyQuaternion(this.rotation.invert());
    // Opposite side pads can lie exactly behind the headset. Guide the turn
    // back through the front of the mat even when their screen projection is zero.
    if(d.z>0&&Math.abs(d.x)<.28*d.z){
      const side=Math.sign(target.x)||Math.sign(view.matrixWorld.elements[8])||1;
      d.x=side*Math.max(.25,d.z,Math.abs(d.y)*1.45);
    }
    const z=Math.max(.03,-d.z),offset=Math.max(Math.abs(d.x)/.62,Math.abs(d.y)/.50);
    if(offset<=z*1.20)return;
    const alpha=T.MathUtils.smoothstep(offset/z,1.2,1.65);
    mesh.quaternion.copy(this.rotation.invert());mesh.rotateZ(Math.atan2(-d.x,d.y));
    mesh.position.add(d.set(.88*d.x/offset,.88*d.y/offset,-.88).applyQuaternion(this.rotation));
    mesh.material.color.copy(colors[hand]);mesh.material.opacity=alpha;mesh.visible=true;
  }
}

/** Codes 32..131 contain two digits. Sample each half of a count from the same number atlas. */
export function labelCode(glyph?:string){
  if(glyph===undefined)return -1;
  if(glyph==='')return -2; // A lit core, distinct from an empty preview.
  return /^\d\d$/.test(glyph)?32+Number(glyph):cellOf(glyph);
}
function blockMaterial(){
  return new T.ShaderMaterial({uniforms:{glyphs:{value:glyphAtlas()}},vertexShader:`
    attribute vec3 iColor;
    attribute vec4 iState;
    attribute float surface;
    attribute vec2 shell;
    varying vec3 vColor,vState,vAt,vN,vEye;
    varying vec3 vRole;
    varying vec2 vSkin;
    void main(){
      vColor=iColor;vState=iState.xyz;vRole=vec3(surface,shell);
      vSkin=vec2(floor(iState.w*.5),mod(iState.w,2.));
      vAt=position/${BLOCK.half.toFixed(4)};
      mat4 m=modelViewMatrix*instanceMatrix;
      vec4 p=m*vec4(position,1.);
      vN=normalize(mat3(m)*normal);vEye=-p.xyz;
      gl_Position=projectionMatrix*p;
    }`,
  fragmentShader:`
    uniform sampler2D glyphs;
    varying vec3 vColor,vState,vAt,vN,vEye;
    varying vec3 vRole;
    varying vec2 vSkin;
    ${cellUV}
    float lettering(vec2 p,float code){
      if(code<0.)return 0.;
      vec2 uv=p/1.02+.5;
      if(code>31.){
        float n=floor(code-32.+.5);
        code=p.x<0.?floor(n*.1):mod(n,10.);
        uv=vec2((abs(p.x)-.189)*sign(p.x)/.79+.5,p.y/1.05+.5);
      }
      float a=texture2D(glyphs,cellUV(uv,code)).r;
      return smoothstep(.22,.65,a);
    }
    float trace(float d,float w,float aa){
      return 1.-smoothstep(w,w+aa,abs(d));
    }
    void main(){
      float role=floor(vRole.x+.5),model=floor(vRole.y+.5);
      vec3 N=normalize(vN),V=normalize(vEye),R=reflect(-V,N);
      float light=clamp(.43+.39*N.y-.18*N.x+.22*N.z,.09,1.);
      float fres=pow(1.-clamp(dot(N,V),0.,1.),3.);
      // Broad softbox, narrow kick and a dark horizon in the reflected room.
      float strip=smoothstep(.52,.85,R.y)+.58*(1.-smoothstep(.02,.15,abs(R.y+.36)));
      float key=pow(max(0.,dot(R,normalize(vec3(-.55,.41,.78)))),12.);
      vec3 studio=vec3(.38,.53,.72)*strip+vec3(.92,.93,.94)*key+vec3(.35,.55,.68)*fres;
      float radius=length(vAt.xy);
      float aa=clamp(fwidth(radius),.006,.045);
      float guideAA=clamp(fwidth(vRole.z),.04,.28);
      float phase=atan(vAt.y,vAt.x+.00001)*1.27324;
      float pitch=abs(fract(phase+.5)-.5);
      float seam=1.-smoothstep(.012,.038+min(.15,fwidth(phase)),pitch);
      float activeLight=clamp(vState.y,0.,1.),hit=vState.z;
      vec3 tint=vColor;
      vec3 neon=tint*tint;
      float style=floor(vSkin.x+.5);
      vec3 metal=model==3.?vec3(.26,.14,.067):model==1.?vec3(.10,.145,.21):vec3(.085,.106,.14);
      float thread=sin(vAt.z*140.)*(1.-smoothstep(.012,.033,fwidth(vAt.z)));
      float rib=abs(fract(phase*4.+vAt.z*.8)-.5);
      float grip=smoothstep(.18,.28,rib)*(1.-smoothstep(.04,.14,fwidth(phase)));
      vec3 c;
      if(role==0.){
        vec2 p=vAt.xy;
        float distanceToRim=abs(radius-.567);
        float sheen=smoothstep(.18,.40,p.y+.46*p.x);
        c=vec3(.004,.009,.019)+tint*(.033+.02*p.y+hit*.055)+studio*.04;
        c+=vec3(.026,.039,.058)*sheen+neon*(.32/(1.+480.*distanceToRim*distanceToRim));
        float track=trace(distanceToRim,.009,aa);
        float scan=p.y;
        if(style==0.){
          // Interrupted arcs like the boxing targets.
          track*=smoothstep(.035,.105,pitch);
          track+=trace(radius-.513,.012,aa)*smoothstep(.38,.48,pitch);
        }else if(style==1.){
          track+=.54*trace(radius-.618,.004,aa);
          scan=dot(p,vec2(.707,.707));
        }else if(style==2.){
          // Four engraved corners and a vertically oriented blade of light.
          vec2 q=abs(p);
          float corner=max(q.x,q.y)-.445;
          track=.33*track+trace(corner,.012,aa)*smoothstep(.14,.24,min(q.x,q.y));
          scan=p.x;
        }else if(vState.x< -1.5){
          float orb=trace(radius,.114,aa);
          track+=trace(radius-.296,.009,aa)+.67*trace(radius-.395,.009,aa)*smoothstep(.05,.13,pitch);
          c+=neon*(1.25/(1.+48.*radius*radius))+orb*vec3(.9);
        }
        // Two separated strike points outside the count on the larger, gold burst pad.
        if(tint.r>.9&&tint.g>.45){
          float lane=length(vec2(abs(p.x)-.505,p.y));
          c+=tint*trace(lane,.041,aa)*1.4+vec3(.74)*trace(lane,.024,aa);
        }
        c+=track*(tint*.83+vec3(.13));
        // One pass on entry. Draw the symbol last to preserve its contrast.
        float offset=scan-mix(-.85,.85,vSkin.y);
        float beam=trace(offset,.006,aa)+.42*trace(offset,.012,.105);
        c+=activeLight*beam*(neon*.56+vec3(.076))*(1.-smoothstep(.49,.64,radius));
        c=mix(c,vec3(.975,.995,1.),lettering(p,vState.x));
      }else if(role==1.){
        c=vec3(.009,.013,.021)*light+studio*.045;
      }else if(role==2.){
        // Cool white filament inside coloured, recessed light pipes.
        float filament=trace(vRole.z-.46,.051,guideAA);
        c=mix(neon,tint,.54)*(1.37+light*.31+hit*.60)+vec3(.013+filament*.34+hit*.12);
        c*=1.-seam*(style==1.?.14:.72);
      }else if(role==3.||role==4.){
        float bevel=step(3.5,role);
        c=metal*(.07+.25*light+bevel*.54)+studio*(.16+.50*bevel);
        c*=.91+.07*thread+.14*cos(phase*6.2832);
        c*=1.-seam*.39*(1.-bevel);
        c+=neon*(.029+.11*bevel)*activeLight;
      }else if(role==5.){
        float band=1.-smoothstep(.025,.072,abs(vAt.z+.16));
        c=(vec3(.042,.057,.076)*light+studio*.095)*(.69+.29*grip);
        c*=1.-.67*max(seam,band);
      }else{
        c=tint*(.035+.25*light)+studio*.14;
        c*=(1.-seam*.65)*(.88+.12*grip);
      }
      // The live rim stays saturated. Unlit pads are graphite with a muted hint of the hand colour.
      float grey=dot(c,vec3(.25,.65,.1));
      c=mix(mix(vec3(grey),c,.31)*.115,c,activeLight*activeLight);
      gl_FragColor=vec4(c,1.);
      #include <colorspace_fragment>
    }`,toneMapped:false,fog:false});
}
export interface BlockLook {hand:BlockHand;glyph?:string;bright:number;pulse:number;size:number;pitch?:number;skin?:Skin;age?:number}

/** The front-plane glow uses the same transforms as the housings and respects depth.
 * Collapsing the inactive quads avoids overdraw on reaction grids. */
function glowMaterial(){
  return new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,toneMapped:false,fog:false,
    vertexShader:`
      attribute vec3 iColor;
      attribute vec4 iState;
      varying vec2 vAt;
      varying vec3 vTint;
      varying float vPower;
      void main(){
        vAt=(uv-.5)*3.3;
        vTint=iColor*iColor;
        vPower=(.84+iState.z*.52)*smoothstep(.75,1.,iState.y);
        vec3 p=position;p.xy*=step(.75,iState.y);
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      varying vec2 vAt;
      varying vec3 vTint;
      varying float vPower;
      void main(){
        float r=length(vAt),d=r-.817;
        float bloom=.25/(1.+40.*d*d)+.08*smoothstep(.94,1.15,r);
        float streak=(1.-smoothstep(.002,.034,abs(vAt.y)))*.44;
        vec2 q=vec2(abs(vAt.x)-.80,vAt.y);
        float flare=1./(1.+182.*dot(q,q));
        float alpha=(bloom+flare*.50+streak)*vPower*smoothstep(.56,.76,r)*(1.-smoothstep(1.,1.63,r));
        gl_FragColor=vec4(vTint+flare*.35,alpha);
        #include <colorspace_fragment>
      }`});
}

/** All targets share one opaque batch and one local light batch. */
export class Blocks {
  readonly mesh:T.InstancedMesh;private color:T.InstancedBufferAttribute;private state:T.InstancedBufferAttribute;
  private glow:T.InstancedMesh;
  private shells=new Map<ExerciseId,T.BufferGeometry>();
  private m=new T.Matrix4();private q=new T.Quaternion();private p=new T.Vector3();private s=new T.Vector3();private angles=new T.Euler();private n=0;
  constructor(parent:T.Object3D,capacity=20){

    this.color=new T.InstancedBufferAttribute(new Float32Array(capacity*3),3).setUsage(T.DynamicDrawUsage);
    this.state=new T.InstancedBufferAttribute(new Float32Array(capacity*4),4).setUsage(T.DynamicDrawUsage);
    for(const id of ['squat','side','punch','twist','react'] as const){
      const g=housing(id);g.setAttribute('iColor',this.color);g.setAttribute('iState',this.state);this.shells.set(id,g);
    }
    const geometry=this.shells.get('squat')!;
    this.mesh=new T.InstancedMesh(geometry,blockMaterial(),capacity);this.mesh.name='hiit-blocks';this.mesh.frustumCulled=false;this.mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);parent.add(this.mesh);
    const span=BLOCK.half*3.3;
    const plane=new T.PlaneGeometry(span,span).translate(0,0,BLOCK.depth+.001);
    plane.setAttribute('iColor',this.color);plane.setAttribute('iState',this.state);
    this.glow=new T.InstancedMesh(plane,glowMaterial(),capacity);this.glow.name='hiit-block-glow';
    this.glow.frustumCulled=false;this.glow.instanceMatrix=this.mesh.instanceMatrix;parent.add(this.glow);
    this.end();
  }
  use(id:ExerciseId){this.mesh.geometry=this.shells.get(id)!;}
  dispose(){for(const g of this.shells.values())if(g!==this.mesh.geometry)g.dispose();this.mesh.dispose();this.glow.dispose();}
  begin(){this.n=0;}
  add(x:number,y:number,z:number,yaw:number,look:BlockLook){
    if(this.n>=this.mesh.instanceMatrix.count||look.size<=.01)return;
    this.q.setFromEuler(this.angles.set(look.pitch??0,yaw,0,'YXZ'));
    this.m.compose(this.p.set(x,y,z),this.q,this.s.setScalar(look.size));this.mesh.setMatrixAt(this.n,this.m);
    const c=colors[look.hand];this.color.setXYZ(this.n,c.r,c.g,c.b);
    // Pack the style and its 300 ms sweep in one float, with a gap between styles.
    const progress=look.age===undefined?1:T.MathUtils.clamp(look.age/.30,0,1);
    this.state.setXYZW(this.n,labelCode(look.glyph),look.bright,look.pulse,skinOf(look.skin).style*2+progress);this.n++;
  }
  end(){this.glow.count=this.mesh.count=this.n;this.glow.visible=this.mesh.visible=this.n>0;if(this.n){this.mesh.instanceMatrix.needsUpdate=this.color.needsUpdate=this.state.needsUpdate=true;}}
}

/** Chips that fly off a finished block, and the ring that opens around it. One draw. */
export class Sparks {
  readonly mesh:T.InstancedMesh;private at=new Float32Array(64*8);private color:T.InstancedBufferAttribute;private cursor=0;private m=new T.Matrix4();private live=0;
  constructor(parent:T.Object3D){
    const geometry=new T.OctahedronGeometry(.011,0);this.color=new T.InstancedBufferAttribute(new Float32Array(64*3),3).setUsage(T.DynamicDrawUsage);geometry.setAttribute('iColor',this.color);
    this.mesh=new T.InstancedMesh(geometry,new T.ShaderMaterial({vertexShader:'attribute vec3 iColor;varying vec3 vC;void main(){vC=iColor*(.75+.35*normal.y);gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}',
      fragmentShader:'varying vec3 vC;void main(){gl_FragColor=vec4(vC,1.);\n#include <colorspace_fragment>\n}',toneMapped:false}),64);
    this.mesh.name='hiit-sparks';this.mesh.frustumCulled=false;this.mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);this.mesh.count=64;this.mesh.visible=false;parent.add(this.mesh);
    this.m.makeScale(0,0,0);for(let i=0;i<64;i++)this.mesh.setMatrixAt(i,this.m);
  }
  burst(x:number,y:number,z:number,hand:BlockHand,count:number,force:number){
    const c=colors[hand];
    for(let k=0;k<count;k++){
      const i=this.cursor++%64,a=Math.random()*Math.PI*2,r=.35+Math.random()*.65,o=i*8;
      this.at[o]=x+Math.cos(a)*.06;this.at[o+1]=y+Math.sin(a)*.06;this.at[o+2]=z;this.at[o+3]=Math.cos(a)*r*force;this.at[o+4]=Math.sin(a)*r*force+.5;this.at[o+5]=-(.4+Math.random()*1.3)*force;this.at[o+6]=.55;this.at[o+7]=.7+Math.random()*.9;
      const w=Math.random()*.5;this.color.setXYZ(i,c.r+(1-c.r)*w,c.g+(1-c.g)*w,c.b+(1-c.b)*w);
    }
    this.color.needsUpdate=true;this.live=.6;
  }
  update(dt:number){
    if(this.live<=0){this.mesh.visible=false;return;}this.live-=dt;this.mesh.visible=true;
    for(let i=0;i<64;i++){const o=i*8,a=this.at;if(a[o+6]<=0){this.m.makeScale(0,0,0);this.mesh.setMatrixAt(i,this.m);continue;}
      a[o+6]-=dt;a[o+4]-=3.4*dt;for(let k=0;k<3;k++)a[o+k]+=a[o+3+k]*dt;const s=Math.max(0,a[o+6]/.55)*a[o+7];this.m.makeScale(s,s,s);this.m.setPosition(a[o],a[o+1],a[o+2]);this.mesh.setMatrixAt(i,this.m);}
    this.mesh.instanceMatrix.needsUpdate=true;
  }
}

/** Running numbers on the board: any mix of the glyphs above in one draw. */
export class Digits {
  readonly mesh:T.InstancedMesh;private color:T.InstancedBufferAttribute;private cell:T.InstancedBufferAttribute;private m=new T.Matrix4();private n=0;private last='';private key='';
  constructor(parent:T.Object3D,capacity=48){
    const geometry=new T.PlaneGeometry(1,1);this.color=new T.InstancedBufferAttribute(new Float32Array(capacity*3),3);this.cell=new T.InstancedBufferAttribute(new Float32Array(capacity),1);
    geometry.setAttribute('iColor',this.color);geometry.setAttribute('iCell',this.cell);
    this.mesh=new T.InstancedMesh(geometry,new T.ShaderMaterial({uniforms:{glyphs:{value:glyphAtlas()}},transparent:true,depthWrite:false,toneMapped:false,
      vertexShader:`attribute vec3 iColor;attribute float iCell;varying vec3 vC;varying vec2 vUv;${cellUV}
        void main(){vC=iColor;vUv=cellUV(uv,iCell);gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}`,
      fragmentShader:`uniform sampler2D glyphs;varying vec3 vC;varying vec2 vUv;void main(){float a=smoothstep(.28,.62,texture2D(glyphs,vUv).r);if(a<.02)discard;gl_FragColor=vec4(vC,a);
        #include <colorspace_fragment>
      }`}),capacity);
    this.mesh.name='hiit-digits';this.mesh.frustumCulled=false;this.mesh.renderOrder=5;parent.add(this.mesh);
  }
  /** Lines are {text,x,y,size,color,align}. Nothing is rebuilt while the text stays the same. */
  set(lines:readonly {text:string;x:number;y:number;size:number;color:string;align?:-1|0|1}[]){
    this.key='';for(const l of lines)this.key+=l.text+'|'+l.color+'|';if(this.key===this.last)return;this.last=this.key;this.n=0;
    for(const l of lines){
      const wide=(g:string)=>/[0-9kca]/.test(g)?.60:/[:,.l]/.test(g)?.30:g===' '?.3:.92,total=[...l.text].reduce((s,g)=>s+wide(g),0)*l.size,align=l.align??0;let x=l.x-(align+1)/2*total;const c=new T.Color(l.color);
      for(const g of l.text){const w=wide(g)*l.size;if(g!==' '&&this.n<this.mesh.instanceMatrix.count){this.m.makeScale(l.size,l.size,1);this.m.setPosition(x+w/2,l.y,0);this.mesh.setMatrixAt(this.n,this.m);this.color.setXYZ(this.n,c.r,c.g,c.b);this.cell.setX(this.n,cellOf(g));this.n++;}x+=w;}
    }
    this.mesh.count=this.n;this.mesh.visible=this.n>0;this.mesh.instanceMatrix.needsUpdate=this.color.needsUpdate=this.cell.needsUpdate=true;
  }
}
