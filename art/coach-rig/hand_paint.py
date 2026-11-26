"""Opaque hand cels, with antialiasing confined to the silhouette."""
import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

from drawing import Paint, curve


def solid_sprite(image, *, crop=True):
    rgba = np.array(image.convert("RGBA"))
    alpha = rgba[:,:,3]
    shape = np.uint8(alpha >= 112)
    count, labels, stats, _ = cv2.connectedComponentsWithStats(shape)
    if count < 2:
        raise ValueError("Missing hand silhouette")
    shape = np.uint8(labels == 1 + np.argmax(stats[1:,cv2.CC_STAT_AREA]))
    # Keep the source coverage in a narrow halo and remove matte elsewhere.
    kernel = np.ones((5,5), np.uint8)
    shape = cv2.morphologyEx(shape, cv2.MORPH_CLOSE, kernel)
    core = cv2.erode(shape, kernel) > 0
    halo = cv2.dilate(shape, kernel) > 0
    coverage = np.rint(255*np.clip((alpha.astype(float)-24)/199,0,1))
    rgba[:,:,3] = np.where(core,255,np.where(halo,coverage,0)).astype(np.uint8)
    im = Image.fromarray(rgba)
    return im.crop(im.getbbox()) if crop else im


def clasp(source):
    im = solid_sprite(source)
    rgb = im.convert("RGB").filter(ImageFilter.UnsharpMask(radius=2.4, percent=105, threshold=4))
    alpha = np.asarray(im.getchannel("A"))
    inside = cv2.distanceTransform(np.uint8(alpha > 160), cv2.DIST_L2, 5)
    rim = np.clip((9-inside)/9,0,1)
    tint = np.asarray(rgb).astype(np.float32) - [6,12,10] - rim[:,:,None]*[31,47,42]
    rgb = Image.fromarray(np.uint8(np.clip(tint,0,255)))
    rgb.putalpha(im.getchannel("A"))
    # Refine the two inner finger overlaps and the palm contact on the full-res cel.
    w,h = im.size
    p = Paint((0,0,w,h))
    def at(x,y):
        return (x*w,y*h)
    paths = [
        curve(at(.492,.105),(*at(.49,.20),*at(.481,.26),*at(.478,.34)),
              (*at(.473,.40),*at(.461,.49),*at(.453,.52))),
        curve(at(.511,.104),(*at(.515,.20),*at(.525,.27),*at(.529,.35)),
              (*at(.535,.42),*at(.544,.49),*at(.554,.517))),
        curve(at(.504,.38),(*at(.503,.48),*at(.505,.56),*at(.502,.632))),
    ]
    for path in paths:
        p.line(path, (131,63,65,155), 4.2)
        p.line([(x+4,y+2) for x,y in path], (252,217,202,174), 2.7)
    rgb.alpha_composite(p.finish())
    return rgb


def shaded_hand(outline, details, nails, *, cuff=None):
    rect = (0,0,260,490)
    p = Paint(rect)
    p.shape(outline, "#ffdbcd")
    coverage = p.im.getchannel("A")
    yy,xx = np.mgrid[:p.im.height,:p.im.width] / p.scale
    rim = cv2.distanceTransform(np.uint8(np.asarray(coverage)>0),cv2.DIST_L2,5)/p.scale
    warm = np.clip(.88 - .58*np.exp(-((xx-105)/84)**2) +
                   .17*np.sin(xx/47-yy/110) -.32*np.clip(rim/33,0,1),0,1)
    rgba = np.zeros((p.im.height,p.im.width,4),np.uint8)
    rgba[:,:,:3] = [255,220,206] - warm[:,:,None]*[40,67,61]
    rgba[:,:,3] = np.asarray(coverage)
    p.im = Image.fromarray(rgba)
    p.draw = ImageDraw.Draw(p.im)
    p.line(outline, "#8d5956", 3.1)
    for path in details:
        p.line([(x+2.8,y+.6) for x,y in path], (255,228,212,218), 5)
        p.line(path, "#aa6860", 2.8)
    for nail in nails:
        p.shape(nail,"#edb3a9")
        p.line(nail,"#b67b73",1.8)
    if cuff:
        p.shape(cuff,"#364051")
        p.line(cuff[:20], "#667984", 4)
    p.im.putalpha(coverage)
    return p.finish()


def peace():
    outline = curve((121,489),(108,439,103,371,89,313),
        (73,293,61,273,56,250),(46,222,52,208,66,205),
        (53,177,45,143,36,111),(30,91,24,69,29,57),(36,38,53,43,60,60),
        (73,85,85,117,93,142),(101,164,111,182,119,199),
        (124,172,129,144,133,119),(136,96,143,54,150,28),(155,10,171,8,178,24),
        (184,44,176,80,173,110),(169,143,164,175,161,207),
        (177,194,186,203,192,218),(206,212,214,222,218,239),
        (235,246,237,265,229,288),(221,318,199,333,194,356),
        (193,390,197,439,211,489),(121,489))
    details = [
        curve((66,205),(79,199,92,213,103,234),(108,243,125,241,132,248)),
        curve((161,207),(155,224,145,242,152,255),(163,271,177,258,184,247),(187,237,190,227,192,218)),
        curve((218,239),(210,258,204,268,195,271),(186,274,181,271,177,265)),
        curve((229,283),(213,288,198,292,186,286)),
        curve((87,273),(109,267,137,275,149,296),(154,303,156,313,157,324)),
        curve((112,319),(119,334,119,356,122,371)),
    ]
    nails = [curve((36,58),(41,51,50,55,55,70),(61,82,57,93,51,94),(44,92,36,72,36,58)),
             curve((153,28),(156,18,166,18,172,29),(174,42,169,57,163,59),(154,58,151,40,153,28))]
    return shaded_hand(outline,details,nails)


def beckon(bent=False):
    if bent:
        fingertip = [
            (175,185,185,159,184,141),(181,127,165,127,158,143),
            (152,156,148,164,139,165),(133,151,131,131,117,131),
            (101,132,102,149,104,164),(104,180,102,195,96,213),
        ]
    else:
        fingertip = [
            (183,171,196,122,204,92),(209,72,200,55,188,63),
            (178,70,174,94,169,113),(161,140,145,166,132,178),
            (118,192,106,203,96,213),
        ]
    outline = curve((101,489),(105,418,111,377,104,339),
        (92,317,67,312,56,289),(48,269,52,250,67,245),
        (65,224,75,213,92,218),(101,200,120,202,130,215),
        (146,197,166,194,171,188),*fingertip,
        (100,230,123,235,130,254),(144,248,159,240,176,243),
        (197,239,215,237,224,247),(230,260,225,272,211,281),
        (190,297,182,326,182,350),(181,398,183,445,184,489),(101,489))
    details = [
        curve((66,246),(83,236,94,248,101,263),(110,270,125,273,132,264),(136,259,135,253,130,249)),
        curve((92,219),(103,214,116,227,125,241)),
        curve((59,277),(72,266,87,269,95,288),(104,299,128,299,132,288)),
        curve((204,266),(182,270,156,284,146,304),(140,314,139,324,140,335)),
        curve((151,319),(158,329,166,332,174,330)),
    ]
    nail = curve((203,250),(212,246,221,249,221,254),(220,260,212,266,204,268),
                 (197,265,196,256,203,250))
    cuff = curve((105,411),(128,423,156,425,183,419),(184,489),(101,489),(105,411))
    return shaded_hand(outline,details,[nail],cuff=cuff)
