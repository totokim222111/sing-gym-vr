"""Render the fifteen Korean coach auditions, or one line for ComfyUI."""

import argparse
import csv
import math
import os
from pathlib import Path
import subprocess
import tempfile

import numpy as np
import pyloudnorm
import soundfile as sf
import torch
from chatterbox.mtl_tts import ChatterboxMultilingualTTS


PROJECT = Path(__file__).resolve().parents[3]
WORK = PROJECT / '.local' / 'voice-chatterbox'
SITUATIONS = ('greet_first', 'combo_10', 'warn_squat')
SQUAT_VARIANTS = {'gemhwang': 2, 'grok': 2}
# Selected alternatives for clearer articulation in the audition takes.
AUDITION_SETTINGS = {
    'gemhwang-combo_10-1': (63803, 0.57, 0.55, 0.99),
    'gemhwang-warn_squat-2': (6607, 0.47, 0.56, 0.84),
    'claude-greet_first-1': (43210, 0.32, 0.54, 1.0),
    'grok-warn_squat-2': (99321, 0.57, 0.55, 0.99),
}
COACH_PACE = {'chatjip': 1.04, 'gemhwang': 1.12, 'claude': 1.02, 'grok': 1.13, 'deepseek': 0.97}
EMOTIONS = {
    'neutral': (0.29, 0.54), 'calm': (0.34, 0.50),
    'serious': (0.32, 0.55), 'gentle': (0.38, 0.43),
    'teasing': (0.56, 0.49), 'happy': (0.54, 0.50),
    'excited': (0.69, 0.48), 'urgent': (0.57, 0.53),
}


def shape_voice(samples, rate, speed, coach):
    chain = [f'rubberband=tempo={speed:.5f}:formant=preserved:pitchq=quality', 'highpass=f=65']
    if coach == 'grok':
        chain.extend(['equalizer=f=230:t=o:w=1.6:g=2.5',
                      'acompressor=threshold=0.15:ratio=1.8:attack=6:release=85'])
    elif coach == 'chatjip':
        chain.append('highshelf=f=2800:g=-1.5')
    elif coach == 'gemhwang':
        chain.append('highshelf=f=3200:g=1.8')
    elif coach == 'deepseek':
        chain.append('highshelf=f=3900:g=-1.0')
    return filter_audio(samples, rate, chain, 48000)


def filter_audio(samples, rate, filters, output_rate):
    result = subprocess.run(
        ['ffmpeg', '-hide_banner', '-loglevel', 'error', '-f', 'f32le',
         '-ar', str(rate), '-ac', '1', '-i', 'pipe:0', '-af', ','.join(filters),
         '-ar', str(output_rate), '-f', 'f32le', 'pipe:1'],
        input=np.asarray(samples, dtype='<f4').tobytes(), capture_output=True, check=True,
    )
    return np.frombuffer(result.stdout, dtype='<f4').copy()


def trim(samples, rate):
    frame = rate // 100
    framed = np.pad(samples, (0, (-len(samples)) % frame)).reshape(-1, frame)
    levels = np.sqrt(np.mean(framed ** 2, axis=1))
    voiced = np.flatnonzero(levels >= max(0.001, levels.max() * 0.028))
    if not len(voiced):
        raise ValueError('No audible speech was generated')
    start = max(0, (voiced[0] - 3) * frame)
    end = min(len(samples), (voiced[-1] + 4) * frame)
    return samples[start:end].copy()


