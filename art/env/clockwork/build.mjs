// 멈춘 시간의 정원: clock house, gear train, fountain, parterre and terrace, placed as one world
// and lit by casting rays through all of it. Run from the repo root:
//   node art/env/clockwork/build.mjs [--draft] [--no-ground]
// Writes public/models/env/clockwork/scenery.glb and the ground light maps.
import sharp from 'sharp';
import * as T from 'three';
import {ambient,band,circle,disc,evenLight,Hierarchy,Kit,KIND,lamplight,lerp,light,m,seeded,seen,trim as cullAway,unit,wheel,write} from './kit.mjs';
import {armillary,balustrade,ball,bench,brass,bright,cone,cypress,dull,fountain,hedge,hourglass,iron,lamp,pavilion,pendulumFrame,pierAt,plain,rosearch,STONE,sundial,swing,trim,urn} from './garden.mjs';
import {house} from './house.mjs';
import {drum,fly,machine} from './machine.mjs';
import {ARMILLARY,bearing,DIAL,FOUNTAIN,GROUND,HOURGLASS,LAMP_Y,LAMPS,MACHINE,MOON,PARTERRE,PAVILION,PENDULUM,PIT,place,PLAZA,SUN,SWING,TERRACE,WALK,WHEELS} from '../../../src/environments/clockwork/plan.ts';

const draft=process.argv.includes('--draft'),random=seeded(2212),between=(a,b)=>a+(b-a)*random(),pick=l=>l[Math.floor(random()*l.length)];
const detail=(x,z)=>{const d=Math.hypot(x,z);return d<12.5?2:d<44?1:0;};
const parts={},part=(name,d=2)=>{const k=parts[name]??=new Kit(2);k.detail=d;return k;};
const zone=(x,z)=>z<-62?'house':z>12?(x<0?'rear-left':'rear-right'):Math.abs(x)<8&&z<-8?'walk':x<0?(z<-15?'far-left':z<0?'fountain':'left'):z<-17.5?'far-right':z<0?'parterre':'right';
const protos=new Map(),proto=(name,make,d,seed=0)=>{const key=name+d+seed;if(!protos.has(key)){const k=new Kit(d);make(k,seed);protos.set(key,k);}return protos.get(key);};
const put=(p,x,z,o={})=>part(o.zone??zone(x,z)).add(p,{x,z,y:0,...o});
const inPit=(x,z,margin)=>{const c=Math.cos(MACHINE.yaw),s=Math.sin(MACHINE.yaw),a=x-MACHINE.x,b=z-MACHINE.z,u=a*c-b*s,w=a*s+b*c;return u>PIT.x0-margin&&u<PIT.x1+margin&&w>PIT.z0-margin&&w<PIT.z1+margin;};

// ---- Buildings and machines ---------------------------------------------------------------
{const k=new Kit(0);house(k);part('house',0).add(k,{z:TERRACE.house});}
{const k=new Kit(1);machine(k);part('machine').add(k,{x:MACHINE.x,z:MACHINE.z,yaw:MACHINE.yaw});}
const glass=new Kit(2),bulbs=new Kit(2),drops=[];
{const k=new Kit(2),g=new Kit(2);for(const d of fountain(k,g))drops.push([d[0]+FOUNTAIN.x,d[1],d[2]+FOUNTAIN.z,d[3]]);part('fountain').add(k,{x:FOUNTAIN.x,z:FOUNTAIN.z});glass.add(g,{x:FOUNTAIN.x,z:FOUNTAIN.z});}
{const k=new Kit(1),g=new Kit(1);hourglass(k,g);part('right').add(k,{x:HOURGLASS.x,z:HOURGLASS.z});bulbs.add(g,{x:HOURGLASS.x,z:HOURGLASS.z});}
{const k=new Kit(1);pendulumFrame(k);part('far-right').add(k,{x:PENDULUM.x,z:PENDULUM.z,yaw:PENDULUM.yaw});}
{const k=new Kit(1);pavilion(k);part('rear-left').add(k,{x:PAVILION.x,z:PAVILION.z,yaw:.2});}
{const k=new Kit(1);armillary(k);part('left').add(k,{x:ARMILLARY.x,z:ARMILLARY.z,yaw:Math.PI/2+.3});}
{const k=new Kit(1);sundial(k);part('parterre').add(k,{x:PARTERRE.x,z:PARTERRE.z,yaw:.4});}
{const k=new Kit(2);rosearch(k);part('right').add(k,{x:10.4,z:1.5});}
{const k=new Kit(1);rosearch(k,9);part('left').add(k,{x:-11.2,z:1.5});}
put(proto('bench',bench,2),8.9,8.2,{yaw:Math.PI+.75,zone:'right'});put(proto('bench',bench,1),-8.9,8.2,{yaw:Math.PI-.75,zone:'left'});

