"""Hand-drawn face cells registered to the four original paintings."""
from dataclasses import dataclass

import cv2
import numpy as np
from PIL import Image, ImageDraw
from drawing import Paint, curve


@dataclass(frozen=True)
class EyeStyle:
    corners: tuple
    # Outer corner relative to inner corner. Negative makes a lifted cat eye.
    tilt: int
    lid: int
    lower: int
    iris: int
    lash: int
    lashes: int
    ink: str
    iris_dark: tuple
    iris_light: tuple
    brow: str


EYES = {
    "gemhwang": EyeStyle(((340, 490), (763, 614)), -13, 35, 30, 40, 14, 3,
                         "#352029", (14, 35, 97), (76, 213, 255), "#95664a"),
    "grok": EyeStyle(((329, 480), (758, 608)), -25, 12, 18, 33, 19, 2,
                     "#281f25", (34, 41, 55), (153, 184, 198), "#815d42"),
    "deepseek": EyeStyle(((348, 485), (743, 620)), 11, 30, 22, 37, 9, 1,
                         "#382c4b", (18, 41, 112), (84, 185, 249), "#33385e"),
    "claude": EyeStyle(((344, 484), (751, 612)), -5, 14, 18, 31, 8, 1,
                       "#453347", (42, 35, 77), (184, 162, 226), "#80646b"),
}


def eye_frames(id, rect, side):
    style = EYES[id]
    outer, inner = style.corners[side]
    def at(x, y):
        return (outer + (inner-outer)*x, y)

    frames = []
    for state in range(6):
        shut = state in (0, 3)
        shock = state == 4
        inner_y = {"gemhwang": 552, "grok": 547, "deepseek": 548, "claude": 539}[id]
        outer_y = inner_y + (style.tilt if not shock else round(style.tilt*.41))
        lid = (style.lid if state == 2 else
               (max(6, round(style.lid*.37)) if state == 1 else max(37, style.lid+9)))
        lower = (style.lower if state in (1, 2) else max(27, style.lower+5))
        if shut:
            lid = 27 if state == 3 else -6
            outer_y += 16 if state == 3 else 20
            inner_y += 9 if state == 3 else 20
        mid_y = (outer_y+inner_y)/2
        top = curve(at(0, outer_y), (*at(.25, mid_y-lid), *at(.71, mid_y-lid), *at(1, inner_y)))
        bottom = curve(at(1, inner_y), (*at(.72, mid_y+lower), *at(.23, mid_y+lower+2), *at(0, outer_y)))
        paint = Paint(rect)
        if not shut:
            opening = Paint(rect)
            opening.shape(top+bottom, "white")
            paint.shape(top+bottom, "#fff4f0")
            # The sclera and iris share the same upper-lid shadow and hard aperture.
            yy, xx = np.mgrid[:paint.im.height, :paint.im.width] / paint.scale
            xx += rect[0]
            yy += rect[1]
            cx, cy = at(.53 if side == 0 else .55, mid_y+(0 if shock else -6))
            ir = style.iris * (.53 if shock else .91 if state == 5 else 1)
            dx, dy = (xx-cx)/ir, (yy-cy)/(ir*1.14)
            r = np.hypot(dx, dy)
            ang = np.arctan2(dy, dx)
            glint = np.clip(dy*.49+.66, 0, 1)
            glint *= (.84 + .12*np.sin(ang*21+r*7) + .04*np.sin(ang*47-r*13))
            glint *= np.clip((1.03-r)*8, .23, 1)
            color = np.asarray(style.iris_dark) + glint[..., None] * (
                np.asarray(style.iris_light)-np.asarray(style.iris_dark))
            iris = np.zeros((*r.shape, 4), dtype=np.uint8)
            iris[:, :, :3] = color
            iris[:, :, 3] = np.uint8(np.clip((1-r)*ir*paint.scale, 0, 1)*255)
            paint.im.alpha_composite(Image.fromarray(iris))
            paint.oval((cx, cy-3), ir*.25, ir*.48, style.ink)
            paint.oval((cx-9 if not shock else cx-4, cy-ir*.50), ir*.14, ir*.13, "#fffbf5")
            paint.oval((cx+ir*.45, cy+ir*.40), ir*.10, ir*.07, "#d6eaf6")
            shadow = np.zeros_like(iris)
            shadow[:, :, :3] = [83, 67, 119]
            shadow[:, :, 3] = np.uint8(77*np.clip((mid_y+6-yy)/27, 0, 1))
            paint.im.alpha_composite(Image.fromarray(shadow))
            paint.im.putalpha(opening.im.getchannel("A"))
            paint.line(bottom[2:-2], "#a26668" if id != "deepseek" else "#967287", 2.4)
        thickness = style.lash * (.71 if shut else .8 if shock else 1)
        # Taper toward the inner corner and turn the outer tips into separate lashes.
        upper_edge = [(x, y-thickness*np.sin(np.pi*min(1,(k/18+.13)/1.13))**.75)
                      for k, (x, y) in enumerate(top)]
        paint.shape(top + upper_edge[::-1], style.ink)
        if not shut or state == 3:
            for k in range(style.lashes):
                t = .13+k*.12
                tip = at(t-.27+k*.05, outer_y-6-k*7)
                root_x, root_y = top[min(16, 3+k*2)]
                paint.shape(curve((root_x, root_y+2),
                                  (*at(t-.10, root_y-1), *at(t-.25, outer_y+2), *tip),
                                  (*at(t-.15, outer_y-2), *at(t-.09, root_y-thickness/2),
                                   root_x, root_y-thickness*.7)), style.ink)
        crease_y = 19 if id == "grok" else 13
        if not shut:
            paint.line(curve(at(.17, outer_y-crease_y-4),
                             (*at(.38, mid_y-lid-17), *at(.71, mid_y-lid-14),
                              *at(.95, inner_y-12))), (147, 83, 80, 117), 2.5)
        frames.append(paint.finish())
    return frames


