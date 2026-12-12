import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {CONE_PROTRUSION,CORE_RADIUS, type NoteKind} from './types';
import {BLADE_RADIUS} from '../swords/blades';

// Surface IDs are shared by the note, pieces and hilt. Parts with different
// finishes stay in one draw. The side attribute is the rigid jaw / bead half.
export const surface = {gel:0, cut:1, jacket:2, lip:3, gasket:4, brass:5, grip:6, emitter:7, blade:8, guard:9} as const;
type Point = [number, number]; // axial height, radius
type Course = [number, number, number]; // height, radius, material of preceding strip
const tau = Math.PI*2;

/**
 * Every vertex also carries two alternate shapes (posB/nrmB, posC/nrmC) that the vertex shader picks per
 * instance, so one draw holds every finish with its own silhouette. On bead parts B is the plasma glass and
 * C the cut crystal; on cone parts B is the rune basalt and C the lacquer. Only the vertex count must match.
 */
type Alternates = readonly [T.BufferGeometry, T.BufferGeometry];
const flat = (source:T.BufferGeometry) => {const g=source.index?source.toNonIndexed():source;if(g!==source)source.dispose();return g;};
/**
 * The role attribute packs the surface role of each of the three shapes: base + 16 × B + 256 × C.
 * A part whose role does not change with the finish stores 273 × role.
 */
export const packRole=(a:number,b=a,c=a)=>a+16*b+256*c;
/** Added to a bead skin's role when a cone covers its upper half. */
export const HOODED=4096;
class Parts {
  private pieces:T.BufferGeometry[]=[];
  add(source:T.BufferGeometry, role:number|Float32Array, side=0, alt?:Alternates) {
    const g=flat(source);
    g.deleteAttribute('uv');
    const count=g.getAttribute('position').count;
    if(typeof role!=='number'&&role.length!==count)throw Error('role count');
    g.setAttribute('role',new T.Float32BufferAttribute(typeof role==='number'?new Float32Array(count).fill(packRole(role)):role,1));
    g.setAttribute('partSide',new T.Float32BufferAttribute(new Float32Array(count).fill(side),1));
    ['B','C'].forEach((name,i)=>{
      const a=alt?flat(alt[i]):g;
      if(a.getAttribute('position').count!==count)throw Error('alternate shape vertex count');
      g.setAttribute('pos'+name,a.getAttribute('position').clone());
      g.setAttribute('nrm'+name,a.getAttribute('normal').clone());
      if(a!==g)a.dispose();
    });
    this.pieces.push(g);
  }
  finish(){
    const result=mergeGeometries(this.pieces)!;
    this.pieces.forEach(g=>g.dispose());
    return result;
  }
}
/** Gives any geometry the alternate-shape attributes as copies of itself (hilt, droplets). */
export function withAlternates(g:T.BufferGeometry){
  // Droplets and other single-shape parts: role 0 (gel) unless the caller sets one.
  for(const name of ['B','C']){g.setAttribute('pos'+name,g.getAttribute('position').clone());g.setAttribute('nrm'+name,g.getAttribute('normal').clone());}
  return g;
}
const geometryOf=(position:number[],normal:number[])=>{
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(position,3));g.setAttribute('normal',new T.Float32BufferAttribute(normal,3));
  return g;
};

/**
 * One turned profile per finish. A strip's smoothing group (one per row, -1 = faceted) shares vertex
 * normals with neighbours of the same group, around the turn and along the profile, so plates read as
 * forged curved panels, lacquer as one glossy surface, and bevels keep their crisp light-catching break.
 */
