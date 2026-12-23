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
 * The bamboo cone is not a turned profile: `dressBamboo` lays its own triangles over the cone's vertices in a
 * fourth set (posD/nrmD/leafD) that only the bamboo programs declare, so the other cones neither read nor pay for it.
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
    return withBambooSlots(result);
  }
}
/** The fourth shape starts as the first one: xyz and the surface role, the normal, and an empty husk coordinate. */
function withBambooSlots(g:T.BufferGeometry){
  const p=g.getAttribute('position'),role=g.getAttribute('role'),d=new Float32Array(p.count*4),leaf=new Float32Array(p.count*4);
  for(let i=0;i<p.count;i++){d.set([p.getX(i),p.getY(i),p.getZ(i),role?role.getX(i)%16:0],i*4);leaf.set([.012,.5,0,.4],i*4);}
  g.setAttribute('posD',new T.Float32BufferAttribute(d,4));g.setAttribute('nrmD',g.getAttribute('normal').clone());
  g.setAttribute('leafD',new T.Float32BufferAttribute(leaf,4));
  return g;
}
/** Gives any geometry the alternate-shape attributes as copies of itself (hilt, droplets). */
export function withAlternates(g:T.BufferGeometry){
  // Droplets and other single-shape parts: role 0 (gel) unless the caller sets one.
  for(const name of ['B','C']){g.setAttribute('pos'+name,g.getAttribute('position').clone());g.setAttribute('nrm'+name,g.getAttribute('normal').clone());}
  return withBambooSlots(g);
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
 * The bamboo shoot. Its body follows one smooth profile (authored like the turned cones, so it shares their
 * apex); ten pointed husks climb round it in a spiral. The husk with the lowest tip lies outermost, and every
 * edge lies on a 20° lattice that holds the husks' centre lines and the slit, so flat facets of neighbouring
 * layers sag alike and never cut through each other.
 */
const bambooBody:Point[]=shortenCone([[-.021,.1140,M],[0,.1160,M],[.02,.1145,M],[.04,.1095,M],[.068,.0985,M],[.1,.0835,M],[.13,.0670,M],
  [.16,.0495,M],[.19,.0330,M],[.22,.0185,M],[.245,.0080,M],[.264,0,M]],CORE_RADIUS).map(([y,r]):Point=>[y,r]);
const LATTICE=Math.PI/9,HUSKS=10,HUSK_FLOOR=-.003,TILT=-.12,SLIT=.0065;
/** Half-width of a husk along its length, as a share of its widest: broad, then drawn out into a thin leaf tip. */
const fullOutline:Point[]=[[0,.92],[.26,1],[.50,.82],[.70,.53],[.86,.23],[1,0]];
const along=(table:readonly Point[],x:number)=>{
  let i=1;while(i<table.length-1&&x>table[i][0])i++;
  const [a,p]=table[i-1],[b,q]=table[i];return p+(q-p)*T.MathUtils.clamp((x-a)/(b-a),0,1);
};
interface Husk {index:number; angle:number; base:number; tip:number; half:number; lift:number; tone:number; proud:boolean; outline:readonly Point[]}
const turnTo=(theta:number,centre:number)=>theta-centre-tau*Math.round((theta-centre)/tau);
const huskHalf=(h:Husk,y:number)=>h.half*along(h.outline,(y-h.base)/(h.tip-h.base));
/** Distance from a point of the unrolled body to the husk's outline; negative outside it. */
function huskEdge(h:Husk,theta:number,y:number){
  const r=along(bambooBody,y),x=Math.abs(turnTo(theta,h.angle))*r;
  if(y>h.tip)return -Math.hypot(x,y-h.tip);
  let best=Infinity;
  for(let i=1;i<h.outline.length;i++){
    const [va,wa]=h.outline[i-1],[vb,wb]=h.outline[i],ya=h.base+(h.tip-h.base)*va,yb=h.base+(h.tip-h.base)*vb;
    const ax=wa*h.half*r,bx=wb*h.half*r,dx=bx-ax,dy=yb-ya,t=T.MathUtils.clamp(((x-ax)*dx+(y-ya)*dy)/(dx*dx+dy*dy),0,1);
    best=Math.min(best,Math.hypot(x-ax-dx*t,y-ya-dy*t));
  }
  return y>=h.base-1e-6&&x<=huskHalf(h,y)*r+1e-6?best:-best;
}
function layHusks(outline:readonly Point[]){
  const list=Array.from({length:HUSKS},(_,i):Husk=>{
    // 140° a step: the golden angle to the nearest lattice line. Husks 0 to 4 rise from the collar itself.
    const tip=.083+.087*i/(HUSKS-1);
    return {index:i,angle:((i*7+2)%18)*LATTICE,base:i<5?HUSK_FLOOR:Math.max(HUSK_FLOOR,tip-.118),tip,half:.66+.30*i/(HUSKS-1),
      lift:.0062-.00055*i,tone:(i*.618034+.2)%1,proud:false,outline};
  });
  // Only a leaf tip that lies free over every other husk may stand off.
  for(const h of list)h.proud=[.62,.72,.82,.92,1].every(v=>{
    const y=h.base+(h.tip-h.base)*v,w=huskHalf(h,y);
    return [-w,0,w].every(x=>list.every(o=>o.index>=h.index||huskEdge(o,h.angle+x,y)<0));
  });
  return list;
}
/** The simpler meshes keep every other corner of the outline. */
const husksOf={full:layHusks(fullOutline),plain:layHusks([0,1,3,5].map(i=>fullOutline[i]))};
/** Height of a husk's skin over the body: its layer, and a leaf tip that stands off a little. */
const huskLift=(h:Husk,y:number)=>h.lift+(h.proud?.0036:0)*T.MathUtils.smoothstep((y-h.base)/(h.tip-h.base),.62,1);

type Leaf=[number,number,number,number]; // distance to the husk's edge, share of its length, angle from its midrib, tone
interface BambooPoint {p:T.Vector3; n:T.Vector3; role:number; leaf:Leaf}
/** One jaw of the shoot as loose triangles. */
function bambooJaw(side:number,detail:NoteDetail){
  const near=detail==='near',horizon=detail==='horizon',hollow=near||detail==='approach',out:BambooPoint[]=[];
  const husks=husksOf[near?'full':'plain'];
  const skinRadius=(theta:number,y:number,from=0)=>{
    const h=husks.find(o=>o.index>=from&&huskEdge(o,theta,y)>=0);return along(bambooBody,y)+(h?huskLift(h,y):0);
  };
  const layer=layers(HUSK_FLOOR);
  const start=side>0?0:Math.PI,place=(theta:number,y:number,r:number)=>{
    const z=r*Math.cos(theta);
    return new T.Vector3(r*Math.sin(theta)+side*SLIT*Math.min(1,r/.045),y+TILT*z,z);
  };
  // The outward normal of a skin rising by `slope` metres of radius a metre, tipped `lean` round the axis; the tilt shears it.
  const facing=(theta:number,slope:number,lean=0)=>{
    const t=theta+lean,n=new T.Vector3(Math.sin(t),-slope,Math.cos(t));n.z-=TILT*n.y;return n.normalize();
  };
  const triangle=(a:BambooPoint,b:BambooPoint,c:BambooPoint)=>{
    const n=new T.Vector3().subVectors(b.p,a.p).cross(new T.Vector3().subVectors(c.p,a.p));
    if(n.lengthSq()<1e-16)return;
    // Notes only ever turn about the view axis. Past 2.8 m the husks on their far side cannot come into sight; the
    // hollow and the section stay, for the pieces of a cut.
    if(!near&&a.role!==G&&a.n.z+b.n.z+c.n.z<-.9)return;
    if(n.dot(a.n)+n.dot(b.n)+n.dot(c.n)<0)out.push(a,c,b);else out.push(a,b,c);
  };
  /** A turned strip between two rings, smooth round the turn. */
  const strip=(ya:number,ra:number,yb:number,rb:number,role:number,sectors:number,leaves:readonly [Leaf,Leaf],inward=false)=>{
    const slope=Math.abs(yb-ya)>1e-6?(rb-ra)/(yb-ya):Math.sign(rb-ra)*-20,flip=inward?-1:1;
    const at=(k:number,top:number):BambooPoint=>{
      const theta=start+k*Math.PI/sectors;
      return {p:place(theta,top?yb:ya,top?rb:ra),n:facing(theta,slope).multiplyScalar(flip),role,leaf:role===M?[leaves[top][0],leaves[top][1],theta-start-Math.PI/2,leaves[top][3]]:leaves[top]};
    };
    for(let k=0;k<sectors;k++){triangle(at(k,0),at(k+1,0),at(k+1,1));triangle(at(k,0),at(k+1,1),at(k,1));}
  };
  const sectors=near?9:horizon?4:6,wide:Leaf=[.012,.5,0,.4];
  // The collar: a cut node ring under the husks, and the lit groove they rise from.
  const collar:Leaf=[.012,0,0,.4];
  if(near){
    strip(-.021,.101,-.020,.111,G,sectors,[[.12,0,1,0],[.12,0,1,0]]);
    strip(-.020,.111,-.014,.1222,L,sectors,[collar,collar]);
    strip(-.014,.1222,HUSK_FLOOR-.004,.1222,L,sectors,[collar,collar]);
  }else strip(-.020,.111,HUSK_FLOOR,.1193,L,horizon?sectors:9,[collar,collar]);
  if(near)strip(HUSK_FLOOR-.004,.1222,HUSK_FLOOR,along(bambooBody,HUSK_FLOOR)+.0015,B,sectors,[[-.0004,0,0,0],[-.0004,0,0,0]]);
  if(hollow){
    // The hollow round the bead, shared with the other cones.
    const inner=near?6:4;
    if(near)strip(-.021,.101,.014,.105,G,inner,[[.122,0,2,0],[.12,0,2,0]],true);
    strip(.014,.105,.148,.006,G,inner,[[.12,0,2,0],[.02,0,2,0]],true);
  }
  if(horizon){
    // Beyond 14 m a husk is a few pixels: only the outline and its average colour are left.
    const rows=[HUSK_FLOOR,.03,.075,.112,.145,.1760];
    for(let j=1;j<rows.length;j++){
      const [a,b]=[rows[j-1],rows[j]].map(y=>y<=HUSK_FLOOR?.1222:y>.17?0:along(bambooBody,y)+.0035);
      strip(rows[j-1],a,rows[j],b,M,sectors,[wide,wide]);
    }
  }else{
    // The new shoot at the very tip, inside the last husks.
    const spear=[.070,.125,.1760];
    for(const h of husks){
      const shapes:Point[][]=[],gaps:[Point,Point,number,number][]=[],lift=(y:number)=>near?huskLift(h,y):h.lift*.6;
      const nominal=(y:number)=>along(bambooBody,y)+lift(Math.min(h.tip,y));
      const skin=(theta:number,y:number,r=nominal(y)):BambooPoint=>{
        const edge=Math.max(0,huskEdge(h,theta,y)),u=turnTo(theta,h.angle),v=(y-h.base)/(h.tip-h.base);
        const slope=(nominal(y+.006)-nominal(y-.006))/.012;
        // Each husk is a shallow trough: its flanks turn away a little more than the body does.
        return {p:place(theta,y,r),n:facing(theta,slope,.22*T.MathUtils.clamp(u/h.half,-1,1)),role:M,leaf:[edge,v,u,h.tone]};
      };
      // Rows of points across the husk, on the lattice between its two edges; a row more where an edge crosses the slit.
      const heights=h.outline.map(([v])=>h.base+(h.tip-h.base)*v);
      for(const lap of [-tau,0,tau]){
        const centre=h.angle+lap,end=start+Math.PI;
        if(centre+h.half<=start||centre-h.half>=end)continue;
        const seams:number[]=[];
        for(let j=1;j<heights.length;j++)for(const way of [-1,1])for(const seam of [start,end]){
          const [a,b]=[heights[j-1],heights[j]].map(y=>centre+way*huskHalf(h,y)-seam);
          if(a*b<-1e-9)seams.push(heights[j-1]+(heights[j]-heights[j-1])*a/(a-b));
        }
        const rows=[...heights,...seams].sort((a,b)=>a-b).map(y=>{
          const w=huskHalf(h,y),left=Math.max(start,centre-w),right=Math.min(end,centre+w),row:Point[]=[];
          if(right<left-1e-6)return row;
          row.push([left,y]);
          for(let k=Math.ceil(left/LATTICE);k*LATTICE<right;k++)if(k*LATTICE-left>.07&&right-k*LATTICE>.07)row.push([k*LATTICE,y]);
          if(right-left>1e-6)row.push([right,y]);
          return row;
        }).filter(row=>row.length);
        for(let j=1;j<rows.length;j++){
          const [low,high]=[rows[j-1],rows[j]];
          // Zip the two rows together, always advancing the one that lags.
          for(let a=0,b=0;a<low.length-1||b<high.length-1;){
            const next=b>=high.length-1||a<low.length-1&&low[a+1][0]-low[0][0]-(high[Math.min(b+1,high.length-1)][0]-high[0][0])<=(low[low.length-1][0]-low[0][0]-high[high.length-1][0]+high[0][0])/2;
            const shape:Point[]=next?[low[a],low[a+1],high[b]]:[low[a],high[b+1],high[b]];
            if(next)a++;else b++;
            // Nothing is drawn where the husks outside it hide it.
            if(!covered(husks,h.index,shape))shapes.push(shape);
          }
          if(!near)continue;
          // The gap under the husk's edge: a narrow lit slope down to whatever lies beneath.
          for(const way of [-1,1]){
            const [a,b]=way<0?[low[0],high[0]]:[low[low.length-1],high[high.length-1]],mid:Point=[(a[0]+b[0])/2,(a[1]+b[1])/2];
            if([a,b].some(q=>Math.abs(q[0]-start)<1e-6||Math.abs(q[0]-end)<1e-6)&&Math.abs(a[0]-b[0])<1e-6)continue;
            if([a,mid,b].every(q=>husks.some(o=>o.index<h.index&&huskEdge(o,...q)>0)))continue;
            const r=along(bambooBody,mid[1]),dx=(b[0]-a[0])*r,dy=b[1]-a[1],len=Math.hypot(dx,dy),nx=way*dy/len,ny=-way*dx/len;
            gaps.push([a,b,nx*GAP/r,ny*GAP]);
          }
        }
      }
      for(const [p,q,r] of layer.lay(shapes,(_,y)=>nominal(y)))triangle(skin(...p),skin(...q),skin(...r));
      for(const [a,b,dx,dy] of gaps){
        const lip=(q:Point):BambooPoint=>({...skin(q[0],q[1],Math.min(nominal(q[1]),layer.above(...q,h.index))),role:B,leaf:[0,0,0,h.tone]});
        const foot=(q:Point):BambooPoint=>{
          const theta=T.MathUtils.clamp(q[0]+dx,start,start+Math.PI),y=q[1]+dy;
          const deep=Math.min(skinRadius(theta,y,h.index+1)+.0003,layer.above(theta,y,h.index)),drop=Math.max(0,nominal(q[1])-deep);
          return {p:place(theta,y,deep),n:facing(theta,-.4),role:B,leaf:[-GAP-.5*drop,0,0,h.tone]};
        };
        const [p,q,s,t]=[lip(a),lip(b),foot(b),foot(a)];triangle(p,q,s);triangle(p,s,t);
      }
    }
    // Where no husk reaches, the shoot itself shows between them, lit from inside.
    const body=(theta:number,y:number,r:number):BambooPoint=>({p:place(theta,y,r),n:facing(theta,-.4),role:B,leaf:[-.0016,0,0,0]});
    const shoot=(theta:number,y:number,r:number):BambooPoint=>({p:place(theta,y,r),n:facing(theta,-.55),role:M,
      leaf:[.012,.9*T.MathUtils.clamp((y-spear[0])/(spear[spear.length-1]-spear[0]),0,1),theta-start-Math.PI/2,.3]});
    for(const [bands,make] of [[near?[HUSK_FLOOR,.024,.048,.072]:[HUSK_FLOOR,.040,.072],body],[spear,shoot]] as const){
      const shapes:Point[][]=[];
      for(let j=1;j<bands.length;j++)for(let k=0;k<9;k++){
        const x0=start+k*LATTICE,x1=x0+LATTICE,quad:Point[]=[[x0,bands[j-1]],[x1,bands[j-1]],[x1,bands[j]],[x0,bands[j]]];
        for(const shape of [[quad[0],quad[1],quad[2]],[quad[0],quad[2],quad[3]]])if(!covered(husks,HUSKS,shape))shapes.push(shape);
      }
      for(const [p,q,r] of layer.lay(shapes,(_,y)=>along(bambooBody,y)))triangle(make(...p),make(...q),make(...r));
    }
  }
  // The light in the channel goes on past the bead to the tip: a narrow lit plate just under the skin.
  const plate=(y:number,x:number):BambooPoint=>{
    const z=skinRadius(side*.01,y)-.005;return {p:new T.Vector3(side*x,y+TILT*z,z),n:new T.Vector3(0,0,1),role:G,leaf:[.02,0,1,0]};
  };
  triangle(plate(.080,0),plate(.080,SLIT),plate(.140,SLIT));triangle(plate(.080,0),plate(.140,SLIT),plate(.140,0));
  triangle(plate(.139,0),plate(.139,SLIT),plate(.175,0));
  if(hollow){
    // The cut face: the section between the skin at the slit and the hollow.
    const heights=near?[-.014,HUSK_FLOOR-.004,HUSK_FLOOR,.022,.048,.070,.092,.112,.130,.146,.162,.1760]:[HUSK_FLOOR,.070,.1760];
    for(const theta of [start,start+Math.PI]){
      const probe=theta+(theta===start?.01:-.01),outer=(y:number)=>y<HUSK_FLOOR-.001?.1222:y>.175?0:skinRadius(probe,y);
      const contour:Point[]=[[-.021,.101],[-.020,.111],...heights.map((y):Point=>[y,outer(y)]),[.148,.006],[.014,.105]];
      const points=contour.map(([y,r],i):BambooPoint=>({p:place(theta,y,r),n:new T.Vector3(-side,0,0),role:G,
        leaf:[i>heights.length+1?outer(y):r,0,1,0]}));
      for(const tri of T.ShapeUtils.triangulateShape(contour.map(([y,r])=>new T.Vector2(r,y)),[]))triangle(points[tri[0]],points[tri[1]],points[tri[2]]);
    }
  }
  return out;
}
type Placed=[number,number,number]; // angle, height, radius
/**
 * Lays skins over one another, outermost first. Flat facets sag between their corners, so an inner skin would
 * show through the one above it: each corner that lies under an earlier skin sinks until the whole facet clears it.
 */
function layers(floor:number){
  interface Facet {turn:number; at:Placed[]; plane:readonly [number,number,number,number]; low:number; high:number; left:number; right:number}
  const laid:Facet[]=[],CLEAR=.0004,DEEPEST=.010;let turns=0;
  const planeOf=([a,b,c]:Placed[]):Facet['plane']=>{
    const ax=a[2]*Math.sin(a[0]),az=a[2]*Math.cos(a[0]),bx=b[2]*Math.sin(b[0])-ax,bz=b[2]*Math.cos(b[0])-az,by=b[1]-a[1];
    const cx=c[2]*Math.sin(c[0])-ax,cz=c[2]*Math.cos(c[0])-az,cy=c[1]-a[1],x=by*cz-bz*cy,y=bz*cx-bx*cz,z=bx*cy-by*cx;
    return [x,y,z,x*ax+y*a[1]+z*az];
  };
  const radius=([nx,ny,nz,d]:Facet['plane'],t:number,y:number)=>(d-ny*y)/(nx*Math.sin(t)+nz*Math.cos(t));
  const holds=([a,b,c]:Placed[],t:number,y:number)=>{
    const s=(p:Placed,q:Placed)=>(q[0]-p[0])*(y-p[1])-(q[1]-p[1])*(t-p[0]),u=s(a,b),v=s(b,c),w=s(c,a),e=1e-7;
    return u>=-e&&v>=-e&&w>=-e||u<=e&&v<=e&&w<=e;
  };
  /** Radius just under the lowest of the first `count` skins that lie over this point. */
  const above=(t:number,y:number,count=Infinity)=>{
    let r=Infinity;
    for(const f of laid)if(f.turn<count&&y>=f.low&&y<=f.high&&t>=f.left&&t<=f.right&&holds(f.at,t,y))r=Math.min(r,radius(f.plane,t,y));
    return r-CLEAR;
  };
  const lay=(shapes:readonly Point[][],nominal:(theta:number,y:number)=>number)=>{
    const corners=new Map<string,Placed>(),hidden=new Map<Placed,boolean>();
    const facets=shapes.map(shape=>shape.map(([t,y])=>{
      const key=t.toFixed(5)+' '+y.toFixed(5);let c=corners.get(key);
      if(!c){
        // The foot of every husk stands on the collar and stays there.
        const r=nominal(t,y),top=above(t,y);c=[t,y,y>floor+1e-6?Math.min(r,top):r];corners.set(key,c);hidden.set(c,top<Infinity);
      }
      return c;
    })).filter(([a,b,c])=>Math.abs((b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]))>1e-9);
    const STEPS=5,probes:{at:Placed[]; w:number[]; t:number; y:number; top:number}[]=[];
    for(const at of facets)for(let i=0;i<=STEPS;i++)for(let j=0;j<=STEPS-i;j++){
      const w=[i/STEPS,j/STEPS,1-(i+j)/STEPS],t=w[0]*at[0][0]+w[1]*at[1][0]+w[2]*at[2][0],y=w[0]*at[0][1]+w[1]*at[1][1]+w[2]*at[2][1];
      const top=above(t,y);if(top<Infinity)probes.push({at,w,t,y,top});
    }
    for(let pass=0;pass<4;pass++)for(const {at,w,t,y,top} of probes){
      const over=radius(planeOf(at),t,y)-top;if(!(over>1e-6))continue;
      const share=at.map((c,k)=>hidden.get(c)?w[k]:w[k]*.25),sum=share.reduce((s,q,k)=>s+q*w[k],0);
      at.forEach((c,k)=>{if(c[1]>floor+1e-6)c[2]=Math.max(0,nominal(c[0],c[1])-DEEPEST,c[2]-over*share[k]/sum);});
    }
    for(const at of facets)laid.push({turn:turns,at,plane:planeOf(at),low:Math.min(...at.map(c=>c[1])),high:Math.max(...at.map(c=>c[1])),
      left:Math.min(...at.map(c=>c[0])),right:Math.max(...at.map(c=>c[0]))});
    turns++;return facets;
  };
  return {lay,above};
}
/** Width of the lit gap round a husk. */
const GAP=.0019;
/** Whether the husks before `index` together hide a triangle: sampled along its sides and halfway in. */
function covered(husks:readonly Husk[],index:number,shape:Point[]){
  const n=shape.length,mx=shape.reduce((s,q)=>s+q[0],0)/n,my=shape.reduce((s,q)=>s+q[1],0)/n;
  const hidden=(x:number,y:number)=>husks.some(o=>o.index<index&&huskEdge(o,x,y)>.0016);
  if(!hidden(mx,my))return false;
  for(let i=0;i<n;i++)for(let k=0;k<4;k++){
    const a=shape[i],b=shape[(i+1)%n],x=a[0]+(b[0]-a[0])*k/4,y=a[1]+(b[1]-a[1])*k/4;
    if(!hidden(x,y)||!hidden((x+mx)/2,(y+my)/2))return false;
  }
  return true;
}
const jaws=new Map<string,BambooPoint[]>();
/** Lays the shoot over the cone vertices of each jaw; vertices it does not need collapse to a point inside it. */
export function dressBamboo(g:T.BufferGeometry,detail:NoteDetail){
  const role=g.getAttribute('role'),part=g.getAttribute('partSide'),[pos,nrm,leaf]=['posD','nrmD','leafD'].map(name=>g.getAttribute(name));
  const used:number[]=[];
  for(const side of [-1,1]){
    const key=side+detail,jaw=jaws.get(key)??bambooJaw(side,detail);jaws.set(key,jaw);let next=0;
    for(let i=0;i<role.count;i++){
      if(part.getX(i)!==side||role.getX(i)%16<1.5)continue;
      const v=jaw[next++];
      if(v){pos.setXYZW(i,v.p.x,v.p.y,v.p.z,v.role);nrm.setXYZ(i,v.n.x,v.n.y,v.n.z);leaf.setXYZW(i,...v.leaf);}
      else{pos.setXYZW(i,side*.03,.03,0,G);nrm.setXYZ(i,side,0,0);}
    }
    if(next<jaw.length)throw Error(`bamboo ${detail}: ${jaw.length/3} triangles for ${next/3}`);
    used.push(jaw.length/3);
  }
  return used;
}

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
  const note=b.finish();
  if(kind==='directional')dressBamboo(note,detail);
  return note;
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
