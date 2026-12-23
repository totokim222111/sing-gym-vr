import * as T from 'three';
import {finish,seeded,type EnvironmentPart,type Motion} from '../kit';
import {LOWER,onBowl,PERIMETER,SEAT,AISLE,UPPER} from './bowl';
import {FLOOR,houseLightGLSL,lightUniforms,POOLS,SWEEP,type Show} from './light';

/** LED walls, hung between the lighting trusses and the upper tier. */
export const SCREENS=[-1,1].flatMap(s=>[
  {x:s*18.6,y:16.4,z:-37,yaw:-s*.50},{x:s*17.6,y:16.2,z:19,yaw:s*(Math.PI+.62)},
]);
const W=11.6,H=6.5;

/** Slow folds of light on the walls: broad amber silk, one cool seam, plain LED pitch up close. */
export function ledWalls(clock:Motion,show:Show):EnvironmentPart{
  const pos:number[]=[],uv:number[]=[],index:number[]=[];
  for(const {x,y,z,yaw} of SCREENS){
    const at=pos.length/3,c=Math.cos(yaw),s=Math.sin(yaw);
    for(const [u,v] of [[-1,-1],[1,-1],[1,1],[-1,1]]){pos.push(x+u*W/2*c+s*.03,y+v*H/2,z-u*W/2*s+c*.03);uv.push(u*W/2*Math.sign(-x)*(z<0?1:-1),v*H/2);}
    index.push(at,at+1,at+2,at,at+2,at+3);
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(pos,3));geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geometry.setIndex(index);
  const material=new T.ShaderMaterial({uniforms:lightUniforms(clock,show),
    vertexShader:'varying vec2 q;varying vec3 vWorld;void main(){q=uv;vWorld=position;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}',
    fragmentShader:`varying vec2 q;varying vec3 vWorld;${houseLightGLSL}
      float fold(vec2 p,float t){
        float bend=.95*sin(p.x*.36+t)+.42*sin(p.x*.83-t*1.6+1.3);
        return p.y*.62+p.x*.20+bend*.55;
      }
      void main(){
        float t=TURN*pulse/64.;
        float f1=fold(q,t),f2=fold(q*vec2(-.8,1.1)+3.1,-t*1.3);
        // Two sheets of cloth. Each has a soft lit crest and a long dark back.
        float a=fract(f1*.38),b=fract(f2*.30+.4);
        float crest=smoothstep(0.,.10,a)*pow(1.-a,2.3),under=smoothstep(0.,.16,b)*pow(1.-b,2.8);
        float seam=exp(-pow((a-.055)*24.,2.));
        vec3 c=vec3(.007,.010,.018)+vec3(.50,.262,.078)*crest*.55+vec3(.17,.080,.030)*under*.50;
        c+=vec3(.16,.30,.45)*seam*(.35+.65*smoothstep(-3.,3.,q.y+1.6*sin(q.x*.4-t*2.)))*.62;
        vec2 cell=q/.055,w=fwidth(cell);float close=1.-smoothstep(.25,.7,max(w.x,w.y));
        vec2 e=abs(fract(cell)-.5);c*=mix(1.,1.30*(1.-smoothstep(.30,.48,max(e.x,e.y))),close);
        vec2 frame=abs(q)/vec2(${(W/2).toFixed(2)},${(H/2).toFixed(2)});
        c*=1.-.45*smoothstep(.55,1.,max(frame.x,frame.y));
        gl_FragColor=vec4(air(c*1.02,vWorld),1.);${finish}}`});
  const object=new T.Mesh(geometry,material);object.name='led-walls';
  return {object};
}

