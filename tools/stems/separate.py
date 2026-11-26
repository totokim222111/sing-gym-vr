import argparse
import json
import logging
from pathlib import Path
import tempfile

from processing import LOCAL_DIR, MODEL, STEMS, Separator, StemError, wav_bytes


def main():
    parser = argparse.ArgumentParser(description="오디오 파일을 드럼, 베이스, 기타 반주, 보컬로 분리합니다.")
    parser.add_argument("audio", type=Path, help="입력 오디오 파일")
    parser.add_argument("--out", type=Path, required=True, help="프로젝트의 .local 아래 출력 폴더")
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(message)s")

    out = args.out.resolve()
    if not out.is_relative_to(LOCAL_DIR.resolve()):
        parser.error("출력 폴더는 프로젝트의 .local 아래에 있어야 합니다.")
    audio = args.audio.resolve()
    filenames = [f"{stem}.wav" for stem in STEMS] + ["stems.wav", "meta.json"]
    if audio in (out / name for name in filenames):
        parser.error("입력 파일과 출력 파일의 경로가 겹칩니다.")

    try:
        with audio.open("rb") as source:
            result = Separator().separate(source)

        meta = {"model": MODEL, "device": result.device, "seconds": round(result.seconds, 3)}
        out.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(dir=out) as temp:
            staged = Path(temp)
            for index, stem in enumerate(STEMS):
                (staged / f"{stem}.wav").write_bytes(wav_bytes(result.samples[:, index:index + 1]))
            (staged / "stems.wav").write_bytes(wav_bytes(result.samples))
            (staged / "meta.json").write_text(json.dumps(meta, indent=2) + "\n", encoding="utf-8")
            for name in filenames:
                (staged / name).replace(out / name)
    except StemError as exc:
        logging.error("%s", exc)
        return 1
    except OSError as exc:
        logging.error("입력 또는 출력 파일을 열 수 없습니다. (%s)", exc)
        return 1
    except Exception:
        logging.exception("오디오 분리 중 오류가 발생했습니다.")
        return 1

    print(f"분리 완료 ({result.device}, {result.seconds:.3f}초) {out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
