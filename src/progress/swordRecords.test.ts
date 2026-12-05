import {it,expect} from 'vitest';
import {createProgress,recordRun,getDifficultyRecord,getSongBest} from './progress';
import {readProgressJSON} from './archive';
import {createRecordsStore} from '../records/store';
import {run} from './testFixtures';
it('keeps older bests under boxing and shares lifetime totals across both modes',()=>{
  const old=run('legacy',{score:250}),cut=run('cut',{score:100,mode:'sword'});
  const store=createRecordsStore(null);store.addRun(old);store.addRun(cut);
  const saved=JSON.parse(store.exportJSON());delete saved.best.find((r:{mode:string})=>r.mode==='boxing').mode;
  const restored=createRecordsStore(null);restored.importJSON(JSON.stringify(saved));
  expect(restored.best(old.songId,old.difficulty)?.score).toBe(250);
  expect(restored.best(old.songId,old.difficulty,'sword')?.score).toBe(100);
  const p=createProgress();recordRun(p,old);recordRun(p,cut);
  const copy=readProgressJSON(JSON.stringify(p))!;
  expect(copy.lifetime.songs).toBe(2);expect(copy.records).toHaveLength(2);
  expect(getSongBest(copy,old.songId,'sword')?.score).toBe(100);
  expect(getDifficultyRecord(copy,old.songId,old.difficulty)?.best?.score).toBe(250);
});