// ---- Light and rhythm along the walk --------------------------------------------------------
for(const [x,z] of LAMPS)put(proto('lamp',lamp,detail(x,z)),x,z,{yaw:.15*Math.sin(z)});
for(const z of [-18.5,-31.5,-44.5,-57.5])for(const s of [-1,1]){if(s<0&&inPit(s*5.4,z,.6))continue;put(proto('cone',(k,q)=>cone(k,{h:3.1,r:.80,seed:q}),detail(5,z),1+(z>-30?1:0)),s*5.5,z,{scale:between(.95,1.06),yaw:between(0,6)});}
for(const s of [-1,1]){
  for(const [a,b] of [[-10.6,-22],[-22.6,-36],[-36.6,-49],[-49.6,-62]])hedge(part('walk',a>-12?1:0),[[s*3.72,a],[s*3.72,b]],{w:.36,h:.34,seed:s*7+a|0,shoots:a>-12?1.6:0});
  hedge(part(s<0?'rear-left':'rear-right',1),[[s*3.72,11.2],[s*3.72,23.8]],{w:.36,h:.34,seed:31+s});
}
// Kerb round the plaza and along the walk: single dressed stones between paving and lawn.
{const r=PLAZA.radius+.12,n=46;for(let i=0;i<n;i++){const a=(i+.5)/n*6.2832,x=Math.sin(a)*r,z=PLAZA.z+Math.cos(a)*r;if(Math.abs(x)<WALK.half+.2||Math.abs(z-1.5)<1.9)continue;part(zone(x,z)==='walk'?'walk':zone(x,z),1).box(1.182,.16,.24,[x,-.035,z],m(pick(STONE)),{yaw:a,bevel:.03,chip:.015,random});}
  for(const s of [-1,1]){for(let z=-7.2;z>-65;z-=z>-26?1.5:4.2){const l=z>-26?1.48:4.18;part('walk',z>-26?1:0).box(.24,.16,l,[s*(WALK.half+.14),-.035,z-l/2],m(pick(STONE)),{bevel:.03,chip:.012,random});}
    for(let z=10.4;z<25.4;z+=1.9)part(s<0?'rear-left':'rear-right',1).box(.24,.16,1.88,[s*(WALK.half+.14),-.035,z+.94],m(pick(STONE)),{bevel:.03,chip:.012,random});}}

