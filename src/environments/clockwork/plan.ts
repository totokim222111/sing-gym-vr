/** Measurements in metres, shared by the venue and art/env/clockwork/build.mjs. */
export type V3=[number,number,number];
/** Bearings of the painted sun and moon: degrees right of straight ahead, then elevation. */
export const SUN={azimuth:-26.6,elevation:12.1},MOON={azimuth:-24.3,elevation:23.4};
export const bearing=(azimuth:number,elevation:number):V3=>{
  const a=azimuth*Math.PI/180,e=elevation*Math.PI/180;
  return [Math.sin(a)*Math.cos(e),Math.sin(e),-Math.cos(a)*Math.cos(e)];
};
/** The walk lies a hand's breadth below the player's platform, so no flag can rise through it. */
export const FLOOR=-.05;
export const PLATFORM={z:1.5,radius:5.1};
export const PLAZA={z:1.5,radius:8.6};
export const WALK={half:3,front:-70,back:26.4};
export const TERRACE={half:27,back:27,front:-66,house:-84};
/** Cross axis: side paths left and right of the plaza. */
export const CROSS={z:1.5,half:1.55};
/** Baked ground map: x0, z0, width, depth. */
export const GROUND=[-34,-80,68,113] as const;
export const LAMPS:[number,number][]=[-12,-25,-38,-51].flatMap(z=>[[-4.35,z],[4.35,z]] as [number,number][]).concat([[-7.2,8.9],[7.2,8.9],[-4.35,20.5],[4.35,20.5]]);
export const LAMP_Y=3.36;
export const FOUNTAIN={x:-12.4,z:-7.4,radius:3.0,ring:5.2,water:.50};
/** The train of wheels stands in a stone pit and faces the walk. Local axes: x along the pit, z towards the player. */
export const MACHINE={x:-13.6,z:-25,yaw:.60};
export const PIT={x0:-13,x1:8.2,z0:-3.4,z1:2.6};
export const PARTERRE={x:14.2,z:-10.4,w:15,d:11.6};
export const PENDULUM={x:17.8,z:-25,yaw:-.62,pivot:8.5};
export const HOURGLASS={x:22.4,z:1.5};
export const ARMILLARY={x:-22.4,z:1.5};
export const PAVILION={x:-14.2,z:19.4,ring:7};
export const DIAL={y:25.3,radius:8.2};

/** Every part that turns. Teeth and module fix the radius (teeth*module/2), so neighbours mesh.
 * `with` names the wheel that drives it and the bearing of the contact in the local plane. */
export interface Wheel {id:string;set:'machine'|'house'|'sky'|'pendulum';teeth:number;module:number;at:V3;yaw:number;pitch?:number;turn:number;phase:number}
const local=(o:{x:number;z:number;yaw:number},u:number,v:number,w:number):V3=>[o.x+u*Math.cos(o.yaw)+w*Math.sin(o.yaw),v,o.z-u*Math.sin(o.yaw)+w*Math.cos(o.yaw)];
type Seed={id:string;teeth:number;module:number;u:number;v:number;w:number;turn:number;phase:number};
/** A wheel that meshes with `a` at `angle` (radians, counter-clockwise from local x as the player sees it). */
const mesh=(a:Seed,id:string,teeth:number,angle:number):Seed=>{
  const reach=(a.teeth+teeth)*a.module/2,ratio=a.teeth/teeth;
  return {id,teeth,module:a.module,u:a.u+Math.cos(angle)*reach,v:a.v+Math.sin(angle)*reach,w:a.w,turn:-a.turn*ratio,
    phase:angle+Math.PI+Math.PI/teeth-(a.phase-angle)*ratio};
};
/** A wheel on the same shaft as `a`. */
const shaft=(a:Seed,id:string,teeth:number,module:number,w:number):Seed=>({...a,id,teeth,module,w});
const rad=Math.PI/180;
const main:Seed={id:'main',teeth:58,module:.19,u:0,v:1.25,w:0,turn:1/58,phase:0};
const pinion=mesh(main,'pinion',11,27*rad),second=shaft(pinion,'second',34,.16,-1.2),third=mesh(second,'third',12,158*rad),fly=shaft(third,'fly',0,1,-2.05);
const sunk=mesh(main,'sunk',40,194*rad),drum=shaft(sunk,'drum',0,1,1.0);
const great:Seed={id:'great',teeth:44,module:.24,u:-1.5,v:-.85,w:2.6,turn:1/44,phase:.1};
const upper=mesh(great,'upper',20,43*rad),lower=mesh(great,'lower',13,-24*rad),rear=shaft(upper,'rear',34,.17,1.3);
const world=(s:Seed,set:Wheel['set'],o:{x:number;z:number;yaw:number},y=0):Wheel=>({id:s.id,set,teeth:s.teeth,module:s.module,at:local(o,s.u,s.v+y,s.w),yaw:o.yaw,turn:s.turn,phase:s.phase});
const house={x:0,z:TERRACE.house,yaw:0};
export const WHEELS:Wheel[]=[
  ...[main,pinion,second,third,fly,sunk,drum].map(s=>world(s,'machine',MACHINE)),
  ...[great,upper,lower,rear].map(s=>world(s,'house',house,DIAL.y)),
  {id:'escape',set:'pendulum',teeth:30,module:.075,at:local(PENDULUM,0,PENDULUM.pivot-.15,-.55),yaw:PENDULUM.yaw,turn:1/30,phase:0},
  {id:'sky-ring',set:'sky',teeth:0,module:1,at:[47,36,-74],yaw:-.52,pitch:.16,turn:-1/120,phase:.2},
  {id:'sky-wheel',set:'sky',teeth:44,module:.36,at:[-52,41,-66],yaw:.62,pitch:.22,turn:1/44,phase:.4},
  {id:'sky-rear',set:'sky',teeth:36,module:.34,at:[57,43,30],yaw:Math.PI+1.05,pitch:.2,turn:1/36,phase:.1},
];
/** The swinging rod is the last mover: it turns about the pendulum's pivot. */
export const SWING={at:local(PENDULUM,0,PENDULUM.pivot,0),yaw:PENDULUM.yaw};
export const place=local;
