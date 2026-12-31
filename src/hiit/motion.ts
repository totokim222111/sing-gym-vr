import * as T from 'three';
import {Footwork} from './footwork';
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
const pairs=[['heel',6.6,.83],['footTurn',5.8,.85],['elbow',6.2,.84],['palm',3.2,.90],['shrug',2.6,.60],['curl',3.4,.95]] as const;
/** Natural speed of a free and of a working hand (Hz), and the most an arm can accelerate a fist (m/s²). */
const FREE=2.5,TIGHT=8.5,STRONG=150;

/** Weight for the coach. The choreography sets goals that may jump; this turns them into one body in motion:
 * springs with their own speed for pelvis, chest, head and arms, a free arm that trails, and a push back from every touch. */
export class Momentum {
  readonly pose=createPose();
  private body=Object.fromEntries(trunk.map(([k])=>[k,make()])) as Record<typeof trunk[number][0],Follow>;
  private two=Object.fromEntries(pairs.map(([k])=>[k,[make(),make()]])) as Record<typeof pairs[number][0],[Follow,Follow]>;
  private hands=[0,1].map(()=>({s:[make(),make(),make()],snap:0,goal:new T.Vector3(),last:new T.Vector3()}));
  private steps=new Footwork();
  private action:Pose['action'];
  private elapsed=0;private fromDrop=0;private fromZ=0;
  private at=new T.Vector3();private free=new T.Vector3();private before=new T.Vector3();private speed=new T.Vector3();private pull=new T.Vector3();
  private fresh=true;private effort=0;private lung=0;
  reset(){this.fresh=true;}
  /** The block pushes back: hand 0 is her right. */
  kick(hand:number,power=1){
    const h=this.hands[hand];h.s[2].v-=1.5*power;h.s[1].v+=.35*power;this.body.twist.v-=Math.sign(this.body.twist.x||1)*.9*power;this.body.drop.v+=.16*power;this.body.lookPitch.v+=.35*power;this.two.shrug[hand].v+=1.1*power;
  }
  update(g:Pose,dt:number,quick=1){
    const {pose:p,body:b,fresh}=this;
    const {steps}=this,punch=g.action==='punch',sit=g.action==='sitting',squat=sit||g.action==='rising';
    steps.advance(g.feet,dt*quick,fresh,p.shift,g.plantIn);
    const [a,z]=steps.feet;
    // Once the leading shoe is down, load it. A trailing foot can remain
    // staggered without pulling a cross back to the midpoint of the stance.
    const lead=g.shift<0?0:1;
    const support=steps.feet[lead],distance=support.distanceTo(g.feet[lead]);
    const load=T.MathUtils.smoothstep(Math.abs(g.shift),.34,.57)*(1-T.MathUtils.smoothstep(distance,.015,.11));
    const left=.5+(lead?1:-1)*.34*load;
    const dx=(a.x-g.feet[0].x)*(1-left)+(z.x-g.feet[1].x)*left;
    const dz=(a.z-g.feet[0].z)*(1-left)+(z.z-g.feet[1].z)*left;
    const travelling=Math.min(1,Math.hypot(dx,dz)*6);
    // On the way into a wide stance the target is already asking for
    // a sideways reach. Save it for the lead shoe's landing.
    const reach=g.shift-(g.feet[0].x+g.feet[1].x)*.5;
    const brake=reach*dx<0?T.MathUtils.smoothstep(Math.abs(dx),.018,.15)*T.MathUtils.smoothstep(Math.abs(reach),.06,.18):0;
    const shift=g.shift+dx+.045*steps.transfer-.8*reach*brake;
    let drop=g.drop,forward=g.forward+dz;
    if(fresh||g.action!==this.action){
      this.action=g.action;this.elapsed=0;
      this.fromDrop=fresh?drop:b.drop.x;this.fromZ=fresh?forward:b.forward.x;
    }
    this.elapsed+=dt*quick;
    if(squat){
      // Sit back before sinking. At the reversal load both knees briefly,
      // then drive upwards and let the rib cage follow the pelvis.
      const t=this.elapsed,press=!sit&&this.fromDrop>.19;
      const y=T.MathUtils.smoothstep(t,press?.048:.018,sit?.36:.30);
      const hinge=T.MathUtils.smoothstep(t,press?.066:0,sit?.27:.33);
      drop=T.MathUtils.lerp(this.fromDrop,drop,y)+(press?.018*Math.sin(Math.PI*Math.min(1,t/.12)):0);
      forward=T.MathUtils.lerp(this.fromZ,forward,hinge);
    }
    drop+=steps.compression+.024*travelling;
    for(const [k,hz,damp] of trunk){
      const s=b[k],turn=k==='twist'||k==='side'||k==='hipTurn';
      const goal=k==='shift'?shift:k==='forward'?forward:k==='drop'?drop:turn?g[k]*(1-.34*brake):g[k];
      const leg=k==='shift'||k==='forward'||k==='drop';
      const speed=punch?(leg||k==='hipTurn'?7.3:5.4):leg?(squat?5.4:3.65):hz;
      // 'most' limits spring force, so scale it with damping to keep
      // the same travel speed at demo and workout tempo.
      const most=leg?2*Math.PI*speed*quick*1.64*(k==='shift'?2.05:1.75)*quick:1e9;
      if(fresh){s.x=goal;s.v=0;}else follow(s,goal,speed*quick,leg?.82:damp,dt,0,most);
      p[k]=s.x;
    }
    // Dampen the target, not the already filtered angle. A new station may
    // be metres away in one frame, but the rear heel must roll down first.
    for(const [k,hz,damp] of pairs)for(let i=0;i<2;i++){
      const s=this.two[k][i],target=g[k][i]*(k==='heel'||k==='footTurn'?1-travelling:1);
      if(fresh){s.x=target;s.v=0;}else follow(s,target,hz*quick,damp,dt);
      p[k][i]=s.x;
    }
    for(let i=0;i<2;i++){
      p.feet[i].copy(steps.feet[i]);p.curl[i]=T.MathUtils.clamp(p.curl[i],0,1);
      p.heel[i]=Math.max(0,p.heel[i]);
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
      this.free.set(rx*c+rz*s,ry,rz*c-rx*s);h.goal.copy(hand).sub(this.at);
      // Keep the guard on the moving rib cage until the legs have
      // carried the body up to the target.
      h.goal.x+=dx;h.goal.z+=dz;
      if(squat)h.goal.y+=g.drop-p.drop;
      h.goal.lerpVectors(this.free,h.goal,h.snap);
      if(fresh)h.last.copy(h.goal);
      const hz=(FREE+(TIGHT-FREE)*h.snap)*quick,damp=.56+.30*h.snap,lead=h.snap*.9/Math.max(dt,1e-3),loose=(1-h.snap)*.55;
      // A goal that jumps to another place is a new movement, not a fast one.
      // A maintained 4–5 Hz combination has a short acceleration window.
      // Preserve the velocity feed-forward for a fast continuous extension,
      // while still rejecting a jump to a different station.
      const drive=punch&&g.extension[i]>.001;
      const cut=h.goal.distanceTo(h.last)>(drive?13:6.5)*dt;
      const goal=[h.goal.x,h.goal.y,h.goal.z],old=[h.last.x,h.last.y,h.last.z],push=[jx,jy,jz];
      h.s.forEach((f,k)=>{if(fresh){f.x=goal[k];f.v=0;return;}f.v-=push[k]*loose;follow(f,goal[k],hz,damp,dt,cut?0:(goal[k]-old[k])*lead,drive?STRONG*2:STRONG);});
      h.last.copy(h.goal);p.hands[i].set(h.s[0].x+this.at.x,h.s[1].x+this.at.y,h.s[2].x+this.at.z);p.snap[i]=h.snap;p.extension[i]=g.extension[i];
    }
    // Breath grows with the work and calms down again slowly.
    const now=Math.min(1,Math.abs(b.drop.v)*.9+Math.abs(b.twist.v)*.25+Math.abs(b.shift.v)*.8);this.effort+=(now-this.effort)*(1-Math.exp(-(now>this.effort?.55:.16)*dt));
    this.lung+=dt*2*Math.PI*(.27+.42*this.effort);p.breath=Math.sin(this.lung)*(.5+.7*this.effort);
    this.fresh=false;return p;
  }
}