// ---- Right: parterre ------------------------------------------------------------------------
{const {x:cx,z:cz,w,d}=PARTERRE,H=(path,o={})=>{const mx=path.reduce((s,p)=>s+p[0],0)/path.length,mz=path.reduce((s,p)=>s+p[1],0)/path.length;hedge(part('parterre',detail(mx*.86,mz*.86)),path,{seed:Math.floor(random()*999),...o});};
  for(const s of [-1,1]){ // Outer frame, open in the middle of every side.
    for(const e of [-1,1]){H([[cx+s*1.0,cz+e*d/2],[cx+s*w/2,cz+e*d/2]],{w:.42,h:.46});H([[cx+s*w/2,cz+e*1.0],[cx+s*w/2,cz+e*d/2]],{w:.42,h:.46});}
  }
  for(const s of [-1,1])for(const e of [-1,1]){
    const q=(u,v)=>[cx+s*u,cz+e*v];
    // A scroll that opens from the centre, a leaf inside it and a counter-curve to the corner.
    H(Array.from({length:22},(_,i)=>{const t=i/21,a=-.55+t*5.4,r=lerp(1.95,.42,t**.8);return q(4.25+Math.cos(a)*r*1.15,2.75+Math.sin(a)*r);}),{w:.28,h:.30});
    H(Array.from({length:10},(_,i)=>{const t=i/9;return q(1.15+t*1.6,1.35+1.15*Math.sin(t*2.6)+t*1.9);}),{w:.26,h:.28});
    H(Array.from({length:8},(_,i)=>{const a=lerp(.25,1.35,i/7);return q(Math.sin(a)*2.05,Math.cos(a)*2.05);}),{w:.30,h:.34});
    const c=q(w/2-.72,d/2-.72);put(proto('small-cone',(k,n)=>cone(k,{h:1.75,r:.50,seed:n+4}),detail(...c),s+e),c[0],c[1],{yaw:random()*6});
    const b=q(4.25,2.75);put(proto('ball',(k,n)=>ball(k,{r:.42,y:.06,seed:n+9}),detail(...b),0),b[0],b[1],{yaw:random()*6});
    const u=q(1.35,d/2+.0);if(e>0)put(proto('urn',(k,n)=>urn(k,{seed:n+3}),detail(...u),1),u[0],u[1]+.75,{yaw:random()*6});
  }
}
// ---- Terrace edge ---------------------------------------------------------------------------
{const X=TERRACE.half,run=(a,b,n)=>{for(let i=0;i<n;i++){const p=[lerp(a[0],b[0],i/n),lerp(a[1],b[1],i/n)],q=[lerp(a[0],b[0],(i+1)/n),lerp(a[1],b[1],(i+1)/n)],mx=(p[0]+q[0])/2,mz=(p[1]+q[1])/2,far=Math.hypot(mx,mz);balustrade(part(zone(mx,mz),far<32?1:0),p,q,{pitch:far<32?.46:far<45?.55:.8});}};
  run([-X,-62],[-X,27],14);run([X,27],[X,-62],14);run([-X,27],[-3.4,27],4);run([3.4,27],[X,27],4);
  for(const s of [-1,1])pierAt(part(s<0?'rear-left':'rear-right',1),[s*3.4,0,27],0,false);
  for(const s of [-1,1])put(proto('urn',(k,n)=>urn(k,{seed:n+3}),1,2),s*3.4,27,{y:1.13,scale:.8,zone:s<0?'rear-left':'rear-right'});
  balustrade(part('rear-right',1),[-3.1,27],[3.1,27],{pier:false});
  // The bank under it falls away into cloud.
  for(const [a,b,o] of [[[-X-.4,-62],[-X-.4,27.4],[-1,0,0]],[[X+.4,-62],[X+.4,27.4],[1,0,0]]])void a,b,o;
}
for(const [x,z,h,r] of [[-25.2,-37,9.5,1.15],[-25,-44,8.2,1.0],[-24.8,-51,10,1.2],[-25,-58,8.6,1.05],[25,-34,9.2,1.1],[25.2,-41.5,8.4,1.05],[24.9,-49,10.2,1.2],[25,-57,8.8,1.05],[25.3,-13.5,7.4,.95],[25.2,9.6,8.6,1.05],[25,14.4,7.6,.95],[-25.4,-8.0,8.2,1.0],[-25.2,8.6,8.8,1.05],[21.6,24.6,9.4,1.1],[16.8,24.9,8.0,1.0],[-24.6,24.8,8.8,1.05],[-6.7,24.9,7.2,.9],[7.0,24.9,7.2,.9]]){
  const d=Math.hypot(x,z)<31?1:0;put(proto('cypress',(k,n)=>cypress(k,{h:9,r:1.1,seed:n+1}),d,Math.abs(Math.round(x+z))%2),x,z,{scale:[r/1.1,h/9,r/1.1],yaw:random()*6});}
