"""Spherical basalt seas and impact craters, baked as pigment and relief."""
from pathlib import Path

import numpy as np
from scipy.spatial import cKDTree
from PIL import Image

rng = np.random.default_rng(7855)
w, h = 1536, 768
lon, lat = np.meshgrid(np.arange(w)*2*np.pi/w, (np.arange(h)+.5)*np.pi/h)
points = np.stack((np.sin(lat)*np.cos(lon), np.cos(lat), np.sin(lat)*np.sin(lon)), axis=-1).reshape((-1, 3))
tree = cKDTree(points)


def unit():
    axis = rng.normal(size=3)
    return axis/np.linalg.norm(axis)


def clouds(frequency, count=5):
    return sum(np.sin((points @ unit())*frequency*rng.uniform(.74, 1.47)+rng.uniform(0, 6.283))
               for _ in range(count))/np.sqrt(count)


terrain = clouds(13)*.05 + clouds(31)*.034 + clouds(87)*.014 + clouds(205)*.009
coast = clouds(20)*.025 + clouds(39)*.013
mare = np.zeros(points.shape[0])
for _ in range(24):
    d = np.linalg.norm(points-unit(), axis=1)
    radius = rng.uniform(.13, .41)
    mask = np.clip((radius*1.28 + coast - d)/(radius*.46), 0, 1)
    mare = np.maximum(mare, mask*mask*(3-2*mask)*rng.uniform(.60, 1))
pigment = .74 + terrain - .41*mare
relief = .60 + terrain*.40 - .08*mare
for i in range(1400):
    axis = unit()
    rad = rng.uniform(.065, .161) if i < 34 else rng.uniform(.009, .068)**1.3
    entries = np.asarray(tree.query_ball_point(axis, rad*2.2), dtype=int)
    d = np.linalg.norm(points[entries]-axis, axis=1)/rad
    rim = np.exp(-((d-.95)/.12)**2)
    bowl = np.maximum(0, 1-(d/.89)**2)
    blanket = np.exp(-((d-1.14)/.39)**2)
    relief[entries] += rad**.50*(rim*.42-bowl*.66+blanket*.15)
    pigment[entries] += (rim*.16-bowl*.15+blanket*.065)*(1+mare[entries]*.37)
    if i%37 == 0:
        cross = unit()
        latitude = (points[entries]-axis) @ cross
        rays = np.maximum(0, np.sin(latitude/rad*61+d*3))**6
        pigment[entries] += rays*.115*blanket
rgb = np.stack((pigment, relief, np.zeros_like(relief)), axis=-1).reshape((h,w,3))
Image.fromarray(np.uint8(np.clip(rgb, 0, 1)*255)).save(
    Path(__file__).resolve().parents[4]/'public/environments/threemoons/regolith.webp',
    lossless=True, method=6)
