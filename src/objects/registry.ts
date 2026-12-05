import type { GameObjects,ObjectModule,SkinContext } from './types';
type BuildableObjects=ObjectModule & {buildObjects(context:SkinContext):Generator<void,GameObjects>};
const modules=Object.values(import.meta.glob<BuildableObjects>(['./*/index.ts','!./swordArt/index.ts'],{eager:true}));
if(modules.some(m=>!m.meta?.id||!m.createObjects)||new Set(modules.map(m=>m.meta.id)).size!==modules.length)throw new Error('잘못된 기물 등록');
export const objectSets=modules.map(m=>m.meta);
export const objectsId=(id:string|null|undefined)=>modules.find(m=>m.meta.id===id)?.meta.id??'orbs';
export function loadObjects(id:string,context:SkinContext){const module=modules.find(m=>m.meta.id===id);if(!module)throw Error(`없는 기물: ${id}`);return module.createObjects(context);}
export function buildObjects(id:string,context:SkinContext){const module=modules.find(m=>m.meta.id===id);if(!module)throw Error(`없는 기물: ${id}`);return module.buildObjects(context);}