// Clipped balls and urns on the lawns, a yew hedge as the back of the green rooms.
for(const [x,z] of [[-7.6,14.4],[7.6,14.4],[-7.6,20.8],[7.6,20.8]])put(proto('big-ball',(k,n)=>ball(k,{r:.72,y:.02,seed:n+20}),1,0),x,z,{yaw:random()*6});
for(const [x,z] of [[-8.9,-10.9],[8.2,4.4],[-8.2,4.4],[-17.4,4.6],[-17.4,-1.6],[17.6,4.4],[17.6,-1.4]])put(proto('urn',(k,n)=>urn(k,{seed:n+3}),detail(x,z),Math.abs(Math.round(x))%3),x,z,{yaw:random()*6});
for(const [x,z,s] of [[-19.4,-4.4,1],[-19.4,7.4,1.05],[19.4,7.6,1],[13.2,7.6,.95],[-13.2,7.6,.95],[13.4,14.6,1.1],[19.6,15.4,1.05],[-7.4,-15.6,.92]])if(!inPit(x,z,.8))put(proto('cone',(k,q)=>cone(k,{h:3.1,r:.80,seed:q}),1,2),x,z,{scale:s,yaw:random()*6});
for(const [a,b,n] of [[[-13,11.6],[-24.6,11.6],'left'],[[12.4,11.6],[24.4,11.6],'right'],[[9.4,-19.6],[13.6,-19.6],'far-right'],[[10.2,-33],[23.8,-33],'far-right'],[[-24.4,-34.8],[-6.6,-34.8],'far-left']])hedge(part(n,1),[a,b],{w:.9,h:n.startsWith('far')?1.5:1.05,seed:77});
// A spare wheel put down against the balustrade long ago.
{const k=new Kit(1);wheel(k,{teeth:32,module:.17,wide:.34,rim:.42,arms:5,mat:m('#9a7a44','brass',0),hub:.5});part('rear-right').add(k,{x:12.4,y:2.45,z:26.1,yaw:Math.PI-.12,pitch:-.20});}

