import * as T from 'three';
import {ConvexGeometry} from 'three/addons/geometries/ConvexGeometry.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {pbrGLSL} from '../../render/pbr';
import {lookFinish} from '../../render/sceneLook';
import {BLADE_RADIUS} from '../swords/blades';
import {f,flickerGLSL,focusVarying,frameGLSL,sectionAxes,visibilityGLSL} from './bladeShader';
import {studioGLSL} from './finish';

/**
 * The two solid blades: the forged longsword (`steel`) and the cut crystal (`crystal`). Each is one closed,
 * convex body with real facets plus a glow shell in the hand colour, so a style costs two draws like the energy
 * blades. Bodies are authored like the other blades (heights under 0.5 are metres above the emitter, from 0.5 up
 * 1 − metres below the tip) with x across the width and z out of the flat. A convex body shows each pixel once
 * without writing depth, so targets stay readable through it exactly as through the beam.
 */
export type SolidPart='steel'|'steelGlow'|'crystal'|'crystalGlow';
export const solidParts:readonly SolidPart[]=['steel','steelGlow','crystal','crystalGlow'];
const R=BLADE_RADIUS;
const smooth=(a:number,b:number,x:number)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t);};

/** Forged blade, metres. The body starts inside the guard; the point is an ogive over the last `point` metres. */
export const steelShape={start:.041,width:R,shoulder:.0385,thick:.0168,ridge:.0156,point:.17,fuller:.0150,fullerEnd:.0130,fullerTaper:.27,fullerStop:.185,
  guardLow:.022,guardHigh:.047,neck:.0165} as const;
const B=steelShape;
/** Half-width, half-thickness and fuller half-width at u metres above the emitter of a blade of length L. */
export function steelSection(u:number,L=1){
  const d=Math.max(0,L-u),k=Math.min(1,Math.max(0,(u-B.start)/(L-B.point-B.start)));
  const tip=(p:number)=>d>=B.point?1:Math.sin(Math.PI/2*Math.pow(d/B.point,p));
  const run=Math.min(1,Math.max(0,(d-B.fullerStop)/(B.fullerTaper-B.fullerStop)));
  return {width:(B.width+(B.shoulder-B.width)*k)*tip(.86),thick:(B.thick+(B.ridge-B.thick)*k)*tip(.62),
    fuller:(B.fuller+(B.fullerEnd-B.fuller)*k)*Math.sqrt(1-(1-run)**2)};
}
/** Crystal rings [authored height, half-width, half-thickness]; a concave profile, so every ring reaches the hull. */
export const crystalRings:readonly (readonly [number,number,number])[]=[
  [0,.0180,.0165],[.055,.0350,.0225],[.190,.0405,.0250],[.36,R,.0262],
  [.62,.0405,.0258],[.785,.0355,.0230],[.905,.0232,.0160],[1,0,0]];

