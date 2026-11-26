import os
from pathlib import Path
from PIL import Image,ImageDraw,ImageFont

root=Path(__file__).resolve().parents[4]
shots=root/'tools/shots/env-coast'
font=ImageFont.truetype(str(Path(os.environ.get("WINDIR", "")) / "Fonts" / 'malgun.ttf'),22)
concept=Image.open(root/'docs/concepts/env-b.png').convert('RGB').resize((1664,936))
front=Image.open(shots/'front.png').convert('RGB')
compare=Image.new('RGB',(3328,978),'#24243f')
compare.paste(concept,(0,42));compare.paste(front,(1664,42))
draw=ImageDraw.Draw(compare);draw.text((20,6),'기준 그림 · env-b',(245,236,221),font=font);draw.text((1684,6),'노을 해안 · 실제 구경 페이지 · 0° / t=28',(245,236,221),font=font)
compare.save(shots/'concept-compare.png')
names=['front','left45','right45','left90','right90','rear','up30','down20','motion-a','motion-b']
sheet=Image.new('RGB',(1664,5*494),'#24243f');draw=ImageDraw.Draw(sheet)
for i,name in enumerate(names):
    x=(i%2)*832;y=(i//2)*494
    thumb=Image.open(shots/f'{name}.png').convert('RGB').resize((832,468),Image.Resampling.LANCZOS)
    sheet.paste(thumb,(x,y+26));draw.text((x+8,y),name,(245,236,221),font=font)
sheet.save(shots/'review-sheet.png')
