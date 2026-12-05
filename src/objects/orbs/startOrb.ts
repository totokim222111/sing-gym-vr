import type {Object3D} from 'three';

// The menu's punch targets share the practice target draw batch. Track the
// active start target per scene so retry, next and calibration retain their guides.
const activeScenes=new WeakMap<Object3D,string>();
function rootOf(node:Object3D){
  while(node.parent)node=node.parent;
  return node;
}
export function showStartOrb(anchor:Object3D,accent?:string){
  const scene=rootOf(anchor);
  if(accent)activeScenes.set(scene,accent);
  else activeScenes.delete(scene);
}
export function startOrbColor(stage:Object3D){return activeScenes.get(rootOf(stage));}

