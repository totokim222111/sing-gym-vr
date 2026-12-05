import {expect,it,vi} from 'vitest';
import {blendLobbyLoop,createLobbyMusic,LOBBY_MUSIC,OPENING_MUSIC,LobbyMusic,LOBBY_LOOP_OVERLAP,LOBBY_MUSIC_GAIN} from './lobbyMusic';
import {voiceDuckGain} from '../coach/voice/settings';

function fixture(){
  let now=0;
  const requests:string[]=[];
  const stops=new Map<()=>void,number>();
  const fades:{role:string;level:number;seconds:number}[]=[];
  const players:{role:string;offset:number;playing:boolean;gain:()=>number}[]=[];
  const music=new LobbyMusic({
    after(seconds,callback){
      stops.set(callback,now+seconds);
      return ()=>{stops.delete(callback);};
    },
    async load(role,signal){
      requests.push(role);
      return offset=>{
        signal.throwIfAborted();
        const started=now;
        let from=0,to=0,since=now,duration=0;
        const player={
          role,offset,playing:true,
          gain:()=>duration===0?to:from+(to-from)*Math.min(1,(now-since)/duration),
        };
        players.push(player);
        return {
          fade(level,seconds){
            fades.push({role,level,seconds});
            from=player.gain();to=level;since=now;duration=seconds;
          },
          offset:()=>offset+now-started,
          stop:()=>{player.playing=false;},
        };
      };
    },
    warn(_role,error){throw error;},
  });
  const advance=(seconds:number)=>{
    const end=now+seconds;
    for(const [callback,at] of [...stops].sort((a,b)=>a[1]-b[1])){
      if(at>end)break;
      if(!stops.delete(callback))continue;
      now=at;callback();
    }
    now=end;
  };
  const audible=()=>players.filter(player=>player.playing&&player.gain()>0).map(player=>player.role);
  const load=async()=>{await Promise.resolve();await Promise.resolve();};
  return {music,requests,players,fades,advance,audible,load};
}

it('controls title, lobby, previews, loading, gameplay, pause and the results menus',async()=>{
  const {music,requests,players,fades,advance,audible,load}=fixture();
  music.setPhase('entering');
  music.setPhase('opening');
  expect(requests).toEqual([]);
  expect(audible()).toEqual([]);
  music.activate(true);
  await load();
  expect(requests).toEqual(['opening']);
  expect(audible()).toEqual(['opening']);
  expect(players[0].offset).toBe(0);
  music.setPhase('setup');
  expect(audible()).toEqual(['opening']);
  music.setPhase('lobby');
  await load();
  expect(requests).toEqual(['opening','lobby']);
  expect(fades.slice(-2)).toEqual([{role:'lobby',level:1,seconds:1.5},{role:'opening',level:0,seconds:1.5}]);
  advance(.75);
  expect(players.map(player=>player.gain())).toEqual([.5,.5]);
  advance(.75);
  expect(audible()).toEqual(['lobby']);

  music.setPreview(true);
  expect(fades.at(-1)).toEqual({role:'lobby',level:0,seconds:.6});
  advance(.6);
  expect(audible()).toEqual([]);
  music.setPreview(false);
  expect(fades.at(-1)).toEqual({role:'lobby',level:1,seconds:1});
  expect(players.at(-1)?.offset).toBeCloseTo(2.1);
  advance(1);
  expect(audible()).toEqual(['lobby']);
  music.setPhase('songIntro');
  expect(fades.at(-1)?.seconds).toBe(.6);
  advance(.6);
  for(const phase of ['setup','countdown','playing','paused','finish'] as const){
    music.setPhase(phase);
    expect(audible()).toEqual([]);
  }
  music.setPhase('results');
  advance(1);
  for(const phase of ['results','unlock','choices','summary','lobby'] as const){
    music.setPhase(phase);
    expect(audible()).toEqual(['lobby']);
  }
  expect(requests).toEqual(['opening','lobby']);
});

