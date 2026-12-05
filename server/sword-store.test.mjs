import {expect,it} from 'vitest';
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {storage} from './store.mjs';
import {readChart} from './song-format.mjs';

it('accepts a legacy sword chart with an arc continuation',()=>{
  const head={k:'slash',t:5,b:10,col:-2,row:1,hand:'L',dir:'R'};
  const legacy={format:2,mode:'sword',duration:10,bpm:120,difficulty:{id:'easy'},
    notes:[head,{...head,t:5.1,b:10.2,col:0,arc:true}]};
  expect(readChart(legacy).notes[0]).toEqual(head);
  expect(legacy.notes[1].arc).toBe(true);
});

it('round-trips independent published chart sets under the same song revision',async()=>{
  const root=await mkdtemp(join(tmpdir(),'gym-sword-'));
  try{
    const release=join(root,'release'),meta={title:'연습',artist:'',bpm:120,duration:10,offset:0};
    await mkdir(join(release,'songs'),{recursive:true});await writeFile(join(release,'songs','index.json'),'[]');
    const store=await storage(root,()=>release);
    await writeFile(join(root,'inbox','practice.mp3'),'audio');
    const base={songId:'practice',format:2,audio:'audio.mp3',...meta,difficulty:{id:'easy'}};
    const punch={...base,notes:[{k:'punch',t:5,b:10,col:0,row:'mid',hand:'L',dir:'F'}]};
    const sword={...base,mode:'sword',draft:true,notes:[{k:'slash',t:5,b:10,col:-2,row:1,hand:'L',dir:'UR'}]};
    const data={meta,source:'practice.mp3',analysis:{},published:true};
    const save=(revision,input)=>store.save('practice',{...data,revision,...input});
    await save(0,{charts:{easy:punch}});
    expect((await store.rows())[0].sword).toBeUndefined();
    await save(1,{charts:{},sword:{charts:{easy:sword}}});
    await save(2,{charts:{easy:punch}});
    await expect(save(2,{charts:{easy:punch}})).rejects.toMatchObject({status:409});
    await expect(save(3,{sword:{charts:{easy:punch}}})).rejects.toMatchObject({status:400});
    await expect(save(3,{charts:{easy:sword}})).rejects.toMatchObject({status:400});
    const [row]=await store.rows(true);expect(row.revision).toBe(3);expect(row.sword.stats.easy.notes).toBe(1);
    for(const [name,expected] of [[row.charts.easy,punch],[row.sword.charts.easy,sword]]){
      const file=await store.songFile('practice',name.split('/')[1],false);
      try{expect(JSON.parse(await file.readFile('utf8'))).toEqual(expected);}finally{await file.close();}
    }
  }finally{await rm(root,{recursive:true,force:true});}
});
