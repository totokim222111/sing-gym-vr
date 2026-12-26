// A page on its own that shows the coach doing the HIIT exercises, with the game's code for the body, the hair and the blocks.
import * as T from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {Coach} from '../../../src/hiit/coach';
import {Blocks,Sparks} from '../../../src/hiit/blocks';
import {PUSH,REACH,blockFor,guard,handFor,reach,talk,type Body} from '../../../src/hiit/choreography';
import {Leader,demoPace} from '../../../src/hiit/pace';
import {exercises,pattern,type ExerciseId,type Step} from '../../../src/hiit/routine';

type Scene=ExerciseId|'guard'|'talk';type Outfit='gym'|'casual';
interface Data {list:{id:string;name:string;gym:string;casual:string}[];fonts:Record<string,string>}
const data=(window as unknown as {coachData:Data}).coachData,$=<E extends HTMLElement>(id:string)=>document.getElementById(id) as E;
const bytes=(text:string)=>{const raw=atob(text),out=new Uint8Array(raw.length);for(let i=0;i<raw.length;i++)out[i]=raw.charCodeAt(i);return out.buffer;};

const canvas=$<HTMLCanvasElement>('stage'),renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});renderer.setPixelRatio(Math.min(2,devicePixelRatio));
const scene=new T.Scene(),camera=new T.PerspectiveCamera(30,1,.05,30),orbit=new OrbitControls(camera,canvas);
orbit.enableDamping=true;orbit.enablePan=false;orbit.minDistance=1.2;orbit.maxDistance=8;orbit.minPolarAngle=.35;orbit.maxPolarAngle=1.62;orbit.target.set(0,.86,0);
{
  const c=document.createElement('canvas');c.width=4;c.height=256;const x=c.getContext('2d')!,g=x.createLinearGradient(0,0,0,256);g.addColorStop(0,'#c3d0cf');g.addColorStop(.62,'#9fb3b6');g.addColorStop(1,'#7f989f');x.fillStyle=g;x.fillRect(0,0,4,256);
  const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;scene.background=t;
}
const soft=(()=>{const c=document.createElement('canvas');c.width=c.height=128;const x=c.getContext('2d')!,g=x.createRadialGradient(64,64,0,64,64,64);for(const [at,a] of [[0,1],[.35,.72],[.7,.2],[1,0]] as const)g.addColorStop(at,`rgba(18,34,42,${a})`);x.fillStyle=g;x.fillRect(0,0,128,128);return new T.CanvasTexture(c);})();
const floor=new T.Mesh(new T.CircleGeometry(1.15,72),new T.MeshBasicMaterial({color:'#b7c6c6',toneMapped:false}));floor.rotation.x=-Math.PI/2;scene.add(floor);
const ring=new T.Mesh(new T.RingGeometry(1.12,1.15,96),new T.MeshBasicMaterial({color:'#e8efec',toneMapped:false}));ring.rotation.x=-Math.PI/2;ring.position.y=.001;scene.add(ring);
const shade=(order:number)=>{const m=new T.Mesh(new T.PlaneGeometry(1,1),new T.MeshBasicMaterial({map:soft,transparent:true,depthWrite:false,toneMapped:false}));m.rotation.x=-Math.PI/2;m.position.y=.002+order*.0004;m.renderOrder=order;scene.add(m);return m;};
const shadows={body:shade(1),feet:[shade(2),shade(3)]};
const blocks=new Blocks(scene,20),sparks=new Sparks(scene),coaches:Record<string,Coach>={};

let who=data.list[0].id,outfit:Outfit='gym',show:Scene='squat',leader:Leader|undefined,time=0,speed=1,playing=true,withBlocks=true,pop:{x:number;y:number;z:number;hand:'L'|'R'|'B';t:number}|undefined,yaw=0,lineup=false,since=0;
const gaps:number[]=[];
const coach=()=>coaches[who+'/'+outfit],bodyOf=(c:Coach):Body=>({eye:c.rig.eye,shoulder:c.rig.shoulder,arm:c.rig.arm});
const names:Record<Scene,[string,string]>={guard:['준비 자세','가볍게 뛰며 다음 동작을 기다리기'],talk:['설명할 때','한쪽 다리에 체중을 싣고 이야기하기'],...Object.fromEntries(exercises.map(e=>[e.id,[e.title,e.hint]])) as Record<ExerciseId,[string,string]>};
const order:Scene[]=['squat','side','punch','twist','react','guard','talk'];

