import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { toonMat } from '../../render/toon';
import { speechLines } from '../../menu/speech';
export const C={navy:'#2b2f4a',cream:'#fff7e8',yellow:'#ffd66b',mint:'#3fd6b0',coral:'#ff7a59',lavender:'#c9d3ff'};
export const mat=()=>toonMat('#ffffff',{steps:3,vertexColors:true,rim:{width:.16,strength:.2}});
const color=new T.Color();
export class Builder {
  private geometries:T.BufferGeometry[]=[];
  add(g:T.BufferGeometry,hex:T.ColorRepresentation,x=0,y=0,z=0,rx=0,ry=0,rz=0){
    let geo=g.index?g.toNonIndexed():g;geo.rotateX(rx);geo.rotateY(ry);geo.rotateZ(rz);geo.translate(x,y,z);color.set(hex);const n=geo.getAttribute('position').count,colors=new Float32Array(n*3);for(let i=0;i<n;i++){colors[i*3]=color.r;colors[i*3+1]=color.g;colors[i*3+2]=color.b;}geo.setAttribute('color',new T.BufferAttribute(colors,3));geo.deleteAttribute('uv');this.geometries.push(geo);return this;
  }
  box(w:number,h:number,d:number,hex:string,x=0,y=0,z=0,r=.04){return this.add(new RoundedBoxGeometry(w,h,d,1,r),hex,x,y,z);}
  ring(r:number,t:number,hex:string,x=0,y=0,z=0){return this.add(new T.TorusGeometry(r,t,4,48),hex,x,y,z);}
  mesh(parent:T.Object3D){const geometry=mergeGeometries(this.geometries);for(const g of this.geometries)g.dispose();this.geometries=[];const mesh=new T.Mesh(geometry,mat());parent.add(mesh);return mesh;}
}
export function batch(parent:T.Object3D,geometry:T.BufferGeometry,capacity:number,material:T.Material=mat()){
  // The one-palette material used by dynamic instances takes instance colors.
  if(material instanceof T.MeshToonMaterial)material.vertexColors=false;
  const mesh=new T.InstancedMesh(geometry,material,capacity);mesh.setColorAt(0,color.set('#ffffff'));mesh.count=0;mesh.frustumCulled=false;mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);parent.add(mesh);return mesh;
}
/** Opaque Korean lettering on a thick physical plate; redraws only on content changes. */
export function roundedShape(width:number,height:number,radius:number){const w=width/2,h=height/2,r=Math.min(radius,w,h),s=new T.Shape();s.moveTo(-w+r,-h);s.lineTo(w-r,-h);s.quadraticCurveTo(w,-h,w,-h+r);s.lineTo(w,h-r);s.quadraticCurveTo(w,h,w-r,h);s.lineTo(-w+r,h);s.quadraticCurveTo(-w,h,-w,h-r);s.lineTo(-w,-h+r);s.quadraticCurveTo(-w,-h,-w+r,-h);return s;}
export class KoreanPlate extends T.Group {
  readonly canvas=document.createElement('canvas');readonly ctx:CanvasRenderingContext2D;readonly texture:T.CanvasTexture;private last='';
  constructor(readonly width:number,readonly height:number,readonly paper=C.cream,readonly depth=.075,private readonly bubble=false,tail:'left'|'down'='left'){
    super();this.canvas.width=1536;this.canvas.height=Math.round(1536*height/width);this.ctx=this.canvas.getContext('2d')!;this.texture=new T.CanvasTexture(this.canvas);this.texture.colorSpace=T.SRGBColorSpace;
    const b=new Builder();b.box(width+.045,height+.045,depth,C.navy,0,0,-depth*.5-.0075,bubble?.13:.04);
    if(bubble){const s=new T.Shape();if(tail==='left'){s.moveTo(-width*.49,-height*.05);s.lineTo(-width*.65,-height*.33);s.lineTo(-width*.49,-height*.36);}else{s.moveTo(-.16,-height*.40);s.lineTo(0,-height*.85);s.lineTo(.16,-height*.40);}s.closePath();b.add(new T.ExtrudeGeometry(s,{depth:.018,bevelEnabled:false}),C.navy,0,0,-.015);const inner=s.clone(),face=new T.Mesh(new T.ShapeGeometry(inner),new T.MeshBasicMaterial({color:paper,toneMapped:false}));face.position.set(.004,.005,.01);this.add(face);}
    b.mesh(this);
    const geo=new T.ShapeGeometry(roundedShape(width-.035,height-.035,bubble?.11:.035),8),uv=geo.getAttribute('uv'),pos=geo.getAttribute('position');for(let i=0;i<uv.count;i++)uv.setXY(i,pos.getX(i)/width+.5,pos.getY(i)/height+.5);
    const mesh=new T.Mesh(geo,new T.MeshBasicMaterial({map:this.texture,toneMapped:false}));mesh.position.z=.003;this.add(mesh);this.draw('');
  }
  refresh(){this.draw(this.last,true);}
  draw(value:string,force=false){
    if(!force&&value===this.last&&value)return;
    this.last=value;
    const c=this.ctx,w=this.canvas.width,h=this.canvas.height;
    c.fillStyle=this.paper;c.fillRect(0,0,w,h);
    c.fillStyle=C.navy;c.textAlign='center';c.textBaseline='middle';
    let lines=value.split('\n');
    const size=this.bubble?Math.min(180,h/4.15):Math.min(this.width<1?384:256,h/(lines.length*1.5));
    c.font=`${size}px Jua`;
    if(this.bubble)lines=speechLines(value,w-100,line=>c.measureText(line).width);
    const step=this.bubble?size*1.38:h/lines.length;
    lines.forEach((line,i)=>c.fillText(line,w/2,h/2+(i-(lines.length-1)/2)*step,w-65));
    this.texture.needsUpdate=true;
  }
}
