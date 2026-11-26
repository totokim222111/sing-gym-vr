import { expect,it,vi } from 'vitest';
vi.mock('../render/style',()=>({fontsReady:Promise.resolve(),PALETTE:{}}));
vi.mock('zzfx',()=>({ZZFX:{}}));
import { uis,uiId } from '../ui/registry';
import { objectSets,objectsId } from '../objects/registry';
it('discovers layer folders and falls back independently',()=>{expect(uis.map(v=>v.id)).toEqual(expect.arrayContaining(['arena','classic']));expect(new Set(uis.map(v=>v.id)).size).toBe(uis.length);expect(objectSets.map(v=>v.id)).toContain('orbs');expect(uiId('classic')).toBe('classic');expect(uis.map(v=>v.id)).toContain(uiId('missing'));expect(uiId('missing')).toBe(uiId(null));expect(objectsId(null)).toBe('orbs');});
