import * as T from 'three';

/** Instrument canvas paint calls before any VR surfaces or atlases are created. */
/** A review page may sit in a background tab or a hidden pane, where the browser gives no frames.
 * A worker clock (not throttled there) then runs the waiting frame callbacks instead. */
function framesWhileHidden(){
  const native=window.requestAnimationFrame.bind(window),cancel=window.cancelAnimationFrame.bind(window);
  const waiting=new Map<number,FrameRequestCallback>();
  let last=performance.now();
  const flush=(time:number)=>{
    last=performance.now();
    const batch=[...waiting];waiting.clear();
    for(const [,callback] of batch)callback(time);
  };
  let serial=0,frame=0;
  window.requestAnimationFrame=callback=>{
    waiting.set(++serial,callback);
    frame||=native(time=>{frame=0;flush(time);});
    return serial;
  };
  window.cancelAnimationFrame=id=>{waiting.delete(id);};
  const clock=new Worker(URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),16)'],{type:'text/javascript'})));
  clock.onmessage=()=>{
    if(!waiting.size||performance.now()-last<100)return;
    if(frame){cancel(frame);frame=0;}
    flush(performance.now());
    last=performance.now()-90;
  };
}

export function startVisualQA(){
  framesWhileHidden();
  let seed=0x6f31c57d;
  Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/2**32);
  const NativeDate=Date, reviewDate=Date.UTC(2026,10,30,3);
  window.Date=new Proxy(NativeDate,{
    construct:(target,args)=>Reflect.construct(target,args.length?args:[reviewDate]),
    apply:()=>new NativeDate(reviewDate).toString(),
    get:(target,key)=>key==='now'?()=>reviewDate:Reflect.get(target,key),
  });
  const ink=new WeakMap<HTMLCanvasElement,Map<string,{px:number;size:number;x:number;y:number;text:string}>>();
  const colors=new WeakMap<HTMLCanvasElement,Map<string,number>>();
  const gradients=new WeakMap<CanvasGradient,HTMLCanvasElement>();
  const context=CanvasRenderingContext2D.prototype;
  const clear=context.clearRect,fillText=context.fillText;
  context.clearRect=function(x,y,w,h){
    const m=this.getTransform();
    if(x===0&&y===0&&m.e===0&&m.f===0&&w*m.a>=this.canvas.width-.01&&h*m.d>=this.canvas.height-.01){
      ink.delete(this.canvas);colors.delete(this.canvas);
    }
    return clear.call(this,x,y,w,h);
  };
  context.fillText=function(value,x,y,maxWidth?){
    const px=Number(/([\d.]+)px/.exec(this.font)?.[1]),m=this.getTransform();
    if(px>0&&value.trim()){
      const entries=ink.get(this.canvas)??new Map();
      entries.set(JSON.stringify([value,x,y,px,m.a,m.d,m.e,m.f]),{px,size:px*Math.hypot(m.c,m.d),x:m.a*x+m.c*y+m.e,y:m.b*x+m.d*y+m.f,text:value});
      ink.set(this.canvas,entries);
    }
    return maxWidth===undefined?fillText.call(this,value,x,y):fillText.call(this,value,x,y,maxWidth);
  };
  function countColor(canvas:HTMLCanvasElement,value:unknown){
    if(typeof value!=='string')return;
    const hex=/^#([\da-f]{6}|[\da-f]{3})$/i.exec(value)?.[1]??undefined;
    const rgba=/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/.exec(value);
    const rgb=hex?(hex.length===3?[...hex].map(c=>c+c).join(''):hex):rgba?.slice(1).map(v=>(+v).toString(16).padStart(2,'0')).join('');
    if(rgb){
      const key='#'+rgb.toUpperCase(),entries=colors.get(canvas)??new Map<string,number>();
      entries.set(key,(entries.get(key)??0)+1);colors.set(canvas,entries);
    }
  }
  for(const key of ['fillStyle','strokeStyle'] as const){
    const descriptor=Object.getOwnPropertyDescriptor(context,key)!;
    Object.defineProperty(context,key,{...descriptor,set(value){descriptor.set!.call(this,value);countColor(this.canvas,this[key]);}});
  }
  const linear=context.createLinearGradient,radial=context.createRadialGradient;
  context.createLinearGradient=function(...args){const gradient=linear.call(this,...args);gradients.set(gradient,this.canvas);return gradient;};
  context.createRadialGradient=function(...args){const gradient=radial.call(this,...args);gradients.set(gradient,this.canvas);return gradient;};
  const addStop=CanvasGradient.prototype.addColorStop;
  CanvasGradient.prototype.addColorStop=function(offset,color){
    const match=/^#([\da-f]{6})(?:[\da-f]{2})?$/i.exec(color);
    const canvas=gradients.get(this);
    if(canvas)countColor(canvas,match?'#'+match[1]:color);
    addStop.call(this,offset,color);
  };
  const state={frozen:false,time:undefined as number|undefined,songTime:undefined as number|undefined};
  return {...state,ink,colors};
}
export type VisualQA=ReturnType<typeof startVisualQA>;

