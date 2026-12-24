// Falling and standing water of the islands, one mesh. Kind 0 falls, 1 stands or runs, 2 is mist.
// COLOR_0.a carries the opacity, _META.y the half width, TEXCOORD_0 metres across and along the flow.
import {Kit,lerp,seeded,unit} from './kit.mjs';

export class Water {
  kit=new Kit();random=seeded(99);
  /** `half` is half the width of the sheet here, stored in quarter metres. */
  mark(kind,alpha,seed,half=1){return {hex:'#ffffff',kind,light:alpha,sway:half/4,seed};}
  /** A stream runs from `from` to the lip `to` (island metres), leaps `out` metres and thins into mist. */
  fall(isle,from,to,width,drop,out=1.1){
    const d=unit([to[0]-from[0],0,to[1]-from[1]]),s=[-d[2],0,d[0]],seed=this.random(),run=4,steps=9,length=Math.hypot(to[0]-from[0],to[1]-from[1]),path=[];
    for(let i=0;i<=run;i++){const x=lerp(from[0],to[0],i/run),z=lerp(from[1],to[1],i/run);path.push([isle.x+x,isle.y+isle.height(x,z)+.20,isle.z+z,length*i/run]);}
    const lip=path.at(-1);
    for(let i=1;i<=steps;i++){const t=(i/steps)**1.25,o=out*(1-Math.exp(-3.4*t))+.05;path.push([lip[0]+d[0]*o,lip[1]-drop*t,lip[2]+d[2]*o,length+drop*t]);}
    const wide=j=>width*(j<run?.62+.09*j:1+.45*(j-run)/steps),fade=j=>j<=run?1:1-((j-run)/steps)**2.2;
    const ring=j=>[-1,-.4,.4,1].map(e=>{const p=path[j],w=e*wide(j)*.5,bow=j>run?(1-e*e)*width*.16:0;return [p[0]+s[0]*w+d[0]*bow,p[1],p[2]+s[2]*w+d[2]*bow];});
    for(let i=0;i+1<path.length;i++){
      const a=ring(i),b=ring(i+1),n=i<run?[0,1,0]:unit([d[0],.25,d[2]]);
      for(let e=0;e<3;e++)for(const [r,j,c] of [[a,i,e],[b,i+1,e],[b,i+1,e+1],[a,i,e],[b,i+1,e+1],[a,i,e+1]])
        this.kit.vertex(r[c],n,this.mark(i<run?1:0,fade(j),seed,wide(j)/2),[(c/3-.5)*wide(j),path[j][3]]);
    }
    // Soft cards that face the bridge swallow the foot of the fall.
    const foot=path.at(-2);
    for(let i=0;i<2;i++){
      const r=width*(1.5+.7*i),c=[foot[0]+d[0]*(.3+i*.5),foot[1]+r*(i*.6-.1),foot[2]+d[2]*(.3+i*.5)],f=unit([-c[0],0,-c[2]]),q=[f[2],0,-f[0]];
      for(const [x,y] of [[-1,-1],[1,-1],[1,1],[-1,-1],[1,1],[-1,1]])this.kit.vertex([c[0]+q[0]*x*r,c[1]+y*r*.8,c[2]+q[2]*x*r],f,this.mark(2,1,(seed+i*.37)%1),[x,y]);
    }
  }
  pool(isle,cx,cz,rx,rz,level){
    const n=18,p=i=>{const a=i/n*2*Math.PI,k=1+.10*Math.sin(3*a)+.06*Math.sin(5*a+1);return [isle.x+cx+Math.cos(a)*rx*k,isle.y+level,isle.z+cz+Math.sin(a)*rz*k];},mid=[isle.x+cx,isle.y+level,isle.z+cz];
    for(let i=0;i<n;i++)this.kit.tri(mid,p(i),p(i+1),this.mark(1,1,.3),[mid,p(i),p(i+1)].map(v=>[v[0],v[2]]),[0,1,0]);
  }
  /** Water that slides down a rock face between two points. */
  cascade(top,low,width){
    const n=6,d=unit([low[0]-top[0],0,low[2]-top[2]]),s=[-d[2],0,d[0]],at=(j,c)=>{const t=j/n,e=1-(1-t)**2,w=(c/3-.5)*width*(.7+.5*t);return [lerp(top[0],low[0],e)+s[0]*w,lerp(top[1],low[1],t**1.6),lerp(top[2],low[2],e)+s[2]*w];};
    for(let i=0;i<n;i++)for(let e=0;e<3;e++)for(const [j,c] of [[i,e],[i+1,e],[i+1,e+1],[i,e],[i+1,e+1],[i,e+1]])
      this.kit.vertex(at(j,c),unit([d[0],.5,d[2]]),this.mark(0,1,.61,width/2),[(c/3-.5)*width,j*.6]);
  }
}
