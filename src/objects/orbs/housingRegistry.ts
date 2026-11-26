import type { HousingModule } from './housing';
const modules=Object.values(import.meta.glob<HousingModule>('./housings/*.ts',{eager:true}));
if(modules.some(m=>!m.meta?.id||!m.createHousing)||new Set(modules.map(m=>m.meta.id)).size!==modules.length)throw Error('잘못된 하우징 등록');
export const housings=modules.map(m=>m.meta).sort((a,b)=>(a.order??Infinity)-(b.order??Infinity));
export const housingId=(id:string|null|undefined)=>modules.find(m=>m.meta.id===id)?.meta.id??'core';
export const createHousing=(id:string)=>{const m=modules.find(m=>m.meta.id===id);if(!m)throw Error(`없는 하우징: ${id}`);return m.createHousing();};

export const housingChoice=(id:string|null|undefined)=>id==='random'?'random':housingId(id);
export const housingOptions=[{id:'random',title:'무작위'},...housings];
