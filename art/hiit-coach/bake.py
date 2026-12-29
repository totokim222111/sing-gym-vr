# Step 2. One 2048 atlas per coach, tiled cloth turned into vertex colours, and triangles that another
# garment on the same limb covers completely (within 2 cm, every direction) removed.
# python art/hiit-coach/bake.py <id> <work folder>
import json, sys
import numpy as np
from pathlib import Path
from PIL import Image, ImageDraw
from scipy.ndimage import distance_transform_edt
from trimesh.ray.ray_pyembree import RayMeshIntersector
import trimesh

ID, work = sys.argv[1], Path(sys.argv[2]); src = work / ID
SIZE = 2048
LAYOUT = {  # image: x, y, w, h in the atlas. Images left out are sampled per vertex.
    'chatjip': {0: (0, 0, 2048, 2048)},
    'gemhwang': {'face_basecolor': (0, 0, 1024, 1024), 'hair_color': (1024, 0, 1024, 1024), 'eye_basecolor': (0, 1024, 512, 256), 'body_basecolor': (512, 1024, 512, 512), 'shirt_color': (1024, 1024, 640, 640), 'bow_color': (0, 1280, 512, 512), 'skirt_color': (512, 1536, 512, 512), 'stockings_color': (1024, 1664, 512, 384)},
    'chatjip-gym': {
        'face_basecolor': (0,0,1024,1024), 'hair_basecolor': (1024,0,1024,1024),
        'body_basecolor': (0,1024,1024,1024), 'shoe_c': (1024,1024,512,512),
        'mouth_original': (1536,1024,384,384), 'eye_basecolor': (1536,1408,512,256),
        'Jipi • Sports knit': (1024,1664,768,384),
    },
    # Sleeve linen and Hair strands have tiled UVs. Sample them with wrap in vertex colour.
    'claude': {6: (0, 0, 1024, 1024), 8: (1024, 0, 1024, 1024), 13: (0, 1024, 512, 512), 1: (512, 1024, 512, 512), 'vest PBR_color': (0, 1536, 512, 512), 4: (512, 1536, 512, 512), 5: (1024, 1024, 512, 512), 11: (1536, 1024, 256, 256), 15: (1536, 1280, 256, 256)},
    # Wave uses vertex colours for the face and hair in both outfits.
    'deepseek': {8: (0, 0, 1024, 1024), 5: (1024, 0, 1024, 1024), 1: (0, 1024, 1024, 1024)},
    'grok': {27: (0, 0, 1024, 1024), 19: (1024, 0, 1024, 1024), 4: (0, 1024, 1024, 1024), 15: (1024, 1024, 512, 512), 30: (1536, 1024, 512, 512)},
    # Workout models name their images, so the order in the file does not matter.
    'grok-gym': {'face_c': (0, 0, 1024, 1024), 'top_c': (1024, 0, 1024, 1024), 'short_c': (0, 1024, 1024, 1024), 'shoe_c': (1024, 1024, 640, 640), 'iris_c': (1664, 1024, 384, 384), 'sock_c': (1024, 1664, 384, 384)},
    'claude-gym': {'face_basecolor': (0, 0, 1024, 1024), 'top_c': (1024, 0, 1024, 1024), 'leg_c': (0, 1024, 768, 768), 'hair_color': (768, 1024, 512, 512), 'Hair strands_color': (768, 1536, 512, 512), 'shoe_c': (1280, 1024, 640, 640), 'skin_c': (1280, 1664, 384, 384), 'eye_basecolor': (0, 1792, 256, 256), 'sock_c': (256, 1792, 256, 256)},
    'gemhwang-gym': {'face_basecolor': (0, 0, 1024, 1024), 'top_c': (1024, 0, 1024, 1024), 'hair_color': (0, 1024, 640, 640), 'gymskirt_c': (640, 1024, 640, 640), 'shoe_c': (1280, 1024, 640, 640), 'skin_c': (0, 1664, 384, 384), 'sock_c': (384, 1664, 256, 256), 'eye_basecolor': (640, 1664, 512, 256)},
    # The everyday pictures of this coach have no names: 8 hair, 5 white cloth, 1 blue cloth (fins and tail), 10 face, 12 iris.
    'deepseek-gym': {'skin_c': (0, 0, 1024, 1024), 'top_c': (1024, 0, 1024, 1024),
                     'short_c': (0, 1024, 1024, 1024), 'shoe_c': (1024, 1024, 896, 896)},
}[ID]
WHITE = (2016, 2016) if ID != 'gemhwang' else (2000, 1500)
D = {'Float32Array': np.float32, 'Uint32Array': np.uint32, 'Uint16Array': np.uint16}
data = json.loads((src / 'data.json').read_text(encoding='utf-8')); blob = (src / 'data.bin').read_bytes()
LAYOUT = {(k if isinstance(k, int) else int(next(i for i, n in data['labels'].items() if n == k))): v for k, v in LAYOUT.items()}
get = lambda a, k: np.frombuffer(blob, D[a[2]], a[1], a[0]).reshape(-1, k).copy()
linear = lambda c: np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)

