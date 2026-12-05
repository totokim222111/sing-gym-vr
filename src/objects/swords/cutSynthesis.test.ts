import {expect,it} from 'vitest';
import {createHash} from 'node:crypto';
import {CUT_CHOICES,DEFAULT_CUT_SFX,readCutSfx,sliceShape,synthesizeClang} from './cutSynthesis';

it('클랭 원본 파형을 유지한다',()=>{
  const pcm=synthesizeClang();
  const digest=createHash('sha256').update(new Uint8Array(pcm.buffer)).digest('hex');
  expect(digest.slice(0,16)).toBe('f6ffa4822f5f630c');
});

it('소드 타격음 세 개를 순서대로 제공하고 예전 값은 기본값으로 읽는다',()=>{
  expect(DEFAULT_CUT_SFX).toBe('sliceAir');
  expect(CUT_CHOICES.map(choice=>choice.cut)).toEqual(['sliceAir','sliceQuick','sliceMetal']);
  for(const stored of ['boxing','beam','warp','A','B','C','gelSnap','E',undefined,null,'',42,'energy'])expect(readCutSfx(stored)).toBe('sliceAir');
  for(const {cut} of CUT_CHOICES)expect(readCutSfx(cut)).toBe(cut);
});

it('판정과 POWER, 손, 무작위 변주를 적용한다',()=>{
  for(const [grade,db,gradeRate] of [['PERFECT',0,1],['GREAT',-2.09,.99],['GOOD',-5.07,.975],['WEAK',-8.34,.95]] as const){
    for(const power of [0,1/3,2/3,1]){
      const rate=(.925+.15*power)*gradeRate;
      for(const [hand,shift] of [['L',-.03],['R',.03]] as const){
        for(const [random,jitter] of [[0,-.02],[.5,0],[1,.02]]){
          const shape=sliceShape(grade,power,hand,false,random);
          expect(shape.rate/rate).toBeCloseTo(1+shift+jitter,12);
          expect(20*Math.log10(shape.level)).toBeCloseTo(db,12);
          expect(20*Math.log10(sliceShape(grade,power,hand,true,random).level)).toBeCloseTo(db-12,12);
        }
      }
    }
  }
});
