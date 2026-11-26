import * as T from 'three';
import {unzlibSync} from 'fflate';

// The packed chain keeps straight RGB beneath the coverage mask, including
// transparent texels that a browser canvas would convert to black.
export function leafTexture(){
  const texture=new T.DataTexture();
  texture.colorSpace=T.SRGBColorSpace;
  texture.minFilter=T.LinearMipmapLinearFilter;
  texture.magFilter=T.LinearFilter;
  texture.anisotropy=4;
  const ready=fetch(new URL('environments/dreamwood/spray-mips.bin',document.baseURI)).then(async response=>{
    if(!response.ok)throw Error('Failed to load dreamwood leaf mipmaps ('+response.status+')');
    const pixels=unzlibSync(new Uint8Array(await response.arrayBuffer()));
    const levels=[];
    let offset=0;
    for(let side=512;side>=1;side>>=1){
      const end=offset+side*side*4;
      levels.push({data:pixels.subarray(offset,end),width:side,height:side});
      offset=end;
    }
    if(offset!==pixels.length)throw Error('Invalid dreamwood leaf mipmap length');
    texture.image=levels[0];
    texture.mipmaps=levels;
    texture.needsUpdate=true;
  });
  return {texture,ready};
}
