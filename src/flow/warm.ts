import * as T from 'three';
import { timingSpan } from './timingTrace';

const uploads=new WeakMap<T.WebGLRenderer,WeakMap<T.Texture,number>>();

/** Compile against the actual lights, then upload decoded maps ahead of their first visible draw. */
export async function warmScene(renderer:T.WebGLRenderer,root:T.Object3D,camera:T.Camera,scene:T.Scene,signal?:AbortSignal,progress?:(value:number)=>void,trace?:string,nextFrame?:()=>Promise<void>){
  let uploaded=uploads.get(renderer);
  if(!uploaded){uploaded=new WeakMap();uploads.set(renderer,uploaded);}
  signal?.throwIfAborted();
  const compile=performance.now();
  const shaders=renderer.compileAsync(root,camera,scene);
  if(trace)timingSpan(trace+'/compile-submit',compile);
  await shaders;
  if(trace)timingSpan(trace+'/compile',compile);
  signal?.throwIfAborted();
  progress?.(.62);
  const upload=performance.now();
  const textures=new Set<T.Texture>();
  function collect(value:unknown){
    if(value instanceof T.Texture && value.image && !value.isRenderTargetTexture)textures.add(value);
  }
  root.traverse(object=>{
    if(!(object instanceof T.Mesh||object instanceof T.Points))return;
    for(const material of Array.isArray(object.material)?object.material:[object.material]){
      for(const value of Object.values(material))collect(value);
      if(material instanceof T.ShaderMaterial)for(const uniform of Object.values(material.uniforms))collect(uniform.value);
    }
  });
  const queue=[...textures].filter(texture=>uploaded.get(texture)!==texture.version);
  let batch=performance.now();
  for(const [index,texture] of queue.entries()){
    signal?.throwIfAborted();
    renderer.initTexture(texture);uploaded.set(texture,texture.version);
    progress?.(.62+.38*(index+1)/queue.length);
    // Uploading a large texture can be cheap to enqueue but costly on the GPU.
    // Give XR a real frame boundary before submitting another large image.
    const image=texture.image as {width?:number;height?:number};
    if(nextFrame&&index+1<queue.length&&((image.width??0)*(image.height??0)>=512*512||performance.now()-batch>=3)){
      await nextFrame();batch=performance.now();
    }else if(performance.now()-batch>=7&&index+1<queue.length){
      // Open a scheduling slot after substantial uploads, without a timer per map.
      await new Promise<void>(resolve=>{
        const channel=new MessageChannel();
        channel.port1.onmessage=()=>{channel.port1.close();channel.port2.close();resolve();};
        channel.port2.postMessage(null);
      });
      batch=performance.now();
    }
  }
  if(trace)timingSpan(trace+'/upload',upload,{textures:queue.length});
  progress?.(1);
}