interface Turning {rows:Course[]; groups:number[]}
function jacket(b:Parts, turns:readonly [Turning,Turning,Turning], sectors:number, side:number, gap:number, tilt:number) {
  const shapes=turns.map(({rows,groups})=>{
    const point=([y,r]:Point|Course, step:number)=>{
      const a=step*Math.PI/sectors,z=r*Math.cos(a);
      return new T.Vector3(side*(r*Math.sin(a)+gap*Math.min(1,r/.045)),y+tilt*z,z);
    };
    const grid=rows.map(row=>Array.from({length:sectors+1},(_,k)=>point(row,k)));
    const face=(j:number,k:number)=>{
      const a=grid[j-1][k],c=grid[j-1][k+1],d=grid[j][k+1];
      const n=new T.Vector3().subVectors(c,a).cross(new T.Vector3().subVectors(d,a));
      if(n.lengthSq()<1e-14)n.subVectors(grid[j][k],a).cross(new T.Vector3().subVectors(d,a));
      return n.normalize().multiplyScalar(side<0?-1:1);
    };
    const faces=rows.map((_,j)=>j?Array.from({length:sectors},(_,k)=>face(j,k)):[]);
    // Vertex normal at row j / sector k for a quad of strip `strip`.
    const vertex=(strip:number,j:number,k:number,flatNormal:T.Vector3)=>{
      const g=groups[strip];
      if(g<0)return flatNormal;
      const sum=new T.Vector3();
      for(const s of [j,j+1])if(s>0&&s<rows.length&&groups[s]===g)for(const q of [k-1,k])if(q>=0&&q<sectors)sum.add(faces[s][q]);
      return sum.lengthSq()>1e-12?sum.normalize():flatNormal;
    };
    const position:number[]=[],normal:number[]=[],roles:number[]=[];
    for(let j=1;j<rows.length;j++)for(let k=0;k<sectors;k++){
      const corners:[number,number][]=[[j-1,k],[j-1,k+1],[j,k+1],[j-1,k],[j,k+1],[j,k]];
      const order=side<0?[0,2,1,3,5,4]:[0,1,2,3,4,5];
      for(const o of order){const [jj,kk]=corners[o],p=grid[jj][kk],n=vertex(j,jj,kk,faces[j][k]);position.push(p.x,p.y,p.z);normal.push(n.x,n.y,n.z);roles.push(rows[j][2]);}
    }
    // Triangulate the profile in (r,y) so a concave hollow jaw has a real cut face.
    const walls:number[]=[],wallNormals:number[]=[];
    const contour=rows.slice(0,-1).map(([y,r])=>new T.Vector2(r,y));
    for(const tri of T.ShapeUtils.triangulateShape(contour,[]))for(const k of [0,sectors]){
      const pts=tri.map(i=>point(rows[i],k));
      const n=new T.Vector3().subVectors(pts[1],pts[0]).cross(new T.Vector3().subVectors(pts[2],pts[0]));
      if(n.x*side>0){pts.reverse();n.negate();}
      n.normalize();
      for(const p of pts){walls.push(p.x,p.y,p.z);wallNormals.push(n.x,n.y,n.z);}
    }
    return {skin:geometryOf(position,normal),walls:geometryOf(walls,wallNormals),roles};
  });
  // Each finish keys its own materials on its own rows; vertex i is the same slot in all three skins.
  const [ra,rb,rc]=shapes.map(s=>s.roles);
  b.add(shapes[0].skin,Float32Array.from(ra,(r,i)=>packRole(r,rb[i],rc[i])),side,[shapes[1].skin,shapes[2].skin]);
  b.add(shapes[0].walls,surface.gasket,side,[shapes[1].walls,shapes[2].walls]);
}
/** Height above which the jacket is the cone; the shoulder, slit and fasteners sit below it. */
const CONE_BASE=.04;
/**
 * Compress the cone above its shoulder so the tip's protrusion beyond the sphere becomes
 * CONE_PROTRUSION of what the profile authored. Rows keep their radii and order.
 */
export function shortenCone(rows:Course[],sphere:number):Course[]{
  const tip=Math.max(...rows.map(([y])=>y));
  const target=sphere+(tip-sphere)*CONE_PROTRUSION,k=(target-CONE_BASE)/(tip-CONE_BASE);
  return rows.map(([y,r,role]):Course=>[y>CONE_BASE?CONE_BASE+(y-CONE_BASE)*k:y,r,role]);
}

const {lip:L,jacket:M,gasket:G,brass:B}=surface;
/**
 * The three directional cone profiles, authored before shortenCone and sharing the apex at .264 and the
 * inner hollow, so judging size and tip stay identical. Each has 22 rows; groups are smoothing groups.
 */
