import * as T from 'three';
import nearIndex from './lake-near-night.bin?url';
import islesIndex from './lake-isles-night.bin?url';
import {findModel,type ArtMode} from '../../render/models';
import {fogUniforms,heightFogGLSL} from '../kit/core';
import type {EnvironmentSettings} from '../types';

/** The shared atlas is cache-owned. Each environment owns a geometry copy and its fog material. */
export function bakedShore(settings:EnvironmentSettings){
  const root=new T.Group();
  const names=['lake-near','lake-isles'] as const;
  const material=new T.MeshBasicMaterial({fog:false,alphaTest:.44,alphaToCoverage:true,side:T.DoubleSide});
  const air=fogUniforms(settings);
  material.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,air);
    shader.vertexShader='varying vec3 shoreWorld;\n'+shader.vertexShader.replace('#include <project_vertex>',
      'shoreWorld=(modelMatrix*vec4(transformed,1.)).xyz;\n#include <project_vertex>');
    shader.fragmentShader=`varying vec3 shoreWorld;\n${heightFogGLSL}\n`+shader.fragmentShader.replace('#include <map_fragment>',`
      #include <map_fragment>
      #ifdef USE_MAP
        if(nightAmount>.5){
          // The night atlas is premultiplied before bilinear/mipmap filtering.
          // Keep partial coverage dim on these opaque, depth-writing cutouts.
          diffuseColor.rgb*=mix(.65,1.,smoothstep(.50,.90,diffuseColor.a));
        }
      #endif
    `).replace('#include <opaque_fragment>',
      'if(shoreWorld.y<-.502)discard;\noutgoingLight=heightFog(outgoingLight,shoreWorld);\n#include <opaque_fragment>');
  };
  material.customProgramCacheKey=()=> 'baked-lake-height-fog';
  let night=false;
  const streams:(Uint16Array|undefined)[]=[];
  const full=[0,0],reduced=[0,0];
  const meshes=names.map(name=>{
    const mesh=new T.Mesh(new T.BufferGeometry(),material.clone());
    mesh.material.onBeforeCompile=material.onBeforeCompile;
    mesh.material.customProgramCacheKey=material.customProgramCacheKey;
    mesh.name='baked-'+name;
    mesh.visible=false;
    root.add(mesh);
    return mesh;
  });
  material.dispose();
  function selectRange(i:number){
    const g=meshes[i].geometry;
    if(reduced[i])g.setDrawRange(night?full[i]:0,night?reduced[i]:full[i]);
  }
  function install(i:number){
    const g=meshes[i].geometry,source=g.index?.array,stream=streams[i];
    if(!source||!stream||reduced[i])return;
    // A model replaced independently of its LOD still draws at full resolution.
    if(stream[0]!==g.getAttribute('position').count||stream[1]*3!==source.length)return;
    const small=stream.subarray(2),indices=new Uint16Array(source.length+small.length);
    indices.set(source);indices.set(small,source.length);
    full[i]=source.length;reduced[i]=small.length;
    g.setIndex(new T.BufferAttribute(indices,1));selectRange(i);
  }
  const ready=typeof document==='undefined'?Promise.resolve():Promise.allSettled([nearIndex,islesIndex].map(async(url,i)=>{
    const response=await fetch(new URL(url,document.baseURI));if(!response.ok)return;
    streams[i]=new Uint16Array(await response.arrayBuffer());install(i);
  })).then(()=>{});
  // One sized upload per prototype. Switch premultiplication on the same GPU texture.
  // The global model cache retains the source bitmap for other model consumers.
  const maps:T.Texture[]=[];
  let bytes=0;
  function loadMap(i:number,source:T.Texture){
    const image=source.image as HTMLImageElement|ImageBitmap;
    const canvas=document.createElement('canvas'),size=i===0?640:384;
    canvas.width=Math.min(image.width,size);canvas.height=Math.round(canvas.width*image.height/image.width);
    const ctx=canvas.getContext('2d')!;
    ctx.imageSmoothingQuality='high';ctx.drawImage(image,0,0,canvas.width,canvas.height);
    const map=source.clone();map.source=new T.Source(canvas);maps[i]=map;
    bytes+=canvas.width*canvas.height*4*(map.generateMipmaps?4/3:1);
    meshes[i].material.addEventListener('dispose',()=>map.dispose());
  }
  function selectMaterial(i:number){
    const m=meshes[i].material;
    m.alphaTest=night?.50:.44;m.alphaToCoverage=!night;m.premultipliedAlpha=night;
    if(maps[i]){m.map=maps[i];m.map.premultiplyAlpha=night;m.map.needsUpdate=true;}
    m.needsUpdate=true;
  }
  function setArt(mode:ArtMode,quality:string){
    for(let i=0;i<meshes.length;i++){
      const mesh=meshes[i],model=findModel(names[i]);
      if(mode==='new'&&model?.map&&!mesh.material.map){
        mesh.geometry.copy(model.geometry);install(i);loadMap(i,model.map);selectMaterial(i);
      }
      mesh.visible=mode==='new'&&quality!=='low'&&!!mesh.material.map;
    }
    return meshes[0].visible;
  }
  return {object:root,setArt,ready,textureBytes:()=>bytes,mood(value:boolean){
    if(night===value)return;
    night=value;
    for(let i=0;i<meshes.length;i++){selectRange(i);selectMaterial(i);}
  }};
}
