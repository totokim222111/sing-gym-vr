"""ComfyUI bridge for the project's isolated Chatterbox worker."""

from pathlib import Path
import subprocess
import tempfile
import wave

import torch


NODE_DIR = Path(__file__).resolve().parent
PROJECT = NODE_DIR.parents[2]
WORKER = PROJECT / '.local' / 'voice-chatterbox' / 'venv' / 'Scripts' / 'python.exe'


class VRGymChatterbox:
    @classmethod
    def INPUT_TYPES(cls):
        return {
            'required': {
                'coach': (['chatjip', 'gemhwang', 'claude', 'grok', 'deepseek'],),
                'text': ('STRING', {'multiline': True, 'default': '처음이네. 오늘부터 네 코치야. 잘 부탁해.'}),
                'seed': ('INT', {'default': 24801, 'min': 0, 'max': 0xFFFFFFFF}),
                'energy': ('FLOAT', {'default': 0.29, 'min': 0.25, 'max': 1.25, 'step': 0.01}),
                'cfg': ('FLOAT', {'default': 0.54, 'min': 0.05, 'max': 1.0, 'step': 0.01}),
                'pace': ('FLOAT', {'default': 1.0, 'min': 0.7, 'max': 1.5, 'step': 0.01}),
                'max_sec': ('FLOAT', {'default': 4.0, 'min': 0.0, 'max': 30.0, 'step': 0.1}),
            },
            'optional': {'reference_audio': ('AUDIO',)},
        }

    RETURN_TYPES = ('AUDIO',)
    FUNCTION = 'speak'
    CATEGORY = 'audio/tts'

    def speak(self, coach, text, seed, energy, cfg, pace, max_sec, reference_audio=None):
        if not WORKER.is_file():
            raise FileNotFoundError(f'Install the project Chatterbox worker at {WORKER}')
        with tempfile.TemporaryDirectory(prefix='vr-gym-chatterbox-') as temporary:
            output = Path(temporary) / 'voice.wav'
            cmd = [str(WORKER), str(NODE_DIR / 'worker.py'), 'line', '--coach', coach,
                   '--text', text, '--seed', str(seed), '--energy', str(energy), '--cfg', str(cfg),
                   '--pace', str(pace), '--max-sec', str(max_sec), '--output', str(output)]
            if reference_audio is not None:
                reference = Path(temporary) / 'reference.wav'
                waveform = reference_audio['waveform'][0].detach().mean(dim=0).cpu()
                pcm = (waveform.clamp(-1, 1) * 32767).round().to(torch.int16).numpy()
                with wave.open(str(reference), 'wb') as audio:
                    audio.setparams((1, 2, reference_audio['sample_rate'], 0, 'NONE', ''))
                    audio.writeframes(pcm.tobytes())
                cmd.extend(['--reference', str(reference)])
            result = subprocess.run(cmd, capture_output=True, encoding='utf-8', errors='replace')
            if result.returncode:
                raise RuntimeError(result.stderr.strip() or result.stdout.strip())
            with wave.open(str(output), 'rb') as audio:
                rate = audio.getframerate()
                pcm = bytearray(audio.readframes(audio.getnframes()))
            waveform = torch.frombuffer(pcm, dtype=torch.int16).float().reshape(1, 1, -1) / 32768
        return ({'waveform': waveform, 'sample_rate': rate},)


NODE_CLASS_MAPPINGS = {'VRGymChatterbox': VRGymChatterbox}
NODE_DISPLAY_NAME_MAPPINGS = {'VRGymChatterbox': 'VR Gym Chatterbox TTS'}
