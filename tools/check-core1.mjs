import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {chromium} from '@playwright/test';
import sharp from 'sharp';

const out='tools/shots/core1', base='http://127.0.0.1:5189';
await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'chrome',args:['--use-angle=d3d11','--autoplay-policy=no-user-gesture-required']});
const errors=[];
async function open(query,large=false){
  const page=await browser.newPage({viewport:large?{width:1440,height:900}:{width:720,height:480}});
  page.on('pageerror',error=>errors.push(error.message));
  page.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text());});
  page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url());});
  await page.routeWebSocket('ws://127.0.0.1:5189/**',ws=>ws.send('{"type":"connected"}'));
  if(query.includes('emulate=quest'))await page.addInitScript(()=>{
    if(!localStorage.getItem('vrgym.profile'))localStorage.setItem('vrgym.profile',JSON.stringify({
      height:170,reach:.68,gloveLeft:[0,-1,0],gloveRight:[0,-1,0]}));
  });
  // Expose only the actual frame callback so stills and full-chart sampling use the play renderer.
  await page.route(url=>url.pathname==='/src/app/play.ts',async route=>{
    const response=await route.fetch(),source=await response.text(),start='renderer.setAnimationLoop((ms) => {';
    assert(source.includes(start));
    await route.fulfill({response,body:source.replace(start,'renderer.setAnimationLoop(window.coreReviewFrame = (ms) => {')});
  });
  await page.goto(base+'/play.html?env=lake&fx=high&art=new&ui=screen&'+query,{waitUntil:'domcontentloaded',timeout:90000});
  await page.waitForFunction(()=>window.vrgym&&window.coreReviewFrame);
  await page.evaluate(()=>Promise.all([vrgym.artReady,vrgym.environment().ready,vrgym.ui().ready]));
  return page;
}
function gloves(){
  const a=window.vrgym;
  for(const [i,g] of a.objects.gloves.roots.entries()){
    a.scene.add(g);a.metrics.track(g,'objects');g.visible=true;
    g.position.set(i?.29:-.29,1.27,-.46);g.rotation.set(-1.5,0,i?.88:-.88);
  }
}
async function play(sampled,songId,difficulty='normal'){
  const page=await open('autoplay=1');
  await page.waitForSelector('input[name=song]');
  if(songId)await page.locator('input[name=song][value="'+songId+'"]').check();
  await page.getByLabel(difficulty==='normal'?'보통':'쉬움',{exact:true}).check();
  await page.getByRole('button',{name:'데스크톱 시작',exact:true}).click();
  await page.waitForFunction(()=>vrgym.snapshot().phase==='playing',null,{timeout:45000});
  await page.evaluate(gloves);
  await page.evaluate(async()=>{
    const e=vrgym.engine(),original=e.strike.bind(e),{DIRECTIONS}=await import('/src/game/judge.ts');
    window.coreAim={punches:0,maxDegrees:0};
    e.strike=(...args)=>{
      const [index,,,,,,,z,nx,ny,nz,cx,cy]=args,dir=e.chart.notes[index].dir;
      const v=vrgym.camera.position.clone(),axis=v.set(e.head.x-cx,e.head.y-cy,e.head.z-z).normalize().clone();
      if(dir!=='F')axis.multiplyScalar(.75).sub(v.set(...DIRECTIONS[dir])).normalize();
      window.coreAim.punches++;
      window.coreAim.maxDegrees=Math.max(window.coreAim.maxDegrees,axis.angleTo(v.set(nx,ny,nz))*180/Math.PI);
      return original(...args);
    };
  });
  if(sampled)await page.evaluate(async()=>{
    const a=vrgym,engine=a.engine(),audio=a.audio(),renderer=a.renderer;
    renderer.setAnimationLoop(null);
    const start=engine.time,base=audio.ctx.currentTime;
    let t=start;
    await audio.ctx.suspend();
    audio.time=()=>t;
    Object.defineProperty(audio.ctx,'currentTime',{get:()=>base+t-start});
    renderer.setScissor(0,0,1,1);renderer.setScissorTest(true);
    for(let tick=Math.floor(start*72)+1;t<engine.chart.duration;tick++){
      t=tick/72;window.coreReviewFrame((base+t-start)*1000);
      if(tick%240===0)await new Promise(r=>setTimeout(r,0));
    }
  });
  await page.waitForFunction(()=>vrgym.snapshot().phase==='results',null,{timeout:190000});
  const result=await page.evaluate(()=>{
    const s=vrgym.snapshot(),chart=vrgym.engine().chart;
    return {song:s.result.title,difficulty:chart.difficulty.id,expected:chart.notes.reduce((sum,n)=>sum+(n.k==='guard'?n.count:1),0),
      housing:s.housing,fx:s.fx,environment:s.environment,
      aim:window.coreAim,gloves:vrgym.objects.gloves.roots.filter(g=>g.visible).length,
      calls:s.peakCalls,triangles:s.peakTriangles,counts:s.counts,accuracy:s.result.accuracy,deflects:s.deflects};
  });
  if(!sampled)await writeFile(out+'/autoplay.json',JSON.stringify({sample:'audio clock',...result,errors},null,2));
  console.log(result, errors);
  assert.equal(result.gloves,2);assert.equal(result.housing,'core');assert.equal(result.counts.PERFECT,result.expected);
  assert.equal(result.accuracy,100);assert.equal(result.deflects,0);
  assert(result.aim.punches>0&&result.aim.maxDegrees<.00001);
  assert(result.calls<=70&&result.triangles<=80000);
  await page.close();
  return result;
}

