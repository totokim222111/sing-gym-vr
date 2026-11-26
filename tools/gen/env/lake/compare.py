from pathlib import Path
from PIL import Image, ImageOps, ImageDraw

ROOT=Path(__file__).resolve().parents[4]
SHOTS=ROOT/'tools/shots/env-lake'
concept=Image.open(ROOT/'docs/concepts/env-a.png').convert('RGB')
front=Image.open(SHOTS/'front.png').convert('RGB')
out=Image.new('RGB',(3328,976),'#192a40')
out.paste(ImageOps.fit(concept,(1664,936)),(0,40));out.paste(ImageOps.fit(front,(1664,936)),(1664,40))
draw=ImageDraw.Draw(out);draw.text((22,12),'CONCEPT  /  DAWN ALPINE LAKE',fill='#ffddb0');draw.text((1686,12),'ENV-lake v2  /  VIEWER  /  FOV 64  /  t=12',fill='#ffddb0')
out.save(SHOTS/'concept-compare.png')
names=['front','left45','right45','left90','right90','rear','up30','down20','motion-a','motion-b']
sheet=Image.new('RGB',(1664,5*490),'#192a40');draw=ImageDraw.Draw(sheet)
for i,name in enumerate(names):
    im=Image.open(SHOTS/f'{name}.png').convert('RGB');im=ImageOps.fit(im,(832,468))
    x=i%2*832;y=i//2*490;sheet.paste(im,(x,y+22));draw.text((x+12,y+5),name,fill='white')
sheet.save(SHOTS/'v2-contact-sheet.jpg',quality=94)
print(SHOTS/'concept-compare.png')
