/** Measurements in metres, shared by the venue and art/env/classic/build.mjs. */
/** Bearings of the sun and of the full moon: degrees right of straight ahead, then elevation. */
export const SUN={azimuth:-56,elevation:32},MOON={azimuth:35,elevation:24};
export const bearing=(azimuth:number,elevation:number):[number,number,number]=>{
  const a=azimuth*Math.PI/180,e=elevation*Math.PI/180;
  return [Math.sin(a)*Math.cos(e),Math.sin(e),-Math.cos(a)*Math.cos(e)];
};
/** The deck lies a hand's breadth below the player's platform, so no board can rise through it. */
export const FLOOR=-.045;
export const PLATFORM={z:1.5,radius:5.1};
/** Launch deck, the jetty that leaves it, and the lower landing where balloons are tied down. */
export const DECK={left:-7.3,right:6.7,front:-8.3,back:13.3,cut:1.5};
export const JETTY={half:3.15,end:-18.6,drop:.42};
export const LANDING={left:-23,right:-8.7,front:-15.5,back:11.5,y:-.62};
export const GANGWAY={from:-4.2,to:-2.4};
export const jettyY=(z:number)=>FLOOR-JETTY.drop*Math.min(1,Math.max(0,(DECK.front-z)/(DECK.front-JETTY.end)))**1.5;
/** Mean height of the cloud sea and the size of its repeating tile. */
export const SEA={y:-21,span:150};
/** Mooring masts beside the lane: x, z and whether a marker balloon rides above it. */
export const MASTS=[[-10.8,-25,1],[10.8,-25,1],[-11.2,-43,0],[11.2,-43,0],[-11.8,-62,1],[11.8,-62,1]] as const;
/** The second tower of the station and the flagship moored to it. */
export const TOWER={x:-14.5,z:-92},FLAGSHIP={x:13,z:-94,y:37,radius:15.2,gondola:9.4};
/** Things tied down on the landing. */
export const MOORED={x:-15.8,z:-7.2,radius:5.5,y:FLOOR+LANDING.y+2.9+1.302*5.5};
export const LYING={x:-15.4,z0:1.6,length:9.4};
/** Lantern lights: x, y, z, power. */
export const LAMPS=[
  [-3.62,2.86,-8.05,1],[3.62,2.86,-8.05,1],[-6.72,2.86,5.0,1],[6.12,2.86,4.8,1],
  [-9.35,2.3,-14.95,.8],[-22.35,2.3,-14.95,.8],[-22.35,2.3,10.9,.8],
  [-3.0,.95,-18.4,.35],[3.0,.95,-18.4,.35],
  [-1.15,2.3,12.85,.9],[2.15,2.3,12.85,.9],
] as const;
/** What the baked light of the boards covers: x, z, width, depth. */
export const GROUND=[-23.4,-19,30.8,32.4] as const;
/** What the shadow map of the cloud sea covers. */
export const SHADE=[-200,-200,400,400] as const;
/** Free balloons: bearing, elevation of the envelope, distance, radius, cut of the cloth, two pigments and an accent. */
export const FLEET=[
  // Right, the open side: a loose string that climbs away from the station.
  [47,9,58,5.4,1,0,3,1],[66,3.5,96,6.2,3,2,0,1],[82,14,47,4.6,2,1,0,3],[101,5,74,5.6,5,1,0,2],[58,17,128,6.0,0,3,0,1],
  [74,8.5,175,6.6,4,1,3,2],[92,9,150,6.0,1,2,0,1],[112,13,118,5.6,6,3,0,1],[38,6.4,190,6.4,2,2,0,1],[52,4.2,265,6.4,0,1,0,2],
  [87,3.8,290,6.4,3,3,0,1],[70,13,320,6.6,6,1,0,3],[105,6.6,330,6.6,0,2,0,1],[124,5.2,240,6.2,4,0,2,1],[62,6.2,410,7.0,1,3,0,1],
  [96,12,430,7.0,2,1,0,2],[33,11.5,370,6.8,0,3,0,1],
  // Behind and on the left only a few, so the station keeps the attention.
  [148,17,84,5.2,3,3,0,1],[-152,12,120,5.8,0,1,0,3],[-126,20,70,4.8,6,2,0,1],[-98,9,180,6.4,2,3,0,1],[-112,5,310,6.6,1,1,0,2],
  [-38,15,230,6.4,4,1,3,2],[-30,8,390,6.8,3,2,0,1],[-22,21,160,5.6,5,1,0,3],[22,25,210,6.0,3,1,0,3],[-168,7,360,6.8,0,2,0,1],
] as const;
/** Cloud banks: bearing, distance, foot, width, height, picture 0 to 4, seconds of phase. Far to near. */
export const BANKS=[
  [-68,300,-32,230,150,2,0],[72,300,-32,190,118,1,3],[128,290,-32,120,168,0,5],[-140,300,-32,210,128,2,8],[172,280,-30,220,92,4,2],
  [34,270,-30,120,44,1,4],[-33,260,-30,110,52,3,7],[100,230,-28,120,76,2,1],
  [-100,190,-26,130,92,0,6],[58,170,-26,96,34,4,9],[148,170,-26,120,58,1,2],[-46,150,-25,74,36,1,3],
  [84,120,-24,62,38,3,5],[24,130,-25,56,17,4,1],[-24,125,-25,50,17,4,6],[-80,105,-24,84,31,1,8],[118,98,-24,74,29,4,4],
  [66,78,-23,46,22,3,2],[-128,92,-24,70,38,2,7],[100,66,-22,40,18,1,9],
] as const;
