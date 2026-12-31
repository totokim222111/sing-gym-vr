"""Bake short impulse responses on the existing clothing rigs, offline on CPU.

NeDO supplies the learned descent steps. Energy, graph and reduction below
are specific to these rigs. Gravity, resting folds and body contact are
already handled by the game, so solve for displacement from that state.
"""
import hashlib
import json
from pathlib import Path
import sys
from types import ModuleType

import numpy as np
from scipy.spatial.transform import Rotation
import torch

root, panels, dest = map(Path, sys.argv[1:])
weights = root / "checkpoints/2026-12-28.pt"
digest = "28de72490a5ffe23f207f47d04ff5f2efb6c38c0ae7f6285b26b2703a34981cf"
if hashlib.sha256(weights.read_bytes()).hexdigest() != digest:
    raise ValueError("Unexpected NeDO checkpoint")
# Use the upstream network and state directly. Its top-level solver also
# imports CUDA/Warp, which are not needed for this small torch-only solve.
for name in ("nedo", "nedo.nn"):
    module = sys.modules[name] = ModuleType(name)
    module.__path__ = [str(root.joinpath(*name.split(".")))]
from nedo.nn.network import LearnedOptimizer, MeshGraph

torch.set_num_threads(1)
ckpt = torch.load(weights, map_location="cpu", weights_only=True)
net = LearnedOptimizer(**ckpt["config"]["network"]).eval()
net.load_state_dict(ckpt["network"])
rate, frames = 48, 28


def grid(rows, jacket):
    # Circumferential, vertical and bias seams. Leave the blazer open.
    layers = max(int(r["name"][-1]) for r in rows)
    count = len(rows) // layers
    indices = np.arange(len(rows))
    cols = indices.reshape(layers, count).T if jacket else indices.reshape(count, layers)
    pairs = []
    for i, col in enumerate(cols):
        pairs.extend(zip(col[:-1], col[1:]))
        if jacket and i == 3:
            continue
        other = cols[(i + 1) % count]
        pairs.extend(zip(col, other))
        pairs.extend(zip(col[:-1], other[1:]))
        pairs.extend(zip(col[1:], other[:-1]))
    return torch.tensor(pairs).T.long(), torch.tensor([int(r["name"][-1])-1 for r in rows]) / (layers-1)


@torch.inference_mode()
def bake(look, rows):
    jacket = look == "grok"
    edge, level = grid(rows, jacket)
    # Network flattens the batch into a single node array.
    links = torch.cat((edge, edge.flip(0)), dim=1)
    graph = MeshGraph.build(torch.cat([links+i*len(rows) for i in range(3)], dim=1), 3*len(rows))
    pinned = level == 0
    base = torch.tensor([r["point"] for r in rows])
    a, b = edge
    length = (base[a]-base[b]).norm(dim=-1, keepdim=True)
    # Three independent loads, integrated together. Local wind at the hem,
    # inertia under a side step, and tangential drag during a belt turn.
    radial = base.clone()
    radial[:, 1] = 0
    radial = torch.nn.functional.normalize(radial, dim=-1)
    wind = radial*.72
    wind[:, 1] = .68
    turn = torch.stack((radial[:, 2], radial[:, 1], -radial[:, 0]), dim=1)
    slide = torch.zeros_like(turn)
    slide[:, 0] = 1
    vel = torch.stack((wind, slide, turn)) * level[None, :, None] * .46
    rest = base.expand_as(vel)
    x = rest.clone()
    # Lumped mass, modest stretch and a pose tether for the existing pleats.
    inertia = .0025*rate**2
    spring = {"grok": .88, "deepseek": .48, "gemhwang-gym": 1.12}.get(look, .78)
    stiffness = 3.2 if jacket else 2.6

    def energy(q, target):
        delta = q[:, a] - q[:, b]
        dist = delta.norm(dim=-1, keepdim=True).clamp_min(1e-6)
        force = stiffness*delta*((dist-length)/dist)
        grad = inertia*(q-target) + spring*(q-rest)
        grad.index_add_(1, a, force)
        grad.index_add_(1, b, -force)
        grad[:, pinned] = 0
        value = (inertia*(q-target).square().sum((1, 2)) + spring*(q-rest).square().sum((1, 2))
                 + stiffness*(dist-length).square().sum((1, 2)))
        return value, grad

    history = net.initial_history(x)
    trajectory = []
    accepted = 0
    for _ in range(frames):
        pred = x + vel/rate
        q = x
        for _ in range(10):
            before, grad = energy(q, pred)
            step, history = net(gradient=grad, history=history, pinned=pinned, graph=graph)
            step[:, pinned] = 0
            for _ in range(5):
                candidate = q + step
                ok = energy(candidate, pred)[0] < before
                if ok.all():
                    break
                step[~ok] *= .5
            accepted += ok.sum().item()
            q = torch.where(ok[:, None, None], candidate, q)
        vel = (q-x)*rate*.86
        x = q
        trajectory.append((x-rest).numpy())
    traj = np.stack(trajectory, axis=1)
    if not np.isfinite(traj).all() or accepted < frames*3 or np.any(traj[:, :, pinned]):
        raise RuntimeError("Invalid bake for " + look)

    # Store one spatial mode per load and the signed time history. Convert
    # world displacements to parent-relative translations before quantizing.
    names = [r["name"] for r in rows]
    free = np.flatnonzero(~pinned.numpy())
    basis = Rotation.from_quat([r["q"] for r in rows]).inv()
    result = {"names": [names[i] for i in free], "modes": []}
    if jacket:
        # Hold a thigh under each front seam in turn, allowing its neighbours
        # to follow through the same fabric constraints. The last batch item
        # is the unloaded reference. Store two independent lunge corrections.
        target = rest.clone()
        for i in free:
            seam = names[i][-2]
            if seam in "AB":
                side = int(names[i][-3] == "L")
                pressure = 1 if seam == "A" else .36
                target[side, i] += pressure*torch.tensor([(.115 if side else -.115), .106, .095])
        q = rest
        state = net.initial_history(q)
        for _ in range(42):
            before, grad = energy(q, target)
            step, state = net(gradient=grad, history=state, pinned=pinned, graph=graph)
            step[:, pinned] = 0
            trial = q + step
            q = torch.where((energy(trial, target)[0]<before)[:, None, None], trial, q)
        assert (q[2] == rest[2]).all()
        result["support"] = []
        for d in (q-rest).numpy()[:2]:
            assert .05 < np.linalg.norm(d, axis=1).max() < .2
            result["support"].append(np.rint(basis.apply(d)[free]*10000).astype(int).flatten().tolist())
    for samples in traj:
        matrix = samples.reshape(frames, -1)
        u, s, v = np.linalg.svd(matrix, full_matrices=False)
        peak = np.argmax(abs(u[:, 0]))
        kernel = u[:, 0]/u[peak, 0]
        mode = (v[0]*s[0]*u[peak, 0]).reshape(-1, 3)
        error = np.max(np.linalg.norm(samples-kernel[:, None, None]*mode, axis=-1))
        if error > .004:
            raise RuntimeError(f"Rank reduction loses {error} m on {look}")
        local = mode.copy()
        for i, r in enumerate(rows):
            if r["parent"] in names:
                local[i] -= mode[names.index(r["parent"])]
        offsets = np.rint(basis.apply(local)[free]*10000).astype(int).flatten()
        result["modes"].append({"curve": np.rint(kernel*1000).astype(int).tolist(), "offsets": offsets.tolist()})
        print(look, "peak mm %.2f, max residual mm %.2f" % (np.linalg.norm(mode, axis=1).max()*1000, error*1000))
    print(look, "accepted", accepted, "/", frames*30)
    return result


