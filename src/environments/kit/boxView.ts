import * as T from 'three';

/**
 * Per-eye box test for long, low pieces of scenery. The renderer tests a ball around each mesh,
 * which keeps a whole shore alive while the player looks at the sky or at the floor.
 */
export function boxView(holdStereo=false){
  const length=holdStereo?4:2;
  const frusta=Array.from({length},()=>new T.Frustum()),reach=Array.from({length},()=>new T.Box3());
  const lens=new T.Matrix4(),corner=new T.Vector3();
  let eyes=0,previousStereo=false;
  return {
    /** False for offline cube captures: they look everywhere, so there is no view to test against. */
    aim(camera:T.Camera){
      eyes=0;if(!camera.projectionMatrix){previousStereo=false;return false;}
      const array=camera as T.ArrayCamera,stereo=array.isArrayCamera&&array.cameras.length===2?array.cameras:undefined;
      if(!stereo)camera.updateWorldMatrix(true,false);
      eyes=stereo?2:1;
      // Keep the previous stereo pair for one frame. A tile may enter
      // immediately, but cannot flick off on one noisy edge sample.
      const keep=holdStereo&&!!stereo&&previousStereo;
      if(keep)for(let i=0;i<2;i++){
        frusta[i+2].copy(frusta[i]);reach[i+2].copy(reach[i]);
      }
      previousStereo=!!stereo;
      for(let i=0;i<eyes;i++){
        const eye=stereo?stereo[i]:camera;
        // A headset's matrices are a frame old here and the head moves on, so look about five degrees past every edge.
        lens.copy(eye.projectionMatrix);lens.elements[0]*=.84;lens.elements[5]*=.84;
        frusta[i].setFromProjectionMatrix(lens.multiply(eye.matrixWorldInverse));
        // A wide box behind the player still touches all six planes, so it must also reach the bounds of the view itself.
        lens.invert();reach[i].makeEmpty();
        for(let k=0;k<8;k++)reach[i].expandByPoint(corner.set(k&1?1:-1,k&2?1:-1,k&4?1:-1).applyMatrix4(lens));
      }
      if(keep)eyes=4;
      return true;
    },
    sees(box:T.Box3){
      for(let i=0;i<eyes;i++)if(reach[i].intersectsBox(box)&&frusta[i].intersectsBox(box))return true;
      return false;
    },
  };
}
