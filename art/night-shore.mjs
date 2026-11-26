import {writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {MeshoptSimplifier} from 'meshoptimizer';

/** Reuse the packed model's vertices and atlas exactly. Bake only a night index stream. */
export async function bakeNightShore(io,models){
  await MeshoptSimplifier.ready;
  for(const name of ['lake-near','lake-isles']){
    const doc=await io.read(resolve(models,name+'.glb'));
    const p=doc.getRoot().listMeshes()[0].listPrimitives()[0],position=p.getAttribute('POSITION'),uv=p.getAttribute('TEXCOORD_0');
    const count=position.getCount(),xyz=new Float32Array(count*3),st=new Float32Array(count*2);
    const point=[],texel=[];
    for(let i=0;i<count;i++){xyz.set(position.getElement(i,point),i*3);st.set(uv.getElement(i,texel),i*2);}
    const source=Uint32Array.from(p.getIndices().getArray());
    const [indices,error]=MeshoptSimplifier.simplifyWithAttributes(source,xyz,3,st,2,[.18,.18],null,3*Math.floor(source.length*.19/3),.032,['Permissive']);
    if(count>65535)throw Error('Night shore index exceeds 16-bit vertex range');
    const packed=new Uint16Array(indices.length+2);
    packed.set([count,source.length/3]);packed.set(indices,2);
    await writeFile(resolve('src/environments/lake',name+'-night.bin'),new Uint8Array(packed.buffer));
    console.log(name,source.length/3,'→',indices.length/3,'triangles, error',error.toFixed(4));
  }
}


if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const [{NodeIO},{ALL_EXTENSIONS},{MeshoptDecoder}]=await Promise.all([
    import('@gltf-transform/core'),import('@gltf-transform/extensions'),import('meshoptimizer')
  ]);
  await MeshoptDecoder.ready;
  const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.decoder':MeshoptDecoder});
  await bakeNightShore(io,resolve('public/models'));
}
