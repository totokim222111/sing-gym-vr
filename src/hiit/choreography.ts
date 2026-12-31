import type {Pose} from './rig';
import {posture,type ExerciseId,type Step} from './routine';
import {stepTime} from './pace';

/** Size of the coach's body, taken from her own skeleton. */
export interface Body {eye:number;shoulder:number;arm:number}
const clamp=(v:number,a=0,b=1)=>Math.max(a,Math.min(b,v)),smooth=(t:number)=>{t=clamp(t);return t*t*(3-2*t);};

/** Where the coach reaches for a block. She mirrors the player: a block on the player's left is on the same side for her,
 * so her right hand (index 0) copies the player's left hand. x keeps its world sign, z turns around to face the player. */
export function blockFor(step:{x:number;y:number;z:number},body:Body,out={x:0,y:0,z:0}){
  const scale=body.eye/1.6;out.x=step.x*scale;out.y=step.y*body.eye;out.z=-step.z*scale;return out;
}
/** The hand of the coach that answers this touch. */
export const handFor=(step:Step,hit:number)=>step.hand==='L'?0:step.hand==='R'?1:hit%2;

/** Signs, seen on the coach: `side` and `hipTilt` above 0 lean the trunk and raise the pelvis towards her right and left,
 * `twist` above 0 turns her to her left. Everything here is a goal; `Momentum` gives it weight. */
export function guard(pose:Pose,body:Body,time:number,energy=1){
  pose.action=undefined;pose.plantIn=undefined;
  const step=Math.sin(time*2.6),bounce=Math.sin(time*5.2)*.012*energy;
  pose.shift=step*.028*energy;pose.drop=.05+bounce;pose.forward=-.01;pose.lean=.13;pose.side=step*.035*energy;pose.twist=Math.sin(time*2.6-.7)*.07*energy;pose.lookYaw=0;pose.lookPitch=.02;
  pose.hipLean=.05;pose.hipTurn=Math.sin(time*2.6)*.05*energy;pose.hipTilt=step*.05*energy;
  for(let i=0;i<2;i++){
    const out=i===0?-1:1;pose.hands[i].set(out*(.125+.01*i),body.shoulder-.085-.03*i+bounce*.6,.225+.035*i);pose.feet[i].set(out*.095*body.eye/1.6,0,0);
    // The foot without weight comes up on its toes.
    pose.curl[i]=1;pose.elbow[i]=0;pose.heel[i]=Math.max(0,-out*step)*.30*energy;pose.footTurn[i]=0;pose.palm[i]=0;pose.shrug[i]=.03;pose.snap[i]=0;pose.extension[i]=0;
  }
}
/** Talking, before and between the exercises: the weight on one leg, relaxed arms, a hand that explains now and then. */
export function talk(pose:Pose,body:Body,time:number,amount:number){
  guard(pose,body,time*.45,.35);
  const beat=Math.sin(time*2.1),sway=Math.sin(time*.62);
  pose.shift=.032*sway;pose.drop=.018+.006*(1-Math.abs(sway));pose.lean=.02;pose.forward=0;pose.hipLean=0;
  pose.hipTilt=.085*sway;pose.hipTurn=-.05*sway;pose.side=-.055*sway+.012*beat*amount;pose.twist=.05*sway+.05*beat*amount;
  pose.hands[0].set(-.235-.035*beat*amount,body.shoulder-.32+amount*(.07+.05*beat),.16+.08*amount);pose.hands[1].set(.262,body.shoulder-.485+.010*beat,.035);
  pose.curl[0]=.22;pose.curl[1]=.38;pose.palm[0]=-.35*amount;pose.shrug[0]=.03+.04*amount*Math.max(0,beat);pose.shrug[1]=0;
  pose.heel[0]=Math.max(0,sway)*.22;pose.heel[1]=Math.max(0,-sway)*.22;
  pose.lookYaw=.05*beat*amount;pose.lookPitch=.02+.03*Math.max(0,-beat)*amount;
}