/** Copies of a part drawn before (1) and after (2) the blade body; the vertex shader keeps the one that sorts right. */
interface Piece{geometry:T.BufferGeometry;kind:number;copy:number}
/** Joins the pieces: `part` = (kind, copy), `rim` = metres to the three edges of the triangle. */
function assemble(pieces:Piece[]){
  const ready=pieces.map(({geometry,kind,copy})=>{
    const g=geometry.index?geometry.toNonIndexed():geometry.clone(),p=g.getAttribute('position'),n=p.count;
    g.deleteAttribute('uv');
    const part=new Float32Array(n*2),rim=new Float32Array(n*3),a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3(),e=new T.Vector3();
    for(let i=0;i<n;i+=3){
      a.fromBufferAttribute(p,i);b.fromBufferAttribute(p,i+1);c.fromBufferAttribute(p,i+2);
      const area=e.subVectors(b,a).cross(c.clone().sub(a)).length();
      [b.distanceTo(c),c.distanceTo(a),a.distanceTo(b)].forEach((side,k)=>{rim[(i+k)*3+k]=area/Math.max(1e-6,side);});
      for(let k=0;k<3;k++){part[(i+k)*2]=kind;part[(i+k)*2+1]=copy;}
    }
    g.setAttribute('part',new T.BufferAttribute(part,2));g.setAttribute('rim',new T.BufferAttribute(rim,3));return g;
  });
  const out=mergeGeometries(ready)!;for(const g of ready)g.dispose();for(const p of new Set(pieces.map(p=>p.geometry)))p.dispose();
  return out;
}
function steelBody(){
  // Rings up the blade: a hexagonal section (two flats that hold the fuller, four ground bevels) that closes to a
  // diamond and then to the point. Normals follow the ring profile lengthwise and break at the section's edges.
  const rings=[B.start,.20,.42,1-B.fullerTaper,1-.225,1-B.fullerStop,1-B.point,1-.125,1-.085,1-.05,1-.022,1];
  const corners=(u:number)=>{const {width:w,thick:t,fuller:q}=steelSection(u);return [[w,0],[q,t],[-q,t],[-w,0],[-q,-t],[q,-t]].map(([x,z])=>new T.Vector3(x,u,z));};
  const grid=rings.map(corners),position:number[]=[],normal:number[]=[];
  // The normal of side k at ring j, from the ring's own section and the blade's slope there.
  const facing=(j:number,k:number)=>{
    const h=.004,u=Math.min(1-h,Math.max(B.start,rings[j])),a=corners(u),lo=corners(u-h),hi=corners(u+h),q=(k+1)%6;
    let across=new T.Vector3().subVectors(a[q],a[k]);
    if(across.length()<1e-5)across=new T.Vector3(k===1?-1:1,0,0);
    const along=new T.Vector3().addVectors(hi[k],hi[q]).sub(lo[k]).sub(lo[q]);
    return new T.Vector3().crossVectors(along,across).normalize();
  };
  for(let j=0;j+1<rings.length;j++)for(let k=0;k<6;k++){
    const q=(k+1)%6,quad:[number,number][]=[[j,k],[j+1,k],[j+1,q],[j,k],[j+1,q],[j,q]];
    for(const t of [quad.slice(0,3),quad.slice(3)]){
      const [a,b,c]=t.map(([r,s])=>grid[r][s]),face=new T.Vector3().subVectors(b,a).cross(new T.Vector3().subVectors(c,a));
      if(face.lengthSq()<1e-14)continue;
      const out=facing(t[0][0],k),flip=face.dot(out)<0,order=flip?[t[0],t[2],t[1]]:t;
      for(const [r,s] of order){const p=grid[r][s],n=facing(r,k);position.push(p.x,p.y,p.z);normal.push(n.x,n.y,n.z);}
    }
  }
  const blade=new T.BufferGeometry();
  blade.setAttribute('position',new T.Float32BufferAttribute(position,3));blade.setAttribute('normal',new T.Float32BufferAttribute(normal,3));
  // A short forged guard seated on the emitter's three prongs, and the lit neck between the prongs.
  const points:T.Vector3[]=[];
  for(const x of [-1,1])for(const z of [-1,1]){
    points.push(new T.Vector3(x*.020,B.guardLow+.002,z*.021),new T.Vector3(x*.013,B.guardLow,z*.013),new T.Vector3(x*.028,B.guardLow+.008,z*.0255),
      new T.Vector3(x*.030,B.guardHigh-.007,z*.0245),new T.Vector3(x*.024,B.guardHigh,z*.0195),
      new T.Vector3(x*.062,.034,z*.0075),new T.Vector3(x*.0635,.041,z*.0060));
  }
  const guard=new ConvexGeometry(points),neck=new T.CylinderGeometry(B.neck,B.neck,B.guardLow+.004,10,1,true).translate(0,(B.guardLow+.004)/2,0);
  return assemble([{geometry:neck,kind:0,copy:1},{geometry:guard,kind:1,copy:1},{geometry:blade,kind:2,copy:0},{geometry:guard,kind:1,copy:2},{geometry:neck,kind:0,copy:2}]);
}
function crystalBody(){
  // Six corners a ring, turned by half a step on every other ring and jittered: the hull of them is one closed gem
  // with long irregular facets. Two corners of every other ring sit on the edges, so the full width is reached.
  let state=0x3d91;const rand=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296-.5;};
  const points:T.Vector3[]=[];
  crystalRings.forEach(([u,w,t],j)=>{
    if(!w){points.push(new T.Vector3(0,u,0));return;}
    for(let k=0;k<6;k++){
      const a=(k+(j%2?.5:0))*Math.PI/3,edge=j%2===0&&k%3===0,turn=edge?0:a+rand()*.42;
      const angle=edge?a:turn,grow=1/Math.max(.93,Math.abs(Math.cos(angle)));
      points.push(new T.Vector3(w*Math.cos(angle)*(j%2?Math.min(1.12,grow):1),u+(j?rand()*.030*(j>5?.3:1):0),t*Math.sin(angle)));
    }
  });
  return assemble([{geometry:new ConvexGeometry(points),kind:2,copy:0}]);
}
/** The glow shell: narrow at the emitter, `radius` wide along the blade and closed 45 mm past the tip. */
const shell={start:-.012,radius:.076,bloom:.060,base:.06,length:.105} as const;
const shellAt=(u:number)=>.024+(shell.radius-.024)*smooth(shell.start,shell.bloom,u);
function glowBody(){
  const rings=[shell.start,.006,.024,.042,shell.bloom].map(u=>new T.Vector2(shellAt(u),u));
  for(const deg of [0,25,45,65,80,90]){const a=deg*Math.PI/180;rings.push(new T.Vector2(shell.radius*Math.cos(a),1-shell.base+shell.length*Math.sin(a)));}
  return new T.LatheGeometry(rings,12);
}
export const solidGeometry=(part:SolidPart)=>part==='steel'?steelBody():part==='crystal'?crystalBody():glowBody();

