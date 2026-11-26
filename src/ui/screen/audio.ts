import { ZZFX } from 'zzfx';

const sounds=['milestone','max','break','count','go','results'] as const;
type UiSound=(typeof sounds)[number];
const sampleRate=44100; // The shared zzfx-player worklet expects 44.1 kHz banks.

/** Bakes filtered noise transients. No oscillators or pitched samples. */
function bakeSounds(){
  let seed=0x1af342;
  function noise(){
    seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;
    return (seed>>>0)/0x80000000-1;
  }
  function burst(bank:Float32Array,start:number,duration:number,volume:number,cutoff:number,swell=false){
    const offset=Math.round(start*sampleRate),length=Math.round(duration*sampleRate);
    const smoothing=1-Math.exp(-2*Math.PI*cutoff/sampleRate);
    let low=0,body=0;
    for(let i=0;i<length;i++){
      low+=(noise()-low)*smoothing;
      body+=(low-body)*smoothing;
      const t=i/sampleRate,p=i/length;
      const envelope=swell?Math.sin(Math.PI*p)**1.7:Math.min(1,t/.003)*Math.exp(-p*5)*(1-p);
      bank[offset+i]+=volume*envelope*(.7*body+.3*low);
    }
  }
  const milestone=new Float32Array(Math.ceil(.40*sampleRate));
  burst(milestone,0,.20,.37,1250,true);burst(milestone,.16,.23,1.1,140);
  const max=new Float32Array(Math.ceil(.14*sampleRate));
  burst(max,0,.12,.84,255);burst(max,.012,.12,.48,105);
  const broken=new Float32Array(Math.ceil(.22*sampleRate));
  burst(broken,0,.20,1.12,175);burst(broken,.006,.055,.2,530);
  const count=new Float32Array(Math.ceil(.18*sampleRate));
  burst(count,0,.16,.92,175);
  const go=new Float32Array(Math.ceil(.30*sampleRate));
  burst(go,0,.28,1.28,135);burst(go,.006,.075,.23,510);
  const results=new Float32Array(Math.ceil(.48*sampleRate));
  for(let i=0;i<5;i++)burst(results,i*.039,.058,.28+i*.055,480);
  burst(results,.215,.25,1.2,145);burst(results,.215,.08,.21,620);
  return [milestone,max,broken,count,go,results];
}

/** One persistent voice pool on the game's shared audio context. */
export class ScreenAudio {
  private player?:AudioWorkletNode;
  private gain?:GainNode;
  private params:AudioParam[]=[];
  private serial=0;
  private loading?:Promise<void>;
  private disposed=false;

  unlock(){
    if(this.disposed)return;
    const ctx=ZZFX.audioContext;
    void ctx.resume().catch(()=>{});
    if(this.loading||!ctx.audioWorklet)return;
    this.loading=ctx.audioWorklet.addModule(new URL('audio/zzfx-player.js',document.baseURI).href).then(()=>{
      if(this.disposed)return;
      const player=new AudioWorkletNode(ctx,'zzfx-player',{numberOfInputs:0,numberOfOutputs:1,outputChannelCount:[2]});
      const gain=ctx.createGain();gain.gain.value=.58;
      player.connect(gain).connect(ctx.destination);player.port.postMessage(bakeSounds());
      this.player=player;this.gain=gain;
      this.params=Array.from({length:16},(_,i)=>player.parameters.get(`event${i}`)!);
    }).catch(()=>{/* UI stays usable when audio worklets are unavailable. */});
  }

  play(sound:UiSound){
    if(!this.player)return;
    const serial=++this.serial;
    this.params[serial%16].value=serial*16+sounds.indexOf(sound);
  }

  dispose(){
    this.disposed=true;
    this.player?.port.close();this.player?.disconnect();this.gain?.disconnect();
    this.player=this.gain=undefined;this.params.length=0;
  }
}
