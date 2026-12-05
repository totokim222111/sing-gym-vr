"""Bake registered stereographic sky plates. Run from any directory with Python, NumPy, Pillow and OpenCV."""
import json
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[4]
PUBLIC = ROOT / "public/environments"
ART = ROOT / "tools/gen/env"
RADIUS = np.tan(np.radians(22.5))  # 45-degree elevation at the inscribed circle


BANDS = json.loads((ROOT / "src/environments/zenithBands.json").read_text())


def coordinates(size, place="default"):
    start = BANDS.get(place, BANDS["default"])[0]
    radius = np.tan(np.radians((90-start)/2))
    axis = (np.arange(size, dtype=np.float32) + 0.5) * (2 / size) - 1
    x, z = np.meshgrid(axis, -axis)  # WebGL flips image rows on upload
    elevation = np.pi / 2 - 2 * np.arctan(radius * np.hypot(x, z))
    return x, z, elevation


def read(path):
    return np.asarray(Image.open(path).convert("RGB"), dtype=np.float32)


def sample(image, u, v):
    height, width = image.shape[:2]
    return cv2.remap(image, ((u % 1) * width - 0.5).astype("f"),
                     np.clip((1 - v) * height - 0.5, 0, height - 1).astype("f"),
                     cv2.INTER_LINEAR, borderMode=cv2.BORDER_WRAP)


def smooth(value):
    t = np.clip(value, 0, 1)
    return t * t * (3 - 2 * t)


def save(id, name, rgb):
    im = Image.fromarray(np.clip(rgb.round(), 0, 255).astype(np.uint8))
    im.save(PUBLIC / id / (name + ".webp"), quality=95, method=6)


def galactic_cap(plate, x, z):
    # Separate stellar point sources from the diffuse dust lane before changing
    # charts. Resampling the photographic stars directly elongates their PSFs.
    diffuse = cv2.medianBlur(plate.astype("uint8"), 7).astype("f")
    stars = np.maximum(plate - diffuse, 0)
    luma = stars @ np.array([0.213, 0.715, 0.072], dtype="f")
    rim_v = 0.468 + np.radians([45, 60]) / 2.39
    y1, y0 = ((1 - rim_v) * plate.shape[0]).astype(int)
    ring = luma[y0:y1]
    peaks = (ring == cv2.dilate(ring, np.ones((5, 5), np.uint8))) & (ring > 10)
    colors = stars[y0:y1][peaks]
    density = len(colors) / (2 * np.pi * np.diff(np.sin(np.radians([45, 60])))[0])
    rng = np.random.default_rng(4129)
    # Stereographic solid angle per pixel, finite and isotropic at the pole.
    footprint = (4 * RADIUS / len(x) / (1 + RADIUS**2 * (x*x + z*z)))**2
    points = rng.random(x.shape) < density * footprint
    light = np.zeros((*x.shape, 3), dtype="f")
    light[points] = colors[rng.integers(len(colors), size=points.sum())]
    # Trace the two bright crossings of the painted 45 degree rim.
    along = .447*x + .894*z
    across = .894*x - .447*z + .65
    u = .40 + .070*along
    broad = cv2.GaussianBlur(diffuse @ np.array([.213,.715,.072], dtype="f"), (0,0), 18)
    # Fit the photographed dust ridge in this longitudinal sector. Keep the
    # linear fit continuous through local brightness maxima.
    band = broad[:int(.34*len(broad)), int(.30*plate.shape[1]):int(.50*plate.shape[1])]
    ridge = 1 - np.argmax(band, axis=0) / len(broad)
    slope, intercept = np.polyfit(np.linspace(.30, .50, len(ridge)), ridge, 1)
    v = slope*u + intercept + .215*across
    background = sample(diffuse,u,v)
    deep = np.median(plate[:70,-630:,:].reshape(-1,3),axis=0)
    background += (deep - background) * smooth((v-.92)/.14)[...,None]
    return background + cv2.GaussianBlur(light, (5, 5), 0.68) * 2.85


def painted_cap(id, night):
    city = id == "inverted"
    size = 640 if city else 768
    x, z, elevation = coordinates(size, id)
    plate = read(PUBLIC / id / ("night.webp" if night else "panorama.webp"))
    turn = np.arctan2(x, -z) / (2 * np.pi) + 0.5
    if city:
        v = 0.371 + elevation / 2.88
        start = np.radians(BANDS[id][0])
        v += 3.1*np.maximum(0,elevation-start)/2.88
        pair = read(ART / id / "zenith-source.png")
        day, dark = np.split(pair, 2, axis=1)
        interior = cv2.resize(dark if night else day, (size, size), interpolation=cv2.INTER_AREA)
    else:
        turn += -0.083 + (0.324 if night else 0)
        v = 0.468 + elevation / 2.39
        # Put a tangent patch of the original stellar dust lane / cirrus above
        # the viewer. Its pixels have a finite footprint even at the origin.
        if night:
            interior = galactic_cap(plate, x, z)
        else:
            interior = sample(plate, 0.61 + 0.123*x + 0.086*z, 0.81 - 0.084*x + 0.12*z)
    rim = sample(plate, turn, np.clip(v, 0.002, 0.998))
    # Carry local pigment from every bearing into the join. The correction
    # decays toward the centre, leaving roofs, cloud fibres and star sizes intact.
    degrees = np.degrees(elevation)
    sigma = size * 0.033
    difference = cv2.GaussianBlur(rim - interior, (0, 0), sigma)
    interior += difference * (1 - smooth((degrees - 49) / 23))[..., None]
    if city:
        # Keep the shortened facades continuous where the skyline meets the
        # roof plan. The join follows districts with slightly different heights.
        join = smooth((degrees-36+1.6*np.sin(6*x+3*z)+1.2*np.cos(7*z-2*x))/7)[...,None]
        save(id,"zenith-night" if night else "zenith",rim+(interior-rim)*join)
        return
    # An off-axis, undulating join avoids a circular silhouette in the city plan.
    bend = 2.1 * np.sin(5*x + 3*z) + 1.4 * np.sin(11*z - 2*x)
    coverage = smooth((degrees - 44 + bend) / (8 if city else 16))[..., None]
    save(id, "zenith-night" if night else "zenith", rim * (1 - coverage) + interior * coverage)


