"""Use plain sports materials and recolour badges in the baked UV layout of cast-3d-20261226.2.
Run after bake.py, before pack. The second argument is the LOGO=0 output from the wardrobe tools.
"""
from pathlib import Path
import json
import shutil
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

root, cloth = map(Path, sys.argv[1:])
tiles = {
    'claude': {'shoe': (1280, 1024, 640)},
    'gemhwang': {'shoe': (1280, 1024, 640)},
    'deepseek': {'shoe': (1280, 1024, 512)},
    'grok': {'shoe': (1024, 1024, 640), 'short': (0, 1024, 1024), 'sock': (1024, 1664, 384)},
}


def plain(folder):
    name = folder.name
    original = folder / 'source-atlas.png'
    if not original.exists():
        shutil.copyfile(folder / 'atlas.png', original)
    atlas = Image.open(original).convert('RGBA')
    if name.endswith('-gym') and name[:-4] in tiles:
        who = name[:-4]
        edge = 0 if who == 'grok' else 8
        for part, (x, y, size) in dict(tiles[who], top=(1024, 0, 1024)).items():
            texture = Image.open(cloth / f'tex_{who}_{part}_c.png').convert('RGBA')
            tile = np.asarray(texture.resize((size-2*edge,)*2, Image.Resampling.LANCZOS))
            atlas.paste(Image.fromarray(np.pad(tile, ((edge, edge), (edge, edge), (0, 0)), mode='edge')), (x, y))
    data = json.loads((folder / 'baked.json').read_text(encoding='utf-8'))
    buf = (folder / 'baked.bin').read_bytes()

    # Work in bind space so that all the separate UV islands belonging to a patch are included.
    def panel(part, select, color, tone=None):
        item = next(p for p in data['parts'] if p['name'] == part)
        def read(key, width):
            at, n, kind = item[key]
            dtype = {'Float32Array': 'f4', 'Uint16Array': 'u2', 'Uint32Array': 'u4'}[kind]
            return np.frombuffer(buf, dtype, n, at).reshape(-1, width)
        idx = read('index', 3)
        loc = read('pos', 3)[idx].mean(axis=1)
        uv = read('uv', 2)[idx[select(*loc.T)]] * atlas.width
        mask = Image.new('L', atlas.size)
        draw = ImageDraw.Draw(mask)
        for tri in uv:
            draw.polygon(list(map(tuple, tri)), fill=255)
        mask = mask.filter(ImageFilter.MaxFilter(5))
        if tone is not None:
            mask = Image.fromarray(np.where(tone(*np.array(atlas).astype('int16').transpose(2, 0, 1)[:3]), np.asarray(mask), 0).astype('uint8'))
        atlas.paste(color, (0, 0, *atlas.size), mask)

    if name == 'chatjip':
        draw = ImageDraw.Draw(atlas)
        draw.rectangle((267, 1219, 312, 1255), '#1a1921')
        draw.polygon([(291, 1285), (328,1318), (292,1377), (252,1318)], fill='#39353c')
        draw.line([(271,1318), (291,1336), (311,1318)], '#88d8f3', width=6)
        panel('Outfit/Chatjip outfit', lambda x,y,z:(y<.28)&(y>.108), '#43465a', lambda r,g,b:(r>100)&(abs(r-b)<41))
    if name.startswith('chatjip'):
        panel('hair/hair' if '-' in name else 'Outfit/Chatjip outfit',
              lambda x,y,z:(x>.066)&(y>1.537)&(y<1.617)&(z>.014), '#666983', lambda r,g,b:(r>89)&(abs(b-r)<13))
    if name.startswith('gemhwang'):
        panel('hair/hair PBR', lambda x,y,z:(x>.02)&(x<.096)&(y>1.53)&(z>.02), '#ffc994',
              lambda r,g,b:(b>r+8)|(g>r+10)|((r>130)&(b<100)&(g<115)))
        if name == 'gemhwang':
            panel('bow/bow PBR', lambda x,y,z:abs(x)<.033, '#156466', lambda r,g,b:(b>g+6)|(r>g+20))
            panel('skirt/skirt PBR', lambda x,y,z:(x>.06)&(z>0)&(y<.99), '#424968', lambda r,g,b:(r>95)&(g>85)&(b>85))
    if name == 'deepseek':
        panel('White/White', lambda x,y,z:(x>.005)&(y>.665)&(y<1.06)&(z>.108), '#eee6f2', lambda r,g,b:r<192)
    atlas.save(folder / 'atlas.png')


for path in root.glob('*/baked.json'):
    plain(path.parent)