pictures = {int(i): Image.open(src / f).convert('RGBA') for i, f in data['images'].items()}
warm = next((p['base']['image'] for p in data['prims'] if p['material'] == 'FaceSkin' and p['base']), None) if ID in ('grok', 'grok-gym') else None
def spread(picture, users):
    # Colour from the edge of every picture island runs into the unused space, so smaller mips do not pick up the background.
    w, h = picture.size; mask = Image.new('L', (w, h)); draw = ImageDraw.Draw(mask)
    for uv, idx in users:
        for t in (uv * [w, h])[idx]: draw.polygon([tuple(c) for c in t], fill=255, outline=255)
    used = np.asarray(mask) > 0; near = distance_transform_edt(~used, return_distances=False, return_indices=True)
    return Image.fromarray(np.asarray(picture)[near[0], near[1]])
if ID.endswith('-gym') and ID != 'grok-gym':
    for i in LAYOUT:
        users = [((get(p['uv'], 2) * p['base']['scale'] + p['base']['offset']), get(p['index'], 3).astype(np.int64)) for p in data['prims'] if p['base'] and p['base']['image'] == i]
        if all(u.min() > -.01 and u.max() < 1.01 for u, _ in users): pictures[i] = spread(pictures[i], users)
atlas = Image.new('RGBA', (SIZE, SIZE), (128, 128, 128, 255))
EDGE = 8 if ID.endswith('-gym') and ID != 'grok-gym' else 0  # A frame of repeated edge pixels, so a picture whose islands touch its border does not mix with its neighbour in small mips.
def fit(picture, w, h): return picture.resize((w, h), Image.LANCZOS) if not EDGE else Image.fromarray(np.pad(np.asarray(picture.resize((w - 2 * EDGE, h - 2 * EDGE), Image.LANCZOS)), ((EDGE, EDGE), (EDGE, EDGE), (0, 0)), mode='edge'))
for i, (x, y, w, h) in LAYOUT.items(): atlas.paste(fit(pictures[i], w, h), (x, y))
if ID != 'chatjip': atlas.paste((255, 255, 255, 255), (WHITE[0] - 24, WHITE[1] - 24, WHITE[0] + 24, WHITE[1] + 24))
small = {i: linear(np.asarray(p.convert('RGB').resize((64, 64), Image.BOX), np.float32) / 255) for i, p in pictures.items()}

# Skin. `tone` turns the pale base into a healthy peach (linear); the game lights these parts with warm shadows.
SKIN = {'grok': {'Skin': 1, 'FaceSkin': 1, 'Nail': .5}}; SKIN['grok-gym'] = SKIN['grok']; SKIN = SKIN.get(ID, {})
TONE = np.array([.970, .895, .845], np.float32)
# Match face and limb colours only for the painted sets with different source tones.
MATCH = {
    'claude-gym': ('#fbdccf', {'Face': '#fedcd2', 'Body': '#f9e0d4'}),
    'gemhwang-gym': ('#fbd7c7', {'Face': '#fdd6c7', 'Body': '#fce2d4'}),
}.get(ID)
CHEEK = {'gemhwang-gym': ((.046, 1.497, .075), .020, .85)}.get(ID)  # Place, radius, strength: a blush for the face that has almost none.
if MATCH: SKIN = {'Face': 1, 'Body': 1}
hexa = lambda c: linear(np.array([int(c[i:i + 2], 16) for i in (1, 3, 5)], np.float32) / 255)
bone_at = {b['name']: np.array(b['world'][12:15], np.float32) for b in data['bones']}
def flush(pos):
    # Where blood runs close to the surface: joints, shoulders and finger tips. 0..1 per vertex.
    k = np.zeros(len(pos), np.float32)
    for s in 'LR':
        for name, r, a, shift in (('LowerLeg', .062, .66, (0, 0, .045)), ('LowerArm', .042, .80, (0, 0, -.02)), ('UpperArm', .060, .60, (0, .035, 0)), ('Hand', .030, .30, (0, 0, 0)), ('Index1', .026, .7, (0, 0, 0)), ('Middle1', .026, .7, (0, 0, 0)), ('Ring1', .026, .7, (0, 0, 0)), ('Little1', .026, .7, (0, 0, 0)), ('Index3', .024, .9, (0, 0, 0)), ('Middle3', .024, .9, (0, 0, 0)), ('Ring3', .024, .9, (0, 0, 0)), ('Little3', .024, .9, (0, 0, 0)), ('Thumb3', .024, .9, (0, 0, 0))):
            at = bone_at.get(f'J_Bip_{s}_{name}')
            if at is not None: k = np.maximum(k, a * np.exp(-((pos - at - np.array(shift, np.float32)) ** 2).sum(1) / (r * r)))
    return k
