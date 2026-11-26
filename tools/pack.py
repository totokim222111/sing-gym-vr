"""dist/ 를 Cloudflare Pages 직접 업로드용 zip으로 묶는다.

사용: npm run pack  (빌드 후 이 스크립트를 실행한다)
결과: release/my_vr_gym-YYYYMMDD-HHMM.zip  (zip 맨 위에 index.html이 오도록 dist 안쪽 내용만 담는다)
"""
import sys
import os
import json
import zipfile
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / os.environ.get("SONGS_OUT_DIR", "dist")
OUT_DIR = ROOT / "release"
MAX_FILE = 25 * 1024 * 1024  # Cloudflare Pages 파일 하나 한도
MAX_COUNT = 20000

if not (DIST / "index.html").is_file():
    sys.exit("dist/index.html 이 없습니다. 먼저 npm run build 를 실행하세요.")

# 게임이 쓰지 않는 시험용 산출물(벡터 시험실)은 배포 zip에서 뺀다
EXCLUDE = ("assets/coach-vector/", "environments-vector/", "vector-lab.html")
song_ids = {song["id"] for song in json.loads((DIST / "songs/index.json").read_text(encoding="utf-8"))}

def include(path):
    relative = path.relative_to(DIST)
    if relative.parts[0] == "songs":
        return relative.as_posix() == "songs/index.json" or (len(relative.parts) >= 3 and relative.parts[1] in song_ids)
    return not relative.as_posix().startswith(EXCLUDE)

files = sorted(
    p for p in DIST.rglob("*")
    if p.is_file() and include(p)
)
too_big = [p for p in files if p.stat().st_size > MAX_FILE]
if too_big:
    sys.exit("25MiB를 넘는 파일이 있어 Cloudflare Pages에 올릴 수 없습니다:\n" + "\n".join(map(str, too_big)))
if len(files) > MAX_COUNT:
    sys.exit(f"파일이 {len(files)}개로 Cloudflare Pages 한도({MAX_COUNT})를 넘습니다.")

OUT_DIR.mkdir(exist_ok=True)
out = OUT_DIR / f"my_vr_gym-{datetime.now():%Y%m%d-%H%M}.zip"
total = 0
with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
    for p in files:
        name = p.relative_to(DIST).as_posix()  # zip 안 경로는 항상 / 구분
        # mp3·png는 이미 압축돼 있으니 그대로 담는다
        method = zipfile.ZIP_STORED if p.suffix.lower() in {".mp3", ".png", ".jpg", ".ogg", ".webp"} else zipfile.ZIP_DEFLATED
        z.write(p, name, compress_type=method)
        total += p.stat().st_size

print(f"{out.relative_to(ROOT)}  |  파일 {len(files)}개, 원본 {total / 1048576:.1f}MB, zip {out.stat().st_size / 1048576:.1f}MB")
