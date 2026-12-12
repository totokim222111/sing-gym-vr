// Deterministic Quest input exercise, independent of the owner's music library.
// IWER exposes controller poses. Do not inject strikes or change engine time.
import assert from 'node:assert/strict';

const directions=['D','D','U','U','D','D','U','U','D','L','R','UL','UR','DL','DR','any'];
const duration=20;

export async function installInputTrack(page){
  const id='input-check',title='Input Check',bpm=120;
  const chart={
    format:2,songId:id,mode:'sword',title,bpm,offset:0,duration,audio:'clock.wav',
    difficulty:{id:'easy',focus:'XR',avgHPM:48,peakHPM:120},sections:[{t:0,type:'intro',energy:.4}],cues:[],
    notes:directions.map((dir,i)=>({k:'slash',hand:i%2?'R':'L',dir,col:i%2?1:-1,row:i%3,b:11+i,t:(11+i)/2})),
  };
  // Silent mono PCM keeps the real AudioContext clock running.
  const rate=16000,bytes=duration*rate*2,pcm=Buffer.alloc(44+bytes);
  pcm.write('RIFF');pcm.writeUInt32LE(36+bytes,4);pcm.write('WAVEfmt ',8);
  pcm.writeUInt32LE(16,16);pcm.writeUInt16LE(1,20);pcm.writeUInt16LE(1,22);
  pcm.writeUInt32LE(rate,24);pcm.writeUInt32LE(rate*2,28);
  pcm.writeUInt16LE(2,32);pcm.writeUInt16LE(16,34);pcm.write('data',36);pcm.writeUInt32LE(bytes,40);
  await page.route('**/songs/index.json',route=>route.fulfill({json:[{
    id,title,artist:'XR',duration,bpm,charts:{},sword:{charts:{easy:'input.json'}},audio:'clock.wav',
  }]}));
  await page.route('**/songs/input.json',route=>route.fulfill({json:chart}));
  await page.route('**/songs/clock.wav',route=>route.fulfill({contentType:'audio/wav',body:pcm}));
}

export async function checkHands(page){
  await page.evaluate(async()=>{
    const [{cutAxes},{goodRadius},{BLADE_RADIUS}]=await Promise.all([
      import('/src/game/swordLayout.ts'),import('/src/game/swingJudge.ts'),import('/src/objects/swords/blades.ts')]);
    const game=vrgym,engine=game.engine(),state=game.snapshot(),notes=engine.chart.notes;
    if(engine.chart.songId!=='input-check'||state.fists.some(f=>!f.tracked))throw Error('Untracked input');
    const vector=()=>game.camera.position.clone();
    // Measure neutral IWER grip spaces through the rendered calibrated pose,
    // including the profile offset between an XRInputSource and a controller.
    const hands=[quest.controllers.left,quest.controllers.right].map((controller,h)=>{
      const base=vector(),tip=vector();
      game.objects.blades.segment(h,1,base,tip);
      const axis=tip.sub(base).normalize(),p=controller.position;
      const offset=base.addScaledVector(axis,-.12).sub(vector().set(p.x,p.y,p.z));
      return {controller,axis,offset,rotation:game.camera.quaternion.clone()};
    });
    const events=window.inputEvents=[];
    for(const type of ['hit','miss','swingScore','deflect'])game.events.on(type,event=>{
      events.push({type,index:event.index,hand:event.hand,points:event.cutPoints,pending:event.pendingSwing,grade:event.grade});
    });
    let last=engine.time;
    const at=vector(),direction=vector(),reach=.74;
    game.events.on('frame',()=>{
      if(document.body.dataset.flow!=='playing')return;
      // IWER samples these poses on its next XR frame.
      const t=engine.time+Math.max(.007,Math.min(.036,engine.time-last));
      last=engine.time;
      for(let h=0;h<2;h++){
        const {controller,axis,offset,rotation}=hands[h],hand=h?'R':'L';
        const i=notes.findIndex((n,j)=>(j===2?n.hand!==hand:n.hand===hand)&&n.t>t-.17&&n.t<t+.5);
        if(i<0)continue;
        const n=notes[i],radius=goodRadius(engine.radiusAt(i),BLADE_RADIUS);
        // 0 stationary, 1 reversed, 2 wrong hand, 4 short wind-up, 5 early
        // stop, 6 off-centre. The rest cover all nine direction types.
        const [dx,dy]=cutAxes[i===1||n.dir==='any'?'U':n.dir];
        const start=Math.asin(radius/reach);
        const angle=i===0?0:Math.max(i===4?-.45:-1.96,Math.min(i===5?.28:1.30,(t-n.t)*12.5))-start;
        direction.set(dx*Math.sin(angle),dy*Math.sin(angle),-Math.cos(angle));
        rotation.setFromUnitVectors(axis,direction);
        at.set(engine.x(i)+state.origin[0]+(i===6?.078:0),engine.y(i),engine.beatAt(i)+reach+state.origin[1]);
        at.sub(direction.copy(offset).applyQuaternion(rotation));
        controller.quaternion.set(rotation.x,rotation.y,rotation.z,rotation.w);
        controller.position.set(at.x,at.y,at.z);
      }
    });
  });
  await page.waitForFunction(()=>vrgym.snapshot().songTime>=13.5,null,{timeout:30000,polling:100});
  const events=await page.evaluate(()=>window.inputEvents);
  const byType=kind=>events.filter(e=>e.type===kind);
  const points=byType('swingScore').map(e=>e.points);
  console.log('XR input',JSON.stringify({miss:byType('miss'),deflect:byType('deflect'),points}));
  assert.deepEqual(byType('miss').map(e=>e.index),[0,1,2]);
  assert.deepEqual(byType('deflect').map(e=>[e.index,e.hand]),[[1,'R'],[2,'R']]);
  // A failed judgement also emits "hit" with a MISS grade for the HUD.
  assert.deepEqual(byType('hit').filter(e=>e.grade==='MISS').map(e=>e.index),[0,1,2]);
  for(const kind of ['hit','swingScore']){
    const cuts=byType(kind).filter(e=>e.grade!=='MISS');
    assert.deepEqual(cuts.map(e=>e.index),directions.slice(3).map((_,i)=>i+3));
    assert(cuts.every(e=>e.hand===(e.index%2?'R':'L')&&e.pending===(kind==='hit')));
  }
  assert(points[1]<85&&points[1]>45&&points[2]<105&&points[2]>80&&points[3]>=100&&points[3]<115);
  assert(points[0]>=110&&points.slice(4).every(score=>score>=110&&score<=115));
}