async function captures(){
  const page=await open('demo=ui',true);
  await page.addStyleTag({content:'html,body,main,#stage{width:100vw!important;height:100vh!important;margin:0!important;padding:0!important;overflow:hidden!important}#controls,#stage header{display:none!important}'});
  await page.evaluate(gloves);
  await page.evaluate(()=>{
    const a=vrgym;
    a.renderer.setAnimationLoop(null);
    // Observer angles move the camera around a target already oriented to the player.
    const begin=a.objects.targets.begin.bind(a.objects.targets);
    a.objects.targets.begin=(t)=>begin(t,window.coreReviewBeat??.04,0,1.6,0);
  });
  const shots=[];
  async function shot(kind,housing='core'){
    const stats=await page.evaluate(async({kind,housing})=>{
      const a=vrgym,c=a.camera,d=a.demo(),targets=a.objects.targets;
      a.selectHousing(housing);d.seek(3.51);a.events.emit('reset',{count:40});
      const mixed=kind==='mixed',side=kind==='side',metal=kind==='metal';
      for(const g of a.objects.gloves.roots)g.visible=mixed;
      c.position.set(0,1.6,0);c.up.set(0,1,0);
      const z=kind==='before'?-1.212:metal?-1.02:-1.168;
      if(mixed){c.fov=68;c.lookAt(0,1.39,-2.5);}
      else{
        c.fov=side?43:40;
        if(side)c.position.set(-.84,1.49,z+.84);
        c.lookAt(-.08,1.36,z);
      }
      c.updateProjectionMatrix();c.updateMatrixWorld(true);
      d.populate=()=>{
        const put=(i,hand,dir,x,y,z)=>targets.put(i,{k:'punch',hand,dir,t:2,b:4,col:0,row:'mid'},x,y,z,1.4,0,0,21.52,false,1.75);
        if(mixed){
          put(0,'L','R',-.43,1.45,-1.14);put(1,'R','F',.56,1.52,-1.63);
          put(2,'L','U',.04,1.03,-1.80);put(3,'R','D',.19,2.07,-2.06);
        }else put(0,'L','R',0,1.38,z);
      };
      if(metal){
        const {GameEngine}=await import('/src/game/engine.ts');
        const {sweepContact,FIST_RADIUS}=await import('/src/game/judge.ts');
        const note={k:'punch',hand:'L',dir:'R',t:2,b:4,col:0,row:'mid'};
        const e=new GameEngine({duration:4,bpm:120,notes:[note],difficulty:{id:'normal'}},
          {height:170,reach:.68,maxSpeed:4.5,weight:65,offsetMs:0,housing:'core'},a.events,1.7);
        const radius=e.radiusAt(0),n=c.position.clone().set(.76,.35,.60).normalize().multiplyScalar(radius+FIST_RADIUS);
        const motion=c.position.clone().set(.06,0,-.31),start=n.clone().addScaledVector(motion,-.5);
        const fraction=sweepContact(start.x,start.y,start.z,motion.x,0,motion.z,z-.155,z+.155,e.reach,radius,e.beatAt(0));
        if(fraction===null)throw Error('Missing swept metal contact');
        n.copy(start).addScaledVector(motion,fraction);
        const result=e.strike(0,'L',n.length(),4.5,0,0,3.51-.035,z,n.x,n.y,n.z,0,1.38);
        if(result!==-1||e.stats.score!==0)throw Error('Expected metal deflection');
      }
      window.coreReviewFrame(17420);
      const s=a.snapshot(),root=a.objects.root;
      const sizes=['orb-housing','orb-outline','orb-face-light'].map(name=>{
        const mesh=root.getObjectByName(name),g=mesh.geometry;
        return (g.index?.count??g.attributes.position.count)/3;
      });
      return {housing,kind,calls:s.calls,triangles:s.triangles,ready:root.getObjectByName('orb-housing').geometry.attributes.orbMotion.getX(0),sizes};
    },{kind,housing});
    const image=await page.locator('#stage canvas').screenshot();
    shots.push(stats);
    return image;
  }
  const mixed=await shot('mixed');
  await writeFile(out+'/01-mixed.png',mixed);
  await writeFile(out+'/02-before.png',await shot('before'));
  await writeFile(out+'/02-ready.png',await shot('ready'));
  await writeFile(out+'/03-hook-45.png',await shot('side'));
  const frames=[];
  for(let i=0;i<20;i++){
    await page.evaluate(i=>{
      window.coreReviewBeat=i/20;
      window.vrgym.demo().seek(3.51+i*.025);window.coreReviewFrame(17420+i*25);
    },i);
    frames.push(await sharp(await page.locator('#stage canvas').screenshot()).resize(720,450).removeAlpha().raw().toBuffer());
  }
  await sharp(Buffer.concat(frames),{raw:{width:720,height:450*frames.length,channels:3,pageHeight:450}})
    .webp({quality:82,loop:0,delay:25}).toFile(out+'/03-hook-flow.webp');
  await page.evaluate(()=>delete window.coreReviewBeat);
  await writeFile(out+'/04-metal.png',await shot('metal'));
  const pad=await shot('mixed','pad');
  const thumbs=await Promise.all([pad,mixed].map(i=>sharp(i).resize(960,600).png().toBuffer()));
  const label=Buffer.from('<svg width="1920" height="44"><g fill="white" font-family="sans-serif" font-size="22"><text x="20" y="30">PAD</text><text x="980" y="30">CORE</text></g></svg>');
  await sharp({create:{width:1920,height:644,channels:3,background:'#20283a'}})
    .composite([{input:thumbs[0],left:0,top:0},{input:thumbs[1],left:960,top:0},{input:label,left:0,top:600}]).png().toFile(out+'/05-pad-core.png');
  await writeFile(out+'/captures.json',JSON.stringify({shots,errors},null,2));
  assert.equal(shots[1].ready,0);assert.equal(shots[2].ready,1);
  assert(shots[0].sizes.reduce((a,b)=>a+b)+2<=1600);
  await page.close();
}

