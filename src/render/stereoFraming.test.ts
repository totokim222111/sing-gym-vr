import * as T from 'three';
import {expect,it} from 'vitest';
import {boardPose,eyeLimit} from './stereoFraming';

it('fits clock, score, combo, and cut meter in both narrow eye projections',()=>{
  const eyes=[-.038,.038].map(offset=>{
    const camera=new T.PerspectiveCamera(90,.8,.03,1000);
    camera.position.x=offset;camera.updateMatrixWorld();
    return camera;
  });
  for(const shift of [-.12,0,.12]){
    eyes[0].projectionMatrix.elements[8]=shift;eyes[1].projectionMatrix.elements[8]=-shift;
    for(const [x,z,size] of [[-4.87,5.55,1.03],[3.83,5.55,1.27],[-2.4,5,1.03],[2.4,5,1.27]]){
      const b=boardPose(x,z,size,eyeLimit(eyes,x<0?-1:1));
      const point=new T.Vector3(b.x,0,b.z);
      expect(point.length()).toBeCloseTo(Math.hypot(x,z),7);
      expect(Math.sign(b.x)).toBe(Math.sign(x));
      const facing=new T.Vector3(Math.sin(b.yaw),0,Math.cos(b.yaw));
      expect(facing.dot(point.clone().negate().normalize())).toBeCloseTo(1,7);
      for(const eye of eyes)for(const side of [-1,1]){
        const vertex=new T.Vector3(side*size,1.7,.12)
          .applyAxisAngle(new T.Vector3(0,1,0),b.yaw).add(point).project(eye);
        expect(Math.abs(vertex.x)).toBeLessThan(.95);
        expect(Math.abs(vertex.y)).toBeLessThan(.95);
      }
    }
  }
});

it('preserves the original desktop and wide field poses',()=>{
  const camera=new T.PerspectiveCamera(72,16/9,.03,1000);
  for(const views of [undefined,[],[camera]]){
    expect(boardPose(-4.87,5.55,1.03,eyeLimit(views,-1))).toEqual({x:-4.87,z:-5.55,yaw:Math.atan2(4.87,5.55)});
    expect(boardPose(3.83,5.55,1.27,eyeLimit(views,1))).toEqual({x:3.83,z:-5.55,yaw:-Math.atan2(3.83,5.55)});
  }
});

it('retains a safety inset even if a projection barely contains the old panel',()=>{
  const camera=new T.PerspectiveCamera(72,1.6,.03,1000);
  const board=boardPose(-4.87,5.55,1.03,eyeLimit([camera],-1));
  expect(board.x).toBeGreaterThan(-4.87);
  const p=new T.Vector3(-1.03,1.2,.12).applyAxisAngle(new T.Vector3(0,1,0),board.yaw);
  p.add(new T.Vector3(board.x,0,board.z)).project(camera);
  expect(p.x).toBeGreaterThan(-.94);
});