export const coneProfiles:Record<'steel'|'rune'|'lacquer',Turning>={
  // Forged armour: base collar with a recessed light-line channel, then three shingled plates whose
  // proud lower edges catch the light, and a tip cap.
  steel:{rows:[[-.021,.101,G],[-.020,.110,L],[-.015,.118,L],[-.006,.120,M],[-.003,.1155,G],[.003,.1155,B],[.006,.121,L],[.019,.119,M],[.027,.112,L],
    [.068,.0975,M],[.106,.0812,M],[.107,.0880,G],[.112,.0884,L],[.150,.0610,M],[.180,.0428,M],[.181,.0486,G],[.186,.0488,L],[.236,.0150,M],
    [.264,.002,L],[.218,.006,G],[.014,.105,G],[-.021,.101,G]],
    groups:[-1,1,2,3,4,5,6,7,8,9,9,10,11,12,12,13,14,15,16,-1,-1,-1]},
  // Hewn basalt: a heavy plinth, a tall recessed band for the glowing glyphs under a chipped lip, then
  // chunky faces to a blunt tip.
  rune:{rows:[[-.021,.101,G],[-.020,.112,L],[-.013,.1225,L],[-.005,.1235,M],[-.001,.1178,G],[.003,.1163,B],[.036,.1118,B],[.040,.1182,L],[.048,.1146,L],
    [.070,.1035,M],[.094,.0915,M],[.099,.0878,L],[.130,.0695,M],[.160,.0535,M],[.175,.0455,L],[.200,.0335,M],[.225,.0212,M],[.248,.0104,L],
    [.264,.003,L],[.218,.0065,G],[.014,.105,G],[-.021,.101,G]],
    groups:Array(22).fill(-1)},
  // Black lacquer: a tall gold band at the rim, one smooth ogee body for the inlay, a gold ferrule at the tip.
  lacquer:{rows:[[-.021,.101,G],[-.020,.110,B],[-.015,.1168,B],[-.005,.1192,B],[-.002,.1166,G],[.002,.1180,M],[.012,.1190,M],[.026,.1170,M],[.040,.1110,M],
    [.060,.1012,M],[.085,.0925,M],[.110,.0795,M],[.135,.0590,M],[.160,.0398,M],[.185,.0268,M],[.205,.0182,M],[.222,.0122,B],[.238,.0084,B],
    [.264,.002,B],[.218,.0065,G],[.014,.105,G],[-.021,.101,G]],
    groups:[-1,1,1,1,-1,2,2,2,2,2,2,2,2,2,2,2,3,3,3,-1,-1,-1]},
};

/**
 * The cut crystal: 34 irregular facets, each a plane [direction x, y, z, distance in sphere radii]. The
 * directions are a jittered Fibonacci sphere and the distances vary, so facets differ in size and tilt;
 * the furthest corner sits at 1.03 radii. The shader finds the same facet with the same brute-force search.
 */
export const gemFacets:readonly (readonly [number,number,number,number])[]=[
  [0.0489,0.9936,0.1019,0.8861],[-0.2954,0.9304,0.2171,0.8928],[0.0064,0.9306,-0.3660,0.9062],[0.2936,0.8240,0.4846,0.9096],
  [-0.7895,0.6121,0.0442,0.8888],[0.5588,0.7834,-0.2721,0.9098],[-0.2928,0.6391,0.7112,0.8846],[-0.5116,0.5298,-0.6764,0.9203],
  [0.8075,0.4354,0.3979,0.9091],[-0.7862,0.4503,0.4232,0.9213],[0.2902,0.5377,-0.7916,0.9174],[0.2271,0.3229,0.9188,0.8947],
  [-0.9172,0.1489,-0.3697,0.8924],[0.9763,0.1844,-0.1137,0.9217],[-0.5782,0.1387,0.8040,0.8868],[-0.1230,0.0999,-0.9874,0.9061],
  [0.8482,0.0164,0.5294,0.8967],[-0.9951,-0.0869,0.0467,0.9275],[0.7143,-0.0668,-0.6966,0.8881],[0.0284,-0.2138,0.9765,0.9229],
  [-0.6370,-0.1315,-0.7596,0.8960],[0.8956,-0.3987,0.1975,0.9082],[-0.7372,-0.4330,0.5186,0.9019],[0.3466,-0.4130,-0.8422,0.8820],
  [0.2939,-0.5816,0.7585,0.8719],[-0.7673,-0.5707,-0.2925,0.9256],[0.7824,-0.3868,-0.4880,0.8777],[-0.2239,-0.5833,0.7808,0.9157],
  [-0.1328,-0.6332,-0.7625,0.8807],[0.5948,-0.7512,0.2862,0.9098],[-0.5830,-0.8120,-0.0283,0.8715],[0.1554,-0.9042,-0.3978,0.8800],
  [0.2272,-0.8938,0.3867,0.8840],[-0.0937,-0.9955,0.0155,0.9287]];
