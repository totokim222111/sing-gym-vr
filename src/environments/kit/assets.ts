import * as T from 'three';

/** Texture and readiness are separate so assemble owns the GPU handle even during I/O. */
export function imageAsset(path:string){
  let resolve!:()=>void,reject!:(reason:unknown)=>void;
  const ready=new Promise<void>((ok,fail)=>{resolve=ok;reject=fail;});
  const url=new URL(path,document.baseURI).href;
  const predecode=typeof createImageBitmap==='function';
  let disposed=false,bitmap:ImageBitmap|undefined;
  const texture:T.Texture<HTMLImageElement|ImageBitmap>=new T.TextureLoader().load(url,loaded=>{
    if(!predecode||disposed||loaded.image.width*loaded.image.height<1_000_000){resolve();return;}
    // Decode and flip away from the upload slice. Three ignores pixel-store
    // orientation and premultiplication for ImageBitmap uploads.
    void createImageBitmap(loaded.image,{imageOrientation:'flipY',premultiplyAlpha:'none',colorSpaceConversion:'none'})
      .then(decoded=>{
        if(disposed){decoded.close();return;}
        bitmap=decoded;
        texture.name=path;texture.image=bitmap;texture.needsUpdate=true;
      },()=>{}).then(resolve);
  },undefined,reject);
  texture.colorSpace=T.SRGBColorSpace;
  if(predecode){
    texture.addEventListener('dispose',()=>{disposed=true;bitmap?.close();bitmap=undefined;});
  }
  return {texture,ready};
}

/** One packed image contains a base cutout and its coverage-preserving mip chain below it. */
export function coverageAsset(path:string,width:number,height:number){
  const texture=new T.Texture();
  texture.colorSpace=T.SRGBColorSpace;
  texture.generateMipmaps=false;
  texture.minFilter=T.LinearMipmapLinearFilter;
  texture.anisotropy=4;
  const ready=new T.ImageLoader().loadAsync(new URL(path,document.baseURI).href).then(image=>{
    const mips=[];
    for(let w=width,h=height,offset=0;;){
      const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
      const context=canvas.getContext('2d');
      if(!context)throw new Error('Could not unpack mipmaps for '+path);
      context.drawImage(image,0,offset,w,h,0,0,w,h);
      mips.push(canvas);
      if(w===1&&h===1)break;
      offset+=h;w=Math.max(1,w>>1);h=Math.max(1,h>>1);
    }
    texture.image=mips[0];texture.mipmaps=mips;texture.needsUpdate=true;
  });
  return {texture,ready};
}
// Two decoded exposures with identical storage. One GPU handle is enough
// when every material samples only the active exposure.
export function exposurePair(dayPath:string,nightPath:string,share:boolean){
  const day=imageAsset(dayPath),night=imageAsset(nightPath);
  if(!share)return {day:day.texture,night:night.texture,ready:Promise.all([day.ready,night.ready]),mood:undefined};
  let requested=false;
  let images:(HTMLImageElement|ImageBitmap)[]|undefined;
  function mood(nightMood:boolean){
    requested=nightMood;
    const image=images?.[Number(nightMood)];
    if(image&&day.texture.image!==image){
      day.texture.image=image;day.texture.needsUpdate=true;
    }
  }
  const ready=Promise.all([day.ready,night.ready]).then(()=>{
    images=[day.texture.image,night.texture.image];
    mood(requested);
  });
  day.texture.addEventListener('dispose',()=>night.texture.dispose());
  return {day:day.texture,night:day.texture,ready,mood};
}

export function reflectionAtlas(path:string,slot:{value:T.Texture|null},nightPath?:string){
  const {texture,ready}=imageAsset(path);
  texture.colorSpace=T.NoColorSpace;texture.wrapS=T.RepeatWrapping;
  texture.generateMipmaps=false;texture.minFilter=T.LinearFilter;
  const night=nightPath?imageAsset(nightPath):undefined;
  let cancelled=false,dayImage:HTMLImageElement|ImageBitmap|undefined,nightImage:HTMLImageElement|ImageBitmap|undefined;
  return {texture,
    ready:Promise.all([ready,night?.ready]).then(()=>{
      if(cancelled)return;
      dayImage=texture.image;nightImage=night?.texture.image;
      slot.value=texture;
    }).finally(()=>night?.texture.dispose()),
    setNight(active:boolean){
      if(!dayImage||!nightImage||cancelled)return false;
      // Both moods share one GPU allocation, with matching RGBM atlas dimensions.
      const image=active?nightImage:dayImage;
      if(texture.image!==image){texture.image=image;texture.needsUpdate=true;}
      return active;
    },
    cancel(){cancelled=true;dayImage=nightImage=undefined;},
  };
}
