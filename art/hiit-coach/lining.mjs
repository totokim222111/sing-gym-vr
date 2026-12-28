// Use the original garment, including the fabric below the hosiery. The atlas
// has a free 320px tile here in these four outfits, clear of the white swatch.
export const liner=/^(?:White modesty liner|SilkBriefs\/|Inner\/Silk .*Midnight briefs)/;
const hose=/^(?:stockings\/stockings PBR|Tights\/Tide \| Knee)/;
const tile=320,x0=1664,y0=1664;

export async function lining(atlas,parts){
  const inner=parts.find(p=>liner.test(p.name));
  if(!inner)return;
  const {data,info}=await atlas.clone().ensureAlpha().raw().toBuffer({resolveWithObject:true});
  if(info.width!==2048||info.height!==2048)throw Error('Unexpected uniform atlas size');
  let bottom=Infinity,top=-Infinity,width=0;
  for(let i=0;i<inner.pos.length;i+=3){
    bottom=Math.min(bottom,inner.pos[i+1]);top=Math.max(top,inner.pos[i+1]);
    width=Math.max(width,Math.abs(inner.pos[i]));
  }
  const design=Buffer.alloc(tile*tile*4,255);
  const line=(d,w)=>Math.min(1,Math.max(0,(w-Math.abs(d))*tile/2+.5));
  for(let y=0;y<tile;y++)for(let x=0;x<tile;x++){
    const u=(x-160)/144,v=(304-y)/288;
    const edge=.63*Math.pow(Math.abs(u),1.27),r=v-edge;
    const wave=Math.cos(u*12*Math.PI);
    const seam=Math.max(line(r-.024,.012),line(r-.088+.033*wave,.009),line(v-.932,.013));
    const thread=Math.abs(Math.cos(u*16*Math.PI)*Math.sin(v*26*Math.PI));
    const weave=line(thread-.52,.105)*line(r-.058,.049);
    const ink=Math.max(.44*seam,.32*weave,.18*line(r-.05,.055),.10*line(v-.939,.048));
    const k=(x+tile*y)*4;
    design[k]=Math.round(255-ink*248);design[k+1]=Math.round(255-ink*234);design[k+2]=Math.round(255-ink*182);
  }
  atlas.composite([{input:design,raw:{width:tile,height:tile,channels:4},left:x0,top:y0}]);
  // Composite the stitched edge under the opaque tights on the same surface.
  // Duplicate only UV seams at the lower boundary, never a second depth layer.
  return (p,i)=>{
    if(p!==inner&&!hose.test(p.name))return;
    const y=p.pos[i*3+1],x=p.pos[i*3];
    const u=x/width,v=(y-bottom)/(top-bottom);
    if(p!==inner&&(v<-.04||v>1.03||Math.abs(u)>1.04))return;
    const px=Math.min(2047,Math.max(0,Math.floor(2048*p.uv[2*i])));
    const py=Math.min(2047,Math.max(0,Math.floor(2048*p.uv[2*i+1])));
    const off=(px+2048*py)*4;
    const color=[0,1,2].map(j=>{
      const s=data[off+j]/255,base=p.col[i*3+j]*(s<.04045?s/12.92:((s+.055)/1.055)**2.4);
      return p===inner&&base<.12?Math.min(.30,base*1.5+.024):base;
    });
    return {uv:[(x0+160+144*u)/2048,(y0+304-288*v)/2048],color};
  };
}
