"""Deterministic mixed-body format 2 preparation. Originals are read-only; librosa + ffmpeg."""
from pathlib import Path
import bisect
import hashlib
import json
import re
import subprocess
import sys
import numpy as np
import librosa
from scipy.optimize import minimize

ROOT = Path(__file__).resolve().parents[2]
REFERENCE = ROOT / '.local' / 'songs-python'
SR, HOP = 22050, 256

def write(path, data):
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')

def peak_hpm(times):
    return max((bisect.bisect_left(times, t + 10 - 1e-7) - i for i, t in enumerate(times)), default=0) * 6

def direction_at_height(row, direction):
    if row == 'high': return {'D':'F', 'DL':'L', 'DR':'R'}.get(direction, direction)
    if row == 'low': return {'U':'F', 'UL':'L', 'UR':'R'}.get(direction, direction)
    return direction

def dress(selected, difficulty, rng):
    # Boxing phrases, not independent direction draws. Mirrored hands remain legal.
    templates = [ [('L','F'),('R','F')], [('L','F'),('R','F'),('L','R')],
        [('L','F'),('R','F'),('L','U')], [('L','F'),('L','F'),('R','F')],
        [('L','R'),('R','L')], [('L','U'),('R','U')] ]
    if difficulty == 'normal':
        templates += [[('L','D'),('R','D')], [('L','UR'),('R','UL')], [('L','DR'),('R','DL')]]
    ratios = dict(F=.55,H=.25,U=.20) if difficulty == 'easy' else dict(F=.35,H=.25,U=.15,D=.10,X=.15)
    counts = {key: 0 for key in ratios}
    def category(d): return 'H' if d in ('L','R') else 'X' if len(d)==2 else d
    def cost(combo, n):
        trial = counts.copy()
        for _, d in combo: trial[category(d)] += 1
        return sum((trial[key]-(n+len(combo))*value)**2/value for key,value in ratios.items())
    notes=[]; phrase=[]; previous={}; opposite={'U':'D','D':'U','L':'R','R':'L'}
    for i,(t,b,_) in enumerate(selected):
        if not phrase:
            shuffled=list(templates); rng.shuffle(shuffled)
            phrase=list(min(shuffled,key=lambda combo:cost(combo,i)))
        hand,d=phrase.pop(0)
        if notes and notes[-1]['hand']==hand and t-notes[-1]['t']<.45:
            hand='R' if hand=='L' else 'L'
            if d in ('L','R','UL','UR','DL','DR'): d=d.replace('L','!').replace('R','L').replace('!','R')
        old=previous.get(hand)
        if old and t-old[0]<.6-1e-7 and opposite.get(old[1])==d: d='F'
        row='mid' if d=='U' or len(d)==2 else 'high' if d=='D' else 'high' if rng.random()<.55 else 'mid'
        col=int(rng.choice([-1,0] if hand=='L' else [0,1],p=[.75,.25] if hand=='L' else [.25,.75]))
        # Use the bottom row sparingly, in the inner reach lane. Preserve phrase timing and balance.
        if row=='mid' and i%7==4: row,col='low',0
        notes.append(dict(t=round(t,6),b=b,k='punch',hand=hand,row=row,col=col,dir=direction_at_height(row,d)))
        previous[hand]=(t,d);counts[category(d)]+=1
    return notes

def body_end(n):
    return n['t'] + (n.get('len',0) if n['k']=='squat' else (n['count']-1)*n['interval'] if n['k']=='guard' else .25 if n['k']=='weave' else 0)