/** Shafts in the haze. All of them stay outside the lane: over the stands or up in the roof. */
export function beams(clock:Motion,show:Show):EnvironmentPart{
  interface Beam {from:readonly number[];aim:readonly number[];swing:readonly number[];phase:number;w:readonly [number,number];tint:readonly number[]}
  const list:Beam[]=[],warm=[1,.74,.46],white=[.92,.93,1],ice=[.50,.74,1];
  for(const s of [-1,1]){
    for(const [i,p] of POOLS.entries())list.push({from:[s*p.source[0],p.source[1],p.source[2]],aim:[s*p.x,p.y,p.z],swing:[0,0,p.swing],phase:p.phase*s+s,w:[.16,i?2.9:2.0],tint:warm.map(v=>v*(i?.115:.135))});
    // Tall fans lean out into the roof, away from the centre line.
    for(const [i,z] of [-13.5,-22.5,-40.5,-49.5,-61.5].entries())
      list.push({from:[s*10.9,12.0,z],aim:[s*(25+i*2.2),33,z-9+i*2],swing:[3.2,0,7.5],phase:i*.72+s*.35,w:[.14,1.5],tint:(i%3===1?ice:white).map(v=>v*.062)});
    for(const [i,z] of [4.5,-4.5].entries())
      list.push({from:[s*10.9,12.0,z],aim:[s*(27+i*3),31,z+11],swing:[3,0,7],phase:2+i*.9+s*.3,w:[.14,1.5],tint:(i?white:ice).map(v=>v*.052)});
  }
  const from:number[]=[],aim:number[]=[],swing:number[]=[],shape:number[]=[],tint:number[]=[],corner:number[]=[],index:number[]=[];
  for(const b of list){
    const at=corner.length/3;
    for(const [u,v] of [[-1,0],[1,0],[1,1],[-1,1]]){corner.push(u,v,0);from.push(...b.from);aim.push(...b.aim);swing.push(...b.swing);shape.push(...b.w,b.phase);tint.push(...b.tint);}
    index.push(at,at+1,at+2,at,at+2,at+3);
  }
  const geometry=new T.BufferGeometry();
  for(const [name,data] of [['position',corner],['source',from],['aim',aim],['swing',swing],['shape',shape],['tint',tint]] as const)
    geometry.setAttribute(name,new T.Float32BufferAttribute(data,3));
  geometry.setIndex(index);
  const material=new T.ShaderMaterial({transparent:true,depthWrite:false,blending:T.AdditiveBlending,side:T.DoubleSide,forceSinglePass:true,uniforms:lightUniforms(clock,show),
    vertexShader:`attribute vec3 source,aim,swing,shape,tint;uniform float pulse;varying vec3 ink,place,q;varying float slant;
      void main(){
        float turn=sin(6.2831853*pulse/${SWEEP}.+shape.z);
        vec3 to=aim+swing*turn,axis=normalize(to-source),p=mix(source,to,position.y);
        vec3 view=p-cameraPosition,side=cross(axis,normalize(view));slant=length(side);side/=max(slant,.05);
        float wide=mix(shape.x,shape.y,position.y);p+=side*position.x*wide*1.7;
        // The card widens, so the cross position travels with its width: no crease on the diagonal.
        q=vec3(position.x*wide,position.y,wide);ink=tint;place=p;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`varying vec3 ink,place,q;varying float slant;${houseLightGLSL}
      void main(){
        float u=min(1.,abs(q.x/q.z)),body=pow(1.-u*u,2.5)*exp(-u*u*2.),v=q.y;
        float along=smoothstep(0.,.012,v)*(1./(1.+v*3.2))*(1.-smoothstep(.62,1.,v))+.22*exp(-v*26.);
        float smoke=.66+.34*noise(place.xz*.22+vec2(time*.10,place.y*.31-time*.06));
        gl_FragColor=vec4(ink*body*along*smoke*smoothstep(.02,.35,slant)*1.7,1.);${finish}}`});
  const object=new T.Mesh(geometry,material);object.frustumCulled=false;object.name='haze-beams';object.renderOrder=6;
  return {object,additiveMeshes:[object]};
}

/** Phone lights held up all over the hall. They lean left and right together and a slow swell
 * runs around the bowl; none of them ever goes dark or flashes. */
export function crowdLights(clock:Motion,show:Show):EnvironmentPart{
  const random=seeded(4117),pos:number[]=[],lamp:number[]=[],side:number[]=[];
  const put=(x:number,y:number,z:number,nx:number,nz:number,base:number)=>{
    const front=Math.abs(Math.atan2(x,-z))*180/Math.PI;
    // Few and faint behind the lane, where the targets come from.
    const keep=front<5?.10:front<20?.10+(front-5)*.045:1;
    if(random()>keep)return;
    pos.push(x,y,z);side.push(-nz,nx);
    lamp.push(random(),base/PERIMETER,(.42+.58*random()**2.2)*(front<11?.55:1),random());
  };
  const share=(s:number,j:number)=>{ // Lights gather in loose groups rather than a uniform scatter.
    const n=Math.sin(s*.151+j*.9)*Math.sin(s*.067-j*.43+1.7)+.5*Math.sin(s*.39+j*1.7);return .055+.105*T.MathUtils.smoothstep(n,-.3,1.1);};
  for(const tier of [LOWER,UPPER])for(let j=0;j<tier.rows;j++)for(let s=SEAT/2;s<PERIMETER;s+=SEAT){
    const roll=random(),aisle=Math.abs((s/AISLE%1)-.5)*AISLE;
    if(aisle<.85||roll>share(s,j+(tier===UPPER?20:0)))continue;
    const p=onBowl(s,tier.d+j*tier.tread-.18);
    put(p.x,tier.y+j*tier.rise+1.18+.36*random(),p.z,p.nx,p.nz,s);
  }
  for(let z=-13;z>-72;z-=1.02)for(const s of [-1,1])for(let x=7.4;x<13;x+=SEAT)if(random()<.045)put(s*x,FLOOR+1.42+.28*random(),z-.2,0,1,60-z);
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geometry.setAttribute('lamp',new T.Float32BufferAttribute(lamp,4));geometry.setAttribute('side',new T.Float32BufferAttribute(side,2));
  const pixels={value:900};
  const material=new T.ShaderMaterial({transparent:true,depthWrite:false,blending:T.AdditiveBlending,uniforms:{...lightUniforms(clock,show),pixels},
    vertexShader:`attribute vec4 lamp;attribute vec2 side;uniform float pulse,pixels;varying vec3 ink;varying float core;
      void main(){
        const float TURN=6.2831853;
        float sway=sin(TURN*(pulse/8.+lamp.y*3.)+lamp.x*.9);
        vec3 p=position;p.xz+=side*sway*(.09+.05*lamp.w);p.y-=.035*sway*sway;
        vec4 eye=viewMatrix*vec4(p,1.);float range=length(eye.xyz);
        gl_Position=projectionMatrix*eye;
        // The halo never falls under a few pixels: it dims instead, so it cannot sparkle.
        float size=pixels*projectionMatrix[1][1]*.5*.34/range,shown=max(size,5.);
        gl_PointSize=min(shown,40.);
        core=clamp(shown*.105,1.,3.)/shown;
        float swell=.74+.26*sin(TURN*(lamp.y*5.-pulse/16.)+lamp.w*1.4);
        float keep=mix(1.,.62,smoothstep(40.,125.,range))*min(1.,pow(size/shown,.55));
        ink=mix(vec3(1.,.66,.33),vec3(1.,.84,.64),smoothstep(.55,1.,lamp.w))*lamp.z*swell*keep;
      }`,
    fragmentShader:`varying vec3 ink;varying float core;
      void main(){float r=length(gl_PointCoord-.5);if(r>.5)discard;
        float a=exp(-r*r/(core*core*2.2))*.80+.075*exp(-r*r*22.)*(1.-smoothstep(.34,.5,r));
        gl_FragColor=vec4(ink*a,1.);${finish}}`});
  const object=new T.Points(geometry,material);object.frustumCulled=false;object.name='phone-lights';object.renderOrder=5;
  const part:EnvironmentPart={object,additiveMeshes:[object]};
  // Point sizes follow the render target: the canvas on a desktop, one eye's height in a headset.
  part.update=(_time,_beat,camera)=>{const eye=(camera as T.ArrayCamera).cameras?.[0] as (T.Camera&{viewport?:T.Vector4})|undefined;
    if(eye?.viewport)pixels.value=eye.viewport.w;else if(typeof innerHeight==='number')pixels.value=(innerHeight||900)*Math.min(devicePixelRatio||1,2);};
  return part;
}
