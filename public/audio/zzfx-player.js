// Persistent voice pool: sample playback only, no synthesis or allocations in process().
class ZzfxPlayer extends AudioWorkletProcessor {
  static get parameterDescriptors(){const out=[];for(let i=0;i<16;i++){out.push({name:'event'+i,defaultValue:0,automationRate:'k-rate'});out.push({name:'pitch'+i,defaultValue:1,automationRate:'k-rate'});}return out;}
  constructor(){super();this.banks=[];this.samples=new Int32Array(32).fill(-1);this.positions=new Float64Array(32);this.rates=new Float64Array(32);this.last=new Float64Array(16);this.eventNames=[];this.pitchNames=[];this.cursor=0;for(let i=0;i<16;i++){this.eventNames.push('event'+i);this.pitchNames.push('pitch'+i);}this.port.onmessage=e=>{this.banks=e.data;};}
  process(inputs,outputs,parameters){const out=outputs[0];if(!out.length)return true;
    for(let i=0;i<16;i++){const event=parameters[this.eventNames[i]][0];if(event!==this.last[i]){this.last[i]=event;const voice=this.cursor++%32;this.samples[voice]=Math.round(event)%16;this.positions[voice]=0;this.rates[voice]=parameters[this.pitchNames[i]][0]*44100/sampleRate;}}
    for(let j=0;j<32;j++){const id=this.samples[j],bank=this.banks[id];if(id<0||!bank)continue;let position=this.positions[j],rate=this.rates[j];for(let n=0;n<out[0].length;n++){const index=position|0;if(index>=bank.length){this.samples[j]=-1;break;}const frac=position-index,value=bank[index]*(1-frac)+(bank[index+1]||0)*frac;for(let ch=0;ch<out.length;ch++)out[ch][n]+=value;position+=rate;}this.positions[j]=position;}
    return true;
  }
}
registerProcessor('zzfx-player',ZzfxPlayer);