function pick(next:Scene,keep=false){
  show=next;since=0;leader=next==='guard'||next==='talk'?undefined:new Leader(pattern(next));pop=undefined;if(!keep)lineup=false;
  $('title').textContent=names[next][0];$('hint').textContent=names[next][1];
  for(const b of document.querySelectorAll<HTMLButtonElement>('#moves button'))b.setAttribute('aria-pressed',String(lineup?b.dataset.move==='all':b.dataset.move===next));
}
const at=new T.Vector3();
function tick(dt:number){
  const c=coach(),b=bodyOf(c),g=c.goal;time+=dt;since+=dt;
  if(lineup&&since>9)pick(order[(order.indexOf(show)+1)%5],true);
  let turn=0;
  if(leader){
    const e=leader.exercise;turn=e.turn;
    if(leader.advance(dt,demoPace[e.id],REACH)){
      const p=blockFor(leader.step,b),hand=handFor(leader.step,leader.hit);pop={...p,hand:leader.step.hand,t:0};c.kick(hand,PUSH[e.id]);
      gaps.push(Math.hypot(c.rig.joint(hand?'L_Hand':'R_Hand').at.x-(p.x-Math.sign(p.x)*.03),c.rig.joint(hand?'L_Hand':'R_Hand').at.y-p.y,c.rig.joint(hand?'L_Hand':'R_Hand').at.z-(p.z-.085)));
      if(withBlocks){at.set(p.x,p.y,p.z).applyAxisAngle(T.Object3D.DEFAULT_UP,c.root.rotation.y);sparks.burst(at.x,at.y,at.z,leader.step.hand,6,.6);}
    }
    reach(g,b,leader.step,e.id,leader.t,time,leader.hit);
  }else if(show==='guard')guard(g,b,time,1);else talk(g,b,time,.6+.4*Math.sin(time*.4));
  yaw+=(turn-yaw)*(1-Math.exp(-6*dt));c.root.rotation.y=yaw;c.update(dt);
  blocks.begin();
  if(leader&&withBlocks){
    const put=(s:Step,glyph:string|undefined,bright:number,glow:number,size:number)=>{const p=blockFor(s,b);at.set(p.x,p.y,p.z).applyAxisAngle(T.Object3D.DEFAULT_UP,yaw);blocks.add(at.x,at.y,at.z,yaw,{hand:s.hand,glyph,bright,pulse:glow,size});};
    const now=leader.step,next=leader.upcoming;put(now,now.hits>1?String(leader.left):now.hand==='L'?'왼':'오',1,.12+.10*Math.sin(time*7),.62);if(next!==now)put(next,undefined,.25,0,.5);
    if(pop){pop.t+=dt/.22;if(pop.t<1){at.set(pop.x,pop.y,pop.z).applyAxisAngle(T.Object3D.DEFAULT_UP,yaw);blocks.add(at.x,at.y,at.z,yaw,{hand:pop.hand,bright:1,pulse:1-pop.t,size:.62*(1+.35*pop.t)*(1-pop.t*pop.t)});}else pop=undefined;}
  }
  blocks.end();sparks.update(dt);
  const place=(m:T.Mesh,p:T.Vector3,wide:number,long:number,dark:number)=>{at.copy(p).applyAxisAngle(T.Object3D.DEFAULT_UP,yaw);m.position.x=at.x;m.position.z=at.z;m.rotation.z=yaw;m.scale.set(wide,long,1);(m.material as T.MeshBasicMaterial).opacity=dark;};
  const hips=c.rig.joint('C_Hips').at;place(shadows.body,hips,1.05,.85,.34);
  (['R_Foot','L_Foot'] as const).forEach((n,i)=>{const f=c.rig.joint(n).at,rest=c.rig.joint(n).at0.y,up=Math.max(0,f.y-rest);place(shadows.feet[i],at.copy(f).setZ(f.z+.05).clone(),.24+up,.40+up,Math.max(.12,.62-up*3));});
}
function appear(old:Coach){const c=coach();for(const o of Object.values(coaches))o.root.visible=o===c;c.goal.shift=old.goal.shift;c.snap();}
async function load(id:string){
  const from=data.list.find(p=>p.id===id)!;
  for(const k of ['gym','casual'] as const)if(!coaches[id+'/'+k]){const c=await Coach.parse(id as Parameters<typeof Coach.parse>[0],bytes(from[k]),'');c.root.visible=false;scene.add(c.root);guard(c.goal,bodyOf(c),0);coaches[id+'/'+k]=c;}
}
let asked='';
async function meet(id:string){
  asked=id;for(const b of document.querySelectorAll<HTMLButtonElement>('#people button'))b.setAttribute('aria-pressed',String(b.dataset.id===id));
  const old=coach();await load(id);if(asked!==id)return;who=id;appear(old??coach());
}
function wear(next:Outfit){
  const old=coach();outfit=next;appear(old);
  for(const b of document.querySelectorAll<HTMLButtonElement>('#outfit button'))b.setAttribute('aria-pressed',String(b.dataset.outfit===next));
}
const press=(group:string,active:HTMLElement)=>{for(const b of document.querySelectorAll(`#${group} button`))b.setAttribute('aria-pressed',String(b===active));};
let glide:{from:T.Spherical;to:T.Spherical;t:number}|undefined;
const sphere=()=>new T.Spherical().setFromVector3(camera.position.clone().sub(orbit.target)),far=()=>innerWidth<innerHeight?6.6:4.5;
function look(angle:number){const from=sphere(),to=new T.Spherical(far(),1.47,angle);while(to.theta-from.theta>Math.PI)to.theta-=2*Math.PI;while(to.theta-from.theta<-Math.PI)to.theta+=2*Math.PI;glide={from,to,t:0};}
function size(){const w=innerWidth,h=innerHeight;renderer.setSize(w,h,false);camera.aspect=w/h;camera.setViewOffset(w,h,0,Math.round(document.querySelector('footer')!.offsetHeight*.5-14),w,h);}
function pause(on:boolean){playing=!on;const b=$('play');b.textContent=on?'재생':'멈춤';b.setAttribute('aria-pressed',String(on));}

