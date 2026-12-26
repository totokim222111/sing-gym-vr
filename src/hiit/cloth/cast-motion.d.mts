import type * as T from 'three';
export function createMotion(three:typeof T,root:T.Object3D,rig:'jipi'|'gem'|'grok'|'claude'|'deepseek',options:{external:boolean}):{
  restore():void;reset():void;update(dt:number):void;dispose():void;
};
