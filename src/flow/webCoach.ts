import * as T from 'three';
import { Portrait } from '../coach/rig/portrait';
import { RigAnimator } from '../coach/rig/animator';

/** A single transparent draw. Stop scheduling web frames during immersive play. */
export function mountWebCoach(host:HTMLElement){
  const rig=new Portrait(),actor=new RigAnimator(),scene=new T.Scene();
  const renderer=new T.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true,powerPreference:'low-power'});
  const camera=new T.OrthographicCamera(-.6,.6,.52,-.52,.01,3);camera.position.z=1;
  renderer.setClearColor(0,0);host.append(renderer.domElement);scene.add(rig.mesh);
  let x=0,y=0,frame=0,last=-1,visible=false;
  function render(ms:number){
    if(!visible)return;
    frame=requestAnimationFrame(render);
    if(ms-last<33||rig.status!=='ready')return;
    last=ms;const pose=actor.update(ms/1000);
    pose.yaw+=x*6;pose.gazeX+=x*.42;pose.pitch+=y*2;pose.gazeY+=y*.25;
    rig.apply(pose);renderer.render(scene,camera);
  }
  const resize=new ResizeObserver(()=>{
    const w=host.clientWidth,h=host.clientHeight;if(!w||!h)return;
    const aspect=w/h;
    camera.top=.50;camera.bottom=-.34;camera.left=-aspect*.42;camera.right=aspect*.42;camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(1.5,devicePixelRatio));renderer.setSize(w,h,false);
  });resize.observe(host);
  const observe=new IntersectionObserver(([entry])=>{
    visible=entry.isIntersecting;
    cancelAnimationFrame(frame);if(visible)frame=requestAnimationFrame(render);
  });observe.observe(host);
  function look(e:PointerEvent){x=Math.max(-1,Math.min(1,2*e.clientX/innerWidth-1));y=1-2*e.clientY/innerHeight;}
  window.addEventListener('pointermove',look,{passive:true});
  window.addEventListener('pagehide',()=>{visible=false;cancelAnimationFrame(frame);resize.disconnect();observe.disconnect();window.removeEventListener('pointermove',look);rig.dispose();renderer.dispose();},{once:true});
  return ()=>actor.play('praise',performance.now()/1000);
}