async function settingsXR(){
  const page=await open('emulate=quest&devui=0');
  await page.waitForSelector('input[name=song]');
  await page.locator('#vr').click();
  await page.waitForFunction(()=>vrgym.renderer.xr.isPresenting&&vrgym.menu()?.view==='select');
  const trigger=async(value)=>page.evaluate(v=>quest.controllers.right.updateButtonValue('trigger',v),value);
  async function choose(id,board='center'){
    await page.waitForFunction(([id,board])=>vrgym.menu().age>=.35&&vrgym.menu()[board].areas.some(a=>a.id===id),[id,board]);
    await page.evaluate(([id,board])=>{
      const m=vrgym.menu(),area=m[board].areas.find(a=>a.id===id);
      const surface=m.root.getObjectByName('menu:'+board+'-panel');
      const {width,height}=surface.geometry.parameters;
      const v=vrgym.camera.position.clone().set((area.x+area.w*.5)/500-width/2,height/2-(area.y+area.h*.5)/500,0);
      const controller=quest.controllers.right;
      controller.position.set(.34,1.26,-.24);
      const dir=surface.localToWorld(v).sub(controller.position).normalize();
      const q=vrgym.camera.quaternion.clone().setFromUnitVectors(v.clone().set(0,0,-1),dir);
      controller.quaternion.set(q.x,q.y,q.z,q.w);
    },[id,board]);
    await page.waitForFunction(id=>vrgym.menu().pointers.right.hovered===id,id);
    await trigger(1);await page.waitForTimeout(160);await trigger(0);await page.waitForTimeout(160);
  }
  await choose('settings');
  for(const [key,value] of [['housing','pad'],['housing','gem'],['contactMargin','narrow']]){
    await choose('setting/'+key+'/1');
    await page.waitForFunction(([k,v])=>JSON.parse(localStorage.getItem('vrgym.profile'))[k]===v,[key,value]);
  }
  await choose('setting/housing/-1');await choose('setting/housing/-1');
  await choose('back');await choose('start');
  await page.waitForFunction(()=>vrgym.snapshot().phase==='ready');
  await trigger(1);await page.waitForTimeout(180);await trigger(0);
  await page.waitForFunction(()=>vrgym.snapshot().phase==='playing');
  await page.evaluate(()=>quest.controllers.left.updateButtonValue('y-button',1));
  await page.waitForFunction(()=>vrgym.menu().view==='pause');
  await page.evaluate(()=>quest.controllers.left.updateButtonValue('y-button',0));
  await choose('setting/contactMargin/1','pause');
  assert.equal(await page.evaluate(()=>vrgym.engine().profile.contactMargin),'wide');
  await choose('resume','pause');
  await page.waitForFunction(()=>vrgym.snapshot().phase==='playing');
  // Freeze only the chart clock. Grip tracking, swept contact and the audio clock continue.
  const note=await page.evaluate(()=>{
    const a=vrgym,e=a.engine(),i=e.chart.notes.findIndex(n=>n.k==='punch'&&n.dir==='F'),n=e.chart.notes[i];
    a.audio().time=()=>n.t;e.time=n.t;
    window.coreBounces=[];a.events.on('deflect',event=>window.coreBounces.push({...event}));
    const x=e.x(i),y=e.y(i),z=e.z(i),r=e.radiusAt(i)+.09;
    const axis=a.camera.position.clone().set(e.head.x-x,e.head.y-y,e.head.z-z).normalize();
    return {i,x,y,z,r,axis:axis.toArray(),hand:n.hand};
  });
  const move=async(x,y,z)=>{
    await page.evaluate(([hand,x,y,z])=>{
      const i=hand==='L'?0:1,current=vrgym.snapshot().fists[i].position;
      const p=quest.controllers[i?'right':'left'].position;
      p.set(p.x+x-current[0],p.y+y-current[1],p.z+z-current[2]);
    },[note.hand,x,y,z]);
    await page.waitForTimeout(135);
  };
  const flank=note.x+Math.sign(note.x)*.95*note.r;
  await move(flank,note.y,note.z+.75);
  await move(flank,note.y,note.z+.015);
  await page.waitForFunction(hand=>window.coreBounces.some(b=>b.hand===hand&&b.metal),note.hand);
  assert.equal(await page.evaluate(()=>vrgym.engine().stats.score),0);
  await move(flank,note.y,note.z+.75);
  const x=note.x+note.axis[0]*note.r,y=note.y+note.axis[1]*note.r;
  await move(x,y,note.z+.75);await move(x,y,note.z+.015);
  await page.waitForFunction(()=>vrgym.engine().stats.counts.PERFECT===1);
  await page.evaluate(()=>vrgym.renderer.xr.getSession().end());
  await page.reload({waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.vrgym?.objects);
  const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('vrgym.profile')));
  assert.equal(saved.contactMargin,'wide');assert.equal(saved.housing,'core');
  await writeFile(out+'/vr-settings.json',JSON.stringify({runtime:'IWER Quest 2',shapes:['core','pad','gem'],
    settings:'narrow',pause:'wide',reloaded:saved.contactMargin,grip:['metal deflect','withdraw','PERFECT'],errors},null,2));
  await page.close();
}
try{
  if(process.argv.includes('--xr-settings'))await settingsXR();
  else if(process.argv.includes('--autoplay'))await play(false);
  else if(process.argv.includes('--budget')){
    const songs=JSON.parse(await readFile('public/songs/index.json','utf8')),runs=[];
    for(const song of songs)for(const difficulty of ['normal','easy'])runs.push(await play(true,song.id,difficulty));
    await writeFile(out+'/budget.json',JSON.stringify({sampleHz:72,runs,errors},null,2));
  }
  else await captures();
  assert.deepEqual(errors,[]);
}finally{if(errors.length)console.error(errors);await browser.close();}
