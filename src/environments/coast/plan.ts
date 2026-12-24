/** Measurements in metres, shared by the venue and art/env/coast/build.mjs. */
export const WATER=-1.66;
/** Bearings of the painted sun and of the moon: degrees right of straight ahead, then elevation. */
export const SUN={azimuth:-30,elevation:7.3},MOON={azimuth:-29,elevation:16.3};
export const bearing=(azimuth:number,elevation:number):[number,number,number]=>{
  const a=azimuth*Math.PI/180,e=elevation*Math.PI/180;
  return [Math.sin(a)*Math.cos(e),Math.sin(e),-Math.cos(a)*Math.cos(e)];
};
/** Upper walkway. The player stands on a wider bastion; `left` is the open harbour edge, `right` the parapet foot. */
export const BASTION={back:13.4,front:-8.6,left:-5.75,right:6.35};
export const WALK={end:-75,back:63,left:-4.35,right:5.0};
export const PARAPET={wide:.92,high:.96};
/** The walk lies a hand's breadth below the player's platform, so no flag can rise through it. */
export const FLOOR=-.045;
export const PLATFORM={z:1.5,radius:5.1};
/** Lower landing on the harbour side. */
export const LEDGE={y:-.62,left:-8.1,back:-12.2,end:-58};
export const HEAD={x:-1.6,z:-87.5,radius:14.2,rise:.17};
export const TOWER={x:-6.6,z:-88.5,lamp:27.4};
export const QUAY={front:63,left:-74,right:40};
/** Breaks in the parapet: centre and half width along z. */
export const GAPS=[[-3.6,2.7],[-20.5,1.5],[-37.5,1.5],[-54,1.7],[22,1.8],[41,1.7]] as const;
export const LAMPS=[
  ...[-13,-25,-37,-49,-61,-72].map(z=>[-3.92,z] as const),
  ...[-15.8,-31,-46,-60.5].map(z=>[4.62,z] as const),
  [-5.32,-7.2],[5.98,-8.0],[-5.35,10.6],[5.98,9.6],[-4.0,22],[-4.0,34],[4.62,29],[-4.0,46],[4.62,50],[-4.0,57.5],
  [-9.6,-80.2],[6.4,-79.0],[-20,66],[-34,66],[-48,66],[10,66],[24,66],
] as const;
/** Light centre of a street lamp above its foot. */
export const LAMP_Y=3.42;
/** Baked maps: x0, z0, width, depth in metres. */
export const GROUND=[-9,-104,18,170] as const;
export const SEA=[-72,-116,144,186] as const;
/** Things that ride on the swell: x, z, how far they roll. */
export const MOORED=[
  [-10.6,-7.6,.045],[-17.5,-19.5,.040],[-12.8,3.6,.060],[-14.2,-1.6,.075],[-26,-8.5,.034],[-27,-34,.032],
  [-20.5,17,.038],[-11.2,24,.045],[-17,34,.040],[-30,-54,.030],[35.7,-36.5,.050],[-34,31,.034],
] as const;
