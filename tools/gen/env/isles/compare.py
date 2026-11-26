from PIL import Image, ImageDraw
from pathlib import Path
ROOT=Path(__file__).resolve().parents[4]
SHOTS=ROOT/'tools/shots/env-isles'
concept=Image.open(ROOT/'docs/concepts/env-c.png').convert('RGB').resize((1664,936))
front=Image.open(SHOTS/'front.png').convert('RGB')
canvas=Image.new('RGB',(3328,936));canvas.paste(concept,(0,0));canvas.paste(front,(1664,0));canvas.save(SHOTS/'concept-compare.png')
names=['front','left45','right45','left90','right90','rear','up30','down20']
sheet=Image.new('RGB',(1664,4*492),'#142b46');draw=ImageDraw.Draw(sheet)
for i,name in enumerate(names):
    x=(i%2)*832;y=(i//2)*492
    shot=Image.open(SHOTS/f'{name}.png').convert('RGB').resize((832,468))
    sheet.paste(shot,(x,y+24));draw.text((x+10,y+5),name,fill='white')
sheet.save(SHOTS/'contact-sheet.png')
print('Saved concept-compare.png and contact-sheet.png')
