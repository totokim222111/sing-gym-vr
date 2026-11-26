import './port-env5.mjs';
import sharp from 'sharp';
const {inspection,openGame}=await import('../env1-browser.mjs');
await inspection(async page=>{
  for(const id of ['lake','coast','isles']){
    await openGame(page,'env='+id);
    const bytes=await page.evaluate(async()=>{
      const {Matrix4,Vector3}=await import('/node_modules/three/build/three.module.js');
      const env=vrgym.environment(),sun=env.settings.lighting.direction;
      const w=224*4,h=896*4,canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
      const ctx=canvas.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,w,h);ctx.fillStyle='black';
      const pose=new Matrix4(),p=new Vector3();env.root.updateMatrixWorld(true);
      env.root.traverse(o=>{
        if(!o.isMesh||(!o.material.uniforms?.surfaceAtlas&&o.name!=='woven-wind-standards'))return;
        const g=o.geometry,pos=g.attributes.position,idx=g.index;
        for(let n=0;n<(o.isInstancedMesh?o.count:1);n++){
          if(o.isInstancedMesh){o.getMatrixAt(n,pose);pose.premultiply(o.matrixWorld);}else pose.copy(o.matrixWorld);
          const xyz=Array.from({length:pos.count},(_,i)=>{
            p.fromBufferAttribute(pos,i).applyMatrix4(pose);const y=Math.max(0,p.y);
            return [(p.x-y*sun[0]/sun[1]+8)/16*w,(22-p.z+y*sun[2]/sun[1])/100*h,p.y];
          });
          // All silhouettes share one opaque mask, so overlapping triangles do not darken it twice.
          ctx.beginPath();
          for(let j=0;j<(idx?.count??pos.count);j+=3){
            let a=xyz[idx?idx.getX(j):j],b=xyz[idx?idx.getX(j+1):j+1],c=xyz[idx?idx.getX(j+2):j+2];
            if(Math.max(a[2],b[2],c[2])<.02)continue;
            if((b[0]-a[0])*(c[1]-a[1])<(b[1]-a[1])*(c[0]-a[0]))[b,c]=[c,b];
            ctx.moveTo(a[0],a[1]);ctx.lineTo(b[0],b[1]);ctx.lineTo(c[0],c[1]);ctx.closePath();
          }
          ctx.fill();
        }
      });
      return canvas.toDataURL('image/png').split(',')[1];
    });
    await sharp(Buffer.from(bytes,'base64')).blur(1.15).resize(224,896).webp({lossless:true}).toFile('public/environments/'+id+'/day-shadows.webp');
  }
});

