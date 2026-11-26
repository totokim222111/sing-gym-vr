import type { UiContext, UiModule } from './types';
const modules=Object.values(import.meta.glob<UiModule>('./*/index.ts',{eager:true}));
if(modules.some(m=>!m.meta?.id||!m.createUI)||new Set(modules.map(m=>m.meta.id)).size!==modules.length)throw new Error('잘못된 UI 등록');
export const uis=modules.map(m=>m.meta);
export const uiId=(id:string|null|undefined)=>modules.find(m=>m.meta.id===id)?.meta.id??'screen';
export function loadUI(id:string,context:UiContext){const module=modules.find(m=>m.meta.id===id);if(!module)throw Error(`없는 UI: ${id}`);return module.createUI(context);}
