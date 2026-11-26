"""Retouch the original paintings underneath the replaceable features."""
import cv2
import numpy as np
from PIL import Image

from drawing import Paint, curve


def trace(mask, points, width):
    cv2.polylines(mask, [np.rint(points).astype(np.int32)], False, 255, width, cv2.LINE_AA)


def glasses_paths(xoff=0, yoff=0, slant=0):
    left = curve((323,531), (328,570,353,634,416,636), (471,638,516,598,514,560),
                 (513,535,495,508,457,500), (399,486,329,495,323,531))
    right = curve((592,559), (588,592,629,637,688,635), (743,634,777,582,786,532),
                  (788,503,737,494,702,495), (651,495,606,511,592,559))
    bridge = curve((514,569), (536,550,566,550,592,568))
    return [[(x+xoff, y+yoff+(x-550)*slant) for x,y in path] for path in [left, right, bridge]]


def draw_glasses(rect, slipped):
    p = Paint(rect)
    paths = glasses_paths(5, 23, .040) if slipped else glasses_paths()
    for i, path in enumerate(paths):
        p.line(path, (89, 64, 66, 239), 6 if i < 2 else 8)
        p.line([(x,y-1.25) for x,y in path], (219, 183, 153, 248), 2.6 if i < 2 else 3.5)
    for x,y in (paths[0][36], paths[1][0]):
        p.oval((x,y+17), 5, 8, (138, 108, 104, 161))
        p.oval((x-1,y+17), 2, 5, (252, 234, 218, 217))
    return p.finish()


def clean_face(id, original, smile, center):
    # Closed-eye edits supply the skin under each iris. The masks stop where
    # individual fringe strands cross the temples and inner eye corners.
    mask = np.zeros(original.shape[:2], np.uint8)
    eyes = {
        "gemhwang": [[(322,534),(353,523),(398,515),(450,518),(485,538),(501,556),(474,593),(391,603),(358,578)],
                    [(602,556),(625,530),(670,518),(721,511),(774,521),(773,539),(746,581),(711,603),(651,598)]],
        "grok": [[(283,511),(343,504),(385,499),(438,510),(476,531),(487,558),(466,593),(352,600),(318,557)],
                 [(600,553),(622,530),(666,499),(727,497),(784,501),(816,503),(803,530),(783,552),
                  (757,565),(729,595),(639,600)]],
        "deepseek": [[(318,526),(352,510),(393,508),(446,510),(478,529),(500,548),(475,578),(398,591),(353,568)],
                     [(615,542),(646,519),(698,507),(738,510),(796,521),(774,535),(725,585),(655,591)]],
        "claude": [[(284,509),(346,493),(395,491),(449,504),(483,519),(512,544),(475,578),(385,584),(337,553)],
                   [(598,540),(633,509),(675,494),(730,489),(778,497),(813,512),(779,516),(722,572),(645,581)]],
    }[id]
    for poly in eyes:
        cv2.fillPoly(mask, [np.array(poly)], 255)
    mix = cv2.GaussianBlur(mask, (11,11), 2.6)[:,:,None].astype(np.float32)/255
    base = original.copy()
    base[:,:,:3] = np.round(original[:,:,:3]*(1-mix)+smile[:,:,:3]*mix).astype(np.uint8)

    clean = np.zeros_like(mask)
    # Original eyelid remnants left in the edit, plus old brows and nose shine.
    closed = {
        "gemhwang": [(349,570,399,536,454,546,492,580),(602,579,641,545,708,529,758,568)],
        "grok": [(328,558,383,530,441,537,480,570),(614,568,656,530,722,526,775,556)],
        "deepseek": [(335,562,389,524,444,524,491,562),(619,551,652,523,720,517,780,554)],
        "claude": [(324,551,376,518,445,521,488,549),(614,550,662,514,732,515,771,547)],
    }[id]
    # Find the dark stroke within the registered sweep, retaining the hair paint.
    lid_zone = np.zeros_like(mask)
    for x,y,a,b,c,d,e,f in closed:
        trace(lid_zone, curve((x,y),(a,b,c,d,e,f)), 44)
    gray = cv2.cvtColor(base[:,:,:3], cv2.COLOR_RGB2GRAY)
    dark_lid = (lid_zone > 0) & (mask > 0) & (gray < (111 if id == "deepseek" else 135))
    clean[dark_lid] = 255
    clean = cv2.dilate(clean, np.ones((11,11), np.uint8))
    brow_lines = {
        "gemhwang": [(323,472,374,452,446,448,497,477),(597,476,651,451,726,452,774,461)],
        "grok": [(300,467,367,448,444,436,487,458),(605,455,653,434,722,437,758,453)],
        "deepseek": [(349,468,399,439,446,431,481,450),(631,448,667,427,721,441,759,465)],
        "claude": [(314,456,372,433,453,428,492,447),(603,445,650,425,722,429,775,444)],
    }[id]
    brow_zone = np.zeros_like(mask)
    for x,y,a,b,c,d,e,f in brow_lines:
        trace(brow_zone, curve((x,y),(a,b,c,d,e,f)), 21)
    horizontal_ink = cv2.morphologyEx(gray, cv2.MORPH_BLACKHAT, np.ones((11,1), np.uint8))
    eyebrow_ink = np.uint8((brow_zone>0)&(horizontal_ink>9))*255
    clean |= cv2.dilate(eyebrow_ink, np.ones((3,3), np.uint8))
    mx,my = center
    cv2.ellipse(clean, (mx,my), (42,10), 0, 0, 360, 255, -1)
    cv2.ellipse(clean, (mx, {"gemhwang":630,"grok":637,"deepseek":622,"claude":626}[id]),
                (19,20), 0, 0, 360, 255, -1)
    if id == "claude":
        for path in glasses_paths():
            trace(clean, path, 15)
        # Bridge and nose pads sit a little above the bottom of the new rims.
        trace(clean, curve((510,562),(536,549,565,548,597,561)), 17)
        cv2.ellipse(clean, (508,579), (9,11), 0, 0, 360, 255, -1)
        cv2.ellipse(clean, (601,578), (9,11), 0, 0, 360, 255, -1)
    restored = cv2.inpaint(base[:,:,:3].copy(), clean, 7, cv2.INPAINT_TELEA)
    base[:,:,:3] = restored
    repaint_sockets(id, base, original)
    return base


