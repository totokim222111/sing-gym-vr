"""Prepare original, generated sRGB plates and coverage mattes for the forest."""
from pathlib import Path
from PIL import Image, ImageEnhance, ImageChops, ImageDraw

src = Path(__file__).resolve().parent
out = src.parents[3] / 'public/environments/autumn'
out.mkdir(parents=True, exist_ok=True)
forest = Image.open(src / 'forest.png').convert('RGB')
forest = ImageEnhance.Color(forest).enhance(.85)
forest.resize((2048, 680), Image.Resampling.LANCZOS).save(out / 'panorama.webp', quality=91)
Image.open(src / 'soil.png').convert('RGB').resize((1024,1024), Image.Resampling.LANCZOS).save(out / 'soil.webp', quality=86)
atlas = Image.open(src / 'trees.png').convert('RGBA')
# Trace the gap between crowns, retaining individual twigs at either side.
seam = [(875,0),(875,335),(910,460),(863,505),(900,550),(921,695),(925,1024)]
for i, name in enumerate(('maple','ginkgo')):
    mask = Image.new('L', atlas.size)
    edge = atlas.width if i else 0
    ImageDraw.Draw(mask).polygon([(edge,0),*seam,(edge,atlas.height)], fill=255)
    tree = atlas.copy()
    tree.putalpha(ImageChops.multiply(atlas.getchannel('A'),mask))
    tree = tree.crop(tree.getchannel('A').point(lambda v: 255 if v>80 else 0).getbbox())
    tree.thumbnail((864,960),Image.Resampling.LANCZOS)
    tree.save(out / (name+'.webp'),quality=91,method=6)
