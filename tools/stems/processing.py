from dataclasses import dataclass
import io
import logging
import os
from pathlib import Path
import subprocess
import time
from typing import BinaryIO
import wave

import numpy as np
import torch
from demucs.apply import apply_model
from demucs.pretrained import get_model
from torchaudio.functional import resample


MODEL = "htdemucs"
STEMS = ("drums", "bass", "other", "vocals")
MODEL_RATE = 44100
OUTPUT_RATE = 22050
MAX_BYTES = 80_000_000
MAX_SECONDS = 15 * 60
LOCAL_DIR = Path(__file__).resolve().parents[2] / ".local"
CACHE_DIR = LOCAL_DIR / "stems-venv" / "cache"
LOG = logging.getLogger(__name__)


class StemError(Exception):
    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status = status


def decode(audio: BinaryIO) -> torch.Tensor:
    if os.fstat(audio.fileno()).st_size > MAX_BYTES:
        raise StemError(413, "오디오 파일은 80 MB 이하여야 합니다.")

    # A seekable descriptor also works for M4A files with metadata at the end.
    # FFmpeg can only access the descriptor we pass and the fixed output pipe.
    try:
        decoded = subprocess.run(
            ["ffmpeg", "-hide_banner", "-loglevel", "error", "-nostdin",
             "-protocol_whitelist", "fd", "-format_whitelist", "mp3,wav,ogg,flac,mov",
             "-i", "fd:", "-map", "0:a:0", "-vn", "-sn", "-dn", "-t", str(MAX_SECONDS + 1),
             "-ar", str(MODEL_RATE), "-ac", "2", "-f", "f32le", "pipe:1"],
            stdin=audio, capture_output=True, timeout=120,
            creationflags=subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0,
        )
    except FileNotFoundError as exc:
        raise StemError(503, "FFmpeg를 찾을 수 없습니다. PATH 설정을 확인해 주세요.") from exc
    except subprocess.TimeoutExpired as exc:
        raise StemError(422, "오디오를 읽는 데 시간이 너무 오래 걸렸습니다.") from exc

    if not decoded.stdout and b"Protocol not found" in decoded.stderr and b"fd:" in decoded.stderr:
        raise StemError(503, "파일 디스크립터를 지원하는 FFmpeg 7 이상이 필요합니다.")
    if decoded.returncode != 0 or not decoded.stdout:
        raise StemError(422, "오디오를 읽을 수 없습니다. MP3, WAV, OGG, FLAC, M4A 파일을 확인해 주세요.")
    frame_count = len(decoded.stdout) // 8  # two float32 samples per frame
    if frame_count > MAX_SECONDS * MODEL_RATE:
        raise StemError(413, "오디오 길이는 15분 이하여야 합니다.")

    samples = np.frombuffer(decoded.stdout, dtype="<f4").reshape(-1, 2)
    mix = torch.from_numpy(samples.T.copy())
    if not torch.isfinite(mix).all():
        raise StemError(422, "오디오에 잘못된 샘플이 포함되어 있습니다.")
    return mix


def wav_bytes(samples: np.ndarray) -> bytes:
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as wav:
        wav.setnchannels(samples.shape[1])
        wav.setsampwidth(2)
        wav.setframerate(OUTPUT_RATE)
        wav.writeframes(samples.tobytes())
    return buffer.getvalue()


@dataclass
class Separation:
    samples: np.ndarray
    device: str
    seconds: float


class Separator:
    def __init__(self):
        self.device = "cuda" if torch.cuda.is_available() else "cpu"
        self._model = None
        torch.set_num_threads(min(torch.get_num_threads(), 8))

    def _load_model(self):
        if self._model is None:
            torch.hub.set_dir(str(CACHE_DIR / "torch"))
            try:
                self._model = get_model(MODEL).eval()
            except Exception as exc:
                raise StemError(503, "분리 모델을 불러오지 못했습니다. 첫 실행 시 인터넷 연결과 캐시를 확인해 주세요.") from exc
        return self._model

    def _apply_cuda(self, model, mix):
        torch.cuda.init()
        torch.cuda.reset_peak_memory_stats()
        try:
            for segment, overlap in ((6, 0.25), (3, 0.15)):
                try:
                    return apply_model(model, mix, device="cuda", shifts=0, segment=segment, overlap=overlap)
                except RuntimeError as exc:
                    LOG.warning("CUDA %.0f초 구간 분리 실패 (%s)", segment, exc)
                # Leave the exception scope before clearing allocations held by its traceback.
                torch.cuda.empty_cache()
            return None
        finally:
            model.cpu()
            LOG.info("CUDA 최대 메모리 %.0f MiB 사용 / %.0f MiB 예약",
                     torch.cuda.max_memory_allocated() / 2**20,
                     torch.cuda.max_memory_reserved() / 2**20)
            torch.cuda.empty_cache()

    @torch.inference_mode()
    def separate(self, audio: BinaryIO) -> Separation:
        start = time.perf_counter()
        mix = decode(audio)
        model = self._load_model()

        ref = mix.mean(0)
        mean = ref.mean()
        scale = ref.std(correction=0)
        if scale < 1e-8:
            scale = mix.std(correction=0).clamp_min(1e-8)
        mix.sub_(mean).div_(scale)
        mix = mix.unsqueeze(0)

        device = self.device
        estimates = None
        if device == "cuda":
            try:
                estimates = self._apply_cuda(model, mix)
            except RuntimeError as exc:
                LOG.warning("CUDA를 사용할 수 없어 CPU로 전환합니다 (%s)", exc)
                # Reload on CPU if CUDA initialization or cleanup left the model unusable.
                self._model = None
                model = self._load_model()
        if estimates is None:
            if device == "cuda":
                LOG.info("CPU에서 분리를 다시 시작합니다.")
            device = "cpu"
            estimates = apply_model(model, mix, device=device, shifts=0)

        mono = estimates[0].mean(dim=1)
        del estimates
        mono.mul_(scale).add_(mean)
        ordered = mono[[model.sources.index(name) for name in STEMS]]
        downsampled = resample(ordered, MODEL_RATE, OUTPUT_RATE)
        pcm = downsampled.T.contiguous().mul_(32768).round_().clamp_(-32768, 32767)
        samples = pcm.to(torch.int16).numpy().astype("<i2", copy=False)
        return Separation(samples, device, time.perf_counter() - start)
