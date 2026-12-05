import 'fake-indexeddb/auto';
import {packageFiles} from './format';
import {localLibrary,saveLocal,deleteLocal} from './local';
import {saveFolder} from '../../tools/songs/save';
import {it,expect} from 'vitest';
import {mkdtempSync,writeFileSync,rmSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {inspectFolder} from '../../tools/songs/manifest';
import {draftSword} from '../../tools/songs/sword-draft';
import {readChart,readSongChart} from '../game/chart';
import {modeLibrary,type SongEntry} from './library';
import type {Chart} from '../game/types';
import {GameEngine} from '../game/engine';
import {GameEvents} from '../game/events';

it('preserves the other mode on disk and in IndexedDB when either mode is saved',async()=>{
  const root=mkdtempSync(join(tmpdir(),'dual-mode-save-')),id='local-modes';
  const meta={title:'기록',artist:'',bpm:120,duration:10,offset:0,audio:'audio.ogg'};
  const chart:Chart={...meta,format:2,songId:id,difficulty:{id:'easy',avgHPM:6,peakHPM:6,focus:''},
    notes:[{k:'punch',row:'mid',hand:'R',dir:'F',col:0,t:5,b:10}]};
  const pkg={id,meta,audio:new Blob(['OggS-test']),charts:{easy:chart}};
  const sword={...pkg,charts:{},sword:{charts:{easy:draftSword(chart)}}};
  try{
    for(const [i,update] of [pkg,sword,pkg].entries()){
      await saveLocal(update,i>0);
      await saveFolder(root,id,packageFiles(update),i>0);
    }
    const [s]=modeLibrary(await localLibrary(),'sword');
    expect((await (await fetch(s.chartUrl.easy!)).json()).mode).toBe('sword');
    expect(modeLibrary(await localLibrary(),'boxing')[0].difficulties).toEqual(['easy']);
    expect(JSON.parse(readFileSync(join(root,id,'chart.easy.json'),'utf8'))).toEqual(chart);
    expect(JSON.parse(readFileSync(join(root,id,'chart.sword.easy.json'),'utf8'))).toEqual(sword.sword.charts.easy);
  }finally{await deleteLocal(id);rmSync(root,{recursive:true,force:true});}
});

it('validates both formats and builds optional per-mode manifest URLs and statistics',async()=>{
  const path=mkdtempSync(join(tmpdir(),'sword-manifest-'));
  const boxing:Chart={format:2,songId:'song',title:'연습',audio:'audio.ogg',bpm:120,duration:20,offset:0,
    difficulty:{id:'normal',avgHPM:3,peakHPM:6,focus:''},notes:[{k:'punch',t:5,b:10,dir:'U',row:'mid',hand:'L',col:0}]};
  const sword=draftSword(boxing),cut=sword.notes[0];
  const put=(file:string,data:unknown)=>writeFileSync(join(path,file),JSON.stringify(data));
  try{
    put('audio.ogg','x');put('chart.normal.json',boxing);
    expect(inspectFolder(path,'song',()=>{}).sword).toBeUndefined();
    put('chart.sword.normal.json',sword);
    const {sword:group}=inspectFolder(path,'song',()=>{});
    expect(group?.charts).toEqual({normal:'song/chart.sword.normal.json'});
    expect(group?.stats.normal).toMatchObject({notes:1,hpm:3,peakHPM:6,bodyMoves:0});
    expect(readChart(sword)).toEqual(sword);
    for(const data of [{...sword,mode:undefined},{...sword,notes:boxing.notes},{...sword,notes:[{...cut,col:3}]}])
      expect(()=>readChart(data)).toThrow();
    const next={...cut,t:6,b:12};
    const legacy={...sword,notes:[cut,{...cut,t:5.12,arc:true as const},next]};
    put('chart.sword.normal.json',legacy);
    const loaded=readSongChart(JSON.parse(readFileSync(join(path,'chart.sword.normal.json'),'utf8')));
    expect(loaded.notes).toEqual([cut,next]);
    expect(loaded.difficulty).toMatchObject({avgHPM:6,peakHPM:12});
    expect(readChart({...sword,notes:[{...cut,t:-1,col:3,arc:true},cut]}).notes).toEqual([cut]);
    expect(readChart({...sword,notes:[cut,{...cut,t:5.121,arc:true}]}).notes).toEqual([cut]);
    expect(JSON.parse(readFileSync(join(path,'chart.sword.normal.json'),'utf8'))).toEqual(legacy);
    const files=packageFiles({id:'song',meta:{...boxing,artist:''},audio:new Blob(['OggS-test']),charts:{},sword:{charts:{normal:legacy}}});
    expect(JSON.parse(await files['chart.sword.normal.json'].text()).notes).toEqual([cut,next]);
    const engine=new GameEngine(loaded,{height:170,weight:65,reach:.7,offsetMs:0,maxSpeed:5},new GameEvents());
    for (const [i,n] of loaded.notes.entries()) {
      if(n.k!=='slash')throw Error('베기 노트가 필요합니다.');
      engine.time=n.t;
      expect(engine.syntheticCut(i,n.hand,n.t)).toMatchObject({grade:'PERFECT'});
    }
    expect(engine.result(loaded.duration)).toMatchObject({counts:{PERFECT:2,MISS:0},maxCombo:2});
    const trimmed=readSongChart({...sword,notes:[{...cut,t:4.98},{...cut,t:5.05,arc:true}]});
    expect(trimmed.notes).toEqual([]);
    expect(readChart(trimmed)).toEqual(trimmed);
    const entry:SongEntry={id:'song',title:'연습',artist:'',duration:20,bpm:120,audioUrl:'audio.ogg',source:'bundled',
      difficulties:['normal'],chartUrl:{normal:'boxing',easy:undefined,hard:undefined}};
    expect(modeLibrary([entry],'sword')).toEqual([]);
    expect(modeLibrary([{...entry,sword:{difficulties:['hard'],chartUrl:{easy:undefined,normal:undefined,hard:'sword'}}}],'sword')[0].chartUrl.hard).toBe('sword');
  }finally{rmSync(path,{recursive:true,force:true});}
});
