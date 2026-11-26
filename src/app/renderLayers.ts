import type * as T from 'three';
// 1 and 2 are reserved for the XR left/right eye masks in Three.js.
const layers=[0,3,4] as const;
/** Three ordered submissions, one shared color/depth buffer. No depth clears
 * between layers, so close notes naturally occlude the UI behind them. */
export class LayerRenderer {
  constructor(private renderer:T.WebGLRenderer,private scene:T.Scene,private camera:T.Camera){renderer.autoClear=false;renderer.info.autoReset=false;camera.layers.enable(3);camera.layers.enable(4);}
  render(beforePanels?:()=>void,background?:()=>void){const r=this.renderer,c=this.camera,mask=c.layers.mask;r.info.reset();r.clear();background?.();for(const layer of beforePanels?[0,4,3]:layers){if(beforePanels&&layer===3){c.layers.mask=mask;beforePanels();}c.layers.set(layer);r.render(this.scene,c);}c.layers.mask=mask;}
}