def feature(plate, x, z, radius, horizon, span, registration, uv, scale):
    """Lay one feature on its original sky bearing using a local tangent frame."""
    u, v = uv
    angle = (u-registration)*2*np.pi
    latitude = (v-horizon)*span
    rho = np.tan((np.pi/2-latitude)/2)/radius
    radial = x*np.sin(angle)-z*np.cos(angle)-rho
    lateral = x*np.cos(angle)+z*np.sin(angle)
    du = lateral*scale[0]
    dv = -radial*scale[1]
    return sample(plate, u+du, v+dv), du, dv


def designed_cap(id, night=False):
    size = 768 if id == "clockwork" else 1024
    x, z, el = coordinates(size, id)
    start, end = BANDS[id]
    radius = np.tan(np.radians((90-start)/2))
    plate = read(PUBLIC / id / ("night.webp" if night else "panorama.webp"))
    if id == "clockwork":
        horizon, span, reg = .477, 2.68, .5
        # Use the same cloud bodies and light direction in both exposures.
        # Match night pigments by luminance rank to the upper authored plate.
        paint = read(ART / id / "zenith-source.png")
        interior = cv2.resize(paint,(size,size),interpolation=cv2.INTER_AREA)
        if night:
            region = plate[5:180,40:1900].reshape(-1,3)
            lum = np.array([.213,.715,.072],dtype="f")
            reference = region[np.argsort(region@lum)]
            luma = interior@lum
            levels = np.linspace(0,1,65)
            ramp = np.array([np.median(group,axis=0) for group in np.array_split(reference,65)])
            bins = np.quantile(luma,levels)
            interior = np.stack([np.interp(luma,bins,ramp[:,k]) for k in range(3)],axis=-1).astype("f")
            patch, du, dv = feature(plate,x,z,radius,horizon,span,reg,(.9176,.8708),(.144,.432))
            mask = 1-smooth((np.hypot(du/.045,dv/.105)-.68)/.42)
            interior += (patch-interior)*mask[...,None]
    else:
        horizon, span, reg = .374, 2.54, .556
        # Cut across the agate growth fronts. Keep the original light aperture
        # in a separate tangent patch to preserve its world-space registration.
        u = .33+.17*x+.082*z+.024*np.sin(3*z+.5*x)
        v = .80+.16*z-.076*x+.046*np.sin(3*x+.85*z)
        interior = sample(plate,u,1-np.abs(1-v))
    az = np.arctan2(x,-z)/(2*np.pi)+reg
    rim = sample(plate,az,horizon+el/span)
    if id == "geode":
        # The existing aperture ends just short of the pole. Register its full
        # outline, feather into continuous rock before reaching +Y, and keep
        # the skylight footprint (including the oblique beam) in both eyes.
        aperture = smooth((az-.64)/.07)*(1-smooth((az-.94)/.055))
        aperture *= 1-smooth((np.degrees(el)-83)/5)
        interior += (rim-interior)*aperture[...,None]
    # Transfer only the broad light from each bearing near the blend.
    rimlight = cv2.GaussianBlur(rim-interior,(0,0),size*.050)
    interior += rimlight*(1-smooth((np.degrees(el)-start)/(end-start+8)))[...,None]
    save(id,"zenith-night" if night else "zenith",interior)


def lake():
    size = 512
    x, z, elevation = coordinates(size)
    cloud = read(ART / "lake/zenith-source.png")
    # Transfer a flat cloud layer (dir.xz / dir.y) onto the same stereographic
    # storage used by the painted vaults. Match clear air to the actual dome.
    scale = RADIUS / (1 - RADIUS**2 * (x*x + z*z))
    u, v = np.clip(0.5 + scale*x, 0.001, 0.999), np.clip(0.5 + scale*z, 0.001, 0.999)
    paint = sample(cloud, u, v)
    blue = np.array([98, 181, 245])
    clear = np.median(cloud[:150, :300], axis=(0, 1))
    paint += (blue - clear) * (1 - smooth((paint[..., 0] - clear[0]) / 150))[..., None]
    edge = smooth((np.degrees(elevation) - 45) / 13)[..., None]
    save("lake", "zenith", blue + (paint - blue) * edge)


if __name__ == "__main__":
    designed_cap("geode")
    for dark in (False, True):
        designed_cap("clockwork",dark)
    lake()
    for place in ("inverted", "mirror"):
        for dark in (False, True):
            painted_cap(place, dark)
