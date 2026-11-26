"""Download OFL originals from Google Fonts and make local, full-coverage WOFF2."""
from pathlib import Path
from io import BytesIO
from urllib.request import urlopen
from fontTools.ttLib import TTFont

root = Path(__file__).resolve().parents[1] / 'public/fonts'
root.mkdir(parents=True, exist_ok=True)
for family, filename in [('fredoka', 'Fredoka[wdth,wght].ttf'), ('jua', 'Jua-Regular.ttf')]:
    base = f'https://raw.githubusercontent.com/google/fonts/main/ofl/{family}/'
    font = TTFont(BytesIO(urlopen(base + filename.replace('[', '%5B').replace(']', '%5D')).read()))
    font.flavor = 'woff2'
    font.save(root / f'{family}.woff2')
    (root / f'{family}-OFL.txt').write_bytes(urlopen(base + 'OFL.txt').read())
    print(f'{family}: {(root / (family + ".woff2")).stat().st_size} bytes')
