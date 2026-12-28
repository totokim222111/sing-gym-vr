import type * as T from 'three';
import type {FloorHeight, LightingPalette, LookQuality} from '../render/sceneLook';
import type {ArtMode} from '../render/models';

export interface EnvironmentMeta { id:string; title:string; description:string; thumb?:string; /** Render grade that preserves a venue with one authored appearance. */ fixedMood?:'day'|'night' }
export interface EnvironmentSettings {
  lighting?: LightingPalette;
  /** Linear exposure for scenery only. */
  exposure?:number;
  /** Compress distant daylight highlights immediately behind approaching notes. */
  laneContrast?:number;
  probe?:string;
  lights:{ direction:readonly [number,number,number]; ambient:string; tint?:string };
  fog:{ color:string; near:number; far:number };
  floor?: FloorHeight;
}
export interface EnvironmentContext { scene:T.Scene; quality?:LookQuality|(()=>LookQuality); xr?:()=>boolean }
export interface EnvironmentStats { calls:number; triangles:number; textureBytes:number; additiveSurfaces:number }
export interface GameEnvironment extends EnvironmentMeta {
  readonly root:T.Group;
  readonly settings:EnvironmentSettings;
  readonly ready:Promise<void>;
  readonly additiveMeshes:readonly T.Object3D[];
  readonly stats:EnvironmentStats;
  setArt?(mode:ArtMode):void;
  update(time:number,beatPhase:number,camera:T.Camera):void;
  dispose():void;
}
export type EnvironmentFactory=(context:EnvironmentContext)=>GameEnvironment;
export interface EnvironmentModule { meta:EnvironmentMeta; createEnvironment:EnvironmentFactory }
