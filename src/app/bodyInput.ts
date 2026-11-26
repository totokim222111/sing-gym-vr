import type { BodyPose } from '../game/bodyJudge';
const keys:Record<string,number>={KeyS:0,KeyA:1,KeyD:2,KeyG:3,KeyQ:4,KeyE:5};
export class DesktopBodyInput {
  private held=new Uint8Array(6);private weaveAt=-100;private direction=1;
  key(code:string,down:boolean,time:number){const key=keys[code];if(key===undefined)return false;if(down&&!this.held[key]&&(key===4||key===5)){this.weaveAt=time;this.direction=key===4?1:-1;}this.held[key]=down?1:0;return true;}
  reset(){this.held.fill(0);this.weaveAt=-100;}
  apply(p:BodyPose,time:number){p.hx+=(this.held[2]-this.held[1])*.35;p.hy-=this.held[0]*.35;const age=time-this.weaveAt;if(age>=0&&age<=.5){p.hx+=this.direction*(-.22+.44*age/.5);p.hy-=this.held[0]?0:.35;}
    p.leftTracked=p.rightTracked=!!this.held[3];p.lx=p.hx-.11;p.rx=p.hx+.11;p.ly=p.ry=p.hy-.02;p.lz=p.rz=p.hz-.22;
  }
}
/** Path-length mean over the last 100ms, including a clipped oldest segment. */
export class GuardHistory {
  private times=new Float64Array(64);private xyz=new Float64Array(192);private cursor=0;private size=0;
  reset(){this.size=this.cursor=0;}
  sample(x:number,y:number,z:number,time:number){const i=this.cursor++%64;this.times[i]=time;this.xyz[i*3]=x;this.xyz[i*3+1]=y;this.xyz[i*3+2]=z;this.size=Math.min(64,this.size+1);let length=0,duration=0;
    for(let j=1;j<this.size;j++){const a=(i-j+65)%64,b=(i-j+64)%64,dt=this.times[a]-this.times[b];if(dt<=0)continue;const from=Math.max(time-.1,this.times[b]),slice=this.times[a]-from;if(slice<=0)break;length+=Math.hypot(this.xyz[a*3]-this.xyz[b*3],this.xyz[a*3+1]-this.xyz[b*3+1],this.xyz[a*3+2]-this.xyz[b*3+2])*Math.min(1,slice/dt);duration+=Math.min(dt,slice);if(this.times[b]<=time-.1)break;}
    return duration>1e-5?length/duration:0;
  }
}