export function inventory(roots:readonly T.Object3D[],filter=(node:T.Object3D)=>true,additional:readonly unknown[]=[]){
  const materials=new Map<number,T.Material>();
  for(const root of roots)root.traverse(object=>{
    if(!filter(object))return;
    const mesh=object as T.Mesh;
    if(mesh.material)for(const material of [mesh.material].flat())materials.set(material.id,material);
  });
  const textures=new Map<number,{id:number;name:string;w:number;h:number;faces:number;mips:boolean;type:number}>();
  function texture(value:unknown){
    if(!(value instanceof T.Texture)||textures.has(value.source.id))return;
    const images=Array.isArray(value.image)?value.image:[value.image];
    const image=images[0];
    const w=image?.naturalWidth??image?.videoWidth??image?.width;
    const h=image?.naturalHeight??image?.videoHeight??image?.height;
    if(w&&h)textures.set(value.source.id,{id:value.source.id,name:value.name||image.src||'',w,h,faces:images.length,mips:value.generateMipmaps,type:value.type});
  }
  for(const tex of additional)texture(tex);
  const rows=[...materials.values()].map(material=>{
    const m=material as T.MeshStandardMaterial & Partial<T.ShaderMaterial>;
    for(const value of Object.values(m))texture(value);
    const uniforms=Object.entries(m.uniforms??{});
    for(const [,u] of uniforms)texture(u?.value);
    const modified=material.onBeforeCompile!==T.Material.prototype.onBeforeCompile;
    const fragment=m.fragmentShader??'';
    const pbr=!!(m.isMeshStandardMaterial||m.isShaderMaterial&&/surfaceLight\s*\(/.test(fragment)||modified&&/shard/.test(m.customProgramCacheKey()));
    const lit=pbr||/Lambert|Phong|Toon/.test(m.type)||m.isShaderMaterial&&/paintedLight\s*\(/.test(fragment);
    const program=m.isShaderMaterial?`${m.vertexShader}\n${fragment}\n${JSON.stringify(m.defines??{})}`:modified?m.customProgramCacheKey():'';
    let programKey=2166136261;
    for(let i=0;i<program.length;i++)programKey=Math.imul(programKey^program.charCodeAt(i),16777619);
    return {id:m.id,name:m.name,type:m.type,pbr,lit,custom:program?`${m.type}:${(programKey>>>0).toString(16)}`:null,
      env:!!m.envMap,probe:uniforms.filter(([k,u])=>/probe|radiance|envMap/i.test(k)&&u?.value instanceof T.Texture).map(([k])=>k),
      normal:!!m.normalMap,ao:!!m.aoMap};
  });
  return {materials:rows,textures:[...textures.values()]};
}