async function start(){
  await Promise.all(Object.entries(data.fonts).map(async([name,file])=>{try{document.fonts.add(await new FontFace(name,bytes(file)).load());}catch{/* The system font takes over. */}}));
  $('people').append(...data.list.map(p=>{const b=document.createElement('button');b.dataset.id=p.id;b.textContent=p.name;return b;}));$('people').hidden=data.list.length<2;
  $('people').addEventListener('click',e=>{const id=(e.target as HTMLElement).closest('button')?.dataset.id;if(id)void meet(id);});
  await meet(who);
  camera.position.setFromSpherical(new T.Spherical(far(),1.47,.18)).add(orbit.target);size();addEventListener('resize',size);
  $('moves').addEventListener('click',e=>{const m=(e.target as HTMLElement).closest('button')?.dataset.move;if(!m)return;if(m==='all'){lineup=true;pick('squat',true);}else pick(m as Scene);});
  $('outfit').addEventListener('click',e=>{const o=(e.target as HTMLElement).closest('button')?.dataset.outfit;if(o)wear(o as Outfit);});
  $('speed').addEventListener('click',e=>{const b=(e.target as HTMLElement).closest('button');if(b){speed=Number(b.dataset.speed);press('speed',b);}});
  $('view').addEventListener('click',e=>{const b=(e.target as HTMLElement).closest('button');if(b)look(Number(b.dataset.angle)+(leader?.exercise.turn??0));});
  $('blocks').addEventListener('click',()=>{withBlocks=!withBlocks;$('blocks').setAttribute('aria-pressed',String(withBlocks));});
  $('play').addEventListener('click',()=>pause(playing));
  addEventListener('keydown',e=>{if(e.code==='Space'&&!(e.target instanceof HTMLButtonElement)){e.preventDefault();pause(playing);}});
  orbit.addEventListener('start',()=>{glide=undefined;});
  pick('squat');document.body.classList.add('ready');
  let last=performance.now();
  renderer.setAnimationLoop(now=>{
    if(hold)return;const real=Math.max(0,Math.min(.05,(now-last)/1000));last=now;if(playing)tick(real*speed);
    if(glide){glide.t=Math.min(1,glide.t+real/.55);const k=glide.t*glide.t*(3-2*glide.t),s=new T.Spherical(glide.from.radius+(glide.to.radius-glide.from.radius)*k,glide.from.phi+(glide.to.phi-glide.from.phi)*k,glide.from.theta+(glide.to.theta-glide.from.theta)*k);camera.position.setFromSpherical(s).add(orbit.target);if(glide.t===1)glide=undefined;}
    orbit.update();renderer.render(scene,camera);
  });
}
let hold=false;
/** For checks: stops the clock and returns frames `every` seconds apart as one picture. */
(window as unknown as {qa:unknown}).qa={gaps,coaches,meet,
  /** Runs an exercise at 72 frames a second and measures: the largest jump of a joint between two frames beyond steady movement (cm), how far the feet slide under weight, and how far soft parts move against the ribs (mm). */
  probe(id:Scene,wearing:Outfit,seconds:number){
    hold=true;if(outfit!==wearing)wear(wearing);pick(id);time=0;coach().snap();yaw=leader?.exercise.turn??0;gaps.length=0;const c=coach(),joints=['C_Hips','C_UpperChest','C_Head','R_LowerArm','L_LowerArm','R_Hand','L_Hand','R_LowerLeg','L_LowerLeg','R_Foot','L_Foot'] as const;
    let spent=0;const last=joints.map(()=>[new T.Vector3(),new T.Vector3()]),jump=joints.map(()=>0),when=joints.map(()=>0),chest=c.root.getObjectByName('J_Bip_C_UpperChest')!,soft=['L','R'].map(s=>c.root.getObjectByName(`J_Sec_${s}_Bust2`)??c.root.getObjectByName(`J_Sec_${s}_Bust1`)).filter(Boolean) as T.Object3D[],ahead=soft.map(o=>new T.Vector3(0,0,/2$/.test(o.name)?.03:.085).applyQuaternion(o.getWorldQuaternion(new T.Quaternion()).invert().multiply(c.root.quaternion))),tip=(o:T.Object3D,k:number)=>chest.worldToLocal(o.localToWorld(ahead[k].clone())),rest=soft.map((o,k)=>{c.root.updateMatrixWorld(true);return tip(o,k);}),swing:number[][]=soft.map(()=>[]);
    for(let i=0;i<seconds*72;i++){const t0=performance.now();tick(1/72);spent+=performance.now()-t0;c.root.updateMatrixWorld(true);joints.forEach((n,k)=>{const p=c.rig.joint(n).at,[a,b]=last[k];if(i>72){const d=p.clone().sub(a).sub(a.clone().sub(b)).length()*100;if(d>jump[k]){jump[k]=d;when[k]=i/72;}}b.copy(a);a.copy(p);});soft.forEach((o,k)=>swing[k].push(tip(o,k).distanceTo(rest[k])*1000));}
    hold=false;const top=joints.map((n,k)=>[n,+jump[k].toFixed(2),+when[k].toFixed(2),+(leader?1:0)] as const).sort((a,b)=>b[1]-a[1]).slice(0,4);return {id,ms:+(spent/seconds/72).toFixed(3),jump:top,soft:swing.map(s=>{const t=[...s].sort((a,b)=>a-b);return [t[t.length>>1],t[t.length-1]].map(v=>+(v??0).toFixed(1));}),far:Math.max(0,...gaps)*100};
  },
  strip(id:Scene,wearing:Outfit,from:number,every:number,count:number,angle:number,cols:number,W=360,H=480,target=[0,.80,0],distance=3.5){
    hold=true;if(outfit!==wearing)wear(wearing);pick(id);time=0;coach().snap();yaw=leader?.exercise.turn??0;gaps.length=0;const page=document.createElement('canvas'),x=page.getContext('2d')!;page.width=W*cols;page.height=H*Math.ceil(count/cols);
    renderer.setPixelRatio(1);renderer.setSize(W,H,false);const eye=new T.PerspectiveCamera(30,W/H,.05,30),aim=new T.Vector3(...target);eye.position.setFromSpherical(new T.Spherical(distance,1.48,angle)).add(aim);eye.lookAt(aim);
    const run=(s:number)=>{for(let left=s;left>1e-5;left-=1/72)tick(Math.min(left,1/72));};run(from);
    for(let i=0;i<count;i++){renderer.render(scene,eye);x.drawImage(canvas,i%cols*W,Math.floor(i/cols)*H);x.fillStyle='#12222a';x.font='18px sans-serif';x.fillText((from+i*every).toFixed(2)+'초',i%cols*W+10,Math.floor(i/cols)*H+24);run(every);}
    renderer.setPixelRatio(Math.min(2,devicePixelRatio));size();hold=false;return page.toDataURL('image/jpeg',.9);
  }};
start().catch(e=>{$('hint').textContent='3D 화면을 열지 못했어요. 다른 브라우저로 열어 주세요. ('+(e instanceof Error?e.message:e)+')';});