def repaint_sockets(id, base, original):
    # Smooth the skin across the deleted lash shadows. These boundaries follow
    # the original side locks, so the blue and blonde tips keep their own ink.
    panels = {
        "gemhwang": [
            ((352,537),(360,513,418,501,453,520),(480,528,484,547,501,558),
             (492,575,466,597,428,597),(390,601,367,583,352,537)),
            ((604,558),(628,534,663,504,710,509),(754,506,769,522,753,553),
             (755,582,722,609,684,600),(648,601,620,583,604,558)),
        ],
        "grok": [
            ((323,534),(336,517,348,503,384,506),(431,495,472,530,488,552),
             (492,574,463,596,423,597),(382,606,345,587,323,534)),
            ((605,561),(624,537,661,498,708,498),(753,491,779,514,770,542),
             (768,576,727,607,684,601),(640,600,610,585,605,561)),
        ],
        "deepseek": [
            ((342,538),(361,510,397,504,438,504),(454,516,474,541,500,550),
             (482,582,454,599,410,590),(371,597,352,580,342,538)),
            ((610,550),(643,535,664,508,697,503),(731,495,765,509,775,541),
             (756,572,736,597,690,594),(651,599,624,582,610,550)),
        ],
        "claude": [
            ((335,530),(354,507,396,491,443,505),(468,513,495,535,516,553),
             (506,585,470,595,428,592),(389,598,348,575,335,530)),
            ((592,557),(617,531,657,497,710,496),(746,491,778,503,782,525),
             (768,563,747,590,701,593),(650,593,620,581,592,557)),
        ],
    }[id]
    for points, x in zip(panels, (423,679)):
        x0,y0,x1,y1 = x-120,480,x+120,617
        y,xs = np.mgrid[y0:y1,x0:x1]
        p = Paint((x0,y0,x1-x0,y1-y0))
        p.shape(curve(*points), "white")
        coverage = np.asarray(p.finish())[:,:,3].astype(np.float32)/255
        weight = cv2.GaussianBlur(coverage, (21,21), 4.7)
        a = np.median(original[484:500,x-13:x+13,:3],axis=(0,1))
        b = np.median(original[605:619,x-19:x+19,:3],axis=(0,1))
        a = np.maximum(a, b-[9,17,18])
        t = np.clip((y-500)/108,0,1)
        blush = np.exp(-((xs-x)/84)**2-((y-594)/32)**2)
        skin = a+(b-a)*t[:,:,None]-blush[:,:,None]*[0,4,3]
        if id == "deepseek":
            hair = original[y0:y1,x0:x1,:3].astype(np.int16)
            blue = np.clip((hair[:,:,2]-hair[:,:,0]-10)/36,0,1)
            # The old iris was blue too, so preserve only the blue strands
            # connected to a side lock or to the inner edge of this panel.
            zone = ((xs < x-54) | (xs > x+54)) & ((y < 545) | (xs < x-66) | (xs > x+66))
            weight *= 1-blue*zone
        region = base[y0:y1,x0:x1,:3]
        region[:] = np.round(region*(1-weight[:,:,None])+skin*weight[:,:,None])


