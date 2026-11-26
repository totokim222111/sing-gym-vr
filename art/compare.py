"""Compose the Blender 3/4 renders and measure their registered ortho masks."""

import os
import json
from pathlib import Path
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont


REFS=Path(__file__).resolve().parent/"ref"
WORK,SHOTS=map(Path,sys.argv[1:])


def panel(sheet,path,x,width,height):
    with Image.open(path) as image:
        image=image.convert("RGB")
        image.thumbnail((width,height),Image.Resampling.LANCZOS)
        sheet.paste(image,(x+(width-image.width)//2,32+(height-image.height)//2))


def review(name,reference):
    width,height=960,750
    sheet=Image.new("RGB",(width*2+30,height+97),"#e7ebee")
    panel(sheet,REFS/f"{reference}.png",10,width,height)
    panel(sheet,WORK/f"render-{name}.png",20+width,width,height)
    draw=ImageDraw.Draw(sheet)
    font_path=(Path(os.environ.get("WINDIR", "")) / "Fonts" / "segoeuib.ttf")
    font=ImageFont.truetype(str(font_path),29) if font_path.exists() else ImageFont.load_default(size=27)
    draw.text((30,height+45),"Selected reference",font=font,fill="#213647")
    draw.text((50+width,height+45),"Blender 2b / three-quarter view",font=font,fill="#213647")
    sheet.save(SHOTS/f"match-{name}.png")


def score_masks():
    specs=json.loads((WORK/"view-specs.json").read_text(encoding="utf-8"))
    fit=json.loads((WORK/"iou.json").read_text(encoding="utf-8"))
    results={}
    for name,spec in specs.items():
        ref=np.asarray(Image.open(WORK/f"target-{name}.png"))>127
        rendered=np.asarray(Image.open(WORK/f"blender-mask-{name}.png").getchannel("A"))>127
        if spec["mirror"]:
            rendered=rendered[:,::-1]
        matches=(rendered & ref).sum()
        union=(rendered | ref).sum()
        results[name]={"blender":round(float(matches/union),5),"fit":fit[name]}
    (SHOTS/"iou.json").write_text(json.dumps(results,indent=2)+"\n",encoding="utf-8")
    print(json.dumps(results,indent=2))
    failures=[name for name,value in results.items() if value["blender"]<.90]
    if failures:
        raise ValueError(f"Silhouette IoU below 0.90: {', '.join(failures)}")


score_masks()
for name,reference in (("glove","pov-wrist-3"),("pad","pad-1"),("lake","lake-3")):
    review(name,reference)
