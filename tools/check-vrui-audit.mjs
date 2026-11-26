// Browser-side instrumentation. Install before Vite creates any canvas textures.
export function recordCanvasText() {
  const ink = new WeakMap();
  const proto = CanvasRenderingContext2D.prototype;
  const transformBox = (matrix, x, y, r, b) => {
    const points = [[x,y],[r,y],[r,b],[x,b]].map(([x,y]) => matrix.transformPoint({x,y}));
    return [Math.min(...points.map(p=>p.x)), Math.min(...points.map(p=>p.y)),
      Math.max(...points.map(p=>p.x)), Math.max(...points.map(p=>p.y))];
  };
  for (const method of ['clearRect', 'fillRect']) {
    const original = proto[method];
    proto[method] = function(x,y,w,h) {
      const entries = ink.get(this.canvas);
      if (entries?.length) {
        const [l,t,r,b] = transformBox(this.getTransform(),x,y,x+w,y+h);
        ink.set(this.canvas,entries.filter(({box:[a,c,d,e]})=>!(l<=a+.01&&t<=c+.01&&r>=d-.01&&b>=e-.01)));
      }
      return original.apply(this,arguments);
    };
  }
  const fillText = proto.fillText;
  proto.fillText = function(value,x,y,maxWidth) {
    const text = String(value);
    if (text.trim()) {
      const m = this.measureText(text);
      const scale = maxWidth ? Math.min(1,maxWidth/m.width) : 1;
      const box = transformBox(this.getTransform(),x-m.actualBoundingBoxLeft*scale,y-m.actualBoundingBoxAscent,
        x+m.actualBoundingBoxRight*scale,y+m.actualBoundingBoxDescent);
      const entries = ink.get(this.canvas) ?? [];
      if (box[2]>box[0]&&box[3]>box[1]&&!entries.some(row=>row.text===text&&row.box.every((v,i)=>v===box[i]))) {
        entries.push({text,box});
        ink.set(this.canvas,entries);
      }
    }
    return fillText.apply(this,arguments);
  };
  window.vruiInk = ink;
}

