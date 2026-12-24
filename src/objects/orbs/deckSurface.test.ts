import sharp from 'sharp';
import {expect,it,vi} from 'vitest';
vi.mock('../../render/style',()=>({HAND_COLORS:['#30d9a5','#ff7759']})); // The real module loads web fonts.
import {platformGeometry} from './deckSurface';

it.each(['hull','timber','stone'])('the %s floor has a grain picture that tiles with mipmaps',async kind=>{
  const {width,height}=await sharp('public/assets/deck/'+kind+'.webp').metadata();
  expect(width).toBe(height);expect(Math.log2(width!)%1).toBe(0);
});

it('keeps the platform level where the player stands and inside its radius',()=>{
  const at=platformGeometry(5.1).getAttribute('position');let level=0;
  for(let i=0;i<at.count;i++){
    const r=Math.hypot(at.getX(i),at.getZ(i));
    expect(r).toBeLessThan(5.1001);expect(at.getY(i)).toBeLessThanOrEqual(0);
    if(at.getY(i)===0)level=Math.max(level,r);
  }
  expect(level).toBeGreaterThan(5.05);
});
