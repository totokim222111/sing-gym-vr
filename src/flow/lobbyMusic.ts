import type {FlowState} from './machine';

export const OPENING_MUSIC = './audio/bgm/brain-dance.mp3';
export const LOBBY_MUSIC = './audio/bgm/floating-cities.mp3';
export const LOBBY_MUSIC_GAIN = 10 ** (-8 / 20);
export const LOBBY_LOOP_OVERLAP = 2;

type Track = 'opening'|'lobby';
type Player = {fade(level:number,seconds:number):void; offset():number; stop():void};
type RecordTrack = {
  start?:(offset:number)=>Player;
  pending?:AbortController;
  ready?:Promise<void>;
  failed?:boolean;
  player?:Player;
  offset:number;
  level:number;
  cancelStop?:()=>void;
};
type MusicBackend = {
  load(track:Track,signal:AbortSignal):Promise<(offset:number)=>Player>;
  after(seconds:number,callback:()=>void):()=>void;
  warn(track:Track,error:unknown):void;
};

/** Audio lifecycle and phase policy. The clock and players live in the backend. */
export class LobbyMusic {
  private phase:FlowState='landing';
  private gesture=false;
  private visible=true;
  private enabled=true;
  private volume=100;
  private preview=false;
  private skipped=false;
  private setupRole?:Track;
  private tracks:Record<Track,RecordTrack>={opening:{offset:0,level:0},lobby:{offset:0,level:0}};

  constructor(private backend:MusicBackend){}

  activate(warmOpening:boolean){
    this.gesture=true;
    if(warmOpening&&this.allowed())this.prepare('opening');
    this.sync();
  }
  warmLobby(){if(this.allowed())return this.prepare('lobby');}
  setPhase(phase:FlowState){
    if(phase===this.phase)return;
    if(phase==='setup'&&this.phase!=='setup')this.setupRole=this.desired();
    this.phase=phase;
    if(phase==='exit'||phase==='landing'){this.end();return;}
    this.sync();
  }
  setPreview(playing:boolean){
    if(playing===this.preview)return;
    this.preview=playing;
    this.sync();
  }
  configure(enabled:boolean,volume:number){
    if(this.enabled===enabled&&this.volume===volume)return;
    this.enabled=enabled;this.volume=volume;
    if(!enabled||volume===0)this.clear(false);
    this.sync();
  }
  setVisible(visible:boolean){
    if(this.visible===visible)return;
    this.visible=visible;
    if(!visible)this.clear(true);
    this.sync();
  }
  skipOpening(){
    this.skipped=true;
    this.sync();
  }
  end(){
    this.gesture=this.preview=this.skipped=false;
    this.setupRole=undefined;
    this.clear(false);
  }

  private allowed(){return this.gesture&&this.visible&&this.enabled&&this.volume>0;}
  private desired():Track|undefined {
    switch(this.phase){
      case 'opening':return this.skipped?undefined:'opening';
      case 'setup':return this.setupRole;
      case 'lobby':case 'results':case 'unlock':case 'choices':case 'summary':
        return this.preview?undefined:'lobby';
    }
  }
  private sync(){
    if(!this.allowed())return;
    const target=this.desired();
    if(target)this.prepare(target);
    const {opening,lobby}=this.tracks;
    if(target==='lobby' && lobby.start){
      const seconds=opening.player&&opening.level>0?1.5:1;
      this.fade('lobby',1,seconds);
      this.fade('opening',0,seconds);
      this.releaseOpening();
    }else if(target==='opening'){
      this.fade('opening',1,0);
    }else if(!target){
      this.fade('opening',0,.6);
      this.fade('lobby',0,.6);
      if(this.phase!=='entering')this.releaseOpening();
    }
  }
  private releaseOpening(){
    const track=this.tracks.opening;
    track.pending?.abort();track.pending=track.ready=undefined;track.start=undefined;
  }
  private prepare(role:Track){
    const track=this.tracks[role];
    if(track.start||track.failed)return;
    if(track.pending)return track.ready;
    const request=new AbortController();
    track.pending=request;
    return track.ready=this.backend.load(role,request.signal).then(start=>{
      if(request.signal.aborted)return;
      track.pending=undefined;track.start=start;
      this.sync();
    }).catch(error=>{
      if(request.signal.aborted)return;
      track.pending=undefined;track.failed=true;
      this.backend.warn(role,error);
      if(role==='lobby')this.fade('opening',0,.6);
    });
  }
  private fade(role:Track,level:number,seconds:number){
    const track=this.tracks[role];
    if(track.level===level)return;
    if(!track.player&&track.start&&level>0)track.player=track.start(track.offset);
    if(!track.player)return;
    track.cancelStop?.();track.cancelStop=undefined;
    track.level=level;
    track.player.fade(level,seconds);
    if(level===0)track.cancelStop=this.backend.after(seconds,()=>{
      track.cancelStop=undefined;
      this.stop(track,role==='lobby');
    });
  }
  private stop(track:RecordTrack,remember:boolean){
    if(track.player){
      if(remember)track.offset=track.player.offset();
      track.player.stop();track.player=undefined;
    }
    track.level=0;
  }
  private clear(remember:boolean){
    for(const track of Object.values(this.tracks)){
      track.cancelStop?.();track.cancelStop=undefined;
      track.pending?.abort();track.pending=track.ready=undefined;
      this.stop(track,remember);
      if(!remember){track.offset=0;track.start=undefined;track.failed=false;}
    }
  }
}

