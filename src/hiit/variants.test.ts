import {expect,it} from 'vitest';
import {Variants,recorded} from './variants';

it('한 바퀴를 다 쓰기 전에는 같은 멘트를 되풀이하지 않고, 바퀴가 바뀔 때도 연달아 나오지 않는다',()=>{
  let seed=7;const random=()=>(seed=seed*16807%2147483647)/2147483647,bag=new Variants(random),all=['a','b','c','d','e','f'],said:string[]=[];
  for(let i=0;i<600;i++)said.push(bag.draw('push',all)!);
  for(let i=0;i<600;i+=6)expect(new Set(said.slice(i,i+6)).size).toBe(6);
  for(let i=1;i<600;i++)expect(said[i]).not.toBe(said[i-1]);
  expect(new Set(Array.from({length:100},(_,i)=>said.slice(i*6,i*6+6).join(''))).size).toBeGreaterThan(50);
});
it('상황마다 따로 섞고, 하나뿐이거나 없어도 멈추지 않는다',()=>{
  const bag=new Variants();expect([bag.draw('ten',['x']),bag.draw('ten',['x'])]).toEqual(['x','x']);expect(bag.draw('rest',[])).toBeUndefined();
});
it('녹음 목록에서 그 상황의 멘트만 찾는다',()=>{
  const ids=['set-1','set-2','fix-side-1','fix-side-2','fix-squat','how-side-1'];
  expect(recorded(ids,'set')).toEqual(['set-1','set-2']);expect(recorded(ids,'fix-side')).toEqual(['fix-side-1','fix-side-2']);expect(recorded(ids,'fix-squat')).toEqual(['fix-squat']);expect(recorded(ids,'fix')).toEqual([]);
});
