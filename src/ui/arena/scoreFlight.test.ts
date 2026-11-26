import { expect,it } from 'vitest';
import { ScoreFlights } from './scoreFlight';
it('shows points only when their embers arrive, with out-of-order safe accumulation',()=>{
  const pool=new ScoreFlights();pool.launch(100,0,1,-1,0,7,1);pool.launch(250,0,1,-1,1,5,1.1);
  pool.update(1.449);expect(pool.displayed).toBe(0);pool.update(1.451);expect(pool.displayed).toBe(100);pool.update(1.551);expect(pool.displayed).toBe(250);
});
it('reuses the same bounded arrays across overflow and reset',()=>{
  const pool=new ScoreFlights(),born=pool.born,xyz=pool.xyz;
  for(let i=0;i<2000;i++)pool.launch(i,1,2,3,0,7,1);pool.update(2);expect(pool.displayed).toBe(1999);expect(pool.born).toBe(born);expect(pool.xyz).toBe(xyz);expect(pool.born.length).toBe(64);pool.reset();expect(pool.displayed).toBe(0);expect(pool.born).toBe(born);
});