def eyebrow_frames(id, rect):
    style = EYES[id]
    base = {
        "gemhwang": (458, 453, 474),
        "grok": (448, 452, 479),
        "deepseek": (464, 447, 456),
        "claude": (442, 439, 444),
    }[id]
    frames = []
    for shift in [(0,0,0), (-31,-30,-26), (-11,7,22), (10,3,-6)]:
        paint = Paint(rect)
        for side, (outer, inner) in enumerate(style.corners):
            start_y, mid_y, end_y = (y+d for y, d in zip(base,shift))
            if id == "grok" and side == 1:
                start_y -= 7
                mid_y -= 7
            def at(f, y):
                return (outer+(inner-outer)*f, y)
            points = curve(at(-.04,start_y),
                           (*at(.28,mid_y-11), *at(.72,mid_y-5), *at(.98,end_y)),
                           (*at(.82,end_y-13), *at(.37,mid_y-20), *at(-.04,start_y)))
            paint.shape(points, style.brow)
        frames.append(paint.finish())
    return frames


def mouth_frames(id, rect, center):
    x, y = center
    frames = []
    for state in range(8):
        paint = Paint(rect)
        def lip(points, color):
            paint.shape(curve(*[tuple(n+(x if i%2==0 else y) for i,n in enumerate(part))
                                for part in points]), color)
        if state in (0, 4) or (state == 6 and id == "grok"):
            width, rise, skew = {
                "gemhwang": (47, -16, -11), "grok": (42, 6, -17),
                "deepseek": (37, 9, -3), "claude": (32, -1, 0),
            }[id]
            if id == "gemhwang" and state == 0:
                lip([(-width, -4), (-14, 11, 22, 3, width, skew),
                     (37, 11, 19, 20, 3, 20), (-18, 20, -36, 11, -width, -4)], "#552631")
                lip([(-40, 0), (-14, 10, 22, 3, 42, -8), (39, -1, 36, 2, 32, 5),
                     (29, 16), (24, 8), (5, 11, -22, 12, -40, 0)], "#fff2eb")
            else:
                height = rise + (8 if state == 4 else 5 if state == 6 else 0)
                if id == "gemhwang":
                    height, skew = 10, -6
                lip([(-width, -2), (-13, height, 22, height, width, skew-(5 if state==6 else 0)),
                     (27, height+8, -10, height+5, -width, -2)], "#823e45")
                paint.line(curve((x-9,y+height+9),(x+2,y+height+12,x+9,y+height+11,x+15,y+height+8)),
                           (198,112,104,130),2)
        elif state == 5:
            lip([(-25, 0), (-13, -13, -6, -13, 0, -6),
                 (7, -14, 17, -14, 25, 1), (9, -6, 7, -6, 0, 2),
                 (-7, -5, -16, -5, -25, 0)], "#893e48")
        elif state == 3 or (state == 6 and id != "gemhwang"):
            lip([(-48,-13), (-25,-26,25,-25,49,-14), (44,12,25,42,2,44),
                 (-20,44,-43,22,-48,-13)], "#542731")
            lip([(-42,-13), (-20,-21,24,-21,43,-13), (37,-4,-31,-3,-42,-13)], "#fff1ec")
            lip([(-30,16), (-28,-2,29,-3,33,15), (21,48,-17,50,-30,16)], "#df7887")
        elif state == 6:
            lip([(-48,-10), (-20,3,22,-4,48,-17), (37,23,-28,41,-48,-10)], "#542731")
            lip([(-32,9), (-17,2,25,0,37,19), (51,52,20,50,2,34),
                 (-7,29,-23,23,-32,9)], "#e9808d")
            paint.line(curve((x+12,y+18),(x+23,y+19,x+28,y+26,x+31,y+36)), "#ad4f63", 2)
        else:
            # A vertical O for surprise, and a heavier oval with a low tongue for a yawn.
            rx, ry = {1: (16, 8), 2: (26, 26), 7: (38, 28)}[state]
            if id == "claude" and state == 2:
                rx -= 3
            paint.oval((x,y+3),rx,ry,"#693442")
            paint.oval((x,y+ry*.42+5),rx*.69,ry*.40,"#cd697d")
            if state == 7:
                paint.line(curve((x-27,y-12),(x-15,y-24,x+16,y-24,x+27,y-12)), "#f6d6d2", 5)
        frames.append(paint.finish())
    return frames