def warm_face(picture):
    # A little more colour on the cheeks, the tip of the nose and the chin of the face picture. Lines and features stay.
    a = linear(np.asarray(picture.convert('RGB'), np.float32) / 255); h, w = a.shape[:2]; y, x = np.mgrid[0:h, 0:w].astype(np.float32); x /= w; y /= h
    k = .36 * (np.exp(-(((x - .345) / .062) ** 2 + ((y - .535) / .036) ** 2)) + np.exp(-(((x - .655) / .062) ** 2 + ((y - .535) / .036) ** 2))) + .26 * np.exp(-(((x - .5) / .022) ** 2 + ((y - .566) / .018) ** 2)) + .12 * np.exp(-(((x - .5) / .05) ** 2 + ((y - .69) / .02) ** 2))
    a = a * (1 - k[..., None] * np.array([.02, .34, .33], np.float32)); a = np.where(a <= .0031308, a * 12.92, 1.055 * np.maximum(a, 1e-8) ** (1 / 2.4) - .055)
    return Image.fromarray(np.clip(a * 255 + .5, 0, 255).astype(np.uint8)).convert('RGBA')

if warm is not None: pictures[warm] = warm_face(pictures[warm]); x, y, w, h = LAYOUT[warm]; atlas.paste(pictures[warm].resize((w, h), Image.LANCZOS), (x, y)); small[warm] = linear(np.asarray(pictures[warm].convert('RGB').resize((64, 64), Image.BOX), np.float32) / 255)

def sample(image, uv):
    t = small[image]; p = (uv % 1) * 64 - .5; f = np.floor(p).astype(int); w = p - f; out = 0
    for dx in (0, 1):
        for dy in (0, 1): out = out + t[(f[:, 1] + dy) % 64, (f[:, 0] + dx) % 64] * ((w[:, 0] if dx else 1 - w[:, 0]) * (w[:, 1] if dy else 1 - w[:, 1]))[:, None]
    return out

def region(name):
    n = name.lower()
    if 'hair' in n or 'tail' in n or 'bang' in n or 'fringe' in n or 'side' in n or 'ahoge' in n: return 6
    if any(k in n for k in ('skirt', 'petti', 'apron', 'jacket', 'hem_', 'sash', 'ribbon', 'sleeve')): return 5
    s = 0 if ('_l_' in n or n.startswith('left') or n.endswith('_l')) else 1 if ('_r_' in n or n.startswith('right') or n.endswith('_r')) else None
    if s is None: return 4
    if any(k in n for k in ('arm', 'hand', 'finger', 'thumb', 'index', 'middle', 'ring', 'little', 'elbow')): return 0 + s
    if any(k in n for k in ('leg', 'foot', 'toe')): return 2 + s
    return 4
regions = np.array([region(b['name']) for b in data['bones']])