// ---- Things held in the air -----------------------------------------------------------------
{const leaf=(k,p,s,hex,kind='petal',flat=false)=>{const n=flat?unit([between(-.12,.12),1,between(-.12,.12)]):unit([random()-.5,random()-.5,random()-.5]),t=unit([n[1],-n[0]+.01,.3*random()]),d=t[0]*n[0]+t[1]*n[1]+t[2]*n[2],a=unit(t.map((v,i)=>v-n[i]*d)),b=[n[1]*a[2]-n[2]*a[1],n[2]*a[0]-n[0]*a[2],n[0]*a[1]-n[1]*a[0]],at=(u,v,w)=>[0,1,2].map(i=>p[i]+a[i]*u*s+b[i]*v*s+n[i]*w*s),mat=m(hex,kind);
    for(const f of flat?[1]:[1,-1])k.flat([at(-1,0,.12),at(0,-.62,-.06),at(1,0,.16),at(0,.62,-.06)],mat,n.map(v=>v*f));};
  const petals=['#f4ecd8','#efe0bd','#f7f0e2'],leaves=['#c98f35','#b8742b','#d8ab4a','#8f8a3a'];
  // A gust along the right-hand garden, stopped half way; another round the fountain.
  for(let i=0;i<125;i++){const t=random(),x=lerp(5.2,22,t)+between(-.8,.8),z=lerp(-3,-15,t)+3.2*Math.sin(t*5)+between(-1.3,1.3),y=.5+2.2*Math.sin(t*2.7)+between(-.7,1.0);leaf(part('parterre'),[x,Math.max(.25,y),z],between(.028,.05),pick(petals));}
  for(let i=0;i<70;i++){const t=random(),x=lerp(-5.6,-20,t)+between(-.6,.6),z=lerp(7.5,-3,t)+between(-1.2,1.2),y=.6+2.6*t+between(-.6,.9);leaf(part('left'),[x,y,z],between(.035,.06),pick(leaves));}
  for(let i=0;i<60;i++){const a=random()*6.28,r=.7+random()**.6*2.6,c=pick([[8.2,4.4],[10.4,1.5],[10.4,1.5]]);leaf(part('right'),[c[0]+Math.cos(a)*r,.15+random()**1.4*2.4,c[1]+Math.sin(a)*r],between(.026,.045),pick(petals));}
  for(let i=0;i<190;i++){const a=random()*6.28,r=6.2+random()*13,x=Math.cos(a)*r,z=Math.sin(a)*r-2;if(Math.abs(x)<3.4||inPit(x,z,.6))continue;leaf(part(zone(x,z)),[x,-.028,z],between(.03,.055),random()<.45?pick(petals):pick(leaves),'petal',true);}
  // White birds, stopped in the middle of a turn.
  const white=m('#f1ede4','bird'),tip=m('#5f6066','bird');
  for(let i=0;i<17;i++){
    const k=new Kit(1),up=[.55,.25,-.15,-.35,.05][i%5],W=s=>[[s*.05,.02,-.10],[s*.05,.02,.14],[s*.42,.02+up*.42,.10],[s*.46,.02+up*.40,-.14]],V=s=>[[s*.46,.02+up*.40,-.14],[s*.42,.02+up*.42,.10],[s*1.02,.02+up*.62,.24]];
    for(const s of [-1,1])for(const f of [1,-1]){k.flat(W(s),white,[0,f,0]);k.flat(V(s),i%3?white:tip,[0,f,0]);}
    k.lathe([[0,-.36],[.055,-.26],[.075,-.08],[.06,.14],[.12,.30],[0,.34]],[0,.01,0],white,6,{axis:[0,0,1],crease:2});
    const t=i/17;part('birds').add(k,{x:30+13*Math.sin(t*4.2)+between(-2,2),y:21+13*t+between(-1.4,1.4),z:-46+22*t+between(-3,3),yaw:2.2+between(-.35,.35)+t*.9,roll:between(-.5,.1),pitch:between(-.2,.1),scale:1.25});
  }
}
{ // What the floating clockwork hangs from: chains that end in the open air.
  const chain=(k,x,y,z,n,s)=>{for(let i=0;i<n;i++)k.tube(Array.from({length:6},(_,j)=>{const a=j*Math.PI/3,u=Math.cos(a)*s*.45,v=Math.sin(a)*s;return [x+(i%2?0:u),y-i*s*1.55+v,z+(i%2?u:0)];}),s*.18,dull,3,{closed:true});};
  const k=part('sky-chains',0);
  for(const [id,ends] of [['sky-ring',[[-6,-6.6,9],[6.2,-6.4,13],[0,-9,7]]],['sky-wheel',[[-4.8,-6.5,12],[5.0,-6.4,8]]]]){const w=WHEELS.find(v=>v.id===id);for(const [u,v,n] of ends)chain(k,w.at[0]+u*Math.cos(w.yaw),w.at[1]+v,w.at[2]-u*Math.sin(w.yaw),n,.55);}
}

