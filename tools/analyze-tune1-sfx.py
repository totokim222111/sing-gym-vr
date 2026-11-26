"""Inspect the WebAudio render exported by check-tune1.mjs --sfx."""
from pathlib import Path
import json
import subprocess

import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfilt, stft

out = Path(__file__).resolve().parent / 'shots' / 'tune1' / 'sfx'
report = {}
fig, axes = plt.subplots(3, 2, figsize=(12, 8), layout='constrained')

def speaker_filter(wave, rate):
    # Second-order Butterworth HP at 180 Hz; gentle first-order LP at 8 kHz.
    stages = np.vstack((butter(2, 180, 'highpass', fs=rate, output='sos'),
                        butter(1, 8000, 'lowpass', fs=rate, output='sos')))
    return sosfilt(stages, wave, axis=0)

def dbfs(wave):
    return 20*np.log10(max(wave, 1e-12))

def rms(wave):
    return np.sqrt(np.mean(wave**2))

def game_music_rms(rate, frame_count):
    songs = out.parents[3] / 'public' / 'songs'
    sample_times = np.arange(frame_count) / rate
    # AudioBank music gain and PERFECT ducking ramp. Compare both stems before the shared limiter.
    gain = .57 * np.interp(sample_times, [0, .007, .05, .115], [1, .72, .72, 1])
    windows = []
    for path in sorted(songs.glob('*/chart.normal.json')):
        chart = json.loads(path.read_text(encoding='utf-8'))
        pcm = subprocess.check_output(['ffmpeg', '-v', 'error', '-i', str(path.parent/chart['audio']),
                                       '-f', 'f32le', '-ar', str(rate), '-ac', '2', '-'])
        music = np.frombuffer(pcm, '<f4').reshape(-1, 2)
        for note in chart['notes']:
            if note['k'] == 'punch':
                start = round(note['t']*rate)
                windows.append(rms(speaker_filter(music[start:start+frame_count]*gain[:, None], rate)))
    return np.array(windows)

music_rms = game_music_rms(44100, 4410)
for path in sorted(out.glob('*.wav')):
    if path.stem.endswith('-quest'):
        continue
    rate, pcm = wavfile.read(path)
    wave = pcm.astype(float) / 32767
    filtered = speaker_filter(wave, rate)
    filtered_peak = np.max(abs(filtered))
    assert filtered_peak <= 1, (path.name, filtered_peak)
    wavfile.write(path.with_stem(path.stem+'-quest'), rate, np.rint(filtered*32767).astype(np.int16))
    frequency = np.fft.rfftfreq(len(wave), 1/rate)
    power = abs(np.fft.rfft(wave))**2
    freqs, times, spectrum = stft(wave, rate, nperseg=512, noverlap=448, nfft=2048)
    attack = abs(spectrum[freqs >= 800])**2
    total_treble = np.sum(attack)
    report[path.stem] = {
        'durationMs': round(1000*len(wave)/rate, 2),
        'peakDbfs': round(dbfs(max(abs(wave))), 2),
        'rmsDbfs': round(dbfs(rms(wave)), 2),
        'questPeakDbfs': round(dbfs(filtered_peak), 2),
        'questRmsDbfs': round(dbfs(rms(filtered)), 2),
        'questRmsChangeDb': round(dbfs(rms(filtered)/rms(wave)), 2),
        'peakFrequencyHz': round(frequency[np.argmax(power)], 1),
        'energyBelow200HzPct': round(100*sum(power[frequency < 200])/sum(power), 2),
        'energy200To800HzPct': round(100*sum(power[(frequency >= 200)&(frequency < 800)])/sum(power), 2),
        'energyAbove800HzPct': round(100*sum(power[frequency >= 800])/sum(power), 2),
        'above800HzInFirst40msPct': round(100*np.sum(attack[:, times <= .04])/max(1e-20, total_treble), 2),
    }
    if not path.stem.endswith('-perfect'):
        continue
    # speed = profile.maxSpeed gives power = 0.5 and AudioBank's 0.91 effect gain.
    hit_rms = rms(filtered[:4410])*.91
    hit_vs_music = 20*np.log10(hit_rms/np.maximum(music_rms, 1e-12))
    report[path.stem]['questHitVsMusic100ms'] = {
        'chartWindows': len(music_rms),
        'p10Db': round(np.percentile(hit_vs_music, 10), 2),
        'medianDb': round(np.median(hit_vs_music), 2),
    }
    index = 'ABC'.index(path.stem[0]); waveform, spectral = axes[index]
    waveform.plot(np.arange(len(wave))/rate*1000, wave, lw=.65, alpha=.55, color=['#067b67','#be4b3a','#654ca4'][index], label='Original')
    waveform.plot(np.arange(len(wave))/rate*1000, filtered, lw=.65, color='#334155', label='Speaker model')
    waveform.set(title=f'{path.stem.upper()} waveform', xlim=(0, 550), ylim=(-1, 1), xlabel='ms', ylabel='FS')
    waveform.grid(alpha=.2)
    waveform.legend(loc='upper right')
    db = 20*np.log10(np.maximum(1e-7, abs(spectrum[1:])))
    spectral.pcolormesh(times*1000, freqs[1:], db, shading='auto', cmap='inferno', vmin=-78, vmax=-8)
    spectral.set(title='Spectrogram (−78 to −8 dB)', xlabel='ms', ylabel='Hz', yscale='log', ylim=(35, 12000), xlim=(0,550))
    spectral.set_yticks([50, 100, 200, 500, 1000, 2000, 5000, 10000], labels=['50','100','200','500','1k','2k','5k','10k'])
    spectral.axhline(200, color='white', ls=':', lw=.65)
    spectral.axhline(800, color='white', ls=':', lw=.65)

fig.savefig(out / 'waveform-spectrum.png', dpi=150)
(out / 'spectrum.json').write_text(json.dumps(report, indent=2) + '\n', encoding='utf-8')
print(json.dumps({k:v for k,v in report.items() if k.endswith('-perfect')},indent=2))

assert len(report) == 16, 'Run node tools/check-tune1.mjs --sfx first.'
for variant in 'ABC':
    perfect = report[f'{variant}-perfect']
    assert abs(perfect['peakDbfs'] + 1) < .02, perfect
    assert 45 <= perfect['energyBelow200HzPct'] <= 60, perfect
    assert 30 <= perfect['energy200To800HzPct'] <= 45, perfect
    assert 7 <= perfect['energyAbove800HzPct'] <= 14, perfect
    assert perfect['above800HzInFirst40msPct'] > 80, perfect
    assert perfect['questRmsChangeDb'] >= -6, perfect
    assert perfect['questHitVsMusic100ms']['p10Db'] > 0, perfect
    for grade, peak in [('great',-6),('good',-8),('weak',-12)]:
        assert abs(report[f'{variant}-{grade}']['peakDbfs'] - peak) < .02
