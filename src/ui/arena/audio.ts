import { ZZFX } from 'zzfx';
export type UiSound='tick'|'rise'|'bell'|'break'|'firework'|'banner'|'count'|'rank'|'tally'|'fever';
const ids:UiSound[]=['tick','rise','bell','break','firework','banner','count','rank','tally','fever'];
/** Baked ZzFX banks and three permanent worklets. No per-hit AudioNodes. */
export class ArenaAudio {
  private ctx?:AudioContext;private nodes:AudioNode[]=[];private players:AudioWorkletNode[]=[];private params:AudioParam[][]=[];private serial=0;private loading?:Promise<void>;
  unlock(){if(this.loading)return;this.ctx=ZZFX.audioContext;const ctx=this.ctx;void ctx.resume().catch(()=>{});
    this.loading=(async()=>{
      const specs=[[.07,1320,.035,0,1,0],[.16,440,.24,5,1,0],[.20,1568,.55,-.01,0,0],[.12,3400,.22,-7,4,.65],[.12,90,.35,-.5,4,.7],[.09,640,.14,6,3,.15],[.20,95,.17,-.5,1,0],[.24,60,.28,-.6,1,.1],[.025,550,.06,0,3,0],[.16,660,.55,3,1,0]];
      const banks=specs.map(p=>ZZFX.buildSamples(p[0],0,p[1],.001,0,p[2],p[4],1,p[3],0,0,0,0,p[5]));
      await ctx.audioWorklet.addModule(new URL('audio/zzfx-player.js',document.baseURI).href);
      for(const pan of [-.65,0,.65]){const player=new AudioWorkletNode(ctx,'zzfx-player',{numberOfInputs:0,numberOfOutputs:1,outputChannelCount:[2]}),gain=ctx.createGain(),panner=ctx.createStereoPanner();gain.gain.value=.48;panner.pan.value=pan;player.connect(gain).connect(panner).connect(ctx.destination);player.port.postMessage(banks);this.nodes.push(gain,panner);this.players.push(player);this.params.push(Array.from({length:16},(_,i)=>player.parameters.get('event'+i)!));}
    })().catch(()=>{/* Visual gameplay remains available when worklets are unsupported. */});
  }
  play(sound:UiSound,side=0){if(!this.players.length)return;const s=++this.serial;this.params[side<0?0:side>0?2:1][s%16].value=s*16+ids.indexOf(sound);}
  dispose(){for(const p of this.players)p.disconnect();for(const n of this.nodes)n.disconnect();}
}