const bodyVertex=`attribute float handIndex;attribute vec2 part;attribute vec3 rim;
varying vec3 P,across,face,X,B,Nb,E;varying float L,h,kind;
${focusVarying}
void main(){
  mat4 m=modelMatrix*instanceMatrix;
  L=max(1e-4,length(m[1].xyz));X=m[1].xyz/L;h=handIndex;kind=part.x;
  ${sectionAxes}
  vec3 A=m[3].xyz,p=position;p.y=p.y<.5?p.y:max(${f(B.start+.002)},L-1.+p.y);
  vec3 centre=(viewMatrix*vec4(A+X*p.y,1.)).xyz;
  focus=vec4(centre.xy,-centre.z,clamp(-centre.z*.90,.20,1.));
  // The guard and the neck belong to the hilt, which keeps its size near the eye.
  float grow=kind<1.5?clamp(-centre.z*1.6,.72,1.):focus.w;
  // Guard and neck come twice, before and after the blade. The plane between two parts decides from which side
  // this eye looks, so the order is right for either hand and either eye without sorting or depth.
  if(part.y>.5){
    float past=step(kind<.5?${f(B.guardLow+.004)}:${f(B.guardHigh-.004)},dot(cameraPosition-A,X));
    if((part.y<1.5)!=(past>.5))p=vec3(0.);
  }
  B=p;Nb=normal;E=rim;
  P=A+X*p.y+(across*p.x+face*p.z)*grow;
  gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);
}`;
const bodyHead=`${pbrGLSL}
${studioGLSL}
uniform vec3 mint,coral,mintLight,coralLight;uniform float seconds;uniform vec3 swing[2];uniform sampler2D noise;
varying vec3 P,across,face,X,B,Nb,E;varying float L,h,kind;
${focusVarying}
${visibilityGLSL(.44)}
vec3 world(vec3 d){return normalize(d.x*across+d.y*X+d.z*face);}
vec3 section(vec3 d){return vec3(dot(d,across),dot(d,X),dot(d,face));}
// The studio metal of lit(), with the reflection's pixel footprint taken from the eye ray alone: derivatives of the
// reflection itself jump at a ground edge and would leave a dotted line there.
vec3 forged(vec3 metal,vec3 n,vec3 r,float nv,float rough,float ao,float cardGain,float footprint){
  vec3 F=metal+(1.-metal)*pow5(1.-nv);
  vec3 spec=reflectedSky(r,rough)*(1.-.36*rough)+cards(r,rough,footprint)*cardGain*(1.-.5*rough);
  return spec*F*ao+lookRim*pow(1.-nv,4.)*(.035+.38*nightAmount)*ao;
}
float speedOf(){return clamp(length(h<.5?swing[0]:swing[1])/7.,0.,1.);}
`;
// Reflections are scene light and go through the place's tone curve. The hand's own light does not: it is mixed in
// as a display colour, like the energy blades, so mint stays mint and coral coral in every place.
const half=(a:number,b:number)=>`mix(${f(a)},${f(b)},along)`;
export const solidFragment:Record<SolidPart,string>={
  // Ground steel. The section is known exactly, so the fuller, the ridge and the cutting edge are drawn from the
  // distance to the axis: crisp at any range, averaged over the pixel when small.
  steel:`${bodyHead}
void main(){
  studioTone=mix(vec3(1.),vec3(.62,.68,.78),nightAmount);
  vec3 dye=mix(mint,coral,h),v=normalize(cameraPosition-P),vb=section(v),n=normalize(Nb);
  float u=B.y,x=B.x,ax=abs(x),sgn=n.x<0.?-1.:1.,power=1.+.45*speedOf(),fx=fwidth(x),alpha=visibility(),ray=.012+2.*length(fwidth(v));
  vec3 glow=mix(mintLight,coralLight,h),light=glow,c;float lamp=0.;
  if(kind<.5){
    // The neck between the prongs: the light that feeds the fuller.
    float nv=max(0.,dot(world(n),v));
    c=vec3(0.);lamp=1.;light=mix(glow,vec3(1.),.72*smoothstep(.45,1.,nv));
  }else if(kind<1.5){
    vec3 nw=world(n),r=reflect(-v,nw);float nv=max(.001,dot(nw,v));
    float rimD=min(E.x,min(E.y,E.z));
    c=forged(vec3(.36,.38,.41),nw,r,nv,.24,.95,1.,ray)+vec3(.05,.055,.06)*(.5+.5*nw.y);
    c+=dye*.34*(1.-smoothstep(.004,.022,length(vec2(ax,.6*B.z))-.018))*smoothstep(${f(B.guardHigh-.016)},${f(B.guardHigh)},u);
  }else{
    float d=max(0.,L-u),along=clamp((u-${f(B.start)})/(L-${f(B.point+B.start)}),0.,1.);
    float point=d<${f(B.point)}?sin(1.5707963*pow(d/${f(B.point)},.86)):1.;
    float w=${half(B.width,B.shoulder)}*point;
    float run=clamp((d-${f(B.fullerStop)})/${f(B.fullerTaper-B.fullerStop)},0.,1.),groove=${half(B.fuller,B.fullerEnd)}*sqrt(max(0.,1.-(1.-run)*(1.-run)));
    // Which side of the section: the flat that carries the fuller, or a bevel ground out to the edge.
    float flatSide=run>0.?coverage(ax-groove,2.*fx):0.,bevel=clamp((ax-groove)/max(1e-4,w-groove),0.,1.);
    // Forging leaves the faces a little uneven, so a highlight runs along the blade instead of flashing whole.
    vec4 grain=texture2D(noise,vec2(u*1.3+h*.4,x*5.+(B.z<0.?.5:0.)));
    vec3 wave=vec3(.055*(grain.r-.5),.17*(grain.b-.5)+.020*sin(u*17.+ax*40.),0.);
    vec3 nb=n;
    // Hollow-ground: the bevel turns outward toward the edge. The last millimetres are honed steeper and brighter.
    float hone=1.-smoothstep(-fx,fx+.0016,w-ax-.0040);
    nb.x+=sgn*(mix(-.16,.20,bevel)+hone*.62)*(1.-flatSide);
    nb=normalize(nb+wave*(1.-.6*hone));
    // Never past the horizon: a honed edge seen from behind would mirror a single stray pixel of sky.
    vec3 nw=world(nb);float shy=.16-dot(nw,v);if(shy>0.)nw=normalize(nw+v*shy);
    vec3 r=reflect(-v,nw);float nv=max(.001,dot(nw,v));
    float satin=texture2D(noise,vec2(u*.9,x*44.)).a;
    float rough=mix(.27+.12*(satin-.5),.10,hone);
    vec3 metal=mix(vec3(.47,.50,.54),vec3(.78,.80,.83),hone);
    c=forged(metal,nw,r,nv,rough,1.,mix(1.05,1.35,hone),ray);
    // Polished steel mirrors a room, so it needs its dark side: faces turned to the ground fall off.
    c*=mix(.34,1.08,smoothstep(-.35,.55,r.y+.45*(grain.g-.5)));
    c+=vec3(.036,.041,.049)*(.75+.5*grain.g);
    // The hand's light from the fuller washes over the ground faces, and the honed edge catches it.
    float wash=exp(-max(0.,ax-groove)/.0050)*smoothstep(0.,.35,run);
    c+=dye*.42*wash*power*(1.-flatSide);
    lamp=hone*.38;light=mix(glow,vec3(1.),.45);
    // The fuller: a round-bottomed groove with a rod of light lying 6 mm deep, so it shifts as the blade turns.
    if(flatSide>0.){
      float deep=.0060*sqrt(max(0.,1.-pow(min(1.,ax/max(1e-4,groove)),2.))),gx=x-vb.x/max(.30,abs(vb.z))*deep,q=clamp(x/max(1e-4,groove),-1.,1.);
      vec3 gn=world(normalize(vec3(-.95*q*abs(q),wave.y,B.z<0.?-1.:1.)));float gv=max(.001,dot(gn,v));
      vec3 wall=forged(vec3(.30,.32,.35),gn,reflect(-v,gn),gv,.20,.62,.9,ray);
      float rod=groove*.74,line=pipeW(gx,rod,fx),heart=1.-smoothstep(.15,1.,abs(gx)/max(1e-4,rod));
      float flow=.94+.10*texture2D(noise,vec2(u*2.2-seconds*.55,.37)).r;
      vec3 well=wall+dye*.62*exp(-max(0.,abs(gx)-rod)/.0030)*power;
      // A bright lip where the groove breaks the flat.
      well+=vec3(.55,.58,.62)*pipeW(ax-groove+.0007,.0007,fx)*(.45+.55*max(0.,nw.y))*studioTone;
      c=mix(c,well,flatSide);
      lamp=mix(lamp,line,flatSide);light=mix(light,min(vec3(1.),mix(glow*1.04,vec3(1.),min(.95,.72*heart*heart*power))*flow),flatSide);
    }
  }
  gl_FragColor=vec4(c,alpha);${lookFinish}
  gl_FragColor.rgb=mix(gl_FragColor.rgb,light,lamp);
}`,
  // The gem: each facet refracts the eye's ray once. Inside it meets a glowing heart along the axis, veins that
  // grow from it and the far facets, each with its own brightness, seen through this one.
  crystal:`${bodyHead}
const vec3 back[6]=vec3[6](vec3(.985,.10,.17),vec3(.40,-.16,.90),vec3(-.52,.13,.84),vec3(-.99,-.09,-.12),vec3(-.36,.17,-.92),vec3(.55,-.12,-.83));
void main(){
  studioTone=mix(vec3(1.),vec3(.62,.68,.78),nightAmount);
  vec3 dye=mix(mint,coral,h),hue=mix(mintLight,coralLight,h),deep=hue*hue,v=normalize(cameraPosition-P),n=normalize(Nb),vb=section(v);
  float power=speedOf(),u=B.y,alpha=visibility();
  vec3 nw=world(n);float nv=max(.001,dot(nw,v)),F=.012+.45*pow5(1.-nv);
  vec3 r=reflect(-v,nw),t=refract(-vb,n,.64);
  float px=length(fwidth(B));
  // Taper of the body here, for the far facets and the heart.
  float d=max(0.,L-u),body=mix(.42,1.,smoothstep(0.,.07,u))*(1.-pow(1.-clamp(d/.30,0.,1.),2.4));
  // Far facets: six planes that lean by a different amount in every length of the blade.
  float reach=9.,second=9.;int hit=0;float cell=floor(u/.135+.37*n.x);
  for(int i=0;i<6;i++){
    vec3 q=back[i];q.y*=1.+1.6*sin(cell*2.4+float(i)*1.9);
    float s=(mix(.0215,.0375,abs(q.x))*body-dot(q.xz,B.xz)-q.y*(u-(cell+.5-.37*n.x)*.135))/max(1e-3,dot(q,t));
    if(dot(q,t)>1e-3){s=max(0.,s);if(s<reach){second=reach;reach=s;hit=i;}else second=min(second,s);}
  }
  float tier=fract(float(hit)*.618+cell*.377+.13);
  float fold=1.-smoothstep(0.,.0032+2.*px,second-reach);
  // The heart: the closest pass of the refracted ray to the axis.
  float tt=max(1e-4,dot(t.xz,t.xz)),go=clamp(-dot(B.xz,t.xz)/tt,0.,.09);vec3 pass=B+t*go;
  float miss=length(pass.xz),hu=pass.y,beat=.86+.14*sin(hu*31.-seconds*2.6)*sin(hu*13.+seconds*1.1);
  float thick=.0060*body*beat;
  float heart=thick*thick/(miss*miss+thick*thick+px*px),glow=exp(-miss/(.012*body));
  // Veins: thin iso-lines of the noise tile on the plane through the axis, brighter near the heart.
  float lateral=dot(pass.xz,normalize(vec2(-t.z,t.x)+1e-5));
  vec2 vuv=vec2(hu*2.1+h*.31,lateral*9.+.21*sin(hu*9.));
  vec4 tile=texture2D(noise,vuv);float level=tile.r*.62+tile.g*.38-.5,lw=fwidth(level);
  float vein=pipeW(level,.012,lw)*exp(-miss/.030)*(1.-smoothstep(.10,.32,lw));
  vec3 gem=mix(deep*.60,hue,tier*tier)*(.55+.40*tier);
  gem=mix(gem,mix(hue,vec3(1.),.25),fold*.30);
  gem=mix(gem,hue*1.05,clamp(glow*.90,0.,1.));
  gem=mix(gem,mix(hue,vec3(1.),.45),vein*(.45+.45*power));
  gem=mix(gem,mix(hue,vec3(1.),.80),smoothstep(.30,.92,heart)*(.88+.12*power));
  // Each facet takes the light as one plane, so the cut reads from across the room.
  float plane=dot(nw,KEY)*.5+.5;gem*=.66+.60*plane*plane+.14*sin(dot(n,vec3(41.,17.,29.)));
  gem=mix(gem,mix(hue,vec3(1.),.42),smoothstep(.86,.97,plane)*.55);
  // The polished skin mirrors the place over it; the facet edges are bright bevels.
  vec3 c=(cards(r,.015,.012+2.*length(fwidth(v)))*1.6+reflectedSky(r,.04)*.8)*F;
  float edgeD=min(E.x,min(E.y,E.z)),edge=pipeW(edgeD,.0013,fwidth(edgeD));
  gem=mix(gem*(1.-.55*F),mix(hue,vec3(1.),.55+.25*max(0.,nw.y)),edge*.80);
  gem+=hue*pow(1.-nv,3.)*.22;
  // Glints: four-point stars at fixed places in the gem. A few wake at rest, most of them in a fast swing.
  vec2 g=vec2(u/.062,(n.x*B.z-n.z*B.x)/.040);vec2 id=vec2(floor(g.x),floor(n.x*7.+n.z*3.));
  float seed=hash1(id.x*1.7+id.y*5.3+h*11.),slot=seconds*(1.1+.9*seed)+seed*9.,phase=fract(slot),pick=hash1(floor(slot)+seed*37.);
  float awake=step(1.-mix(.20,.92,power),pick)*smoothstep(0.,.12,phase)*(1.-smoothstep(.18,.55,phase));
  if(awake>0.){
    vec2 q=vec2((fract(g.x)-.5)*.062-.018*(seed-.5),(g.y)*.040-.012*(pick-.5)),w=vec2(length(vec2(dFdx(q.x),dFdy(q.x))),length(vec2(dFdx(q.y),dFdy(q.y))));
    float star=bell(q.x,.0022,w.x)*bell(q.y,.0022,w.y)*2.4+bell(q.y,.0009,w.y)*max(0.,1.-abs(q.x)/.024)+bell(q.x,.0009,w.x)*max(0.,1.-abs(q.y)/.016);
    gem=mix(gem,vec3(1.),clamp(star*awake*(.9+.6*power),0.,1.));
  }
  gl_FragColor=vec4(c,alpha*.96);${lookFinish}
  gl_FragColor.rgb=1.-(1.-clamp(gl_FragColor.rgb,0.,1.))*(1.-clamp(gem,0.,1.));
}`,
  // The hand's light around the silhouette, from the section as this eye sees it: display colours, premultiplied.
  steelGlow:glowFragment(`float d=max(0.,L-u),along=clamp((u-${f(B.start)})/(L-${f(B.point+B.start)}),0.,1.);
  float point=d<${f(B.point)}?sin(1.5707963*pow(d/${f(B.point)},.86)):1.;
  float edge=max(${half(B.width,B.shoulder)}*point*abs(sx),${half(B.fuller,B.fullerEnd)}*point*abs(sx)+${half(B.thick,B.ridge)}*point*abs(sz));`,.72,.64,B.guardHigh-.010),
  crystalGlow:glowFragment(`float d=max(0.,L-u),body=mix(.44,1.,smoothstep(0.,.075,u))*(1.-pow(1.-clamp(d/.30,0.,1.),2.4));
  float edge=.94*body*length(vec2(${f(R)}*sx,.0262*sz));`,.74,.62,-.006,.009),
};
function glowFragment(edge:string,light:number,cover:number,start:number,inner=.004){
  return `${frameGLSL}
varying vec3 across,face;
void main(){
  float u,s;frame(u,s);
  float sx=dot(side,across),sz=dot(side,face);
  ${edge}
  float over=max(0.,u-L),dist=length(vec2(max(0.,abs(s)-edge),over)),inside=smoothstep(-${f(inner)},.0015,over>0.?dist:abs(s)-edge);
  float base=L-${f(shell.base)},wall=u>base?${f(shell.radius)}:.024+${f(shell.radius-.024)}*smoothstep(${f(shell.start)},${f(shell.bloom)},u);
  float rim=length(vec2(s/wall,max(0.,u-base)/${f(shell.length)}));
  float glow=exp(-dist/.0135)*inside*(1.-smoothstep(.62,.90,rim))*smoothstep(${f(start)},${f(start+.016)},u);
  vec3 dye=mix(mint,coral,h);
  gl_FragColor=vec4(dye*(${f(light)}*glow)*${flickerGLSL},${f(cover)}*glow)*visibility();
}`;
}

/** The material of one part. Bodies are lit by the place (the finish's shared lighting uniforms); glows are light. */
export function solidMaterial(part:SolidPart,lighting:Record<string,T.IUniform>,blades:Record<string,T.IUniform>,glowVertex:string){
  const body=part==='steel'||part==='crystal';
  const m=body?new T.ShaderMaterial({uniforms:{...lighting,mintLight:blades.mint,coralLight:blades.coral,seconds:blades.seconds,swing:blades.swing,noise:blades.noise},
      vertexShader:bodyVertex,fragmentShader:solidFragment[part],transparent:true,depthWrite:false})
    :new T.ShaderMaterial({uniforms:blades,vertexShader:glowVertex,fragmentShader:solidFragment[part],defines:{SOLID:''},transparent:true,depthWrite:false,
      blending:T.CustomBlending,blendSrc:T.OneFactor,blendDst:T.OneMinusSrcAlphaFactor,blendSrcAlpha:T.OneFactor,blendDstAlpha:T.OneMinusSrcAlphaFactor});
  m.customProgramCacheKey=()=>'sword-blade-'+part;
  return m;
}