def body_notes(duration, step, offset, onset, sections, difficulty, low=None):
    mpm=4 if difficulty=='easy' else 6
    count=round(duration*mpm/60)
    kinds=['squat','step'] if difficulty=='easy' else ['squat','step','weave','guard']
    notes=[];step_side=0;weave_dir=0
    for i,anchor in enumerate(np.linspace(22,duration-7,count)):
        kind=kinds[i%len(kinds)]
        choices=[]
        for beat in range(max(1,round((anchor-offset)/step)-3),round((anchor-offset)/step)+4):
            t=offset+beat*step
            if t<20 or t>duration-5 or (notes and t<body_end(notes[-1])+2):continue
            section=next((x for x in reversed(sections) if x['t']<=t),{'energy':.5})
            strength=float(np.interp(t,np.arange(len(onset))*HOP/SR,onset))
            bass=float(np.mean(low[max(0,int(t*SR/HOP)):max(1,int((t+2*step)*SR/HOP))])) if low is not None else strength
            preference=(1-section['energy']+bass*.35) if kind=='squat' else strength if kind=='guard' else (1 if beat%4==0 else .1)
            choices.append((abs(t-anchor)-preference*.45,t,beat))
        _,t,b=min(choices)
        n=dict(t=round(t,6),b=b,k=kind)
        if kind=='squat':n['len']=round((2 if i%2==0 else 4)*step,6) if i%3!=2 else 0
        elif kind=='step':n['side']='L' if step_side%2==0 else 'R';step_side+=1
        elif kind=='weave':n['dir']='LR' if weave_dir%2==0 else 'RL';weave_dir+=1
        else:n['count']=4 if i%2 else 6;n['interval']=round(step/2,6)
        notes.append(n)
    return notes