/** One touch: `t` runs 0..1, and the fist meets the block at `REACH`. Both the demo and the work phase use it. */
export const REACH=.52;
/** How hard the block pushes back in each exercise. */
export const PUSH:Record<ExerciseId,number>={squat:.4,side:.45,punch:.8,twist:.55,react:.45};
/** Out to the block and back again. The legs and the pelvis read it a moment ahead of the hand. */
const out=(t:number,sharp:boolean)=>{
  const start=sharp?.165:.10,hold=sharp?.035:.10;
  return smooth((t-start)/(REACH-start))*(1-smooth((t-REACH-hold)/(1-REACH-hold)));
};
export function reach(pose:Pose,body:Body,step:Step,exercise:ExerciseId,t:number,time:number,hit:number){
  guard(pose,body,time,.4);
  exercise=step.move??exercise;
  if(t<=REACH+.055)pose.plantIn=Math.max(0,(REACH-t)*stepTime(exercise,step));
  const punch=exercise==='punch',at=blockFor(step,body),k=out(t,punch),early=out(t+.10,punch),wind=smooth(t/.10)*(1-smooth((t-.10)/.14));
  const own=handFor(step,hit),far=1-own,scale=body.eye/1.6,dirOwn=own===0?-1:1,turn=own===0?1:-1;
  const free=pose.hands[far],high=smooth((at.y-body.shoulder*1.02)/(.20*scale));
  pose.snap[own]=1;pose.palm[own]=.14+.86*k;pose.shrug[own]=.05+.16*high*k;
  if(step.z===0){
    // Plant towards the wall, unload the far heel, and drive the belt
    // before opening the shoulders. Keep the head over the leading knee.
    const dir=Math.sign(step.x),lead=dir<0?0:1,rear=1-lead,across=rear===own;
    const push=smooth(t/.19)*(1-smooth((t-.46)/.43));
    const belt=smooth((t-.04)/.24)*(1-smooth((t-.50)/.41));
    const chest=smooth((t-.11)/.25)*(1-smooth((t-.53)/.40));
    pose.action='punch';
    pose.shift=dir*(.02-.035*wind+.126*belt)*scale;
    pose.drop=(.125+.036*wind-.045*belt+Math.max(0,.74-step.y)*.76)*scale;
    pose.forward=-.025*scale;pose.lean=.13;pose.side=-dir*.042*belt;pose.hipTilt=-dir*.05*belt;
    pose.twist=dir*(.12+(across?1.32:.91)*chest-.10*wind);
    pose.hipTurn=dir*(.37*belt-.065*chest);
    pose.feet[lead].set(dir*.252*scale,0,.035*scale);
    pose.feet[rear].set(-dir*.12*scale,0,-.03*scale);
    pose.footTurn[lead]=dir*.54*push;pose.footTurn[rear]=dir*.81*push;
    pose.heel[rear]=.61*push;pose.heel[lead]=0;
  }else if(step.flow){
    // Adjacent rapid targets share a base. Transfer weight between the
    // knees instead of starting a new shuffle on every corner of a path.
    const dir=step.x<0?-1:1,across=dir*dirOwn<0,side=clamp(Math.abs(step.x)/.72);
    const low=smooth((.87-step.y)/.75),pivot=clamp((.38+step.z)/.38);
    const lead=dir<0?0:1,rear=1-lead;
    pose.action='punch';
    const drive=out(t+.155,false);
    const overhead=smooth((step.y-.97)/.105);
    const wide=smooth((Math.abs(step.x)-.535)/.385)*(1-pivot);
    const stride=dir*(wide*(.39-.09*low)+overhead*side*(.22-.07*wide))*scale;
    pose.shift=stride+step.x*(.12+(.16+(across?.08:0))*drive)*(1-.36*pivot)*scale;
    pose.drop=(.035+.50*low+.020*wind-.03*high)*scale;
    pose.forward=(-.085*low+.055*early)*scale;
    pose.lean=.1+.72*low;pose.hipLean=.04+.16*low;
    pose.twist=dir*side*(.13+(across?.81:.20)*early+.61*pivot*early);
    pose.hipTurn=dir*side*(across?.27:.12)*drive;pose.hipTilt=-dir*side*.055;pose.side=-dir*side*(.066+.06*low);
    const stance=(.174-.073*wide-.056*overhead)*scale;
    pose.feet[0].set(stride-stance,0,.028*scale);
    pose.feet[1].set(stride+stance,0,-.028*scale);
    pose.footTurn[lead]=dir*(.09+.44*pivot);pose.footTurn[rear]=dir*side*.58*drive;
    pose.heel[rear]=Math.max(side*(across?.52:.26),.60*overhead)*drive;
    pose.heel[lead]=.26*overhead*drive;
  }else if(exercise==='squat'){
    const low=posture(step.need).drop>0;
    pose.action=low?'sitting':'rising';
    if(low){
      // The hips go back first, the back stays long and the free arm balances in front.
      pose.drop=.365*scale;pose.forward=-.173*scale;pose.lean=.52;pose.hipLean=.16;pose.twist=turn*.20*early;pose.side=-dirOwn*.09*early;pose.hipTilt=0;pose.hipTurn=0;
      if(step.need==='deep'||step.need==='low'||step.need==='sink'){
        pose.drop=(step.need==='sink'?.495:step.need==='low'?.465:.423)*scale;pose.lean=step.need==='deep'?.53:.68;
        pose.forward=-.165*scale;pose.hipLean=.19;pose.shift=at.x*.12;pose.twist+=at.x*.38;
      }
      for(let i=0;i<2;i++)pose.heel[i]=0;
    }else{
      // Press through both feet. The side that reaches grows long.
      pose.drop=(.075-.046*early)*scale;pose.forward=.015;pose.lean=.03;pose.hipLean=0;pose.shift=at.x*.16*early;pose.side=dirOwn*.10*early;pose.hipTilt=dirOwn*.07*early;pose.twist=turn*.18*early;
      pose.heel[own]=pose.heel[far]=0;
    }
    for(let i=0;i<2;i++)pose.feet[i].set((i===0?-1:1)*.095*scale,0,0);
  }else if(exercise==='side'&&posture(step.need).drop){
    const dir=Math.sign(step.x),lead=dir<0?0:1,other=1-lead,front=posture(step.need).forward>0;
    pose.shift=dir*Math.max(Math.abs(posture(step.need).shift)*1.48,front?.105:.26)*scale;pose.forward=(front?posture(step.need).forward+.035:-.045)*scale;
    pose.drop=Math.max(.27,posture(step.need).drop+.06)*scale;pose.lean=.31;pose.hipLean=.14;pose.hipTilt=-dir*.09;
    pose.twist=dir*(front?.14+.16*early:.23+.69*early);
    pose.hipTurn=dir*(front?.055:.06)*out(t+.15,false);
    pose.side=-dir*(front?.08:.14);
    if(!front){pose.shift+=dir*.065*scale;pose.forward=.045*scale;pose.footTurn[other]=dir*.39*early;}
    pose.feet[lead].set(dir*(front?.15:.52)*scale,0,(front?.46:.08)*scale);
    pose.feet[other].set(dir*(front?-.13:.06)*scale,0,-.12*scale);pose.heel[other]=front?.68:.25;pose.heel[lead]=0;
  }else if(exercise==='side'&&step.need!=='stand'&&step.need!=='center'){
    const dir=Math.sign(step.x),lead=dir<0?0:1,other=1-lead;
    const highStep=smooth((Math.abs(step.x)-.92)/.12)*high;
    pose.shift=dir*(Math.max(.275,Math.abs(posture(step.need).shift)*1.6)+.08*highStep)*scale;
    pose.drop=(.145-.085*high-.036*highStep)*scale;pose.forward=(.065+.05*highStep)*scale;
    pose.lean=.17;pose.hipLean=.06;pose.side=-dir*(.05+.10*early);pose.hipTilt=-dir*.09;
    // Follow the lead foot with the rear one so the stance does not pull the pelvis down.
    pose.feet[lead].set(pose.shift+dir*.11*scale,0,.07*scale);
    pose.feet[other].set(pose.shift-dir*(.24-.075*highStep)*scale,0,-.02*scale);pose.heel[lead]=0;pose.heel[other]=.32;pose.footTurn[other]=dir*.22;
    pose.twist=dir*(.23+(.82+(.56+step.z)*.55)*early);
    pose.hipTurn=dir*(.13+.17*out(t+.16,false));pose.footTurn[lead]=dir*.22;
    pose.footTurn[other]=dir*.67*early;pose.heel[other]=.14+.45*early;
    pose.shift+=dir*.078*early*scale;pose.forward+=.052*early*scale;
  }else if(exercise==='twist'&&dirOwn*step.x<0){
    const back=own===0?0:1;
    pose.twist=turn*(.16+.70*early)-turn*.14*wind;pose.hipTurn=turn*(.08+.26*out(t+.18,false));pose.drop=.085+.045*Math.sin(Math.PI*clamp(t/REACH));pose.lean=.11;pose.shift=turn*.055*early;pose.hipTilt=turn*.05*early;pose.side=-turn*.05*early;
    pose.feet[0].set(-.13,0,.01);pose.feet[1].set(.13,0,.01);pose.heel[back]=.62*early;pose.footTurn[back]=turn*.62*early;pose.heel[1-back]=0;
  }else if(punch){
    // Left foot back: her right hand is the short jab, her left the cross that comes from the rear heel.
    const cross=own===1,power=cross?1:.74;
    pose.action='punch';
    // Coil, push off the ball of the rear foot, turn the belt, then
    // the shoulder. The jab uses less rotation than the rear cross.
    const load=smooth(t/.115)*(1-smooth((t-.115)/.19));
    const push=smooth(t/.19)*(1-smooth((t-.36)/.47));
    const drive=smooth((t-.055)/.21)*(1-smooth((t-.445)/.42));
    const chest=smooth((t-.13)/.22)*(1-smooth((t-.48)/.43));
    pose.twist=turn*(.72*power*chest-.15*load)-.055;pose.hipTurn=turn*(.35*power*drive-.06*chest-.08*load);
    // Give the straight enough room to open at the elbow, leaving a
    // small bend at impact. Move the whole stance with the pelvis.
    const setback=.068*scale;
    pose.drop=.086+.046*load-.039*drive+.012*chest;pose.lean=.13+.07*chest;pose.forward=.066*drive*power-.030*load-setback;
    pose.shift=.047*load-(cross?.062:.029)*drive;pose.side=turn*.065*chest;pose.hipTilt=turn*-.055*drive;
    pose.feet[0].set(-.085,0,.10-setback);pose.feet[1].set(.095,0,-.13-setback);pose.heel[0]=0;
    pose.heel[1]=.09+(cross?.58:.23)*push;pose.footTurn[1]=cross?-.55*push:-.13*push;
    pose.shrug[own]=.07+.10*k;
  }else{
    const across=Math.sign(step.x)!==dirOwn,low=Math.max(0,.86-step.y);
    pose.twist=(Math.sign(step.x)*.12+(across?turn*.46:0))*early;pose.hipTurn=pose.twist*.35;pose.shift=step.x*.20*early;pose.drop=.065+low*.75*scale*early;pose.lean=.12+low*.8*early;pose.hipLean=.05+low*.5*early;
    pose.side=(high>.5?dirOwn*.08:-dirOwn*.07)*early;pose.hipTilt=step.x*.16*early;pose.heel[far]=.34*early;pose.heel[own]=.10*high*early;
  }
  // Keep the free fist at cheek height as the punching shoulder advances.
  // The pelvis moves first, then the chest, then the working elbow.
  const rotation=clamp(Math.abs(pose.twist)/1.4);
  pose.snap[far]=.87;pose.palm[far]=.08;
  free.set((-dirOwn*.14+Math.sin(pose.twist)*.051)*scale,body.shoulder-.035*scale,(.225-.05*rotation)*scale);
  pose.elbow[own]=(.08+.21*rotation)*k;
  pose.elbow[far]=.025;
  // At contact the IK chain ends between the strike plates. The forearm still has
  // its original bone length, including when the elbow is bent for a low target.
  const extra=.12*scale;
  pose.extension[own]=extra*k;
  if(step.hand==='B')at.x+=dirOwn*.042*scale;
  const rotating=step.flow||step.z===0;
  const sx=pose.shift+dirOwn*.15*scale*(rotating?Math.cos(pose.twist):1),sy=body.shoulder-pose.drop,sz=pose.forward+pose.lean*.32+Math.sin(pose.twist*turn)*.15*scale;
  const dx=at.x-sx,dy=at.y-sy,dz=at.z-sz,dist=Math.max(.001,Math.hypot(dx,dy,dz));
  const lack=clamp(dist-body.arm*.93-extra,0,.17*scale)*early/dist;
  pose.shift+=lack*dx;pose.forward+=lack*dz;pose.drop-=lack*dy;
  if(rotating)pose.shift=clamp(pose.shift,pose.feet[0].x-.04*scale,pose.feet[1].x+.04*scale);
  if(step.z===0){
    const transfer=(.18+.08*high)*scale;
    pose.shift=clamp(pose.shift,-transfer,transfer);
  }
  for(let i=0;i<2;i++){pose.hands[i].x+=pose.shift;pose.hands[i].y-=pose.drop-.045;pose.hands[i].z+=pose.forward+pose.lean*.12;}
  const hand=pose.hands[own],from={x:hand.x,y:hand.y,z:hand.z-.06*wind};
  const arc=Math.sin(Math.PI*clamp((t-.10)/(REACH-.10)))*(punch?.012:.05);
  hand.set(from.x+(at.x-from.x)*k,from.y+(at.y-from.y)*k+arc,from.z+(at.z-from.z)*k);
  // Circle outside the ribs on the way to/from a side-facing hook.
  if(step.z===0)hand.z+=.145*scale*4*k*(1-k);
  pose.lookYaw=clamp(Math.atan2(at.x-pose.shift,Math.max(.16,at.z))*.67,-.90,.90)*early;pose.lookPitch=at.y<body.eye*.75?.18*early:.02;
}

