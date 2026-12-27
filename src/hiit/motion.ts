import * as T from 'three';
import {createPose,type Pose} from './rig';

interface Follow {x:number;v:number}
const make=():Follow=>({x:0,v:0});
/** A damped spring towards a goal. `damp` under 1 runs a little past the goal and settles, like a body with weight. */
function follow(s:Follow,goal:number,hz:number,damp:number,dt:number,rate=0,most=1e9){
  const w=2*Math.PI*hz,c=2*w*damp;
  for(let left=dt;left>1e-6;left-=1/120){const h=Math.min(left,1/120);s.v=(s.v+(Math.max(-most,Math.min(most,(goal-s.x)*w*w))+Math.max(-3*most,Math.min(3*most,c*rate)))*h)/(1+c*h);s.x+=s.v*h;}
}
/** How fast each part answers. The pelvis starts a turn, the chest comes after it and swings a little further. */
const trunk=[
  ['shift',1.9,.72],['drop',2.05,.60],['forward',2.0,.70],['hipLean',2.2,.68],['hipTurn',3.0,.74],['hipTilt',2.1,.60],
  ['lean',1.75,.62],['side',1.7,.58],['twist',2.2,.64],['lookYaw',2.4,.85],['lookPitch',2.2,.72],
] as const;
const pairs=[['heel',3.0,.80],['footTurn',2.8,.80],['palm',3.2,.90],['shrug',2.6,.60],['curl',3.4,.95]] as const;
/** Natural speed of a free and of a working hand (Hz), and the most an arm can accelerate a fist (m/s²). */
const FREE=2.5,TIGHT=8.5,STRONG=150;

/** Weight for the coach. The choreography sets goals that may jump; this turns them into one body in motion:
 * springs with their own speed for pelvis, chest, head and arms, a free arm that trails, and a push back from every touch. */
export class Momentum {
  readonly pose=createPose();
  private body=Object.fromEntries(trunk.map(([k])=>[k,make()])) as Record<typeof trunk[number][0],Follow>;
  private two=Object.fromEntries(pairs.map(([k])=>[k,[make(),make()]])) as Record<typeof pairs[number][0],[Follow,Follow]>;
  private hands=[0,1].map(()=>({s:[make(),make(),make()],snap:0,goal:new T.Vector3(),last:new T.Vector3()}));
  private feet=[0,1].map(()=>[make(),make()]);
  private at=new T.Vector3();private free=new T.Vector3();private before=new T.Vector3();private speed=new T.Vector3();private pull=new T.Vector3();
  private fresh=true;private effort=0;private lung=0;
  reset(){this.fresh=true;}
  /** The block pushes back: hand 0 is her right. */
  kick(hand:number,power=1){
    const h=this.hands[hand];h.s[2].v-=1.5*power;h.s[1].v+=.35*power;this.body.twist.v-=Math.sign(this.body.twist.x||1)*.9*power;this.body.drop.v+=.16*power;this.body.lookPitch.v+=.35*power;this.two.shrug[hand].v+=1.1*power;
  }
  update(g:Pose,dt:number,quick=1){
    const {pose:p,body:b,fresh}=this;
    for(const [k,hz,damp] of trunk){const s=b[k];if(fresh){s.x=g[k];s.v=0;}else follow(s,g[k],hz*quick,damp,dt);p[k]=s.x;}
    for(const [k,hz,damp] of pairs)for(let i=0;i<2;i++){const s=this.two[k][i];if(fresh){s.x=g[k][i];s.v=0;}else follow(s,g[k][i],hz*quick,damp,dt);p[k][i]=s.x;}
    for(let i=0;i<2;i++)p.curl[i]=T.MathUtils.clamp(p.curl[i],0,1);
    // The pelvis travels in an arc: it sinks while the weight moves from one leg to the other.
    p.drop+=Math.min(.045,Math.abs(b.shift.v)*.035);
    for(let i=0;i<2;i++){
      const [x,z]=this.feet[i],to=g.feet[i],foot=p.feet[i];
      // One foot steps, the other one with its heel up drags after it on its toes.
      const drags=Math.min(1,Math.max(0,g.heel[i])*4),hz=(2.7-.9*drags)*quick;
      if(fresh){x.x=to.x;z.x=to.z;x.v=z.v=0;}else{follow(x,to.x,hz,.95,dt,0,60);follow(z,to.z,hz,.95,dt,0,60);}
      const way=Math.min(.07,Math.hypot(x.v,z.v)*.032);foot.set(x.x,way*(1-.88*drags),z.x);p.heel[i]=Math.max(0,p.heel[i])+way*3.2;
    }
    // Hands. One that works goes straight to its place in the room; a free one hangs on the body and trails behind it.
    this.at.set(p.shift,-p.drop,p.forward);
    if(fresh){this.before.copy(this.at);this.speed.set(0,0,0);}
    this.pull.subVectors(this.at,this.before).divideScalar(Math.max(dt,1e-3));this.before.copy(this.at);
    const jerk=this.free.subVectors(this.pull,this.speed).clampLength(0,1.2);const [jx,jy,jz]=[jerk.x,jerk.y,jerk.z];this.speed.copy(this.pull);
    for(let i=0;i<2;i++){
      const h=this.hands[i],hand=g.hands[i],turn=p.twist*.72;
      h.snap=fresh?g.snap[i]:h.snap+(g.snap[i]-h.snap)*(1-Math.exp(-14*dt));
      const rx=hand.x-g.shift,ry=hand.y+g.drop,rz=hand.z-g.forward,c=Math.cos(turn),s=Math.sin(turn);
      this.free.set(rx*c+rz*s,ry,rz*c-rx*s);h.goal.copy(hand).sub(this.at);h.goal.lerpVectors(this.free,h.goal,h.snap);
      if(fresh)h.last.copy(h.goal);
      const hz=(FREE+(TIGHT-FREE)*h.snap)*quick,damp=.56+.30*h.snap,lead=h.snap*.9/Math.max(dt,1e-3),loose=(1-h.snap)*.55;
      // A goal that jumps to another place is a new movement, not a fast one.
      const cut=h.goal.distanceTo(h.last)>6.5*dt;
      const goal=[h.goal.x,h.goal.y,h.goal.z],old=[h.last.x,h.last.y,h.last.z],push=[jx,jy,jz];
      h.s.forEach((f,k)=>{if(fresh){f.x=goal[k];f.v=0;return;}f.v-=push[k]*loose;follow(f,goal[k],hz,damp,dt,cut?0:(goal[k]-old[k])*lead,STRONG);});
      h.last.copy(h.goal);p.hands[i].set(h.s[0].x+this.at.x,h.s[1].x+this.at.y,h.s[2].x+this.at.z);p.snap[i]=h.snap;p.extension[i]=g.extension[i];
    }
    // Breath grows with the work and calms down again slowly.
    const now=Math.min(1,Math.abs(b.drop.v)*.9+Math.abs(b.twist.v)*.25+Math.abs(b.shift.v)*.8);this.effort+=(now-this.effort)*(1-Math.exp(-(now>this.effort?.55:.16)*dt));
    this.lung+=dt*2*Math.PI*(.27+.42*this.effort);p.breath=Math.sin(this.lung)*(.5+.7*this.effort);
    this.fresh=false;return p;
  }
}
