import * as T from 'three';

export type Paint=(c:CanvasRenderingContext2D,w:number,h:number)=>void;
/** A still panel. It is painted between rounds only; running numbers live in Digits. */
export class Panel {
  readonly mesh:T.Mesh<T.PlaneGeometry,T.MeshBasicMaterial>;private canvas=document.createElement('canvas');private texture:T.CanvasTexture;
  constructor(parent:T.Object3D,readonly width:number,readonly height:number,pixels=1024){
    this.canvas.width=pixels;this.canvas.height=Math.round(pixels*height/width);
    this.texture=new T.CanvasTexture(this.canvas);this.texture.colorSpace=T.SRGBColorSpace;this.texture.anisotropy=4;
    this.mesh=new T.Mesh(new T.PlaneGeometry(width,height),new T.MeshBasicMaterial({map:this.texture,transparent:true,toneMapped:false,fog:false}));this.mesh.renderOrder=4;parent.add(this.mesh);
  }
  paint(draw:Paint){const c=this.canvas.getContext('2d')!;c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,this.canvas.width,this.canvas.height);draw(c,this.canvas.width,this.canvas.height);this.texture.needsUpdate=true;}
  upload(renderer:T.WebGLRenderer){renderer.initTexture(this.texture);}
}
export function plate(c:CanvasRenderingContext2D,x:number,y:number,w:number,h:number,r:number,fill:string){c.fillStyle=fill;c.beginPath();c.roundRect(x,y,w,h,r);c.fill();}
export function text(c:CanvasRenderingContext2D,value:string,x:number,y:number,size:number,color:string,align:CanvasTextAlign='left',font='HiitText',weight=600){
  c.font=`${weight} ${size}px ${font}, sans-serif`;c.fillStyle=color;c.textAlign=align;c.textBaseline='middle';c.fillText(value,x,y);
}
/** Shrinks a line until it fits. */
export function fitted(c:CanvasRenderingContext2D,value:string,x:number,y:number,size:number,width:number,color:string,align:CanvasTextAlign='left',font='HiitText',weight=600){
  c.font=`${weight} ${size}px ${font}, sans-serif`;const w=c.measureText(value).width;text(c,value,x,y,w>width?size*width/w:size,color,align,font,weight);
}