it('skips the title and restores music after hide/show, but stops and releases it at session end',async()=>{
  const {music,players,fades,advance,audible,requests,load}=fixture();
  music.activate(false);
  music.setPhase('lobby');await load();
  expect(fades.at(-1)?.seconds).toBe(1);
  advance(3);
  music.setVisible(false);
  expect(audible()).toEqual([]);
  expect(players.every(player=>!player.playing)).toBe(true);
  advance(30);
  music.setVisible(true);advance(1);
  expect(audible()).toEqual(['lobby']);
  expect(players.at(-1)?.offset).toBe(3);
  music.setPhase('exit');
  music.setVisible(false);music.setVisible(true);advance(1);
  expect(audible()).toEqual([]);
  expect(requests).toEqual(['lobby']);
});

it('uses the one-second lobby fade when an active title sequence is skipped',async()=>{
  const {music,fades,advance,audible,load}=fixture();
  music.activate(true);
  music.setPhase('opening');await load();
  music.skipOpening();
  music.setPhase('lobby');await load();
  expect(fades.slice(-2)).toEqual([{role:'opening',level:0,seconds:.6},{role:'lobby',level:1,seconds:1}]);
  advance(1);
  expect(audible()).toEqual(['lobby']);
});

it.each([[true,0],[false,100]] as const)('makes no request with settings %s and %s',async(enabled,volume)=>{
  const {music,requests,audible,advance,load}=fixture();
  music.configure(enabled,volume);
  music.activate(true);
  music.setPhase('opening');await load();
  music.setPhase('lobby');await load();
  advance(5);
  expect(requests).toEqual([]);
  expect(audible()).toEqual([]);
});

it('cancels a pending decode on hide, mute, disable or exit',async()=>{
  for(const change of [
    (music:LobbyMusic)=>music.setVisible(false),
    (music:LobbyMusic)=>music.configure(true,0),
    (music:LobbyMusic)=>music.configure(false,100),
    (music:LobbyMusic)=>music.setPhase('exit'),
  ]){
    const play=()=>{throw Error('Unexpected playback');};
    let signal:AbortSignal|undefined;
    const music=new LobbyMusic({
      async load(_role,request){signal=request;return play;},
      after(){return ()=>{};},
      warn(_role,error){throw error;},
    });
    music.activate(false);music.setPhase('lobby');
    change(music);
    expect(signal?.aborted).toBe(true);
    await Promise.resolve();
  }
});

it('uses a two-second equal-power loop overlap with a continuous return to its end',()=>{
  expect(LOBBY_LOOP_OVERLAP).toBe(2);
  const head=Float32Array.of(1,1,1,1,0,0,0,0),tail=Float32Array.of(0,0,0,0,0,1,1,1);
  blendLobbyLoop([head,tail],3);
  expect(head.slice(0,4)).toEqual(Float32Array.of(1,1,1,1));
  expect(head[5]).toBe(0);
  expect(tail[5]).toBe(1);
  expect(head[6]**2+tail[6]**2).toBeCloseTo(1);
  expect(head[7]).toBe(head[3]);
  expect(tail[7]).toBeCloseTo(tail[3]);
});

it('keeps menu music eight dB down at every shared song volume and coach duck depth',()=>{
  for(const depth of ['light','normal','deep'] as const){
    for(const volume of [.25,1]){
      const song=volume*voiceDuckGain(depth);
      expect(20*Math.log10(song*LOBBY_MUSIC_GAIN/song)).toBeCloseTo(-8);
    }
  }
});

it('오프닝과 로비에서 각각 지정된 파일을 요청한다',async()=>{
  vi.useFakeTimers();
  const fetchMusic=vi.spyOn(globalThis,'fetch').mockImplementation(()=>new Promise(()=>{}));
  try{
    const music=createLobbyMusic({} as AudioContext,{} as AudioNode);
    music.activate(true);
    music.setPhase('opening');
    music.setPhase('lobby');
    await vi.runAllTimersAsync();
    expect([OPENING_MUSIC,LOBBY_MUSIC]).toEqual(['./audio/bgm/brain-dance.mp3','./audio/bgm/floating-cities.mp3']);
    expect(fetchMusic.mock.calls.map(([url])=>url)).toEqual([OPENING_MUSIC,LOBBY_MUSIC]);
    music.end();
  }finally{fetchMusic.mockRestore();vi.useRealTimers();}
});
