/** Fixed storage; a score is committed only when its 450 ms flight lands. */
export class ScoreFlights {
  readonly capacity=64;
  readonly born=new Float64Array(this.capacity).fill(-100);
  readonly scores=new Float64Array(this.capacity);
  readonly points=new Float32Array(this.capacity);
  readonly xyz=new Float32Array(this.capacity*3);
  readonly hands=new Uint8Array(this.capacity);
  readonly sparks=new Uint8Array(this.capacity);
  displayed=0;arrivalAt=-100;arrivalHand=0;arrivalPoints=0;private cursor=0;
  launch(score:number,points:number,x:number,y:number,z:number,hand:number,sparks:number,time:number){
    const i=this.cursor++%this.capacity;
    // Capacity covers >140 hits/second. New cumulative totals subsume old ones.
    this.born[i]=time;this.scores[i]=score;this.points[i]=points;
    this.xyz.set([x,y,z],i*3);this.hands[i]=hand;this.sparks[i]=Math.min(6,sparks);return i;
  }
  update(time:number){let count=0;this.arrivalAt=-100;this.arrivalPoints=0;
    for(let i=0;i<this.capacity;i++)if(this.born[i]>-99&&time-this.born[i]>=.45-1e-8){
      this.displayed=Math.max(this.displayed,this.scores[i]);
      if(this.born[i]+.45>=this.arrivalAt){this.arrivalAt=this.born[i]+.45;this.arrivalHand=this.hands[i];}
      this.arrivalPoints+=this.points[i];this.born[i]=-100;count++;
    }return count;
  }
  reset(){this.born.fill(-100);this.displayed=this.cursor=this.arrivalPoints=0;this.arrivalAt=-100;}
}
