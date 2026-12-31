import type {Pattern} from './patterns';
import type {Step} from './routine';

type Point=[number,number];
type Grid=4|6|8|10;
const titles={slalom:'지그재그 연타',triangle:'삼각 연타',circle:'원형 연타',square:'사각 연타',spin:'회전 연타',weave:'왕복 연타'};
type Shape=keyof typeof titles;
const sizes:Record<Grid,[number,number,number]>={
  // Half-width in metres and bottom/top as fractions of standing eye height.
  4:[.36,.65,1.00],6:[.535,.51,1.035],8:[.735,.32,1.07],10:[.92,.14,1.10],
};

/** Clockwise in the player's view, including the closing edge but never the first point twice. */
function polygon(corners:Point[],perEdge:number){
  const path:Point[]=[];
  corners.forEach(([x,y],i)=>{
    const [u,v]=corners[(i+1)%corners.length];
    for(let j=0;j<perEdge;j++)path.push([x+(u-x)*j/perEdge,y+(v-y)*j/perEdge]);
  });
  return path;
}
function pathOf(shape:Shape,n:Grid):Point[]{
  const m=n-1;
  switch(shape){
    case 'weave':{
      // Reserve the outside column for the ascent. Even 10x10 closes in one stride.
      const cells:Point[]=[];
      for(let row=0;row<n;row++)for(let col=1;col<n;col++)cells.push([row%2?n-col:col,row]);
      for(let row=m;row>=0;row--)cells.push([0,row]);
      return cells;
    }
    case 'circle':return Array.from({length:2*n},(_,i)=>{
      const t=Math.PI*i/n;
      return [m*(1+Math.sin(t))/2,m*(1-Math.cos(t))/2];
    });
    case 'square':return polygon([[0,0],[m,0],[m,m],[0,m]],n/2);
    case 'triangle':return polygon([[m/2,0],[m,m],[0,m]],2*Math.ceil(n/4));
    case 'slalom':{
      // Descend by alternating diagonals and climb the other side of the zigzag.
      const steps:Point[]=[];
      for(let i=0;i<n;i++)steps.push([i%2?m:0,i]);
      for(let i=m;i>=0;i--)steps.push([i%2?0:m,i]);
      return steps;
    }
    case 'spin':return Array.from({length:2*m},(_,i)=>{
      const angle=i*Math.PI/m;
      return [i<=m?i:2*m-i,m*(.50-.50*Math.sin(angle))];
    });
  }
}
function trace(shape:Shape,grid:Grid,reverse:boolean):Pattern{
  const [width,bottom,top]=sizes[grid],m=grid-1,rotation=shape==='spin';
  const points=pathOf(shape,grid);
  const start=rotation?Math.floor(m/2):0;
  const steps=points.map((_,i):Step=>{
    const [col,row]=points[(start+i)%points.length];
    const u=(2*col/m-1)*(reverse?-1:1),v=row/m;
    const yaw=u*(grid===10?Math.PI/2:grid===8?1.18:grid===6?.94:.68);
    const depth=.62-.19*v-.115*Math.abs(u)*(1-v);
    const x=rotation?.76*Math.sin(yaw):width*u;
    const z=rotation?(Math.abs(yaw)===Math.PI/2?0:-depth*Math.cos(yaw)):-depth;
    const y=top-(top-bottom)*v;
    // Motion cues are attached to the route, not to the position of the headset.
    return {hand:(i%2===0)!==reverse?'L':'R',x,y,z,hits:1,flow:true};
  });
  for(let i=0;i<steps.length;i++){
    const s=steps[i],previous=steps[(i+steps.length-1)%steps.length];
    const span=Math.abs(previous.x-s.x),edge=Math.max(Math.abs(s.x),Math.abs(previous.x));
    // Only the demo needs travel time. Neighbouring taps stay fast.
    if(!rotation&&edge>.5){
      const overhead=s.y>1?Math.max(0,Math.abs(s.x)-.55)*1.28:0;
      s.coachTravel=Math.max(overhead,Math.max(0,span-.55)*.59)+Math.max(0,edge-.65)*.56;
    }
  }
  return {id:'twist',key:'trail-'+shape+'-'+grid+(reverse?'-r':'-l'),family:shape,grid,steps,
    title:titles[shape],hint:grid+'×'+grid+' · 양손 교대, '+(rotation?'양옆으로 돌아가며':'불이 켜지는 순서로'),pace:.48,turn:0};
}
export const trails:readonly Pattern[]=(Object.keys(titles) as Shape[]).flatMap(shape=>
  ([4,6,8,10] as const).flatMap(grid=>[trace(shape,grid,false),trace(shape,grid,true)]));

/** At high speed only the current pad and a short look-ahead are needed in the headset. */
export const LOOK_AHEAD=3;
