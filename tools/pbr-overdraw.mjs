// GPU diagnostic for one frozen single-eye frame. Original shader masks, depth tests,
// instancing and the game's pass order survive. Red counts all submitted transparent
// fragments with at least one 8-bit alpha step, including work hidden by a later pass.
import * as T from 'three';
export function overdraw(a){
  const r=a.renderer,c=a.camera,size=r.getDrawingBufferSize(new T.Vector2());
  const rt=new T.WebGLRenderTarget(size.x,size.y,{type:T.UnsignedByteType,depthBuffer:true,samples:0});
  const oldTarget=r.getRenderTarget(),clearColor=r.getClearColor(new T.Color()),clearAlpha=r.getClearAlpha();
  const layers=c.layers.mask,restore=new Map();
  try{
    a.scene.traverseVisible(o=>{
      if(!o.material)return;
      for(const m of Array.isArray(o.material)?o.material:[o.material]){
        if(restore.has(m))continue;
        const fields=['colorWrite','blending','blendSrc','blendDst','blendEquation','blendSrcAlpha','blendDstAlpha','blendEquationAlpha','onBeforeCompile','customProgramCacheKey'];
        restore.set(m,Object.fromEntries(fields.map(k=>[k,m[k]])));
        if(!m.transparent){m.colorWrite=false;continue;}
        const compile=m.onBeforeCompile,key=m.customProgramCacheKey();
        m.onBeforeCompile=function(shader,renderer){
          compile.call(this,shader,renderer);
          // A material may use early returns after writing its night variant.
          shader.fragmentShader=shader.fragmentShader.replace(/void\s+main\s*\(/,'void renderSource(')+
            '\nvoid main(){renderSource();if(gl_FragColor.a < 1./255.)discard;gl_FragColor=vec4(1./255.,0.,0.,1.);}';
        };
        m.customProgramCacheKey=()=>key+'-pbr-overdraw';
        m.blending=T.CustomBlending;m.blendEquation=T.AddEquation;m.blendSrc=m.blendDst=T.OneFactor;
        m.blendEquationAlpha=m.blendSrcAlpha=m.blendDstAlpha=null;m.needsUpdate=true;
      }
    });
    r.setRenderTarget(rt);r.setClearColor(0,0);r.clear();
    for(const layer of [0,3,4]){c.layers.set(layer);r.render(a.scene,c);}
    const raw=new Uint8Array(size.x*size.y*4),hist=new Uint32Array(256);
    r.readRenderTargetPixels(rt,0,0,size.x,size.y,raw);
    let peak=0,pixel=0,total=0;
    for(let i=0;i<raw.length;i+=4){const count=raw[i];hist[count]++;total+=count;if(count>peak){peak=count;pixel=i/4;}}
    let p99=0,cumulative=0;for(;p99<255;p99++){cumulative+=hist[p99];if(cumulative>=size.x*size.y*.99)break;}
    return {peak,p99,mean:total/(size.x*size.y),x:pixel%size.x,y:size.y-1-Math.floor(pixel/size.x),width:size.x,height:size.y};
  }finally{
    for(const [m,fields] of restore){Object.assign(m,fields);m.needsUpdate=true;}
    c.layers.mask=layers;r.setRenderTarget(oldTarget);r.setClearColor(clearColor,clearAlpha);rt.dispose();
  }
}