/** Blend the tail with the head, then wrap to the first sample after the head. */
export function blendLobbyLoop(channels:readonly Float32Array[],frames:number){
  for(const pcm of channels){
    const tail=pcm.length-frames;
    for(let i=0;i<frames;i++){
      const angle=Math.PI/2*i/(frames-1);
      pcm[tail+i]=pcm[tail+i]*Math.cos(angle)+pcm[i]*Math.sin(angle);
    }
  }
}

const after:MusicBackend['after']=(seconds,callback)=>{
  const timer=setTimeout(callback,seconds*1000);
  return ()=>clearTimeout(timer);
};

export function createLobbyMusic(ctx:AudioContext,output:AudioNode){
  return new LobbyMusic({
    after,
    warn:(track,error)=>console.warn(track==='opening'?'오프닝 음악을 읽지 못했습니다.':'로비 음악을 읽지 못했습니다.',error),
    async load(track,signal){
      // Let the current transition publish the lobby before starting network/decoder work.
      await new Promise<void>(resolve=>setTimeout(resolve,0));
      signal.throwIfAborted();
      const url=track==='opening'?OPENING_MUSIC:LOBBY_MUSIC;
      const response=await fetch(url,{signal,cache:'force-cache'});
      if(!response.ok)throw Error(String(response.status));
      const buffer=await ctx.decodeAudioData(await response.arrayBuffer());
      signal.throwIfAborted();
      const overlap=track==='lobby'?Math.min(Math.round(LOBBY_LOOP_OVERLAP*buffer.sampleRate),Math.floor(buffer.length/2)):0;
      if(overlap>1)blendLobbyLoop(Array.from({length:buffer.numberOfChannels},(_,i)=>buffer.getChannelData(i)),overlap);
      const loopStart=overlap/buffer.sampleRate;
      return offset=>{
        const source=ctx.createBufferSource(),gain=ctx.createGain();
        source.buffer=buffer;
        source.loop=track==='lobby';source.loopStart=loopStart;
        gain.gain.value=0;
        source.connect(gain).connect(output);
        const startAt=ctx.currentTime;
        gain.gain.setValueAtTime(0,startAt);
        source.onended=()=>{source.disconnect();gain.disconnect();};
        source.start(startAt,offset);
        return {
          fade(level,seconds){
            const now=ctx.currentTime,current=gain.gain.value;
            gain.gain.cancelAndHoldAtTime(now);
            gain.gain.setValueAtTime(seconds?current:level,now);
            if(seconds)gain.gain.linearRampToValueAtTime(level,now+seconds);
          },
          offset(){
            const at=offset+ctx.currentTime-startAt;
            return source.loop&&at>=buffer.duration
              ?loopStart+(at-buffer.duration)%(buffer.duration-loopStart)
              :Math.min(at,Math.max(0,buffer.duration-.001));
          },
          stop(){source.stop();},
        };
      };
    },
  });
}
