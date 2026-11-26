import { expect,it } from 'vitest';
import { coachLines } from '../../game/coachLines';
import { coachBubbleText,wrapSpeech } from './speech';

const measureKorean=(text:string)=>[...text].reduce((width,char)=>{
  const aspect=/[가-힣]/u.test(char)?.81:/[0-9]/u.test(char)?.67:.25;
  return width+coachBubbleText.height*aspect*.88;
},0);

it.each(Object.entries(coachLines))('wraps the %s coach line without an orphan syllable',(_cue,[,,text])=>{
  const lines=wrapSpeech(text,coachBubbleText.width,measureKorean);
  expect(lines.length).toBeGreaterThan(0);
  expect(lines.length).toBeLessThanOrEqual(3);
  expect(lines.at(-1)!.text.replace(/[\s.,!?~]/gu,'').length).toBeGreaterThan(2);
  expect(lines.map(line=>line.text).join(' ')).toBe(text);
  for(const line of lines){
    expect(line.text).not.toMatch(/^[.,!?~]/u);
    expect(measureKorean(line.text)).toBeLessThanOrEqual(coachBubbleText.width+1e-8);
    expect(text.slice(line.offset,line.offset+line.text.length)).toBe(line.text);
  }
});

const byCharacter=(text:string)=>[...text].length;
it('keeps a fitting sentence on one line',()=>{
  const text=coachLines.perfects[2];
  expect(wrapSpeech(text,coachBubbleText.width,measureKorean)).toEqual([{text,offset:0}]);
});
it('balances two lines and avoids leaving a single short word',()=>{
  expect(wrapSpeech('하나 둘 셋 네다섯 여섯',8,byCharacter).map(line=>line.text)).toEqual(['하나 둘 셋','네다섯 여섯']);
});
it('keeps the lines balanced when the alternative strands the first word',()=>{
  expect(wrapSpeech(coachLines['warn.squat'][2],coachBubbleText.width,measureKorean).map(line=>line.text)).toEqual(['앉을 차례야.','확인했어?']);
});
it('keeps spaced closing punctuation on the preceding line',()=>{
  expect(wrapSpeech('안녕 ! 다시 왔어요?',7,byCharacter).map(line=>line.text)).toEqual(['안녕 !','다시 왔어요?']);
});
it('splits a word only when it is too long, without stranding its punctuation',()=>{
  expect(wrapSpeech('가나다라마바사아자.',6,byCharacter).map(line=>line.text)).toEqual(['가나다라마','바사아자.']);
});