// ---- Wheels ---------------------------------------------------------------------------------
const MOVERS=[...WHEELS,{id:'swing',set:'pendulum',at:SWING.at,yaw:SWING.yaw}],moving={};
const old=m('#a07c40','brass',.1),gold=m('#b98f45','brass',.2),pale=m('#c39a4e','brass',.2);
MOVERS.forEach((w,i)=>{
  const name={machine:'machine-wheels',house:'house-wheels',pendulum:'pendulum-works'}[w.set]??(w.at[2]<0?'sky-wheels':'sky-rear'),K=moving[name]??=Object.assign(new Kit(2),{owner:[],local:[],side:[],spans:[]});
  const k=new Kit(w.set==='machine'?(['third','drum'].includes(w.id)?0:1):w.set==='house'?0:w.set==='sky'?0:1),R=w.teeth*w.module/2,o={teeth:w.teeth,module:w.module,phase:w.phase};
  if(w.id==='drum')drum(k);else if(w.id==='fly')fly(k);else if(w.id==='swing')swing(k);
  else if(w.id==='sky-ring'){ // Clock ring without a face: two hoops, bars and plain hour blocks.
    const back=true,r=6.4;void back;for(const [q,wd,z] of [[r,.62,.34],[r*.72,.36,.26]])for(const f of [1,-1]){const n=new Kit(0);band(n,circle(q,36),wd,-z,z,q===r?gold:pale,{closed:true});k.add(n,{yaw:f>0?0:Math.PI});}
    for(let j=0;j<12;j++){const a=j*Math.PI/6,c=Math.cos(a),s=Math.sin(a);k.box(j%3?.22:.42,r*.24,.30,[c*r*.86,s*r*.86,0],bright,{roll:a-Math.PI/2,bevel:0,bottom:true});}
    for(let j=0;j<6;j++){const a=j*Math.PI/3;k.bar([Math.cos(a)*.6,Math.sin(a)*.6,0],[Math.cos(a)*r*.70,Math.sin(a)*r*.70,0],.13,old,5);}
    k.lathe([[0,-.6],[.8,-.5],[.95,-.2],[.95,.2],[.8,.5],[0,.6]],[0,0,0],bright,14,{axis:[0,0,1],crease:.5});
  }else wheel(k,{...o,...{
    main:{wide:.46,rim:.78,arms:6,hub:.80,shaft:.22,mat:gold},pinion:{wide:.62,rim:0,hub:.42,shaft:.16,mat:pale},second:{wide:.34,rim:.44,arms:5,hub:.44,shaft:.16,mat:old},
    third:{wide:.46,rim:0,hub:.32,shaft:.11,mat:pale},sunk:{wide:.42,rim:.62,arms:6,hub:.62,shaft:.18,mat:old},
    great:{wide:.70,rim:.95,arms:6,hub:1.0,mat:gold},upper:{wide:.66,rim:.44,arms:5,hub:.5,mat:pale},lower:{wide:.66,rim:0,hub:.6,mat:pale},rear:{wide:.4,rim:.5,arms:5,hub:.5,mat:old},
    escape:{wide:.12,rim:.20,arms:5,hub:.2,mat:pale},'sky-wheel':{wide:1.1,rim:1.25,arms:6,hub:1.35,mat:gold,back:true},'sky-rear':{wide:1.0,rim:1.0,arms:5,hub:1.1,mat:old,back:true},
  }[w.id]});
  const from=K.count;K.add(k,{x:w.at[0],y:w.at[1],z:w.at[2],yaw:w.yaw,pitch:w.pitch??0});
  for(let j=0;j<k.count;j++){K.owner.push(i+1);K.local.push(k.pos[j*3],k.pos[j*3+1]);K.side.push(Math.round(k.nor[j*3+2])*10+Math.round(k.pos[j*3+2]*2));}
  if(w.id!=='swing')K.spans.push([from,K.count]);
  void R;console.log('  wheel',w.id,k.idx.length/3);
});

// ---- Light ----------------------------------------------------------------------------------
// Shadows are cast from two degrees above the painted disk, so the wings do not black out the garden.
const sun=disc(bearing(SUN.azimuth,SUN.elevation+2.4),1.0,draft?3:7),moon=disc(bearing(MOON.azimuth,MOON.elevation),1.0,draft?2:5);
const hz=TERRACE.house,lamps=[...LAMPS.map(([x,z])=>[x,LAMP_Y-.05,z,1]),[-6.82,8.1,hz+7.2,4],[6.82,8.1,hz+7.2,4],[0,7.4,hz+2.5,3.2],
  [-3.4,DIAL.y-3.5,hz+4.2,9],[3.6,DIAL.y-3.0,hz+4.2,9],[0,DIAL.y+5,hz+3.8,7],[PAVILION.x,3.6,PAVILION.z,1.6]];