export function projectText(T, camera, roots, screen, boardGlass) {
  const ink = window.vruiInk;
  const targets = [];
  const project = (points, matrix) => {
    const ndc = points.map(point=>point.applyMatrix4(matrix).project(camera));
    if (!ndc.some(p=>p.z>=-1&&p.z<=1)) return null;
    const box = [Math.max(-1,Math.min(...ndc.map(p=>p.x))),Math.max(-1,Math.min(...ndc.map(p=>p.y))),
      Math.min(1,Math.max(...ndc.map(p=>p.x))),Math.min(1,Math.max(...ndc.map(p=>p.y)))];
    return box[2]>box[0]&&box[3]>box[1]?{box,points:ndc.map(p=>[p.x,p.y])}:null;
  };
  const join = pieces => pieces.length ? {
    box:[Math.min(...pieces.map(p=>p.box[0])),Math.min(...pieces.map(p=>p.box[1])),
      Math.max(...pieces.map(p=>p.box[2])),Math.max(...pieces.map(p=>p.box[3]))],
    points:pieces.flatMap(p=>p.points),
  } : null;
  const add = (text,source,region) => { if (region) targets.push({text,source,...region}); };
  const between = (a,b) => Math.min(a[2],b[2])-Math.max(a[0],b[0]);
  const vertex = (p,i) => new T.Vector3(p.getX(i),p.getY(i),p.getZ(i));

  function meshText(mesh, map, label) {
    const canvas=map?.image, entries=ink.get(canvas);
    const {index,attributes:{position,uv},drawRange}=mesh.geometry;
    if(!entries?.length||!uv||!position)return;
    const transformed=entries.map(({text,box:[x,y,r,b]})=>({text,box:[x/canvas.width,1-b/canvas.height,r/canvas.width,1-y/canvas.height]}));
    const pieces=new Map();
    const separateQuads=map.name==='menu:result-atlas';
    const glass=boardGlass(mesh.parent);
    const end=Math.min(drawRange.start+drawRange.count,index?.count??position.count);
    for(let offset=drawRange.start;offset+2<end;offset+=3) {
      const ids=[0,1,2].map(i=>index?index.getX(offset+i):offset+i);
      if(mesh.geometry.attributes.color?.itemSize===4&&ids.every(i=>mesh.geometry.attributes.color.getW(i)<.08))continue;
      const [[u0,v0],[u1,v1],[u2,v2]]=ids.map(i=>[uv.getX(i),uv.getY(i)]);
      const det=(v1-v2)*(u0-u2)+(u2-u1)*(v0-v2);
      if(Math.abs(det)<1e-12)continue;
      const uvBox=[Math.min(u0,u1,u2),Math.min(v0,v1,v2),Math.max(u0,u1,u2),Math.max(v0,v1,v2)];
      const points=ids.map(i=>{
        const p=vertex(position,i);
        if(glass&&mesh.material.customProgramCacheKey()==='ar-menu'){
          const x=p.x*mesh.scale.x+mesh.position.x;
          if(glass.radius)p.z+=glass.radius-Math.sqrt(Math.max(0,glass.radius**2-x*x));
          p.y+=((p.y*mesh.scale.y+mesh.position.y)*(glass.opening-1)+glass.bob)/mesh.scale.y;
        }
        return p;
      });
      transformed.forEach(({box},i)=>{
        if(between(box,uvBox)<=0||Math.min(box[3],uvBox[3])<=Math.max(box[1],uvBox[1]))return;
        // Clip the texture-space text rectangle to each actual UV triangle.
        let polygon=[[u0,v0],[u1,v1],[u2,v2]];
        for(const [axis,value,sign] of [[0,box[0],1],[0,box[2],-1],[1,box[1],1],[1,box[3],-1]]){
          polygon=polygon.flatMap((p,j)=>{
            const q=polygon[(j+1)%polygon.length],a=(p[axis]-value)*sign,b=(q[axis]-value)*sign;
            const hit=a<0!==b<0 ? p.map((v,k)=>v+(q[k]-v)*a/(a-b)) : null;
            return [...(a>=0?[p]:[]),...(hit?[hit]:[])];
          });
        }
        if(!polygon.length)return;
        const box2=project(polygon.map(([u,v])=>{
          const a=((v1-v2)*(u-u2)+(u2-u1)*(v-v2))/det;
          const b=((v2-v0)*(u-u2)+(u0-u2)*(v-v2))/det;
          return points[0].clone().multiplyScalar(a).addScaledVector(points[1],b).addScaledVector(points[2],1-a-b);
        }),mesh.matrixWorld);
        if(box2){
          const key=separateQuads?i+':'+Math.floor(offset/6):String(i);
          if(!pieces.has(key))pieces.set(key,[]);
          pieces.get(key).push(box2);
        }
      });
    }
    for(const [key,boxes] of pieces)add(transformed[parseInt(key,10)].text,label,join(boxes));
  }

  for (const root of roots) {
    root.updateMatrixWorld(true);
    root.traverseVisible(node=>{
      if (node.isMesh&&node.material?.opacity>=.08) {
        meshText(node,node.material.map,node.name||node.material.map?.name||root.name);
      }
      if(node.constructor.name==='Type3D'&&node.old){
        const {geometry}=node.children[0], {position,digitBorn,digitSlot}=geometry.attributes;
        const points=[];
        for(let i=0;i<geometry.drawRange.count;i++){
          const p=vertex(position,i);
          const age=T.MathUtils.clamp((node.time.value-digitBorn.getX(i)-digitSlot.getX(i)*.02)/.25,0,1);
          const angle=(1-age)*Math.PI*2;
          points.push(p.set(p.x,p.y*Math.cos(angle)-p.z*Math.sin(angle)+Math.sin(age*Math.PI)*node.height*.26,
            p.y*Math.sin(angle)+p.z*Math.cos(angle)));
        }
        if(points.length)add(node.old,root.name,project(points,node.matrixWorld));
      }
      if(node.userData.vruiGeometryLabels){
        for(const {label,points} of node.userData.vruiGeometryLabels)add(label,root.name,project(points.map(p=>p.clone()),node.matrixWorld));
      }
    });
  }
  if (screen) {
    const {ui,runs}=screen, {position,tile,oldTile,data,extra,ink:color}=ui.batch.geometry.attributes;
    const canvas=ui.atlas.texture.image;
    const glyphs=ink.get(canvas)??[];
    const glyphByTile=new Map();
    for (const [key,t] of ui.atlas.tiles) {
      const x=t.u*canvas.width,y=(1-t.v-t.h)*canvas.height,w=t.w*canvas.width,h=t.h*canvas.height;
      const glyph=glyphs.find(g=>g.text===key);
      const [l,top,r,bottom]=glyph?.box??[x+w*.28,y+h*.29,x+w*.72,y+h*.83];
      glyphByTile.set(Math.round(x)+','+Math.round(y+h),key.trim()?
        [(l-x)/w,1-(bottom-y)/h,(r-x)/w,1-(top-y)/h]:null);
    }
    for(const {start,end,text} of runs) {
      const boxes=[];
      for(let i=start;i<end;i++){
        const j=i*4, kind=data.getX(j), age=ui.time-data.getY(j);
        if(color.getW(j)<.08||(extra.getZ(j)>0&&age<extra.getZ(j)))continue;
      const progress=T.MathUtils.clamp((age-data.getW(j))/.12,0,1);
      const roll=1-(1-progress)**3+Math.sin(progress*Math.PI)*.055;
        const positions=kind===2?[[oldTile,-roll],[tile,1-roll]]:[[tile,0]];
      for(const [from,shift] of positions){
        const tileKey=Math.round(from.getX(j)*canvas.width)+','+Math.round((1-from.getY(j))*canvas.height);
        const glyph=glyphByTile.get(tileKey);
        if(!glyph)continue;
        const a=vertex(position,j),x=vertex(position,j+1).sub(a),y=vertex(position,j+3).sub(a);
        const [l,b,r,t]=glyph;
        const lower=kind===9?extra.getX(j)/4:0,upper=kind===9?(extra.getX(j)+1)/4:1;
        const bottom=Math.max(lower,b+shift),top=Math.min(upper,t+shift);
        if(top<=bottom)continue;
        const box=project([[l,bottom],[l,top],[r,bottom],[r,top]].map(([u,v])=>a.clone().addScaledVector(x,u).addScaledVector(y,v)),ui.root.matrixWorld);
        if(box)boxes.push(box);
      }
      }
      add(text,'스크린 HUD',join(boxes));
    }
  }
  // A tilted board skews each text rectangle. Use screen AABBs as a broad phase
  // and then test the projected rectangles so parallel rows don't count as collisions.
  function hull(points){
    const sorted=points.slice().sort(([ax,ay],[bx,by])=>ax-bx||ay-by);
    const half=rows=>{
      const span=[];
      for(const point of rows){
        while(span.length>=2){
          const [a,b]=span.slice(-2);
          if((b[0]-a[0])*(point[1]-a[1])-(b[1]-a[1])*(point[0]-a[0])>0)break;
          span.pop();
        }
        span.push(point);
      }
      return span.slice(0,-1);
    };
    return [...half(sorted),...half(sorted.reverse())];
  }
  const epsilon=.0025; // One pixel at the 800px eye capture resolution.
  const hulls=new Map();
  function intersects(a,b){
    for(const target of [a,b])if(!hulls.has(target))hulls.set(target,hull(target.points));
    const shapes=[hulls.get(a),hulls.get(b)];
    for(const shape of shapes)for(const [i,p] of shape.entries()){
      const q=shape[(i+1)%shape.length], dx=q[0]-p[0],dy=q[1]-p[1];
      const length=Math.hypot(dx,dy);
      if(length<1e-7)continue;
      const ranges=shapes.map(points=>{
        const distances=points.map(([x,y])=>(dy*x-dx*y)/length);
        return [Math.min(...distances),Math.max(...distances)];
      });
      if(Math.min(ranges[0][1],ranges[1][1])-Math.max(ranges[0][0],ranges[1][0])<=epsilon)return false;
    }
    return true;
  }
  const overlaps=[];
  for(let i=0;i<targets.length;i++)for(let j=i+1;j<targets.length;j++){
    const a=targets[i],b=targets[j],width=between(a.box,b.box),height=Math.min(a.box[3],b.box[3])-Math.max(a.box[1],b.box[1]);
    if(width>epsilon&&height>epsilon&&intersects(a,b))overlaps.push({a:a.text,b:b.text,source:[a.source,b.source],width,height});
  }
  return {targets:targets.map(({text,source,box})=>({text,source,box})),overlaps};
}
