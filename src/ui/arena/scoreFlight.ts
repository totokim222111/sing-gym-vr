/** Bounded, reusable score arrivals. Internal score is independent of the display. */
export class ScoreFlights {
  readonly capacity=64;readonly born=new Float64Array(64).fill(-100);readonly score=new Float64Array(64);readonly xyz=new Float32Array(192);readonly hand=new Uint8Array(64);readonly quality=new Uint8Array(64);
  private cursor=0;displayed=0;arrived=0;arrivalAt=-100;private newest=0;
  reset(){this.born.fill(-100);this.cursor=this.displayed=this.newest=this.arrived=0;}
  launch(score:number,x:number,y:number,z:number,hand:number,quality:number,time:number){const i=this.cursor++%this.capacity;this.born[i]=time;this.score[i]=score;this.xyz[i*3]=x;this.xyz[i*3+1]=y;this.xyz[i*3+2]=z;this.hand[i]=hand;this.quality[i]=quality;this.newest=Math.max(this.newest,score);return i;}
  update(time:number){this.arrived=0;this.arrivalAt=-100;for(let i=0;i<this.capacity;i++)if(this.born[i]>-99&&time-this.born[i]>=.45){this.displayed=Math.max(this.displayed,this.score[i]);this.arrivalAt=Math.max(this.arrivalAt,this.born[i]+.45);this.born[i]=-100;this.arrived++;}return this.arrived;}
}