def recolor_hair(id, base):
    yy, xx = np.mgrid[:base.shape[0], :base.shape[1]]
    rgb = base[:,:,:3].astype(np.float32)
    # Keep the skin, jewelry and garments in their original palettes.
    mask = Paint((0,0,base.shape[1],base.shape[0]))
    face = curve((297,564),(325,389,415,311,460,425),(466,477,504,532,551,564),
                 (571,543,595,492,617,401),(687,371,782,475,810,560),
                 (804,692,716,771,669,803),(654,855,661,911,714,1010),
                 (827,1020,957,1029,1085,1138),(1085,1447),(0,1447),(0,1150),
                 (125,1054,280,1028,407,1005),(439,946,433,878,427,799),
                 (357,739,312,654,297,564))
    mask.shape(face, "white")
    protect = np.asarray(mask.finish())[:,:,3]/255
    warm = np.clip((rgb[:,:,0]-rgb[:,:,2])/24,0,1)
    if id == "grok":
        shift = np.array([-14, 4, 8])
    else:
        shift = np.array([-15, 7, -2])
        # The burgundy ribbon and hairpin retain their original accent.
        saturation = rgb.max(axis=2)-rgb.min(axis=2)
        warm *= 1-np.clip((saturation-59)/34,0,1)*(yy<650)*(xx>750)
    weight = (1-cv2.GaussianBlur(protect,(19,19),4))*warm
    base[:,:,:3] = np.clip(rgb+weight[:,:,None]*shift,0,255).astype(np.uint8)


def long_grok_bang(rect):
    p = Paint(rect)
    p.shape(curve((565,392),(577,381,587,374,596,365),(596,443,601,507,646,549),
                  (653,556,661,557,671,558),(642,577,603,557,583,515),
                  (565,478,561,428,565,392)), "#856446")
    p.shape(curve((569,391),(579,383,588,376,594,371),(593,446,599,516,645,551),
                  (650,555,658,559,663,559),(636,566,604,549,586,513),
                  (572,483,563,429,569,391)), "#caa478")
    p.shape(curve((573,389),(578,385,585,380,588,377),(580,450,589,507,616,537),
                  (625,549,638,555,650,557),(633,560,610,548,594,525),
                  (574,495,568,443,573,389)), "#e3bb8c")
    p.line(curve((578,400),(575,443,581,483,595,509),(605,530,622,544,636,549)), "#f4cfa3", 2.3)
    result = p.finish()
    alpha = np.asarray(result.getchannel("A")).astype(np.float32)
    weight = np.clip((np.arange(rect[3])+rect[1]-386)/103,0,1)
    result.putalpha(Image.fromarray(np.rint(alpha*weight[:,None]).astype(np.uint8)))
    return result


def deepen_grok_ties(base):
    # Separate the two low ties from the face and give the metal a light edge.
    p = Paint((210,630,645,204))
    for start, control in [
        ((232,701),(246,719,268,728,295,725)),
        ((806,722),(824,717,838,707,852,692)),
    ]:
        p.line(curve(start,control), "#292632", 13)
        p.line(curve((start[0],start[1]-3), tuple(v-(3 if i%2 else 0) for i,v in enumerate(control))),
               "#56515a", 4)
    for x,y in [(330,712),(790,706)]:
        p.line([(x-12,y),(x+15,y),(x+15,y+101),(x-12,y+101),(x-12,y)], "#302d36", 11)
        p.line([(x-12,y),(x+15,y),(x+15,y+101),(x-12,y+101),(x-12,y)], "#c7ced0", 5)
        p.line([(x-13,y+4),(x-13,y+100)], "#f8f1e2", 2)
    composite(base, p.finish(), (210,630))


def raise_deepseek_neckline(base):
    # Remap the existing ribbed trim and chest fabric upward. The straps and hair
    # at either edge stay anchored to the source image.
    h,w = base.shape[:2]
    yy,xx = np.mgrid[:h,:w].astype(np.float32)
    columns = xx[0]
    old = np.interp(columns,[350,369,388,409,445,487,548,614,658,682,703,728,748],
                    [982,1031,1089,1125,1147,1155,1160,1150,1131,1107,1070,1003,982])
    new = np.interp(columns,[350,369,388,409,445,487,548,614,658,682,703,728,748],
                    [982,1005,1011,1019,1029,1035,1036,1034,1028,1020,1012,996,982])
    above = np.clip((yy-966)/(new-966),0,1)
    below = np.clip((1360-yy)/(1360-new),0,1)
    dy = ((old-new)*above*below).astype(np.float32)
    base[:] = cv2.remap(base,xx,yy+dy,cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE)


def composite(base, piece, pos):
    x,y = pos
    w,h = piece.size
    area = Image.fromarray(base[y:y+h,x:x+w])
    area.alpha_composite(piece)
    base[y:y+h,x:x+w] = np.asarray(area)
