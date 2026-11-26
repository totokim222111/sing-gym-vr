import type { EnvironmentContext, EnvironmentModule, GameEnvironment } from './types';

const discovered=import.meta.glob<EnvironmentModule>('./*/index.ts',{eager:true});
const modules=Object.entries(discovered).filter(([path])=>!path.startsWith('./kit/')).map(([,module])=>module);
for(const module of modules)if(!module.meta?.id||typeof module.createEnvironment!=='function')throw new Error('환경은 meta와 createEnvironment를 내보내야 합니다.');
if(new Set(modules.map(m=>m.meta.id)).size!==modules.length)throw new Error('환경 id가 중복됩니다.');
export const environments=modules.map(m=>m.meta).sort((a,b)=>a.id==='classic'?-1:b.id==='classic'?1:a.id.localeCompare(b.id));
export function environmentId(id:string|null|undefined):string { return environments.find(m=>m.id===id)?.id??'classic'; }
export function loadEnvironment(id:string,context:EnvironmentContext):GameEnvironment {
  const module=modules.find(m=>m.meta.id===id);
  if(!module)throw new Error(`없는 배경: ${id}`);
  return module.createEnvironment(context);
}
