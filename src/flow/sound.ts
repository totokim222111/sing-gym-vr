import { audioTuning } from './tuning';
export type Accent='kick'|'whoosh'|'rise'|'tick'|'reward';
const rewardNotes=[[523.25,0],[659.25,.047],[783.99,.094],[1046.5,.15]] as const;
export class TransitionSound {
  private buffers=new Map<Accent,AudioBuffer>();
  constructor(private ctx:AudioContext){
    for(const [name,len] of [['kick',.32],['whoosh',.25],['rise',.72],['tick',.045],['reward',.43]] as const){
      const b=ctx.createBuffer(1,Math.ceil(len*ctx.sampleRate),ctx.sampleRate),data=b.getChannelData(0);
      let phase=0,low=0;
      for(let i=0;i<data.length;i++){
        const t=i/ctx.sampleRate,p=t/len;
        if(name==='reward'){
          for(const [frequency,delay] of rewardNotes){
            const note=t-delay;
            if(note<0)continue;
            const wave=2*Math.PI*frequency*note;
            data[i]+=(Math.sin(wave)+.23*Math.sin(wave*2.005))*Math.min(1,note/.012)*Math.exp(-note*15);
          }
        }else{
          low+=(Math.random()*2-1-low)*(name==='rise'?.025+.45*p:.25);
          phase+=2*Math.PI*(42+92*Math.exp(-t*38))/ctx.sampleRate;
          data[i]=name==='kick'?Math.sin(phase)*Math.exp(-t*17):low*(name==='tick'?Math.exp(-p*7):Math.sin(Math.PI*p)**2);
        }
        data[i]*=audioTuning[name]*Math.min(1,t/.002,(len-t)/.008);
      }
      this.buffers.set(name,b);
    }
  }
  play(name:Accent){const s=this.ctx.createBufferSource();s.buffer=this.buffers.get(name)!;s.connect(this.ctx.destination);s.start();s.onended=()=>s.disconnect();}
}

