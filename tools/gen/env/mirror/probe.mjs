import sharp from 'sharp';

// Face frames use a 90° vertical FOV in the same YXZ convention as the player.
// The output matches art/env/bake-probes.py: four linear-light GGX levels in RGBM.
export async function bakeProbe(frames,path){
  const size=256,width=256,height=128;
  const faces=await Promise.all(frames.map(frame=>sharp(frame).removeAlpha().raw().toBuffer()));
  const linear=Float64Array.from({length:256},(_,i)=>i<=10?i/3294.6:((i/255+.055)/1.055)**2.4);
  const packed=Buffer.alloc(width*height*4*4);
  for(const [level,roughness] of [.09,.31,.57,.86].entries()){
    const samples=[];
    for(let j=0;j<64;j++){
      const u=(j+.5)/64,phi=parseInt(j.toString(2).padStart(6,'0').split('').reverse().join(''),2)*Math.PI/32;
      const c=Math.sqrt((1-u)/(1+(roughness**4-1)*u)),radial=2*c*Math.sqrt(1-c*c),weight=2*c*c-1;
      if(weight>0)samples.push([radial*Math.cos(phi),radial*Math.sin(phi),weight]);
    }
    for(let y=0;y<height;y++)for(let x=0;x<width;x++){
      const lon=((x+.5)/width-.5)*2*Math.PI,lat=(.5-(y+.5)/height)*Math.PI;
      const nx=Math.sin(lon)*Math.cos(lat),ny=Math.sin(lat),nz=-Math.cos(lon)*Math.cos(lat);
      const ax=Math.cos(lon),az=Math.sin(lon),bx=ny*az,by=nz*ax-nx*az,bz=-ny*ax;
      let red=0,green=0,blue=0,sum=0;
      for(const [a,b,k] of samples){
        const dx=nx*k+ax*a+bx*b,dy=ny*k+by*b,dz=nz*k+az*a+bz*b;
        const major=Math.max(Math.abs(dx),Math.abs(dy),Math.abs(dz));
        let face,right,up;
        if(major===Math.abs(dz)){face=dz<0?0:2;right=dz<0?dx:-dx;up=dy;}
        else if(major===Math.abs(dx)){face=dx>0?1:3;right=dx>0?dz:-dz;up=dy;}
        else{face=dy>0?4:5;right=dx;up=dy>0?dz:-dz;}
        const tx=Math.min(size-1,Math.max(0,Math.floor((1+right/major)*size/2)));
        const ty=Math.min(size-1,Math.max(0,Math.floor((1-up/major)*size/2)));
        const i=(ty*size+tx)*3,f=faces[face];
        red+=linear[f[i]]*k;green+=linear[f[i+1]]*k;blue+=linear[f[i+2]]*k;sum+=k;
      }
      const m=Math.max(1,Math.ceil(Math.max(red,green,blue)*255/(8*sum)));
      const i=((level*height+y)*width+x)*4,gain=255*255/(8*m*sum);
      packed[i]=Math.round(red*gain);packed[i+1]=Math.round(green*gain);packed[i+2]=Math.round(blue*gain);packed[i+3]=m;
    }
  }
  await sharp(packed,{raw:{width,height:height*4,channels:4}}).png().toFile(path);
}