def generate(song_id, title, duration, bpm, offset, onset, sections, difficulty, low=None):
    target, cap, gap = (70, 100, .4) if difficulty == 'easy' else (110, 160, .26)
    step = 60 / bpm
    bodies=body_notes(duration,step,offset,onset,sections,difficulty,low)
    guards=sorted(n['t']+i*n['interval'] for n in bodies if n['k']=='guard' for i in range(n['count']))
    subdivisions=2 if difficulty=='easy' else 4
    candidates = []
    for half in range(int((duration-offset)/step*subdivisions)):
        b = half / subdivisions
        t = offset + b * step
        if b < 16 or t > duration - 8*step:
            continue
        if any(n['t']-.8-1e-7<=t<=body_end(n)+.6+1e-7 for n in bodies):continue
        strength = np.interp(t, np.arange(len(onset))*HOP/SR, onset)
        weight = 1.35 if b%1==0 else .8 if b%1==.5 else .3
        candidates.append((t, b, float((.2+strength)*weight)))
    # Quotas per four-beat bar avoid strong choruses starving quieter sections.
    selected = []
    wanted = round(target * duration/60)-len(guards)
    intro_factor = sum(.5 if b < 48 else 1 for _, b, _ in candidates)
    scale = wanted / max(1, intro_factor)
    carry = 0.0
    for bar in range(4, int(duration/step/4)+1):
        group = [c for c in candidates if int(c[1]//4) == bar]
        carry += len(group)*scale*(.5 if bar < 12 else 1)
        quota = int(carry)
        carry -= quota
        # Count-constrained weighted interval DP avoids a strong quarter-note
        # greedily blocking two legal sixteenth-grid placements around body gaps.
        group=[x for x in group if not selected or x[0]-selected[-1][0]>=gap-1e-7]
        m=len(group);quota=min(quota,m)
        dp=[[(-1e30,()) for _ in range(quota+1)] for _ in range(m+1)]
        for i in range(m+1):dp[i][0]=(0,())
        for i in range(1,m+1):
            prev=bisect.bisect_right([x[0] for x in group[:i-1]],group[i-1][0]-gap+1e-7)
            for k in range(1,quota+1):
                skip=dp[i-1][k];old,path=dp[prev][k-1]
                take=(old+group[i-1][2],path+(i-1,))
                dp[i][k]=max(skip,take,key=lambda x:x[0])
        k=max((k for k in range(quota+1) if dp[m][k][0]>-1e20),default=0)
        for index in dp[m][k][1]:
            t,b,s=group[index]
            if peak_hpm(sorted([x[0] for x in selected]+[t]+guards))>cap:continue
            selected.append((t,b,s));quota-=1
        carry += quota
    # Fill remaining quota in onset order, preserving the half-density opening.
    opening_limit = round(sum(1 for _,b,_ in candidates if b<48)*scale*.5)
    for t,b,s in sorted(candidates,key=lambda c:(-c[2],c[0])):
        if len(selected)>=wanted: break
        if b<48 and sum(x[1]<48 for x in selected)>=opening_limit: continue
        i=bisect.bisect_left(selected,(t,))
        if (i and t-selected[i-1][0]<gap-1e-7) or (i<len(selected) and selected[i][0]-t<gap-1e-7): continue
        if peak_hpm(sorted([x[0] for x in selected]+[t]+guards))>cap: continue
        selected.insert(i,(t,b,s))
    rng=np.random.default_rng(int(hashlib.sha256((song_id+difficulty).encode()).hexdigest()[:8],16))
    notes=dress(selected,difficulty,rng)
    times=sorted([n['t'] for n in notes]+guards)
    actual=dict(notes=len(notes)+len(bodies),hits=len(times),bodyNotes=len(bodies),MPM=round(len(bodies)*60/duration,3),bodyKinds={k:sum(n['k']==k for n in bodies) for k in ('squat','weave','step','guard')},avgHPM=round(len(times)*60/duration,2),peakHPM=peak_hpm(times),targetHPM=target,minGap=round(min(np.diff(times)),6))
    actual['directions']={d:sum(n['dir']==d for n in notes) for d in ('F','L','R','U','D','UL','UR','DL','DR')}
    chart=dict(format=2,songId=song_id,title=title,audio='audio.mp3',duration=duration,bpm=bpm,offset=offset,difficulty=dict(id=difficulty,avgHPM=actual['avgHPM'],peakHPM=actual['peakHPM'],focus='upper'),sections=sections,notes=sorted(notes+bodies,key=lambda n:n['t']),cues=[])
    return chart,actual

def main():
    # Isolate reference generation from the live library and user-added songs.
    REFERENCE.mkdir(parents=True, exist_ok=True)
    if '--charts-only' in sys.argv:
        # Reuse verified analysis/encode; never touch the read-only music originals.
        report=json.loads((ROOT/'tools/songs/report.json').read_text(encoding='utf-8'))
        ids={item['id'] for item in report['songs']}
        for entry in json.loads((ROOT/'public/songs/index.json').read_text(encoding='utf-8')):
            if entry['id'] not in ids: continue
            dest=REFERENCE/entry['id'];dest.mkdir(exist_ok=True)
            a=json.loads((ROOT/'public/songs'/entry['id']/'analysis.json').read_text(encoding='utf-8'))
            onset=sum(np.array(a['onsetBands'][name]) for name in ('low','mid','high'))/3
            stats={}
            for diff in ('easy','normal'):
                chart,stats[diff]=generate(entry['id'],entry['title'],entry['duration'],a['bpm'],a['offset'],onset,a['sections'],diff,np.array(a['onsetBands']['low']))
                write(dest/f'chart.{diff}.json',chart)
            for item in report['songs']:
                if item['id']==entry['id']: item['charts']=stats
            print(json.dumps(dict(id=entry['id'],charts=stats)),flush=True)
        report['format']=2;write(REFERENCE/'report.json',report)
        return
    index=[]; report=[]
    for source in sorted((ROOT/'music').glob('*.mp3')):
        title=source.stem; song_id=re.sub(r'[^a-z0-9]+','-',title.lower()).strip('-')
        dest=REFERENCE/song_id; dest.mkdir(parents=True,exist_ok=True)
        subprocess.run(['ffmpeg','-hide_banner','-loglevel','error','-y','-i',str(source),'-ar','44100','-ac','2','-b:a','160k',str(dest/'audio.mp3')],check=True)
        # Analyze the playable encode, so decoder padding and chart share a clock.
        y,sr=librosa.load(dest/'audio.mp3',sr=SR)
        duration=round(len(y)/sr,6)
        spec=abs(librosa.stft(y,n_fft=2048,hop_length=HOP))
        flux=np.maximum(0,np.diff(np.log1p(spec),axis=1,prepend=np.zeros((spec.shape[0],1))))
        freqs=librosa.fft_frequencies(sr=sr,n_fft=2048)
        bands=[flux[(freqs>=lo)&(freqs<hi)].mean(axis=0) for lo,hi in [(20,250),(250,2500),(2500,11026)]]
        bands=[v/max(1e-8,float(np.percentile(v,95))) for v in bands]
        onset=librosa.onset.onset_strength(y=y,sr=sr,hop_length=HOP)
        tempo,frames=librosa.beat.beat_track(onset_envelope=onset,sr=sr,hop_length=HOP,start_bpm=120,trim=False)
        raw=float(np.asarray(tempo).ravel()[0]); choices=[raw*2**k for k in range(-2,3) if 70<=raw*2**k<=190]
        base=min(choices,key=lambda v:0 if 100<=v<=150 else min(abs(v-100),abs(v-150)))
        tracked=librosa.frames_to_time(frames,sr=sr,hop_length=HOP)
        step=60/base
        # Search tempo AND phase globally: a local fit can lock to a drifting
        # neighbor grid after ~250 beats. Score actual onsets, not just the tracker.
        env=onset/max(1e-8,float(np.percentile(onset,95)))
        times=np.arange(len(env))*HOP/sr
        def alignment(v):
            tempo,phase=v
            period=60/tempo
            grid=np.arange(phase,duration,period)
            return -float(np.mean(np.interp(grid,times,env)))
        best=(float('inf'),None)
        for tempo in np.arange(base*.97,base*1.03,.025):
            period=60/tempo
            for phase in np.linspace(0,period,40,endpoint=False):
                score=alignment((tempo,phase))
                if score<best[0]: best=(score,(tempo,phase))
        fit=minimize(alignment,best[1],method='Nelder-Mead',options={'xatol':1e-8})
        bpm=round(float(fit.x[0]),5);step=60/bpm;offset=round(float(fit.x[1])%step,6)
        errors=abs((tracked-offset+step/2)%step-step/2)
        beats=np.arange(offset,duration,step)
        rms=librosa.feature.rms(y=y,hop_length=HOP)[0]; rms/=max(1e-8,float(np.percentile(rms,95)))
        sections=[]
        for b in range(0,len(beats),16):
            t=float(beats[b]); end=min(duration,t+16*step)
            energy=float(np.mean(rms[int(t*sr/HOP):max(int(t*sr/HOP)+1,int(end*sr/HOP))]))
            kind='intro' if b==0 else 'outro' if end>=duration else 'high' if energy>.8 else 'mid' if energy>.45 else 'low'
            sections.append(dict(t=round(t,6),type=kind,energy=round(energy,4)))
        # Match analysis.json precision, so cached and full generation agree.
        normalized=sum(np.round(v,4) for v in bands)/3
        stats={}
        for diff in ['easy','normal']:
            chart,stats[diff]=generate(song_id,title,duration,bpm,offset,normalized,sections,diff,np.round(bands[0],4))
            write(dest/f'chart.{diff}.json',chart)
        analysis=dict(rawTrackerBPM=raw,bpm=bpm,offset=offset,beats=np.round(beats,6).tolist(),trackedBeats=np.round(tracked,6).tolist(),gridErrorMedianMs=round(float(np.median(errors))*1000,2),gridErrorP95Ms=round(float(np.percentile(errors,95))*1000,2),suspicious=bool(np.percentile(errors,95)>.065),hopSeconds=HOP/SR,onsetBands={name:np.round(v,4).tolist() for name,v in zip(['low','mid','high'],bands)},sections=sections)
        write(dest/'analysis.json',analysis)
        entry=dict(id=song_id,title=title,artist='',duration=duration,bpm=bpm,charts={d:f'{song_id}/chart.{d}.json' for d in stats})
        index.append(entry)
        source_duration=float(subprocess.check_output(['ffprobe','-v','error','-show_entries','format=duration','-of','default=noprint_wrappers=1:nokey=1',str(source)],text=True).strip())
        item=dict(id=song_id,sourceSha256=hashlib.sha256(source.read_bytes()).hexdigest(),containerDuration=source_duration,duration=duration,bpm=bpm,offset=offset,gridErrorMedianMs=analysis['gridErrorMedianMs'],gridErrorP95Ms=analysis['gridErrorP95Ms'],suspicious=analysis['suspicious'],charts=stats)
        item['warnings']=[]
        if analysis['suspicious']: item['warnings'].append('Fixed grid disagrees with beat tracker (P95 > 65ms); inspect by ear in headset. Tracker offbeat changes and real drift are not disambiguated.')
        if stats['normal']['avgHPM']<109: item['warnings'].append('Normal density falls short of 110 HPM: eighth-note spacing is below 260ms; reserved and half-density bars further limit the quarter-note grid.')
        report.append(item); print(json.dumps(item,ensure_ascii=False),flush=True)
    write(REFERENCE/'index.json',index)
    write(REFERENCE/'report.json',dict(songs=report,gridWarning='P95 > 65ms flags tracker disagreement; downbeat is a fixed-grid phase estimate, not a verified musical bar annotation.',durationNote='MP3 container duration is 131.16s; decoded duration is 131.114694s after codec padding removal by the decoder. No silence trimming, tempo stretching or volume normalization is applied.',analysisReference='https://librosa.org/doc/0.11.0/beat.html'))

if __name__=='__main__': main()
