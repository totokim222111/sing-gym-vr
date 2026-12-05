import {readFile} from 'node:fs/promises';
import * as T from 'three';
import {afterEach,expect,it,vi} from 'vitest';
import {isSquatPunch,squatPoseEye} from '../game/bodyJudge';
import {allowedDirection,DIRECTIONS} from '../game/judge';
import {DUCK_DEPTHS,fallbackEye} from '../game/playerHeight';
import {DEFAULT_ORB_SCALE,directionAtHeight,layoutPunches,MAX_PUNCH_X,SHELL_RADIUS} from '../game/punchLayout';
import {slashPoint,slashRadius} from '../game/swordLayout';
import type {Direction,PunchNote,SquatNote} from '../game/types';
import {localScenery} from './kit/testSceneryLoader';
import {environments,loadEnvironment} from './registry';

const CLEAR_DISTANCE = 70;
const height = 1.70, eye = fallbackEye(height), reach = .44 * height;
const scale = DEFAULT_ORB_SCALE;
const levels = ['easy','normal','hard'] as const;

function loadLocalAssets(id:string) {
  localScenery(id);
  Object.assign(document,{
    createElement:()=>({getContext:()=>({drawImage(){}})}),
  });
  // Pictures provide material inputs. The raycaster uses the shipped GLB and procedural geometry.
  vi.spyOn(T.TextureLoader.prototype,'load').mockImplementation((_url,onLoad)=>{
    const texture = new T.Texture({width:1,height:1} as HTMLImageElement);
    queueMicrotask(()=>onLoad?.(texture));
    return texture;
  });
  vi.spyOn(T.ImageLoader.prototype,'loadAsync').mockResolvedValue({} as HTMLImageElement);
  vi.stubGlobal('fetch',async (url:URL)=>new Response(Uint8Array.from(await readFile('public'+url.pathname))));
}
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();});

function laneTargets() {
  const notes: PunchNote[] = [];
  for(const hand of ['L','R'] as const)for(const col of [0,hand==='L'?-1:1] as const){
    for(const row of ['low','mid','high'] as const)for(const authored of Object.keys(DIRECTIONS) as Direction[]){
      const dir = directionAtHeight(row,authored);
      if(allowedDirection(hand,dir))notes.push({k:'punch',hand,col,row,dir,t:2,b:4});
    }
  }
  const points = notes.map(note=>layoutPunches([note],eye,reach,scale)[0]!);
  const squat:SquatNote = {k:'squat',t:1,b:2,len:3};
  for(const level of levels)for(const depth of DUCK_DEPTHS){
    for(const note of notes){
      if(!isSquatPunch(squat,note))continue;
      points.push(layoutPunches([squat,note],eye,reach,scale,0,level,depth)[1]!);
    }
  }
  const lanes = new Map(points.map(p=>[[p.x,p.y,p.z].join(),p]));
  // Pairs and the flight layout can shift centers. Sample their envelope through the shell rim, too.
  const rim = SHELL_RADIUS*scale, xLimit = MAX_PUNCH_X+rim;
  const low = Math.min(...points.map(p=>p.y))-.08-rim;
  const high = eye-.03;
  for(let i=0;i<=8;i++)for(let j=0;j<=8;j++){
    const point = {x:xLimit*(i/4-1),y:T.MathUtils.lerp(low,high,j/8),z:-.8*reach,scale};
    lanes.set([point.x,point.y,point.z].join(),point);
  }
  return [...lanes.values()];
}

const lanes = laneTargets();
const swordRim=slashRadius(scale);
for(const col of [-2,-1,0,1,2] as const)for(const row of [0,1,2] as const){
  const center=slashPoint({k:'slash',t:2,b:4,col,row,hand:'L',dir:'any'},eye,scale);
  lanes.push(center);
  for(let i=0;i<8;i++){
    const angle=i*Math.PI/4;
    lanes.push({...center,x:center.x+Math.cos(angle)*swordRim,y:center.y+Math.sin(angle)*swordRim});
  }
}
const eyeHeights = [...new Set([eye,...levels.flatMap(level=>DUCK_DEPTHS.map(depth=>squatPoseEye(eye,level,depth)))])];
const corridor = new T.Box3(
  new T.Vector3(Math.min(...lanes.map(p=>p.x)),Math.min(...lanes.map(p=>p.y)),-CLEAR_DISTANCE+Math.min(...lanes.map(p=>p.z))),
  new T.Vector3(Math.max(...lanes.map(p=>p.x)),Math.max(eye,...lanes.map(p=>p.y)),0),
);
const overlays = new Set([
  'baked-contact-footprints', // Soft ground shadows.
  'laminated-tunnel-glass','linear-arch-light-cards', // Thin glass tint and caustic light.
  'three-small-cloud-wisps','low-drifting-crater-dust', // Low-opacity vapor and dust.
  'moonlight-between-boughs', // Feathered moonbeam cards, faint at lane height.
]);

