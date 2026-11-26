from pathlib import Path
from PIL import Image
src=Path(__file__).resolve().parent
out=src.parents[3]/'public/environments/horizon'
for name,size in [('accretion',(1536,512)),('plating',(768,768))]:
    Image.open(src/(name+'.png')).convert('RGB').resize(size,Image.Resampling.LANCZOS).save(out/(name+'.webp'),quality=93)