const facetPlanes=gemFacets.map(([x,y,z,h])=>{const k=1/(h*Math.hypot(x,y,z));return new T.Vector3(x*k,y*k,z*k);});
/** The facet plane first met along unit direction u: the largest dot(u, d / h). Matches the shader's search. */
export function nearestFacet(u:T.Vector3){
  let best=-Infinity,index=0;
  facetPlanes.forEach((plane,i)=>{const score=u.dot(plane);if(score>best){best=score;index=i;}});
  return {dir:facetPlanes[index].clone().normalize(),score:best,index};
}
/**
 * A point on the cut gem in direction u for a bead of radius r. Under a cone (`hooded`) the covered half,
 * above the rim, stays inside .985 r, so no corner can reach the cone's skin; it is shaded dark and never seen whole.
 */
export function crystalPoint(u:T.Vector3,r:number,hooded=false){
  const n=u.clone().normalize(),{score}=nearestFacet(n);
  let radius=r/Math.max(.2,score);
  if(hooded)radius=Math.min(radius,r*T.MathUtils.lerp(1.04,.985,T.MathUtils.smoothstep(n.y+.12*n.z,.04,.22)));
  return n.multiplyScalar(radius);
}
function crystalShape(g:T.BufferGeometry,r:number,hooded:boolean){
  const c=g.index?g.toNonIndexed():g.clone(),p=c.getAttribute('position'),v=new T.Vector3();
  const normals=new Float32Array(p.count*3);
  for(let i=0;i<p.count;i++){
    v.fromBufferAttribute(p,i);
    if(v.lengthSq()<1e-12)continue;
    const q=crystalPoint(v,r,hooded);p.setXYZ(i,q.x,q.y,q.z);
    const f=nearestFacet(v.normalize()).dir;normals.set([f.x,f.y,f.z],i*3);
  }
  c.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
  return c;
}

// Preserve the outer trim through the approach, then reduce the number of sectors.
// Keep the shoulder, slit, tip, finish roles and the real (non-billboard) sphere.
// A distant intact bead never needs either interior cut face. The approach mesh
// doubles as the retiring fragments, so it retains the solid cross-section.
function distantProfile(t:Turning,kind:NoteKind,horizon:boolean):Turning{
  const keep=kind==='any'?(horizon?[0,2,5,7,9]:[0,2,4,5,7,9]):
    horizon?[0,2,6,12,18,19,20,21]:[0,2,5,6,8,12,16,18,19,20,21];
  return {rows:keep.map(i=>t.rows[i]),groups:keep.map(i=>t.groups[i])};
}