const floor=new Kit(0);{
  const X=TERRACE.half,ring=[[-X,-80],[X,-80],[X,27],[-X,27]],hole=[[PIT.x0,PIT.z0],[PIT.x0,PIT.z1],[PIT.x1,PIT.z1],[PIT.x1,PIT.z0]].map(([u,w])=>{const p=place(MACHINE,u,0,w);return [p[0],p[2]];});
  const v=l=>l.map(p=>new T.Vector2(...p)),faces=T.ShapeUtils.triangulateShape(v(ring),[v(hole)]),all=[...ring,...hole].map(([x,z])=>floor.vertex([x,-.03,z],[0,1,0],m('#999999'),[x,z]));
  for(const f of faces)floor.face(all[f[0]],all[f[1]],all[f[2]],[0,1,0]);
}
const started=Date.now(),clock=()=>((Date.now()-started)/1000).toFixed(0)+' s',still=Object.values(parts),movers=Object.values(moving);
const world=new Hierarchy([...still,...movers,floor]),solid=new Hierarchy([...still.filter(k=>k!==parts.birds),floor]);
console.log('world',world.pos.length/9,'triangles');
let sum=[0,0];for(const [name,k] of Object.entries(parts)){const [a,b]=cullAway(k,solid,{hidden:true});sum[0]+=a;sum[1]+=b;console.log('trim',name.padEnd(14),a,'->',b);}
console.log('kept',sum[1],'of',sum[0],clock());
for(const kit of [...still,...movers,glass,bulbs]){ // Only vertices still in use need light.
  const used=new Set(kit.idx),map=new Map(),next=new Kit(2);
  if(movers.includes(kit)){light(kit,world,{sun,moon,lamps});for(const [a,b] of kit.spans)evenLight(kit,a,b);continue;}
  for(const i of used){map.set(i,next.count);next.pos.push(...kit.pos.slice(i*3,i*3+3));next.nor.push(...kit.nor.slice(i*3,i*3+3));next.col.push(...kit.col.slice(i*3,i*3+3));next.kind.push(kit.kind[i]);next.light.push(kit.light[i]);next.uv.push(...kit.uv.slice(i*2,i*2+2));}
  kit.idx=kit.idx.map(i=>map.get(i));Object.assign(kit,{pos:next.pos,nor:next.nor,col:next.col,kind:next.kind,light:next.light,uv:next.uv});
  light(kit,world,{sun,moon,lamps,reach:kit===parts.house?4:1.5,inset:kit===parts.house?3:.9});
}
for(const kit of [...still,...movers,glass,bulbs])for(let i=0;i<kit.count;i++)if(kit.kind[i]===KIND.lamp)kit.bake[i*4+3]=1;
{ // Drops travel as loose points; the chart holds their radius.
  const k=new Kit(2);for(const [x,y,z,r] of drops)k.vertex([x,y,z],[0,1,0],m('#ffffff','water'),[r*100,random()*100]);
  while(k.count%3)k.vertex([...k.point(0)],[0,1,0],m('#ffffff','water'),[1,k.count]);k.idx=Array.from({length:k.count},(_,i)=>i);k.bake=new Float32Array(k.count*4).fill(1);moving.drops=k;console.log('drops',k.count);
}
console.log('traced',clock());
await write('clockwork',{...parts,...moving,glass,bulbs});

if(!process.argv.includes('--no-ground')){
const [x0,z0,wide,deep]=GROUND,px=draft?320:640,py=draft?576:1152,up=[0,1,0],few=Array.from({length:draft?8:14},(_,i)=>{const n=draft?8:14,u=(i+.5)/n,a=i*2.399963,r=Math.sqrt(u);return [r*Math.cos(a),r*Math.sin(a),Math.sqrt(1-u)];});
const day=Buffer.alloc(px*py*3),night=Buffer.alloc(px*py*3),u8=t=>Math.round(255*Math.min(1,Math.max(0,t)));
for(let j=0;j<py;j++)for(let i=0;i<px;i++){
  const x=x0+(i+.5)/px*wide,z=z0+(j+.5)/py*deep,o=(j*px+i)*3;
  const v=inPit(x,z,-.05)||Math.abs(x)>TERRACE.half+.4||z>TERRACE.back+.4?[0,0,.25,0]:[seen(world,[x,.006,z],sun),seen(world,[x,.006,z],moon),ambient(world,[x,.006,z],up,1.5,few),lamplight(world,[x,.006,z],up,lamps)];
  day[o]=u8(v[0]);night[o]=u8(v[1]);day[o+1]=night[o+1]=u8(v[2]);day[o+2]=night[o+2]=u8(Math.sqrt(v[3]*.5));
}
for(const [data,suffix] of [[day,''],[night,'-night']])await sharp(data,{raw:{width:px,height:py,channels:3}}).blur(.6).webp({quality:93,smartSubsample:true}).toFile('public/environments/clockwork/ground'+suffix+'.webp');
console.log('ground',px+'x'+py,clock());
}
void iron;void plain;void trim;void brass;
