import { Group,PerspectiveCamera,Raycaster,Vector2,Vector3,Quaternion } from 'three';
import type { MenuInput } from '../menu';
import { lobbyListBounds, lobbyRowHeight } from '../menu/lobbySongs';

const forward=new Vector3(0,0,-1);
const makeInput=():MenuInput=>({hand:'right',rayOrigin:new Vector3(),rayDir:new Vector3(),trigger:false,stickY:0,buttonB:false});

export class MenuInputs {
  readonly desktop=makeInput();
  private readonly desktopInputs=[this.desktop];
  private readonly pointer=new Vector2(2,2);
  private readonly ray=new Raycaster();
  private readonly orientation=new Quaternion();
  private readonly slots=[makeInput(),makeInput()];
  private readonly connected:MenuInput[]=[];
  private readonly selecting=[false,false];

  constructor(private readonly camera:PerspectiveCamera,private readonly controllers:Group[],private readonly grips:Group[]){
    this.desktop.showBeam=false;
    for(const slot of this.slots)slot.gripPose={position:new Vector3(),quaternion:new Quaternion()};
  }
  aim(event:PointerEvent,canvas:HTMLCanvasElement){
    const rect=canvas.getBoundingClientRect();
    this.pointer.set(2*(event.clientX-rect.left)/rect.width-1,1-2*(event.clientY-rect.top)/rect.height);
  }
  leave(){this.pointer.set(2,2);}
  select(index:number,pressed:boolean){this.selecting[index]=pressed;}
  wheel(event:WheelEvent){
    const unit=event.deltaMode===1?lobbyRowHeight:event.deltaMode===2?lobbyListBounds.h:1;
    this.desktop.wheelY=(this.desktop.wheelY??0)+event.deltaY*unit;
    this.desktop.stickY=Math.sign(event.deltaY);
  }
  clearDesktop(){this.desktop.trigger=this.desktop.buttonB=false;this.desktop.stickY=this.desktop.wheelY=0;}

  read(xr:boolean):readonly MenuInput[]{
    if(!xr){
      this.camera.updateMatrixWorld();this.ray.setFromCamera(this.pointer,this.camera);
      this.desktop.rayOrigin.copy(this.ray.ray.origin);this.desktop.rayDir.copy(this.ray.ray.direction);
      return this.desktopInputs;
    }
    this.connected.length=0;
    for(let i=0;i<this.controllers.length;i++){
      const controller=this.controllers[i],grip=this.grips[i],source=controller.userData.source as XRInputSource|undefined;
      if(!controller.visible||!source||(source.handedness!=='left'&&source.handedness!=='right'))continue;
      const slot=this.slots[i],pad=source.gamepad;
      slot.hand=source.handedness;
      controller.getWorldPosition(slot.rayOrigin);controller.getWorldQuaternion(this.orientation);
      slot.rayDir.copy(forward).applyQuaternion(this.orientation).normalize();
      grip.getWorldPosition(slot.gripPose!.position);grip.getWorldQuaternion(slot.gripPose!.quaternion);
      slot.trigger=this.selecting[i]||!!pad?.buttons[0]?.pressed;
      slot.stickY=pad?.axes[3]??pad?.axes[1]??0;
      slot.stickX=pad?.axes[2]??pad?.axes[0]??0;
      slot.buttonB=!!pad?.buttons[5]?.pressed;
      this.connected.push(slot);
    }
    return this.connected;
  }
}