export type NoteDetail='near'|'approach'|'far'|'horizon';
export function noteGeometry(kind:NoteKind,detail:NoteDetail='near'){
  const distant=detail!=='near',approach=detail==='approach',horizon=detail==='horizon';
  const b=new Parts(),r=CORE_RADIUS;
  // The bare crystal needs the upper latitudes and the same facet-meridian
  // samples as the near mesh. A hooded sphere has a solid cone above the slit.
  const radial=horizon?4:approach?(kind==='any'?6:8):distant?6:12;
  const latitude=horizon?4:approach?(kind==='any'?10:8):distant?6:10;
  for(const side of [-1,1]){
    const sphere=new T.SphereGeometry(r,radial,latitude,side>0?Math.PI/2:-Math.PI/2,Math.PI);
    // Under a cone the bead's covered half is marked (HOODED) so the shader shades the slit's view of it dark.
    const skin=new Float32Array(sphere.index?sphere.index.count:sphere.getAttribute('position').count).fill(packRole(surface.gel)+(kind==='directional'?HOODED:0));
    b.add(sphere,skin,side,[sphere.clone(),crystalShape(sphere,r,kind==='directional')]);
    if(distant&&!approach)continue;
    const cap:T.Vector3[]=[];
    for(let j=0;j<2*latitude;j++){
      const a=j*Math.PI/latitude,b2=(j+1)*Math.PI/latitude;
      const v1=new T.Vector3(0,r*Math.cos(a),r*Math.sin(a)),v2=new T.Vector3(0,r*Math.cos(b2),r*Math.sin(b2));
      cap.push(new T.Vector3(-side*r*.15,0,0),side<0?v1:v2,side<0?v2:v1);
    }
    const g=new T.BufferGeometry().setFromPoints(cap);g.computeVertexNormals();
    // The gem's cleave is flat: its rim follows the facets, its centre stays on the cut plane.
    const gem=g.clone(),gp=gem.getAttribute('position'),w=new T.Vector3();
    for(let i=0;i<gp.count;i++){w.fromBufferAttribute(gp,i);if(Math.abs(w.x)<1e-9){const q=crystalPoint(w,r,kind==='directional');gp.setXYZ(i,0,q.y,q.z);}else gp.setXYZ(i,0,0,0);}
    gem.computeVertexNormals();
    b.add(g,surface.cut,side,[g.clone(),gem]);
  }
  let turns:readonly [Turning,Turning,Turning];
  if(kind==='directional'){
    const short=(t:Turning):Turning=>({rows:shortenCone(t.rows,r),groups:t.groups});
    turns=[short(coneProfiles.steel),short(coneProfiles.rune),short(coneProfiles.lacquer)];
  }else{
    const width=.13;
    const rows:Course[]=[[-width*r,r*.965,G],[-width*r,r*1.04,L],[-width*r*.72,r*1.08,L],[-width*r*.46,r*1.08,M],
      [-width*r*.27,r*1.063,G],[0,r*1.068,B],[width*r*.74,r*1.075,M],[width*r,r*1.045,L],[width*r,r*.965,L],[-width*r,r*.965,G]];
    // One smoothing group per strip: smooth around the turn, crisp between strips.
    const t={rows,groups:rows.map((_,j)=>j)};turns=[t,t,t];
  }
  if(distant)turns=[distantProfile(turns[0],kind,horizon),distantProfile(turns[1],kind,horizon),distantProfile(turns[2],kind,horizon)];
  const sectors=horizon?4:approach?7:distant?6:kind==='directional'?9:7;
  for(const side of [-1,1])jacket(b,turns,sectors,side,kind==='directional'?.0065:.0012,kind==='directional'?-.12:-.42);
  if(kind==='directional'&&!distant){
    // Four captive fasteners on the steel shoulder, both sides of the slit; the other cones fold them away.
    for(const side of [-1,1])for(const back of [-1,1]){
      const axis=new T.Vector3(side*.64,.39,back*.77).normalize();
      const seat=new T.Vector3(side*.071,.038,back*.079);
      const turn=new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),axis);
      const hidden=(g:T.BufferGeometry)=>{const h=flat(g.clone()),p=h.getAttribute('position');for(let i=0;i<p.count;i++)p.setXYZ(i,side*.03,.03,back*.03);return h;};
      const collar=new T.CylinderGeometry(.009,.011,.005,6,1,true).applyQuaternion(turn).translate(seat.x,seat.y,seat.z);
      b.add(collar,surface.lip,side,[hidden(collar),hidden(collar)]);
      seat.addScaledVector(axis,.0025);
      const head=new T.CircleGeometry(.009,6).rotateX(-Math.PI/2).applyQuaternion(turn).translate(seat.x,seat.y,seat.z);
      b.add(head,surface.guard,side,[hidden(head),hidden(head)]);
    }
  }
  return b.finish();
}

export function hiltGeometry(){
  const b=new Parts(),{grip,gasket,lip,brass,guard,emitter}=surface;
  // A continuous turned spine, a recessed grip and two offset fork guards.
  const rows:Course[]=[[-.122,.001,gasket],[-.122,.021,gasket],[-.118,.027,lip],[-.108,.029,guard],[-.102,.029,brass],
    [-.097,.023,lip],[-.084,.022,gasket],[-.078,.023,grip],[.042,.022,grip],[.047,.026,gasket],[.054,.029,lip],
    [.060,.03,brass],[.068,.027,gasket],[.094,.026,guard],[.097,.036,lip],[.103,.038,guard],[.108,.038,emitter],
    [.113,.036,lip],[.117,.028,guard],[.117,.014,gasket]];
  for(let j=1;j<rows.length;j++){
    const [y,r,role]=rows[j],[prev,pr]=rows[j-1];
    b.add(new T.LatheGeometry([new T.Vector2(pr,prev),new T.Vector2(r,y)],14),role);
  }
  for(let k=0;k<3;k++){
    const a=k*tau/3+.26;
    const lug=new T.LatheGeometry([new T.Vector2(.002,.058),new T.Vector2(.008,.066),new T.Vector2(.008,.124),
      new T.Vector2(.006,.138),new T.Vector2(.001,.145)],6).translate(0,0,.027).rotateX(.026).rotateY(a);
    b.add(lug,guard);
    const stud=new T.CylinderGeometry(.005,.006,.003,8).rotateX(Math.PI/2).translate(0,.073,.037).rotateY(a);
    b.add(stud,brass);
  }
  return b.finish();
}