function occluders(root:T.Group) {
  const meshes:T.Mesh[] = [];
  const bounds = new T.Box3(), triangle = new T.Box3(), matrix = new T.Matrix4();
  const vertices = [new T.Vector3(),new T.Vector3(),new T.Vector3()];
  root.traverseVisible(object=>{
    // Points are sparse particles. Sky and far backdrops are outside the bounded ray segment.
    if(!(object instanceof T.Mesh)||!object.geometry.hasAttribute('position'))return;
    const g = object.geometry, positions = g.getAttribute('position'), index = g.index;
    if(!bounds.setFromObject(object).intersectsBox(corridor))return;
    g.computeBoundingBox();
    // Keep the triangles that can intersect a ray. This also prunes individual
    // instances, floor triangles, and the shells of the sky and panorama.
    const groups = Array.isArray(object.material)?g.groups:[{start:0,count:Infinity,materialIndex:0}];
    for(const group of groups){
      const material = Array.isArray(object.material)?object.material[group.materialIndex??0]:object.material;
      if(!material?.visible||(material.transparent&&!material.depthWrite&&(
        material.blending===T.AdditiveBlending||overlays.has(object.name)||overlays.has(object.parent?.name??'')
      )))continue;
      // The autumn grove shader clips the entire eye-height corridor, including animated crowns.
      if(object.name.endsWith('-grove')&&material instanceof T.ShaderMaterial&&
        corridor.min.x>-2.5&&corridor.max.x<2.5&&corridor.max.y<3.55&&
        material.fragmentShader.includes('abs(world.x)<2.5&&world.y<3.55'))continue;
      const corners:number[] = [];
      const start = Math.max(group.start,g.drawRange.start);
      const end = Math.min(group.start+group.count,g.drawRange.start+g.drawRange.count,index?.count??positions.count);
      for(let instance=0;instance<(object instanceof T.InstancedMesh?object.count:1);instance++){
        if(object instanceof T.InstancedMesh){
          object.getMatrixAt(instance,matrix);
          matrix.premultiply(object.matrixWorld);
        }else matrix.copy(object.matrixWorld);
        if(!bounds.copy(g.boundingBox!).applyMatrix4(matrix).intersectsBox(corridor))continue;
        const mirrored = matrix.determinant()<0;
        for(let i=start;i+2<end;i+=3){
          vertices.forEach((v,j)=>v.fromBufferAttribute(positions,index?.getX(i+j)??i+j).applyMatrix4(matrix));
          if(!triangle.setFromPoints(vertices).intersectsBox(corridor))continue;
          const [a,b,c] = vertices;
          for(const v of (mirrored?[a,c,b]:vertices))corners.push(v.x,v.y,v.z);
        }
      }
      if(corners.length){
        const mesh = new T.Mesh(new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(corners,3)),material);
        mesh.geometry.computeBoundingBox();
        mesh.name = object.name||object.parent?.name||g.type;
        meshes.push(mesh);
      }
    }
  });
  return meshes;
}

it.each(environments)('$id keeps all opening punch and sword lanes visible from standing and crouched eyes',async ({id})=>{
  loadLocalAssets(id);
  const scene = new T.Scene(), camera = new T.PerspectiveCamera();
  const env = loadEnvironment(id,{scene,quality:'high'});
  const raycaster = new T.Raycaster(), ray = new T.Vector3();
  const blocks = new Map<string,string>();
  try{
    await env.ready;
    for(const mood of ['day','night']){
      scene.userData.mood = mood;
      for(const time of [0,8,24]){
        camera.position.set(0,eye,0);
        env.update(time,0,camera);
        scene.updateMatrixWorld(true);
        const meshes = occluders(env.root);
        for(const mesh of meshes){
          if(blocks.has(mesh.name))continue;
          findBlock: for(const h of eyeHeights)for(const {x,y,z} of lanes)for(let d=27;d<=CLEAR_DISTANCE;d++){
            ray.set(x,y-h,z-d);
            raycaster.far = ray.length();
            raycaster.ray.origin.set(0,h,0);
            raycaster.ray.direction.copy(ray).normalize();
            const [hit] = raycaster.intersectObject(mesh,false);
            if(hit){
              blocks.set(mesh.name,`${mesh.name} at ${hit.point.toArray().map(n=>n.toFixed(2)).join(', ')} (eye ${h.toFixed(2)} m, target ${d} m, ${mood}, ${time} s)`);
              break findBlock;
            }
          }
        }
      }
    }
    expect([...blocks.values()]).toEqual([]);
  }finally{env.dispose();}
},20000);
