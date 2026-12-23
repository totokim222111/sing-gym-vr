import {assemble,motion,pairedRow,seeded,surfaceAtlas,type Placement} from '../kit';
import type {EnvironmentContext} from '../types';
import {AISLE,bowlWalls,floorRows,LOWER,onBowl,PERIMETER,SEAT,stands} from './bowl';
import {arenaProps} from './finish';
import {FLOOR,RIG_Y,RING,settings,showClock,STAGE} from './light';
import {beams,crowdLights,ledWalls,SCREENS} from './show';
import {roofVault} from './sky';
import {walkway} from './stage';

export const meta={id:'arena',fixedMood:'day' as const,title:'챔피언 아레나',
  description:'만원 관중의 불빛이 물결치는 밤, 긴 런웨이 끝에서 조명 트러스 아래 타이틀 링이 기다립니다.',
  thumb:'environments/arena/thumb.webp'};

/** Where the modelled spectators stop and the drawn rows take over. */
const FLOOR_NEAR=-12.2,FLOOR_FAR=-25.6,ROW=1.02;
const TRUSS={x:10.5,y:12.5};

/** Overhead prototypes carry their origin 60 m aside, which keeps them out of the near set. */
const aloft=(model:string,x:number,y:number,z:number,yaw=0):Placement=>({model,x:x-60*Math.cos(yaw),y,z:z+60*Math.sin(yaw),yaw});

function people(random:()=>number):Placement[]{
  const list:Placement[]=[];
  const cast=()=>{const r=random();return r<.78?'sitter':r<.95?'watcher':'cheerer';};
  // Floor seats face the ring, so the player looks over their shoulders.
  for(let z=FLOOR_NEAR;z>FLOOR_FAR;z-=ROW)for(const s of [-1,1])for(let x=7.35;x<13.2;x+=.585){
    if(random()<.07)continue;
    const model=cast(),up=model==='cheerer'?.24:random()*.05;
    list.push({model,x:s*(x+(random()-.5)*.12),y:FLOOR+.46+up,z:z+(random()-.5)*.16,yaw:Math.PI+s*.10+(random()-.5)*.5,scale:.96+random()*.09});
  }
  // The first two rows of the bowl on both sides.
  for(let j=0;j<2;j++)for(let base=SEAT/2;base<PERIMETER;base+=SEAT){
    const p=onBowl(base,LOWER.d+j*LOWER.tread-.07);
    if(Math.abs(p.x)<14||p.z<-27||p.z>12.7||random()<.06||Math.abs(base/AISLE%1-.5)*AISLE<.92)continue;
    const model=cast(),up=model==='cheerer'?.22:random()*.05;
    list.push({model,x:p.x+(random()-.5)*.08,y:LOWER.y+j*LOWER.rise+.44+up,z:p.z+(random()-.5)*.12,
      yaw:Math.atan2(-p.nx,-p.nz)+Math.sign(p.x)*(random()*.55-.05),scale:.96+random()*.09});
  }
  return list;
}

function layout():Placement[]{
  const random=seeded(77),half=Math.PI/2;
  const places:Placement[]=[{model:'ring',x:0,y:RING.y,z:RING.z,scale:RING.scale},{model:'rig',x:0,y:RIG_Y,z:RING.z,scale:1.2},{model:'portal',x:0,y:STAGE,z:15.2},
    {model:'jib',x:-10.0,y:FLOOR,z:-8.6,yaw:.30,contact:[1.3,1.3]}];
  places.push(...SCREENS.map(({x,y,z,yaw}):Placement=>({model:'screenFrame',x,y,z,yaw})));
  // Lighting trusses run beside the walk, high over the floor seats.
  for(let z=9;z>-69;z-=3)for(const s of [-1,1])places.push({model:'truss',x:s*TRUSS.x,y:TRUSS.y,z});
  for(const z of [7.5,4.5,1.5,-1.5,-4.5,-7.5,-10.5,-13.5,-18,-22.5,-27,-31.5,-36,-40.5,-49.5,-58.5])for(const s of [-1,1])
    places.push({model:'mover',x:s*(TRUSS.x+.36),y:TRUSS.y-.02,z,yaw:s*half});
  for(const [x,z,yaw] of [[13.4,-14.5,1.05],[12.6,-69,.35],[13.4,8.5,1.7]])for(const s of [-1,1])
    places.push(aloft('lineArray',s*x,14.6,z,s*yaw));
  places.push(...pairedRow(11.3,72.5,2.06,(d,s)=>[{model:'barrier',x:s*6.45,y:FLOOR,z:-d,yaw:s*half,contact:[1.0,.42]}]));
  for(const s of [-1,1])for(let i=0;i<3;i++)places.push({model:'barrier',x:s*(7.7+i*2.06),y:FLOOR,z:-10.2,yaw:Math.PI,contact:[1.0,.42]});
  for(const [x,z,yaw] of [[10.4,-1.8,.2],[10.5,-.35,.05],[12.6,-4.8,1.3],[-11.8,-2.6,-.15],[-11.7,2.2,.1],[11.8,5.0,1.5]])
    places.push({model:'roadCase',x,y:FLOOR,z,yaw,contact:[.78,.50]});
  for(let i=0;i<12;i++)places.push(aloft('roofFrame',0,0,30-13*i));
  for(let i=0;i<11;i++)for(const s of [-1,1])places.push(aloft('catwalk',s*14.5,26.6,22-13*i,s<0?Math.PI:0));
  for(let k=1;k<PERIMETER/AISLE;k+=2){
    const p=onBowl((k+.5)*AISLE,3.95);if(Math.abs(p.x)<7)continue;
    places.push({model:'vomitory',x:p.x,y:LOWER.y+4*LOWER.rise+.05,z:p.z,yaw:Math.atan2(-p.nx,-p.nz)});
  }
  return [...places,...people(random)];
}

export function createEnvironment(context:EnvironmentContext){
  const clock=motion(),show=showClock(),surface=surfaceAtlas();
  const vault=roofVault(clock,show);
  return assemble(meta,context,settings,clock,[
    {...vault,update:show.advance},stands(clock,show),bowlWalls(clock,show),walkway(surface,clock,show),
    floorRows(clock,show,FLOOR_FAR-.5,-72),arenaProps(layout(),surface,clock,show),ledWalls(clock,show),beams(clock,show),crowdLights(clock,show)]);
}
