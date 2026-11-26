import { expect,it } from 'vitest';
import { chooseVenue } from './venues';

it('draws from every venue except the immediately preceding one',()=>{
  const venues=['lake','autumn','neogym'].map(id=>({id}));
  expect(chooseVenue(venues,'autumn',()=>0)?.id).toBe('lake');
  expect(chooseVenue(venues,'autumn',()=>.99)?.id).toBe('neogym');
  expect(chooseVenue(venues,'old',()=>.5)?.id).toBe('autumn');
  expect(chooseVenue(venues.slice(0,1),'lake')?.id).toBe('lake');
  expect(chooseVenue([])).toBeUndefined();
});