/**
 * Blade shapes in metres, shared by the lathe profiles below and the blade shaders' analytic radii (sabers.ts).
 * A blade mesh is authored for a 1 m blade: profile heights under 0.5 are metres above the emitter and heights
 * from 0.5 up are 1 − (metres below the tip), so the vertex shader keeps the root bloom and the rounded tip at
 * their size for any blade length. The beam core is BLADE_RADIUS wide; it leaves the emitter inside the three
 * prongs at `rootRadius` and blooms to full width by `bloomEnd`.
 */
export const bladeShape={
  radius:BLADE_RADIUS,rootRadius:.017,bloomStart:.008,bloomEnd:.060,bodyStart:.062,tipRadius:.92*BLADE_RADIUS,
  /** Glow shell of the beam (the halo, in proportion to the core) and its narrow start around the emitter. */
  haloRadius:.08,shellRootRadius:.024,shellStart:-.012,shellBloomEnd:.060,
  /** Flame style: the white-hot inner rod, the plasma shell and the plume past the tip (an ellipse). */
  flameCoreRadius:.45*BLADE_RADIUS,flameCoreRoot:.014,flameCoreInset:.02,flameRadius:.0887,plumeBase:.03,plumeLength:.13,
} as const;
const S=bladeShape;
const smooth=(a:number,b:number,x:number)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t);};
/** Radius of the beam core at u metres above the emitter (the root bloom), before the body's taper. */
export const beamRootRadius=(u:number)=>S.rootRadius+(S.radius-S.rootRadius)*smooth(S.bloomStart,S.bloomEnd,u);
const shellRootRadius=(u:number,outer:number)=>S.shellRootRadius+(outer-S.shellRootRadius)*smooth(S.shellStart,S.shellBloomEnd,u);
const dome=(radius:number,length:number,base:number,degrees:number[])=>degrees.map(d=>{
  const a=d*Math.PI/180;return [radius*Math.cos(a),1-base+length*Math.sin(a)] as [number,number];
});
export type BladePart='beam'|'halo'|'flameCore'|'flame';
/** Profile points (radius, authored height) of each blade part. */
export function bladeProfile(part:BladePart):[number,number][]{
  const rootRings=[0,.014,.024,.034,.044,.054,S.bodyStart],shellRings=[S.shellStart,0,.012,.024,.036,.048,S.shellBloomEnd];
  switch(part){
    case 'beam':return [...rootRings.map(u=>[beamRootRadius(u),u] as [number,number]),...dome(S.tipRadius,S.tipRadius,S.tipRadius,[0,30,55,75,90])];
    case 'halo':return [...shellRings.map(u=>[shellRootRadius(u,S.haloRadius),u] as [number,number]),...dome(S.haloRadius,S.haloRadius,S.tipRadius,[0,30,55,75,90])];
    case 'flameCore':{
      const r=S.flameCoreRadius;
      // Its rounded end stops a little short of the tip, inside the flame's white heart.
      return [[S.flameCoreRoot,0],[S.flameCoreRoot+(r-S.flameCoreRoot)*.6,.015],[r,.03],...dome(r,r,r+S.flameCoreInset,[0,35,65,90])];
    }
    case 'flame':return [...shellRings.map(u=>[shellRootRadius(u,S.flameRadius),u] as [number,number]),...dome(S.flameRadius,S.plumeLength,S.plumeBase,[0,25,45,62,77,90])];
  }
}
/** Radial segments per part: the visible beam core is the roundest; the shells only need to cover their glow. */
export const bladeSegments:Record<BladePart,number>={beam:16,halo:12,flameCore:12,flame:14};
export function bladeGeometry(part:BladePart){
  // Unit length from the emitter; the instance's y scale is the blade length (see bladeShape for the anchoring).
  return new T.LatheGeometry(bladeProfile(part).map(([x,y])=>new T.Vector2(x,y)),bladeSegments[part]);
}
