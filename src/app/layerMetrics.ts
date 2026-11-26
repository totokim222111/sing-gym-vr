import * as T from 'three';
type Layer='environment'|'ui'|'objects'|'menu';
type Count={calls:number;triangles:number;additive:number;transparent:number};
const layers=['environment','ui','objects','menu'] as const,keys=['calls','triangles','additive','transparent'] as const;
const empty=():Count=>({calls:0,triangles:0,additive:0,transparent:0});
/** Counts actual submitted draw groups including instances and draw ranges. */
export class LayerMetrics {
  private current:Record<Layer,Count>={environment:empty(),ui:empty(),objects:empty(),menu:empty()};
  private peak:Record<Layer,Count>={environment:empty(),ui:empty(),objects:empty(),menu:empty()};
  private seen=new WeakSet<T.Object3D>();private total=empty();
  constructor(private renderer:T.WebGLRenderer){}
  track(root:T.Object3D,layer:Layer){root.traverse(object=>{
    if(object instanceof T.Group&&layer!=='menu')object.renderOrder=layer==='environment'?-30:layer==='ui'?-20:-10;
    if(object instanceof T.Light)object.layers.enableAll();
    if(object instanceof T.Mesh||object instanceof T.Points)object.layers.set(layer==='environment'?0:layer==='objects'?4:3);
    if(!(object instanceof T.Mesh||object instanceof T.Points)||this.seen.has(object))return;this.seen.add(object);
    const previous=object.onBeforeRender;
    object.onBeforeRender=(renderer,scene,camera,geometry,material,group)=>{
      previous.call(object,renderer,scene,camera,geometry,material,group);
      const range=group as unknown as {start:number;count:number}|undefined;
      const capacity=geometry.index?.count??geometry.getAttribute('position').count,start=Math.max(geometry.drawRange.start,range?.start??0),end=Math.min(capacity,geometry.drawRange.start+geometry.drawRange.count,range?range.start+range.count:Infinity),instances=object instanceof T.InstancedMesh?object.count:1;
      if(end<=start||instances===0)return;const c=this.current[layer];c.calls++;c.triangles+=object instanceof T.Points?0:(end-start)/3*instances;if(material.transparent)c.transparent++;if(material.blending===T.AdditiveBlending)c.additive++;
    };
  });}
  begin(){for(const layer of layers){const c=this.current[layer];c.calls=c.triangles=c.additive=c.transparent=0;}}
  end(){let additive=0,transparent=0;for(const layer of layers){for(const key of keys)this.peak[layer][key]=Math.max(this.peak[layer][key],this.current[layer][key]);additive+=this.current[layer].additive;transparent+=this.current[layer].transparent;}this.total.calls=Math.max(this.total.calls,this.renderer.info.render.calls);this.total.triangles=Math.max(this.total.triangles,this.renderer.info.render.triangles);this.total.additive=Math.max(this.total.additive,additive);this.total.transparent=Math.max(this.total.transparent,transparent);}
  snapshot(){return {current:structuredClone(this.current),peak:structuredClone(this.peak),total:{...this.total}};}
}
