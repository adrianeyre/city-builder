"""
Colour baked into vertices: ambient occlusion (from rays against the whole figure) and the
natural variation of skin (warmer cheeks, nose, ears and knuckles, paler palms and soles, nails).
"""
from __future__ import annotations

import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

import mh


def hex_linear(h: str) -> np.ndarray:
    c = np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)])
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def ambient_occlusion(coords: np.ndarray, tris: np.ndarray, normals: np.ndarray, verts: np.ndarray | None = None,
                      rays: int = 48, reach: float = 0.25, extra: list[tuple[np.ndarray, np.ndarray]] | None = None) -> np.ndarray:
    """How open each vertex is to the sky (1 open, 0 enclosed), by cosine-weighted rays."""
    allc = [coords]
    allt = [tris]
    off = len(coords)
    for c, t in extra or []:
        allc.append(c)
        allt.append(t + off)
        off += len(c)
    C = np.concatenate(allc)
    T = np.concatenate(allt)
    tree = BVHTree.FromPolygons([tuple(map(float, v)) for v in C], [tuple(map(int, t)) for t in T], epsilon=0.0)
    rng = np.random.default_rng(7)
    # Cosine-weighted hemisphere directions about +z, turned onto each normal.
    u = rng.random((rays, 2))
    r = np.sqrt(u[:, 0])
    th = 2 * np.pi * u[:, 1]
    local = np.c_[r * np.cos(th), r * np.sin(th), np.sqrt(1 - u[:, 0])]
    idx = np.arange(len(coords)) if verts is None else verts
    out = np.ones(len(coords))
    for i in idx:
        n = normals[i]
        a = np.array([1.0, 0, 0]) if abs(n[0]) < 0.9 else np.array([0, 1.0, 0])
        t1 = np.cross(n, a)
        t1 /= np.linalg.norm(t1)
        t2 = np.cross(n, t1)
        dirs = local[:, 0:1] * t1 + local[:, 1:2] * t2 + local[:, 2:3] * n
        o = Vector(coords[i] + n * 0.0015)
        hit = 0.0
        for d in dirs:
            loc, _, _, dist = tree.ray_cast(o, Vector(d), reach)
            if loc is not None:
                hit += 1 - (dist / reach) ** 0.5 * 0.6
        out[i] = 1 - hit / rays
    return out


def smooth_field(values: np.ndarray, tris: np.ndarray, rounds: int = 2) -> np.ndarray:
    """Averages a per-vertex value with its neighbours."""
    v = values.copy()
    n = len(values)
    for _ in range(rounds):
        acc = np.zeros(n)
        cnt = np.zeros(n)
        for a, b in ((0, 1), (1, 2), (2, 0)):
            np.add.at(acc, tris[:, a], v[tris[:, b]])
            np.add.at(cnt, tris[:, a], 1)
            np.add.at(acc, tris[:, b], v[tris[:, a]])
            np.add.at(cnt, tris[:, b], 1)
        v = 0.5 * v + 0.5 * acc / np.maximum(cnt, 1)
    return v


def bone_weight(name: str, n: int) -> np.ndarray:
    sw = mh.skin_weights()
    w = np.zeros(n)
    if name in sw:
        idx, ww = sw[name]
        ok = idx < n
        w[idx[ok]] = ww[ok]
    return w


def skin_colours(tone: str, coords: np.ndarray, normals: np.ndarray, ao: np.ndarray, region) -> np.ndarray:
    """Per-vertex linear skin colour for a tone, with natural variation and occlusion."""
    n = len(coords)
    base = hex_linear(tone)
    lum = float(base @ np.array([0.2126, 0.7152, 0.0722]))
    col = np.tile(base, (n, 1))
    warm = np.array([1.0, 0.82, 0.8])  # a flush: more red
    flush = np.zeros(n)
    for b, k in (("special03", 0.5), ("levator06.L", 0.35), ("levator06.R", 0.35), ("special01", 0.2)):
        flush += bone_weight(b, n) * k
    flush += region("nose") * 0.35
    flush += region("ears") * 0.45
    # Knuckles, elbows and knees.
    for s in ("L", "R"):
        for f in ("finger2-1", "finger3-1", "finger4-1", "finger5-1"):
            flush += bone_weight(f"{f}.{s}", n) * 0.25
        flush += bone_weight(f"lowerleg01.{s}", n) * 0.12
    flush = np.clip(flush, 0, 1)
    col *= 1 + (warm - 1) * flush[:, None] * 0.35
    # Palms and soles are paler, more so on darker skin.
    pale = np.zeros(n)
    for s in ("L", "R"):
        hand = bone_weight(f"wrist.{s}", n) + sum(bone_weight(f"metacarpal{k}.{s}", n) for k in range(1, 5))
        for f in range(1, 6):
            for k in range(1, 4):
                hand += bone_weight(f"finger{f}-{k}.{s}", n)
        # The palm faces the thigh in the rest pose: inwards (towards x = 0).
        inward = np.clip(-np.sign(coords[:, 0]) * normals[:, 0], 0, 1)
        pale += np.clip(hand, 0, 1) * inward
        foot = bone_weight(f"foot.{s}", n)
        for t in range(1, 6):
            for k in range(1, 4):
                foot += bone_weight(f"toe{t}-{k}.{s}", n)
        pale += np.clip(foot, 0, 1) * np.clip(-normals[:, 1], 0, 1)
    pale = np.clip(pale, 0, 1) * (0.25 + 0.6 * (1 - min(lum / 0.5, 1)))
    palm = base * 0.55 + np.array([0.55, 0.38, 0.32]) * 0.45
    col = col * (1 - pale[:, None]) + palm * pale[:, None]
    # Occlusion, kept gentle (the game lights the figure too).
    col *= (0.42 + 0.58 * ao)[:, None]
    return col
