import {housings} from '../objects/orbs/housingRegistry';
import { describe, expect, it, vi } from 'vitest';
import { resolveSongConditions } from './songConditions';
import type { EnvironmentMeta } from '../environments/types';

const venues: EnvironmentMeta[] = [
  {id:'lake',title:'산정 호수',description:''},
  {id:'neogym',title:'미래 체육관',description:''},
  {id:'abyss',title:'심해 관측 돔',description:'',fixedMood:'day'},
];
const coaches = ['chatjip','grok'] as const;
const random = {housing:'random',venue:'random',mood:'random',coach:'random'} as const;

it('draws sword shells without repeating the last song and preserves it on retry',()=>{
  const preferences={...random,mode:'sword',venue:'lake',coach:'chatjip'} as const;
  const steel=resolveSongConditions(preferences,venues,coaches,undefined,false,()=>0);
  const stone=resolveSongConditions(preferences,venues,coaches,steel,false,()=>0);
  expect(steel.housing).toBe('steel');expect(stone.housing).toBe('rune');
  expect(resolveSongConditions(preferences,venues,coaches,stone,true,()=>0)).toBe(stone);
  expect(resolveSongConditions({...preferences,housing:'steel'},venues,coaches,steel).housing).toBe('steel');
});

describe('song conditions',()=>{
  it('draws in order, excluding the last venue, mood and coach',()=>{
    const previous={housing:'core',venue:'lake',mood:'day',coach:'chatjip'} as const;
    const draw=vi.fn(()=>0);
    expect(resolveSongConditions(random,venues,coaches,previous,false,draw)).toEqual({
      housing:housings.find(h=>h.id!=='core')!.id,venue:'neogym',mood:'night',coach:'grok',
    });
    expect(draw).toHaveBeenCalledTimes(4);
  });

  it('keeps the authored appearance at fixed venues, without consuming a mood draw',()=>{
    const draw=vi.fn(()=>.99);
    expect(resolveSongConditions(random,venues,coaches,undefined,false,draw)).toEqual({
      housing:housings.at(-1)!.id,venue:'abyss',mood:'day',coach:'grok',
    });
    expect(draw).toHaveBeenCalledTimes(3);
    expect(resolveSongConditions({housing:'core',venue:'abyss',mood:'night',coach:'chatjip'},venues,coaches).mood).toBe('day');
  });

  it('keeps the exact previous draw on retry and permits singleton pools',()=>{
    const previous={housing:'core',venue:'lake',mood:'night',coach:'chatjip'} as const;
    const draw=vi.fn(()=>0);
    expect(resolveSongConditions(random,venues,coaches,previous,true,draw)).toBe(previous);
    expect(draw).not.toHaveBeenCalled();
    expect(resolveSongConditions(random,venues.slice(0,1),coaches.slice(0,1),previous,false,draw)).toEqual({
      housing:housings.find(h=>h.id!=='core')!.id,venue:'lake',mood:'day',coach:'chatjip',
    });
  });
});
