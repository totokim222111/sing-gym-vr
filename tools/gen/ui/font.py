"""Extract the bundled OFL Fredoka variable font at weight 700. No npm dependency."""
import json
from pathlib import Path
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools.pens.basePen import BasePen
from shapely.geometry import Polygon
from shapely.geometry.polygon import orient
from shapely.ops import unary_union

font=instantiateVariableFont(TTFont('public/fonts/fredoka.woff2'),{'wght':700},inplace=False)
glyphs=font.getGlyphSet();cmap=font.getBestCmap();scale=1000/font['head'].unitsPerEm
class Pen(BasePen):
    def __init__(self):super().__init__(glyphs);self.out=[]
    def cmd(self,kind,*points):
        self.out.append(kind)
        for p in points:self.out.extend(str(round(v*scale,2)) for v in p)
    def _moveTo(self,p):self.cmd('m',p)
    def _lineTo(self,p):self.cmd('l',p)
    def _curveToOne(self,a,b,c):self.cmd('b',c,a,b)
    def _qCurveToOne(self,a,b):self.cmd('q',b,a)
    def _closePath(self):pass
result={}
for ch in '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ×+.％%!/: -':
    name=cmap.get(ord(ch));
    if not name:continue
    pen=Pen();glyphs[name].draw(pen)
    result[ch]={'ha':round(glyphs[name].width*scale,2),'x_min':0,'x_max':1000,'o':' '.join(pen.out)}
# Fredoka contains overlapping strokes and self-intersections accepted by a
# 2D rasterizer, but unsuitable for bevel extrusion. Resolve only those glyphs.
class FlatPen(BasePen):
    def __init__(self,samples=2):super().__init__(glyphs);self.contours=[];self.points=[];self.samples=samples
    def _moveTo(self,p):self.points=[p]
    def _lineTo(self,p):self.points.append(p)
    def _qCurveToOne(self,c,p):
        a=self.points[-1]
        for i in range(1,self.samples+1):
            t=i/self.samples;self.points.append(((1-t)**2*a[0]+2*(1-t)*t*c[0]+t*t*p[0],(1-t)**2*a[1]+2*(1-t)*t*c[1]+t*t*p[1]))
    def _closePath(self):self.contours.append(Polygon(self.points))
for ch in result:
    flat=FlatPen();glyphs[cmap[ord(ch)]].draw(flat)
    if ch!='X' and all(p.is_valid for p in flat.contours):continue
    solids=[p.buffer(0) for p in flat.contours if not p.exterior.is_ccw]
    counters=[p.buffer(0) for p in flat.contours if p.exterior.is_ccw]
    union=unary_union(solids).difference(unary_union(counters)).simplify(.15)
    polygons=[union] if union.geom_type=='Polygon' else list(union.geoms)
    commands=[]
    for polygon in polygons:
        polygon=orient(polygon,sign=-1)
        for ring in [polygon.exterior,*polygon.interiors]:
            for i,p in enumerate(ring.coords):commands.extend(['m' if i==0 else 'l',str(round(p[0]*scale,2)),str(round(p[1]*scale,2))])
    result[ch]['o']=' '.join(commands)
Path('src/render/fredoka-bold.json').write_text(json.dumps({'glyphs':result,'familyName':'Fredoka Bold','resolution':1000,'boundingBox':{'yMin':-250,'yMax':1000},'underlineThickness':40,'underlinePosition':-100}),encoding='utf-8')
