from pathlib import Path
from PIL import Image
root=Path(__file__).resolve().parents[4]
im=Image.open(Path(__file__).with_name('material-original.png')).convert('RGB')
w,h=im.size
for i,name in enumerate(['dreamwood','threemoons','aurora','abyss']):
    x,y=(i%2)*w//2,(i//2)*h//2
    tile=im.crop((x+3,y+3,x+w//2-3,y+h//2-3)).resize((640,640),Image.Resampling.LANCZOS)
    tile.save(root/'public/environments'/name/'material.webp',quality=94,method=6)