@torch.inference_mode()
def front(panel):
    # The tunic is a single connected surface. Keep the waist, back and
    # neckline fixed and spread the contact pressure along the triangulation.
    tris = torch.tensor(panel["triangles"])
    links = torch.cat((tris[:, :2], tris[:, 1:], tris[:, [2, 0]]))
    edge = torch.unique(torch.cat((links, links.flip(1))), dim=0).T
    x, y, z = torch.tensor(panel["points"]).T
    graph = MeshGraph.build(edge, len(x))
    a, b = edge

    def ramp(q):
        t = q.clamp(0, 1)
        return t*t*(3-2*t)

    w = ramp((.145-y)/.213)*ramp((z+.021)/.105)
    pinned = w == 0
    target = torch.stack((x*.16, .082+.110*ramp(x.abs()/.105), .145-.027*ramp(x.abs()/.12)), dim=1)
    target *= w[:, None]
    target = target[None]
    q = torch.zeros_like(target)
    state = net.initial_history(q)

    def energy(q):
        diff = q[:, a]-q[:, b]
        grad = q-target
        grad.index_add_(1, a, diff, alpha=.095)
        grad[:, pinned] = 0
        return (q-target).square().sum()+.0475*diff.square().sum(), grad

    for _ in range(50):
        before, grad = energy(q)
        step, state = net(gradient=grad, history=state, pinned=pinned, graph=graph)
        step[:, pinned] = 0
        if energy(q+step)[0]<before:
            q = q+step
    assert (q[0, pinned] == 0).all() and .1 < q.max() < .2
    offsets = np.rint(q[0].numpy()*1000).astype(int)
    blend = np.rint(ramp((x+.09)/.18).numpy()*100).astype(int)
    active = [i for i in range(len(x)) if offsets[i].any()]
    print("front", panel["count"], len(active), "movable vertices")
    return {"count": panel["count"], "values": [
        v for i in active for v in [panel["ids"][i], *offsets[i].tolist(), int(blend[i])]]}


rig = json.loads(panels.read_text())
data = {name: bake(name, rows) for name, rows in rig["output"].items()}
data["grok"]["fronts"] = [front(p) for p in rig["fronts"]]
dest.write_text(json.dumps({"rate": rate, "looks": data}, separators=(",", ":"))+"\n", encoding="utf8")
