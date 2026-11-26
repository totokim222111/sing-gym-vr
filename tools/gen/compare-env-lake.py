import os
from pathlib import Path
from PIL import Image,ImageDraw,ImageFont
root=Path(__file__).resolve().parents[2]
shots=root/'tools/shots/env-lake'
a=Image.open(root/'docs/concepts/env-a.png').convert('RGB').resize((1664,936))
b=Image.open(shots/'01-front.png').convert('RGB').resize((1664,936))
im=Image.new('RGB',(3328,984),'#182c47')
im.paste(a,(0,48));im.paste(b,(1664,48))
d=ImageDraw.Draw(im)
font=ImageFont.truetype(str(Path(os.environ.get("WINDIR", "")) / "Fonts" / 'malgun.ttf'),24)
d.text((24,9),'시안 A · 새벽 호수',font=font,fill='#fff5dc')
d.text((1688,9),'실제 플레이 · 눈높이 1.6m / 정면 / FOV 64°',font=font,fill='#fff5dc')
im.save(shots/'02-concept-comparison.png')
print(shots/'02-concept-comparison.png')
