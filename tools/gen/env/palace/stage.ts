// Browser half of the capture: draw the venue alone through the review server and save it.
// In any same-origin page: (await import('/tools/gen/env/palace/stage.ts')).shoot('palace', views, folder)
import * as T from 'three';
import {loadEnvironment} from '../../../../src/environments/registry';
import {getSceneLook} from '../../../../src/render/sceneLook';
import {createDeck} from '../../../../src/objects/orbs/deck';

export interface View {name:string;yaw?:number;pitch?:number;fov?:number;width?:number;height?:number;time?:number;beat?:number;at?:[number,number,number];png?:boolean}
let stage:Awaited<ReturnType<typeof open>>|undefined;
async function open(id:string,deck:boolean){
  const renderer=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});
  const gl=renderer.getContext(),errors:string[]=[];
  renderer.debug.onShaderError=(g,program,vs,fs)=>errors.push([g.getProgramInfoLog(program),g.getShaderInfoLog(vs),g.getShaderInfoLog(fs)].join('\n').slice(0,1500));
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(72,1.6,.05,900);
  scene.userData.mood='day';camera.rotation.order='YXZ';
  const env=loadEnvironment(id,{scene,quality:'high'});await env.ready;
  let floor:ReturnType<typeof createDeck>|undefined;
  if(deck){const holder=new T.Group();scene.add(holder);floor=createDeck(holder);}
  return {floor,id,renderer,gl,scene,camera,env,errors};
}
export async function shoot(id:string,views:View[],folder:string,deck=false){
  if(stage?.id!==id){stage?.env.dispose();stage?.renderer.dispose();stage=await open(id,deck);}
  const {renderer,scene,camera,env,errors}=stage,rows=[];
  for(const {name,yaw=0,pitch=0,fov=72,width=1440,height=900,time=14,beat=.32,at=[0,1.6,0],png} of views){
    renderer.setPixelRatio(1);renderer.setSize(width,height,false);
    camera.position.set(...at);camera.rotation.set(pitch*Math.PI/180,yaw*Math.PI/180,0);
    camera.fov=fov;camera.aspect=width/height;camera.updateProjectionMatrix();camera.updateMatrixWorld(true);
    env.update(time,beat,camera);stage.floor?.update(time,beat);renderer.info.reset();
    const start=performance.now();renderer.render(scene,camera);stage.gl.finish();
    const blob=await new Promise<Blob|null>(done=>renderer.domElement.toBlob(done,png?'image/png':'image/jpeg',.93));
    await fetch('/save/'+folder+'/'+name+(png?'.png':'.jpg'),{method:'POST',body:await blob!.arrayBuffer()});
    rows.push({name,ms:Math.round(performance.now()-start),...env.stats});
  }
  const meshes:Record<string,number>={};
  env.root.traverse(o=>{if(o instanceof T.Mesh)meshes[o.name||o.geometry.type]=(o.geometry.index?.count??o.geometry.getAttribute('position')?.count??0)/3*(o instanceof T.InstancedMesh?o.count:1);});
  return {rows,errors,meshes,probe:!!getSceneLook(scene).lighting.useProbe.value};
}
