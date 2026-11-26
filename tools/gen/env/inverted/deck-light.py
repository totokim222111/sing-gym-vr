"""Project the pylon feet, stay cables and handrail onto the sunlit bridge slab."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

dest = Path(__file__).resolve().parents[4] / 'public/environments/inverted/deck-light.webp'
width, height = 192, 2048
shadow = Image.new('L', (width, height))
draw = ImageDraw.Draw(shadow)
def ground(x, y, z):
    return ((x + .78/.29*y + 5.35)*width/10.7, (z + .55/.29*y + 131)*height/171)
for z, scale in zip((26, 8, -15, -46, -84, -121), (1.03, .83, 1.05, 1.34, 1.55, 2.06)):
    for side in (-1, 1):
        x = side*4.92
        top = ground(x+side*.34*scale, 6.78*scale, z)
        draw.line([ground(x, 0, z), top], fill=151, width=11)
        for dz in (-1,1):
            for cable in range(3):
                draw.line([ground(x+side*.34*scale,(6.72-cable*.70)*scale,z+dz*.24*scale),
                           ground(x,.25*scale,z+dz*(7.3-cable*1.83)*scale)], fill=122, width=2)
for side in (-1,1):
    x=side*5.13
    draw.line([ground(x,1.15,-131),ground(x,1.15,40)],fill=86,width=3)
    for i in range(72):
        z=38-i*2.4
        draw.line([ground(x,0,z),ground(x,1.15,z)],fill=95,width=2)
shadow.filter(ImageFilter.GaussianBlur(1.2)).save(dest, lossless=True)
