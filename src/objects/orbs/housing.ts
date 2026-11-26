import type * as T from 'three';
/** Housings own only geometry and surface style. +Z is the opening normal. */
export interface Housing {geometry:T.BufferGeometry;farGeometry:T.BufferGeometry;opening:{radius:number;z:number;sides:number;rim:number;lip:number};round:boolean;paint?:T.Texture;outline?:T.BufferGeometry}
export interface HousingModule {meta:{id:string;title:string;order?:number};createHousing():Housing}
