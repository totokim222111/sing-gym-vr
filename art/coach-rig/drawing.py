"""Supersampled drawing primitives for artwork cels."""

import numpy as np
from PIL import Image, ImageDraw


def curve(start, *segments):
    points = [start]
    for segment in segments:
        if len(segment) == 2:
            points.append(segment)
            continue
        x, y = points[-1]
        a, b, c, d, e, f = segment
        for t in np.linspace(0, 1, 19)[1:]:
            s = 1 - t
            points.append((s**3*x + 3*s*s*t*a + 3*s*t*t*c + t**3*e,
                           s**3*y + 3*s*s*t*b + 3*s*t*t*d + t**3*f))
    return points


class Paint:
    """Small supersampled RGBA canvas in artwork coordinates."""
    scale = 3

    def __init__(self, rect):
        self.x, self.y, w, h = rect
        self.size = (w, h)
        self.im = Image.new("RGBA", (w*self.scale, h*self.scale))
        self.draw = ImageDraw.Draw(self.im)

    def xy(self, point):
        x, y = point
        return ((x-self.x)*self.scale, (y-self.y)*self.scale)

    def shape(self, points, color):
        self.draw.polygon([self.xy(p) for p in points], fill=color)

    def line(self, points, color, width):
        self.draw.line([self.xy(p) for p in points], fill=color,
                       width=max(1, round(width*self.scale)), joint="curve")

    def oval(self, center, rx, ry, color):
        x, y = center
        self.draw.ellipse([self.xy((x-rx, y-ry)), self.xy((x+rx, y+ry))], fill=color)

    def finish(self):
        return self.im.resize(self.size, Image.Resampling.LANCZOS)