parts = []
for p in data['prims']:
    P = {k: get(p[k], n) for k, n in dict(pos=3, nor=3, uv=2, col=3, si=4, sw=4).items()}; idx = get(p['index'], 3).astype(np.int64)
    color = P['col'] * np.array(p['color'][:3], np.float32); glow = np.array(p['emissive'], np.float32); b = p['base']
    uv = P['uv'] * (b['scale'] if b else 1) + (b['offset'] if b else 0)
    if MATCH and p['material'] in SKIN:
        k = flush(P['pos']) * .4 if p['material'] == 'Body' else np.zeros(len(P['pos']), np.float32)
        if CHEEK and p['material'] == 'Face': at, r, a = CHEEK; k = a * np.exp(-((P['pos'] * np.where(P['pos'][:, :1] < 0, [[-1, 1, 1]], [[1, 1, 1]]) - at) ** 2 / [[r * r * 1.3, r * r * .6, r * r * 4]]).sum(1))
        color = color * hexa(MATCH[0]) / hexa(MATCH[1][p['material']]) * (1 - k[:, None] * np.array([.0, .20, .18], np.float32)); glow = glow * 0
    elif p['material'] in SKIN: color = color * TONE * (1 - flush(P['pos'])[:, None] * np.array([.0, .17, .16], np.float32))
    if p['glow'] and b: color = color * (1 + glow)
    elif glow.any(): color = np.clip(color + glow, 0, 1)
    if b and b['image'] in LAYOUT:
        # A triangle stretched across the picture (the back of a head mapped to its border) picks a tiny mip level,
        # where the whole atlas is one dark average. Such triangles take their colour per vertex.
        wide = np.ptp(uv[idx], axis=1).max(1); rate = wide / np.maximum(np.linalg.norm(np.roll(P['pos'][idx], 1, 1) - P['pos'][idx], axis=2).max(1), 1e-6)
        long = (wide > .05) & (rate > 3 * np.median(rate)); far = np.zeros(len(uv), bool)
        if long.any():
            own, at = np.unique(idx[long], return_inverse=True); n = len(uv); tint = sample(b['image'], uv[own])
            idx[long] = at.reshape(-1, 3) + n; P = {k: np.concatenate([v, v[own]]) for k, v in P.items()}; color = np.concatenate([color, color[own] * tint]); uv = np.concatenate([uv, uv[own]])
            far = np.arange(len(uv)) >= n; p['targets'] = [(t, np.concatenate([get(a, 3), get(a, 3)[own]])) for t, a in p['targets']]; print(' ', p['node'], p['material'], 'stretched triangles', int(long.sum()))
        x, y, w, h = LAYOUT[b['image']]; inset = EDGE or 2; uv = (np.array([x, y]) + inset + np.clip(uv, 0, 1) * (np.array([w, h]) - 2 * inset)) / SIZE
        uv[far] = np.array(WHITE, np.float32) / SIZE
    else:
        if b: color = color * sample(b['image'], uv)
        uv = np.tile(np.array(WHITE, np.float32) / SIZE, (len(uv), 1))
    face = bool(p['targets']) and p['node'] == 'Face'
    parts.append(dict(name=p['node'] + '/' + p['material'], skin=SKIN.get(p['material'], 0), idx=idx, uv=uv.astype(np.float32), color=np.clip(color, 0, 1).astype(np.float32), face=face, mask=p['alpha'] == 'MASK', double=p['double'], targets=[(n, a if isinstance(a, np.ndarray) else get(a, 3)) for n, a in p['targets']], **{k: P[k] for k in ('pos', 'nor', 'si', 'sw')}))

# Transparent texels: drop triangles that show nothing, and report the rest.
alpha = np.asarray(atlas)[:, :, 3]
for q in parts:
    if not q['mask']: continue
    t = q['uv'][q['idx']]; seen = np.zeros(len(t), int)
    for w in np.random.default_rng(3).dirichlet([1, 1, 1], 24): c = (t * w[None, :, None]).sum(1) * SIZE; seen += alpha[np.clip(c[:, 1].astype(int), 0, SIZE - 1), np.clip(c[:, 0].astype(int), 0, SIZE - 1)] > 127
    q['idx'] = q['idx'][seen > 0]; print(q['name'], 'mask: empty', int((seen == 0).sum()), 'partly clear', int(((seen > 0) & (seen < 24)).sum()))

# Covered triangles.
# A standing pose cannot determine coverage at a flexing hip. Keep the
# original shell, including the inside, through both visibility passes.
def moving_panel(q):
    part = q['name'].split('/')[0].lower()
    # The cut rises at the side of the thigh. Faces inside the hem at
    # rest are visible when the coach shifts her weight in a lunge.
    if (ID in ('deepseek-gym', 'grok-gym') and part == 'workoutshorts') or (ID == 'chatjip-gym' and part == 'dolphinshorts'):
        return True
    return not ID.endswith('-gym') and part in {
        'outfit', 'body__exposed', 'body', 'skin', 'skirt', 'skirtgold', 'dress',
        'apron', 'apronfrill', 'petticoat', 'petticoatruffle', 'stockings', 'tights', 'inner'
    }