/** Use the recovery after the last hit to start walking to the next station.
 * The feet get a destination, while the gloves retract relative to the chest. */
export function prepareStep(p:Pose,next:Pose,b:Body,current:Step,upcoming:Step,id:ExerciseId,t:number,time:number){
  if(t<.53||upcoming===current)return;
  reach(next,b,upcoming,id,0,time,0);
  if(Math.max(p.feet[0].distanceTo(next.feet[0]),p.feet[1].distanceTo(next.feet[1]))<.14)return;
  const stride=(next.feet[0].x+next.feet[1].x-p.feet[0].x-p.feet[1].x)*.5;
  const depth=(next.feet[0].z+next.feet[1].z-p.feet[0].z-p.feet[1].z)*.5;
  // Release the loaded leg before lifting it on a wide reversal. Press
  // towards the exit foot with both shoes down, unwinding to guard.
  const across=Math.abs(stride)>.40,leave=across?.73:.63;
  if(!across&&t<leave)return;
  const recovery=across?smooth((t-.53)/.175):smooth((t-.63)/.34);
  const walking=t>=leave;
  const unwind=across?(p.feet[0].x+p.feet[1].x)*.5+Math.sign(stride)*.055-p.shift:next.shift-p.shift-stride;
  const dx=(walking?stride:0)+unwind*recovery,dz=(walking?depth:0)+(next.forward-p.forward-depth)*recovery;
  if(across){
    p.side*=1-recovery;
    p.drop+=.025*Math.sin(recovery*Math.PI);
  }
  p.shift+=dx;p.forward+=dz;
  for(let i=0;i<2;i++){
    if(walking)p.feet[i].copy(next.feet[i]);
    p.hands[i].x+=dx;p.hands[i].z+=dz;
    p.heel[i]*=1-recovery;p.footTurn[i]*=1-recovery;
  }
  p.twist*=1-recovery;p.hipTurn*=1-recovery;p.hipTilt*=1-recovery;
}