def normalize(samples):
    rate = 48000
    faded = samples.copy()
    ramp = np.linspace(0, 1, min(rate // 200, len(samples) // 2), dtype=np.float32)
    faded[:len(ramp)] *= ramp
    faded[-len(ramp):] *= ramp[::-1]
    measured = pyloudnorm.Meter(rate).integrated_loudness(
        np.pad(faded, (0, max(0, rate * 2 // 5 - len(faded))))
    )
    requested = 10 ** ((-16.0 - measured) / 20) if math.isfinite(measured) else 1.0
    amplified = faded * requested
    if np.abs(amplified).max() > 0.82:
        return filter_audio(amplified, rate,
                            ['alimiter=limit=0.82:attack=4:release=50:level=false:latency=true'], rate)
    return amplified


def load_model():
    torch.set_num_threads(int(os.environ.get('VR_GYM_VOICE_THREADS', '5')))
    torch.set_num_interop_threads(1)
    print('Loading Chatterbox Multilingual V3 on CPU', flush=True)
    return ChatterboxMultilingualTTS.from_local(WORK / 'model', 'cpu', 'v3')


def synthesize(model, text, seed, exaggeration, cfg, reference=None):
    torch.manual_seed(seed)
    with torch.inference_mode():
        waveform = model.generate(text, language_id='ko', exaggeration=exaggeration,
                                  cfg_weight=cfg, temperature=0.66,
                                  audio_prompt_path=str(reference) if reference else None)
    return trim(waveform.detach().cpu().numpy().ravel(), model.sr)


def coach_reference(coach):
    path = WORK / 'references-h3-female' / f'{coach}.wav'
    if not path.is_file():
        raise FileNotFoundError(f'Missing coach reference: {path}')
    return path


def render(model, coach, text, seed, exaggeration, cfg, pace, max_sec, reference):
    raw = synthesize(model, text, seed, exaggeration, cfg, reference)
    speed = COACH_PACE[coach] * pace
    if max_sec:
        speed = max(speed, len(raw) / model.sr / max(max_sec - 0.06, 0.1))
    shaped = shape_voice(raw, model.sr, speed, coach)
    return normalize(trim(shaped, 48000))


def audition_rows():
    csv_path = PROJECT / 'docs' / 'voice' / 'lines-ko.csv'
    with csv_path.open(encoding='utf-8-sig', newline='') as source:
        by_id = {row['file']: row for row in csv.DictReader(source)}
    for coach in COACH_PACE:
        for situation in SITUATIONS:
            variant = SQUAT_VARIANTS.get(coach, 1) if situation == 'warn_squat' else 1
            yield by_id[f'{coach}-{situation}-{variant}']


def audition_settings(row, index):
    energy, cfg = EMOTIONS[row['emotion']]
    energy += 0.045 * (int(row['intensity']) - 1)
    pace = {'slow': 0.93, 'normal': 1.0, 'fast': 1.06}[row['pace']]
    return AUDITION_SETTINGS.get(row['file'], (24801 + index * 59, energy, cfg, pace))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest='command', required=True)
    samples = commands.add_parser('samples')
    samples.add_argument('--output', type=Path, default=WORK / 'samples')
    samples.add_argument('--only', help='Render only the named line ID')
    samples.add_argument('--seed-offset', type=int, default=0)
    line = commands.add_parser('line')
    line.add_argument('--coach', choices=COACH_PACE, required=True)
    line.add_argument('--text', required=True)
    line.add_argument('--seed', type=int, required=True)
    line.add_argument('--energy', type=float, required=True)
    line.add_argument('--cfg', type=float, required=True)
    line.add_argument('--pace', type=float, required=True)
    line.add_argument('--max-sec', type=float, required=True)
    line.add_argument('--reference', type=Path)
    line.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()

    rows = list(audition_rows()) if args.command == 'samples' else []
    if args.command == 'samples' and args.only and not any(row['file'] == args.only for row in rows):
        parser.error(f'Unknown audition line {args.only}')
    model = load_model()
    if args.command == 'line':
        audio = render(model, args.coach, args.text, args.seed, args.energy, args.cfg,
                       args.pace, args.max_sec, args.reference or coach_reference(args.coach))
        sf.write(args.output, audio, 48000, subtype='PCM_16')
        return

    args.output.mkdir(parents=True, exist_ok=True)
    previous_coach = None
    for index, row in enumerate(rows):
        line_id = row['file']
        if args.only and line_id != args.only:
            continue
        output = args.output / f'{line_id}.wav'
        if output.exists() and not args.only:
            continue
        coach = row['coach']
        seed, energy, cfg, pace = audition_settings(row, index)
        # Chatterbox keeps its reference conditioning between lines.
        reference = coach_reference(coach) if coach != previous_coach else None
        print(f'Synthesizing {line_id}', flush=True)
        audio = render(model, coach, row['text'], seed + args.seed_offset,
                       energy, cfg, pace, float(row['maxSec']), reference)
        previous_coach = coach
        with tempfile.NamedTemporaryFile(dir=args.output, suffix='.wav', delete=False) as file:
            temporary = Path(file.name)
        sf.write(temporary, audio, 48000, subtype='PCM_16')
        temporary.replace(output)
        print(f'Wrote {line_id} ({len(audio) / 48000:.2f}s)', flush=True)


if __name__ == '__main__':
    main()