offset = 0; tris, vert, reg = [], [], []
for q in parts:
    tris.append(q['idx'] + offset); vert.append(q['pos']); offset += len(q['pos'])
    w = np.zeros((len(q['pos']), 7));
    for k in range(4): np.add.at(w, (np.arange(len(w)), regions[q['si'][:, k]]), q['sw'][:, k])
    r = w[q['idx']].sum(1).argmax(1)
    if q['targets']:  # Lids, lips and the inside of the mouth come into view with the expressions.
        head = [i for i, b in enumerate(data['bones']) if b['name'] in ('J_Bip_C_Head', 'J_Adj_L_FaceEye', 'J_Adj_R_FaceEye')]
        r[q['face'] | np.isin(q['si'][q['idx'][:, 0], 0], head)] = 6
    reg.append(r)
tris, vert, reg = np.concatenate(tris), np.concatenate(vert).astype(np.float64), np.concatenate(reg)
mesh = trimesh.Trimesh(vert, tris, process=False); ray = RayMeshIntersector(mesh)
a, b, c = (vert[tris[:, k]] for k in range(3)); n = np.cross(b - a, c - a); area = np.linalg.norm(n, axis=1); n /= np.maximum(area, 1e-14)[:, None]; n[area < 1e-12] = (0, 0, 1)
t = np.where(np.abs(n[:, :1]) > .8, [[0, 1., 0]], [[1., 0, 0]]); t = np.cross(n, t); t /= np.linalg.norm(t, axis=1)[:, None]; u = np.cross(n, t)
rng = np.random.default_rng(5); directions = [(0, 0)] + [(r, k * 2.399963 + r) for k, r in enumerate(np.linspace(.15, 1.2, 27))]
hidden = np.ones(len(tris), bool)
hidden[np.isin(reg, (5, 6))] = False
at = 0
for q in parts:
    if ID == 'grok' and q['name'] == 'Boots/Boots':
        # A turned ankle exposes the inside of the cuff in a wide lunge.
        hidden[at:at + len(q['idx'])] = False
    elif moving_panel(q):
        y = q['pos'][q['idx'], 1]
        hidden[at:at + len(y)][(y.max(1) > .43) & (y.min(1) < 1.14)] = False
    at += len(q['idx'])
for corner in ((1/3, 1/3, 1/3), (.8, .1, .1), (.1, .8, .1), (.1, .1, .8)):
    point = a * corner[0] + b * corner[1] + c * corner[2]
    for side in (1, -1):
        for angle, turn in directions:
            i = np.flatnonzero(hidden)
            if not len(i): break
            d = (np.cos(angle) * side) * n[i] + np.sin(angle) * (np.cos(turn) * t[i] + np.sin(turn) * u[i]); o = point[i] + d * 1e-4 + n[i] * side * 2e-4; ok = np.zeros(len(i), bool); reach = .02 / np.cos(angle)
            hit, r, where = ray.intersects_location(o, d, multiple_hits=False)
            good = (reg[where] == reg[i[r]]) & (np.linalg.norm(hit - o[r], axis=1) < reach); ok[r[good]] = True; hidden[i[~ok]] = False
at = 0; blobs, out, size = [], [], 0
def push(x):
    global size
    x = np.ascontiguousarray(x); at = size; blobs.append(x.tobytes()); size += x.nbytes; return [at, x.size, {'float32': 'Float32Array', 'uint32': 'Uint32Array', 'uint16': 'Uint16Array'}[str(x.dtype)]]
for q in parts:
    h = hidden[at:at + len(q['idx'])]; at += len(h); kept = q['idx'][~h]
    if h.sum(): print(' ', q['name'], 'covered', int(h.sum()), 'of', len(h))
    if not len(kept): continue
    used, inverse = np.unique(kept, return_inverse=True); take = lambda k, d: push(q[k][used].astype(d))
    out.append(dict(name=q['name'], skin=q['skin'], face=q['face'], double=q['double'], index=push(inverse.reshape(-1).astype(np.uint32)), pos=take('pos', np.float32), nor=take('nor', np.float32), uv=take('uv', np.float32), col=take('color', np.float32), si=take('si', np.uint16), sw=take('sw', np.float32), targets=[[n, push(d[used].astype(np.float32))] for n, d in q['targets']]))
for part in out:
    if moving_panel(part): part['flex'] = [.43, 1.14]
(src / 'baked.bin').write_bytes(b''.join(blobs)); (src / 'baked.json').write_text(json.dumps(dict(bones=data['bones'], parts=out)), encoding='utf-8')
clear = alpha.min() < 250 and any(q['mask'] for q in parts)
(atlas if clear else atlas.convert('RGB')).save(src / 'atlas.png'); print(ID, 'triangles', len(tris), '->', int((~hidden).sum()), 'alpha', bool(clear))
