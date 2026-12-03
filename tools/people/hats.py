"""
Headwear fitted to a build: every hat is made over the envelope of that build's Figures' heads
(with room for hair flattened under it), from a few parts:

- a crown, snug (following the head: beanies, caps, scarves) or blocked (a profile of revolution
  round the head's axis, never inside the head: fedoras, top hats, bowlers), from a band line on
  the head up to the top;
- a brim or peak from the band outwards, curled, snapped or drooping;
- solid thickness for each sheet (its edges are seen), shading (knit ribs, weaves, stitched
  panels), bands, buttons, pompoms, knots and straps.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Callable

import numpy as np

import body
import cloth
import geom
import glb

HAIR_ROOM = 0.009          # hair flattened under a hat (hair_hat lifts at most ~6 mm)
PI = np.pi


# ---------------------------------------------------------------------------------------------
# The head a build's hats fit.


@dataclass
class Fit:
    centre: np.ndarray
    R: np.ndarray            # (ne, nphi) radius from the centre by elevation and azimuth
    brow: float
    eye: float
    ear_top: float
    ear_lobe: float
    chin: float
    nape_z: float
    joint: np.ndarray        # the head node's origin (neck)
    ne: int = 64
    nphi: int = 96

    def radius(self, e: np.ndarray, phi: np.ndarray) -> np.ndarray:
        ef = np.clip((e + PI / 2) / PI * (self.ne - 1), 0, self.ne - 1.001)
        pf = (phi + PI) / (2 * PI) * self.nphi
        e0 = np.floor(ef).astype(int)
        p0 = np.floor(pf).astype(int)
        fe, fp = ef - e0, pf - p0
        a, b = p0 % self.nphi, (p0 + 1) % self.nphi
        R = self.R
        return (R[e0, a] * (1 - fe) * (1 - fp) + R[e0, b] * (1 - fe) * fp
                + R[e0 + 1, a] * fe * (1 - fp) + R[e0 + 1, b] * fe * fp)

    def point(self, e: np.ndarray, phi: np.ndarray, ease: float | np.ndarray = 0.0) -> np.ndarray:
        r = self.radius(e, phi) + ease
        return self.centre + direction(e, phi) * np.asarray(r)[..., None]

    def band_elevation(self, phi: np.ndarray, y: np.ndarray, ease: float) -> np.ndarray:
        """The elevation at each azimuth where the head (plus `ease`) is at height `y`."""
        es = np.linspace(-1.45, 1.5, 240)
        out = np.zeros_like(phi)
        for i, (p, yy) in enumerate(zip(phi, y)):
            ys = self.point(es, np.full_like(es, p), ease)[:, 1]
            out[i] = np.interp(yy, ys, es)
        return out

    def outside(self, P: np.ndarray, ease: float) -> np.ndarray:
        """Points pushed out radially wherever they are inside the head (plus `ease`)."""
        d = P - self.centre
        r = np.linalg.norm(d, axis=-1) + 1e-9
        e = np.arcsin(np.clip(d[..., 1] / r, -1, 1))
        phi = np.arctan2(d[..., 0], d[..., 2])
        need = self.radius(e, phi) + ease
        return self.centre + d / r[..., None] * np.maximum(r, need)[..., None]


def direction(e, phi) -> np.ndarray:
    e = np.asarray(e, float)
    phi = np.asarray(phi, float)
    return np.stack([np.cos(e) * np.sin(phi), np.sin(e), np.cos(e) * np.cos(phi)], -1)


_FITS: dict[str, Fit] = {}


def fit(build: str) -> Fit:
    if build in _FITS:
        return _FITS[build]
    import figure
    import hair
    figs = [f.id for f in body.FIGURES if f.build == build]
    heads = [hair.make_head(f) for f in figs]
    centre = np.mean([h.centre for h in heads], axis=0)
    ne, nphi = 64, 96
    R = np.zeros((ne, nphi))
    tris, _ = figure.body_tris()
    for h in heads:
        seg = figure.segment_of_tris(h.bd.weights, tris)
        v = np.unique(tris[seg == "head"])
        p = h.surf.coords[v]
        lm = h.lm
        brow_y = (lm.brow["l"][1] + lm.brow["r"][1]) / 2
        # Not the face below the brows (hats sit above it).
        face_ = (p[:, 2] > centre[2] + 0.02) & (p[:, 1] < brow_y + 0.004)
        p = p[~face_]
        d = p - centre
        r = np.linalg.norm(d, axis=1)
        e = np.arcsin(np.clip(d[:, 1] / r, -1, 1))
        phi = np.arctan2(d[:, 0], d[:, 2])
        ei = np.clip(((e + PI / 2) / PI * (ne - 1)).round().astype(int), 0, ne - 1)
        pi = (((phi + PI) / (2 * PI)) * nphi).astype(int) % nphi
        np.maximum.at(R, (ei, pi), r)
    # Fill (the face's elevations from above), then a light max-and-blur.
    for _ in range(40):
        up = np.vstack([R[1:], R[-1:]])
        dn = np.vstack([R[:1], R[:-1]])
        nb = np.maximum.reduce([np.roll(R, 1, 1), np.roll(R, -1, 1), up, dn])
        R = np.where(R == 0, nb, R)
    R = np.maximum.reduce([R, np.roll(R, 1, 1), np.roll(R, -1, 1)])
    for _ in range(4):
        R = 0.4 * R + 0.15 * (np.roll(R, 1, 1) + np.roll(R, -1, 1)) + 0.15 * (np.vstack([R[1:], R[-1:]]) + np.vstack([R[:1], R[:-1]]))
    R = R + HAIR_ROOM
    lms = [h.lm for h in heads]
    f = Fit(centre, R,
            brow=float(np.mean([(m.brow["l"][1] + m.brow["r"][1]) / 2 for m in lms])),
            eye=float(np.mean([m.eye["l"][1] for m in lms])),
            ear_top=float(np.mean([m.eye["l"][1] + 0.014 for m in lms])),
            ear_lobe=float(np.mean([m.ear_lobe["l"][1] for m in lms])),
            chin=float(np.mean([m.chin[1] for m in lms])),
            nape_z=float(np.min([m.head_back for m in lms])),
            joint=heads[0].joints[body.SEGMENT_JOINT["head"]].copy(), ne=ne, nphi=nphi)
    _FITS[build] = f
    return f


# ---------------------------------------------------------------------------------------------
# Building blocks.


class Parts:
    """Meshes by material."""

    def __init__(self) -> None:
        self.by: dict[str, tuple[glb.Material, geom.Mesh]] = {}

    def add(self, mat: glb.Material, coords, tris, colour) -> None:
        self.by.setdefault(mat.name, (mat, geom.Mesh()))[1].add(coords, tris, colour)

    def nodes(self, F: Fit) -> list[glb.Node]:
        prims = []
        JI = body.JOINT_INDEX
        for mat, m in self.by.values():
            c, t, k = m.arrays()
            if not len(t):
                continue
            W = np.zeros((len(c), len(body.JOINTS)))
            W[:, JI[body.SEGMENT_JOINT["head"]]] = 1.0
            prims.append(glb.piece(mat, c, glb.vertex_normals(c, t), k, t, tuple(F.joint), W))
        return [glb.Node("head", tuple(F.joint), cloth.merge_prims(prims))]


def azimuths(n: int = 128) -> np.ndarray:
    return np.linspace(-PI, PI, n, endpoint=False)


def band_y(F: Fit, phi: np.ndarray, front: float, side: float, back: float) -> np.ndarray:
    """A band line's height round the head: `front` at the forehead, `side` over the ears, `back`."""
    a = np.abs(phi)
    return np.interp(a, [0, 0.5, PI / 2, 2.3, PI], [front, front * 0.7 + side * 0.3, side, side * 0.35 + back * 0.65, back])


def snug_crown(F: Fit, phi: np.ndarray, yb: np.ndarray, ease, rows: int = 34, top: float = 1.0,
               shape: Callable | None = None, start: float = 0.0) -> np.ndarray:
    """A crown following the head from the band (row 0) to the top (or `top` of the way up)."""
    e0 = float(np.min(ease(np.zeros_like(phi), phi))) if callable(ease) else float(np.min(ease))
    eb = F.band_elevation(phi, yb, e0)
    u = np.linspace(start, top, rows)
    U, P = np.meshgrid(u, phi, indexing="ij")
    E = eb[None, :] + (PI / 2 - 0.03 - eb[None, :]) * U
    ez = ease(U, P) if callable(ease) else ease
    G = F.point(E, P, ez)
    if shape is not None:
        G = shape(G, U, P)
        G = F.outside(G, 0.002)
    return G


def blocked_crown(F: Fit, ring: np.ndarray, height: float, profile: Callable, top: Callable | None = None,
                  rows: int = 30, cap_rows: int = 14, ease: float = 0.004, round_: float = 0.008) -> np.ndarray:
    """
    A blocked crown from a band ring: side rows rising `height` above the front of the band, each
    ring scaled by `profile(v)` (radius) about the head's vertical axis, then a top closing to the
    middle with `top(r, phi)` its height offset. Never inside the head.
    """
    ax = np.array([F.centre[0], 0, F.centre[2]])
    rel = ring - ax
    rel[:, 1] = 0
    y0 = ring[:, 1]
    ytop = ring[:, 1].max() + height
    rowsp = []
    for v in np.linspace(0, 1, rows):
        s, h = profile(v)
        s = s * (1 - round_ * 6 * (1 - np.sqrt(1 - geom.smoothstep(0.86, 1.0, v) ** 2)) * 0.35)
        p = ax + rel * s
        p[:, 1] = y0 + (ytop - y0) * h
        rowsp.append(p)
    s1, _ = profile(1.0)
    phi = np.arctan2(rel[:, 0], rel[:, 2])
    # The top edge rounded (radius `round_` m) where the sides meet the top.
    k = 0.16
    for w in np.linspace(0, 1, cap_rows + 1)[1:]:
        r = 1 - w
        p = ax + rel * s1 * max(r, 0.002)
        q = np.clip((r - (1 - k)) / k, 0, 1)
        p[:, 1] = ytop + (top(r, phi) if top else 0.0) - round_ * (1 - np.sqrt(1 - q ** 2))
        rowsp.append(p)
    G = np.array(rowsp)
    return F.outside(G, ease)


def brim(ring: np.ndarray, centre: np.ndarray, width: Callable, lift: Callable, rows: int = 14,
         phi: np.ndarray | None = None, inset: float = 0.006) -> np.ndarray:
    """A brim from a ring outwards (horizontally from the head's axis) `width(phi)` wide, `lift(t, phi)` up."""
    rel = ring - centre
    rel[:, 1] = 0
    out = rel / (np.linalg.norm(rel, axis=1, keepdims=True) + 1e-9)
    phi = np.arctan2(rel[:, 0], rel[:, 2]) if phi is None else phi
    w = width(phi)
    G = []
    for t in np.linspace(0, 1, rows):
        p = ring - out * inset * (1 - t) + out * (w * t)[:, None]
        p[:, 1] = p[:, 1] + lift(t, phi)
        G.append(p)
    return np.array(G)


def grid_mesh(G: np.ndarray, wrap: bool = True) -> tuple[np.ndarray, np.ndarray]:
    rows, cols = G.shape[:2]
    return G.reshape(-1, 3), geom.grid_tris(rows, cols, wrap)


def solid(coords: np.ndarray, tris: np.ndarray, thick: float | np.ndarray, flip: bool = False) -> tuple[np.ndarray, np.ndarray]:
    """A sheet given thickness (inwards along its normals) with its open edges walled."""
    if flip:
        tris = tris[:, ::-1]
    n = glb.vertex_normals(coords, tris)
    th = np.broadcast_to(np.asarray(thick, float), (len(coords),))
    inner = coords - n * th[:, None]
    N = len(coords)
    e = np.concatenate([tris[:, [0, 1]], tris[:, [1, 2]], tris[:, [2, 0]]])
    key = np.sort(e, axis=1)
    _, inv, cnt = np.unique(key, axis=0, return_inverse=True, return_counts=True)
    border = e[cnt[inv.ravel()] == 1]
    a, b = border[:, 0], border[:, 1]
    wall = np.concatenate([np.c_[b, a, a + N], np.c_[b, a + N, b + N]])
    return np.vstack([coords, inner]), np.vstack([tris, tris[:, ::-1] + N, wall])


def colours(n: int, v: float | np.ndarray = 1.0) -> np.ndarray:
    v = np.broadcast_to(np.asarray(v, float), (n,))
    return np.repeat(v[:, None], 3, axis=1)


def sheet(parts: Parts, mat, G: np.ndarray, shade: np.ndarray | float = 1.0, thick: float = 0.003,
          wrap: bool = True, flip: bool = False) -> None:
    c, t = grid_mesh(G, wrap)
    k = np.broadcast_to(np.asarray(shade, float), G.shape[:2]).reshape(-1)
    cc, tt = solid(c, t, thick, flip)
    parts.add(mat, cc, tt, colours(len(cc), np.r_[k, k * 0.8]))


def fan_top(G: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Closes a crown grid's last row with a point at its middle."""
    rows, cols = G.shape[:2]
    c = G.reshape(-1, 3)
    top = G[-1].mean(axis=0)
    top[1] = G[-1][:, 1].max() + 0.001
    i = len(c)
    base = (rows - 1) * cols
    k = np.arange(cols)
    t = np.c_[base + k, base + (k + 1) % cols, np.full(cols, i)]
    return np.vstack([c, top]), t


def crown_mesh(parts: Parts, mat, G: np.ndarray, shade, thick: float = 0.003) -> None:
    c, t = grid_mesh(G)
    c2, t2 = fan_top(G)
    t = np.vstack([t, t2])
    k = np.r_[np.broadcast_to(np.asarray(shade, float), G.shape[:2]).reshape(-1), np.asarray(shade).reshape(-1)[-1] if np.ndim(shade) else shade]
    cc, tt = solid(c2, t, thick)
    parts.add(mat, cc, tt, colours(len(cc), np.r_[k, k * 0.75]))


def ring_tube(parts: Parts, mat, ring: np.ndarray, radius: float, shade: float = 1.0, sides: int = 8, flat: float = 1.0) -> None:
    path = np.vstack([ring, ring[:1]])
    c, t = geom.tube(path, radius, sides, caps=False, flat=flat)
    parts.add(mat, c, t, colours(len(c), shade))


def fuzzball(parts: Parts, mat, centre: np.ndarray, r: float, seed: float = 0.0) -> None:
    """A pompom: a sphere roughened with tufts."""
    c, t = geom.sphere(centre, r, 22, 32)
    d = c - centre
    n = d / (np.linalg.norm(d, axis=1, keepdims=True) + 1e-9)
    bump = 0.18 * cloth.noise3(c, r * 0.12, seed) + 0.1 * cloth.noise3(c, r * 0.05, seed + 2)
    c = centre + n * (r * (1 + bump))[:, None]
    parts.add(mat, c, t, colours(len(c), 0.85 + 0.6 * bump))


def knot(parts: Parts, mat, at: np.ndarray, out: np.ndarray, tails: float, width: float, shade: float = 1.0,
         spread: float = 0.5) -> None:
    """A knot (a puffed lump) and two flat tails hanging from it."""
    out = out / np.linalg.norm(out)
    c, t = geom.sphere(at + out * 0.006, 0.016, 10, 14, scale=(1.2, 0.85, 0.8))
    parts.add(mat, c, t, colours(len(c), shade * 0.9))
    side = np.cross([0, 1.0, 0], out)
    side /= np.linalg.norm(side) + 1e-9
    for sx in (-1, 1):
        path = np.array([at + out * 0.008 + side * sx * 0.006 + np.array([0, -0.004, 0]) * k for k in range(1)] +
                        [at + out * (0.012 + 0.006 * k) + side * sx * (0.008 + spread * 0.012 * k) + np.array([0, -tails * k / 5, 0])
                         for k in range(1, 6)])
        w = np.linspace(width, width * 0.8, len(path))
        c, t = geom.tube(path, w, 6, caps=True, flat=0.18, up_hint=out)
        parts.add(mat, c, t, colours(len(c), shade))


def rib(phi: np.ndarray, count: int, depth: float = 0.1) -> np.ndarray:
    return 1 - depth * (0.5 + 0.5 * np.cos(phi * count))


def straw(P: np.ndarray, depth: float = 0.08) -> np.ndarray:
    return 1 + depth * cloth.noise3(P.reshape(-1, 3), 0.004).reshape(P.shape[:-1]) + depth * 0.7 * np.sin(P[..., 1] * 900) * np.sin(
        np.arctan2(P[..., 0], P[..., 2]) * 160)


def knit(P: np.ndarray, phi: np.ndarray, depth: float = 0.06) -> np.ndarray:
    return 1 + depth * cloth.noise3(P.reshape(-1, 3), 0.003).reshape(P.shape[:-1]) - depth * (0.5 + 0.5 * np.cos(phi * 110))


def stitches(u: np.ndarray, at: list[float], width: float = 0.01, depth: float = 0.25) -> np.ndarray:
    s = np.ones_like(u)
    for a in at:
        s = s * (1 - depth * (np.abs(u - a) < width))
    return s


def ring_of(G: np.ndarray, row: int = 0) -> np.ndarray:
    return G[row].copy()


# ---------------------------------------------------------------------------------------------
# Hats.

A, B_, GLOSS = cloth.TINT_A, cloth.TINT_B, cloth.TINT_A_SHINY


def _cap_crown(F: Fit, phi, structured: float = 0.0):
    yb = band_y(F, phi, F.brow + 0.03, F.ear_top + 0.01, F.eye + 0.0)

    def shape(G, U, P):
        if structured:
            # A structured front: the front panels stand up off the forehead.
            fr = np.clip(np.cos(P), 0, 1) ** 2 * np.sin(np.clip(U, 0, 1) * PI) * structured
            G = G + np.array([0, 0.4, 1.0]) * (fr * 0.012)[..., None]
        return G
    return snug_crown(F, phi, yb, 0.004, 30, 1.0, shape), yb


def _panel_shade(U, P, n: int = 6):
    seams = np.ones_like(U)
    for k in range(n):
        a = -PI + (k + 0.5) * 2 * PI / n
        seams = seams * (1 - 0.3 * (np.abs(np.angle(np.exp(1j * (P - a)))) < 0.012))
    return seams * stitches(U, [0.05, 0.08], 0.006, 0.15)


def _peak(F: Fit, G, width: float, droop: float, curve: float, rows: int = 12):
    ph = np.linspace(-1.35, 1.35, 49)
    row = G[0]
    allphi = np.arctan2(row[:, 0] - F.centre[0], row[:, 2] - F.centre[2])
    ring = np.stack([np.interp(ph, allphi[np.argsort(allphi)], row[np.argsort(allphi), k]) for k in range(3)], -1)
    win = np.clip(np.cos(ph / 1.35 * PI / 2), 0, 1) ** 0.55
    return brim(ring, F.centre, lambda p: width * win, lambda t, p: -droop * t ** 1.5 - curve * (np.sin(p) ** 2) * t, rows, ph, inset=0.004)


def hat_cap(F: Fit, P: Parts, snap: bool = False):
    phi = azimuths()
    G, yb = _cap_crown(F, phi, 1.0 if snap else 0.4)
    U = np.linspace(0, 1, G.shape[0])[:, None] * np.ones_like(phi)[None]
    PP = np.ones_like(U) * phi[None]
    shade = _panel_shade(U, PP) * knit(G, PP, 0.03)
    back = (np.abs(PP) > PI - 0.35) & (U < 0.16)
    if snap:
        shade = np.where(back, 0.25, shade)
    crown_mesh(P, A, G, shade, 0.003)
    top = G[-1].mean(axis=0) + np.array([0, 0.003, 0])
    c, t = geom.sphere(top, 0.007, 8, 12, scale=(1, 0.5, 1))
    P.add(A, c, t, colours(len(c), 0.95))
    pk = _peak(F, G, 0.075 if not snap else 0.08, 0.004 if snap else 0.016, 0.0 if snap else 0.014)
    tt = np.linspace(0, 1, pk.shape[0])[:, None] * np.ones(pk.shape[1])[None]
    sheet(P, B_ if snap else A, pk, stitches(tt, [0.55, 0.7, 0.85], 0.02, 0.12), 0.004, wrap=False)
    if snap:
        for sx in np.linspace(-0.03, 0.03, 5):
            p = F.point(np.array(np.interp(PI, phi, F.band_elevation(phi, yb, 0.004)) + 0.06), np.array(PI - sx * 4), 0.006)
            c, t = geom.sphere(p, 0.0032, 6, 8)
            P.add(cloth.WHITE, c, t, colours(len(c)))


def hat_snapback(F, P):
    hat_cap(F, P, snap=True)


def hat_visor(F: Fit, P: Parts):
    phi = azimuths()
    yb = band_y(F, phi, F.brow + 0.025, F.ear_top + 0.012, F.eye + 0.005)
    G = snug_crown(F, phi, yb, 0.003, 6, 0.16)
    U = np.linspace(0, 1, G.shape[0])[:, None] * np.ones_like(phi)[None]
    sheet(P, A, G, stitches(U, [0.1, 0.9], 0.08, 0.12), 0.004)
    pk = _peak(F, G, 0.07, 0.012, 0.012)
    sheet(P, B_, pk, 1.0, 0.004, wrap=False)


def hat_beanie(F: Fit, P: Parts, bobble: bool = False):
    phi = azimuths(144)
    yb = band_y(F, phi, F.brow + 0.012, F.eye + 0.012, F.eye - 0.025)
    cuff = 0.24

    def ease(U, Ph):
        return 0.004 + 0.0045 * (U < cuff) + 0.004 * geom.smoothstep(0.5, 1.0, U)

    def shape(G, U, Ph):
        lift = 0.012 * geom.smoothstep(0.55, 1.0, U)
        return G + np.array([0, 1.0, 0]) * lift[..., None] + np.array([0, 0, -1.0]) * (0.008 * geom.smoothstep(0.6, 1.0, U))[..., None]
    G = snug_crown(F, phi, yb, ease, 40, 1.0, shape)
    U = np.linspace(0, 1, G.shape[0])[:, None] * np.ones_like(phi)[None]
    PP = np.ones_like(U) * phi[None]
    ribbed = np.where(U < cuff, rib(PP, 72, 0.22), knit(G, PP, 0.08))
    fold = 1 - 0.35 * (np.abs(U - cuff) < 0.012)
    # The crown gathers into the top.
    gathers = 1 - 0.12 * geom.smoothstep(0.82, 1.0, U) * (0.5 + 0.5 * np.cos(PP * 6))
    crown_mesh(P, A, G, ribbed * fold * gathers, 0.004)
    if bobble:
        top = G[-1].mean(axis=0) + np.array([0, 0.03, -0.004])
        fuzzball(P, B_, top, 0.034)


def hat_bobble(F, P):
    hat_beanie(F, P, bobble=True)


def hat_trapper(F: Fit, P: Parts):
    phi = azimuths(144)
    side = F.ear_lobe - 0.03
    yb = band_y(F, phi, F.brow + 0.015, side, F.ear_lobe - 0.012)
    G = snug_crown(F, phi, yb, lambda U, Ph: 0.008 + 0.004 * (U < 0.1), 40)
    U = np.linspace(0, 1, G.shape[0])[:, None] * np.ones_like(phi)[None]
    PP = np.ones_like(U) * phi[None]
    quilt = 1 - 0.18 * (np.abs(np.sin(U * 26)) < 0.15)
    crown_mesh(P, A, G, quilt * knit(G, PP, 0.03), 0.005)
    # Fur round the face and the flaps' edges.
    ring = G[0] + (G[0] - F.centre) * np.array([1, 0, 1]) * 0.03
    path = np.vstack([ring, ring[:1]])
    c, t = geom.tube(path, 0.012, 12, caps=False)
    d = c - np.repeat(path, 12, axis=0)[: len(c)]
    c = c + d * (0.35 * cloth.noise3(c, 0.003))[:, None]
    P.add(B_, c, t, colours(len(c), 0.9 + 0.4 * cloth.noise3(c, 0.002)))
    # Chin ties.
    for sx in (-1, 1):
        i = np.argmin(np.abs(phi - sx * PI / 2))
        p0 = G[0][i]
        path = np.array([p0, p0 + np.array([-sx * 0.005, -0.03, 0.01]), p0 + np.array([-sx * 0.01, -0.06, 0.02])])
        c, t = geom.tube(path, 0.0025, 6)
        P.add(A, c, t, colours(len(c), 0.8))


def hat_headband(F: Fit, P: Parts):
    phi = azimuths(144)
    yb = band_y(F, phi, F.brow + 0.012, F.eye + 0.02, F.eye - 0.005)
    G = snug_crown(F, phi, yb, 0.003, 8, 0.26)
    U = np.linspace(0, 1, G.shape[0])[:, None] * np.ones_like(phi)[None]
    PP = np.ones_like(U) * phi[None]
    stripe = np.where(np.abs(U - 0.5 * 0.26) < 0.03, 0.0, 1.0)
    c, t = grid_mesh(G)
    k = rib(PP, 160, 0.12).reshape(-1)
    cc, tt = solid(c, t, 0.005)
    P.add(A, cc, tt, colours(len(cc), np.r_[k, k]))
    # A woven stripe round the middle.
    mid = G[G.shape[0] // 2] + (G[G.shape[0] // 2] - F.centre) * 0.02
    ring_tube(P, B_, mid, 0.0035, 1.0, 6, 0.35)
    _ = stripe


def hat_tiara(F: Fit, P: Parts):
    ph = np.linspace(-1.75, 1.75, 90)
    yb = band_y(F, ph, F.brow + 0.06, F.ear_top + 0.035, F.ear_top)
    e = F.band_elevation(ph, yb, 0.002)
    ring = F.point(e, ph, 0.003)
    c, t = geom.tube(ring, 0.0022, 8, caps=True)
    P.add(cloth.GOLD, c, t, colours(len(c)))
    # Points rising to the front, each with a stone.
    for k, a in enumerate(np.linspace(-1.1, 1.1, 11)):
        i = np.argmin(np.abs(ph - a))
        base = ring[i]
        out = (base - F.centre)
        out /= np.linalg.norm(out)
        up = np.array([0, 1.0, 0]) * 0.8 + out * 0.2
        h = 0.012 + 0.03 * np.cos(a / 1.1 * PI / 2) ** 2
        tip = base + up * h
        side = np.cross(up, out)
        side /= np.linalg.norm(side)
        path = np.array([base - side * 0.007, base + up * h * 0.4 - side * 0.0035, tip, base + up * h * 0.4 + side * 0.0035, base + side * 0.007])
        c, t = geom.tube(path, 0.0012, 6, caps=True)
        P.add(cloth.GOLD, c, t, colours(len(c)))
        g = base + up * h * 0.45 + out * 0.002
        c, t = geom.sphere(g, 0.0024 + 0.0018 * (k == 5), 8, 10)
        P.add(GLOSS, c, t, colours(len(c)))
        c, t = geom.sphere(tip, 0.0014, 6, 8)
        P.add(cloth.STEEL, c, t, colours(len(c)))


def _scarf_shade(G, U, PP, pattern: bool = True):
    s = 1 + 0.06 * cloth.noise3(G.reshape(-1, 3), 0.01).reshape(U.shape)
    if pattern:
        # Paisley-ish dots in a diagonal lattice.
        q = np.sin(PP * 18 + U * 30) * np.sin(PP * 18 - U * 30)
        s = s * (1 - 0.0 * q)
    return s


def _scarf_trim(G, U, PP) -> np.ndarray:
    q = np.sin(PP * 14 + U * 26) * np.sin(PP * 14 - U * 26)
    return (q > 0.55) | (np.abs(U - 0.03) < 0.02)


def _two_tone(P: Parts, G: np.ndarray, mask: np.ndarray, shade, thick: float, close: bool = True) -> None:
    """A crown in tint_a with `mask`ed quads in tint_b."""
    shade = np.broadcast_to(np.asarray(shade, float), G.shape[:2])
    c, t = grid_mesh(G)
    if close:
        c, t2 = fan_top(G)
        t = np.vstack([grid_mesh(G)[1], t2])
    k = np.r_[np.asarray(shade).reshape(-1), np.asarray(shade).reshape(-1)[-1]] if close else np.asarray(shade).reshape(-1)
    cc, tt = solid(c, t, thick)
    m = np.r_[mask.reshape(-1), False] if close else mask.reshape(-1)
    mm = np.r_[m, m]
    tri_b = mm[tt].all(1)
    kk = np.r_[k, k * 0.8]
    P.add(A, cc, tt[~tri_b], colours(len(cc), kk))
    P.add(B_, cc, tt[tri_b], colours(len(cc), kk))


def hat_bandana(F: Fit, P: Parts):
    phi = azimuths(144)
    yb = band_y(F, phi, F.brow + 0.02, F.ear_top + 0.004, F.eye - 0.03)
    G = snug_crown(F, phi, yb, 0.0025, 36)
    U = np.linspace(0, 1, G.shape[0])[:, None] * np.ones_like(phi)[None]
    PP = np.ones_like(U) * phi[None]
    # Creases from the knot at the back.
    crease = 1 - 0.12 * np.abs(np.sin(PP * 9)) * geom.smoothstep(1.8, PI, np.abs(PP)) * geom.smoothstep(0.6, 0.0, U)
    _two_tone(P, G, _scarf_trim(G, U, PP), _scarf_shade(G, U, PP) * crease, 0.0025)
    i = np.argmin(np.abs(np.abs(phi) - PI))
    at = G[0][i] + np.array([0, 0.01, 0])
    knot(P, A, at, np.array([0, -0.1, -1.0]), 0.07, 0.012)


def hat_headscarf(F: Fit, P: Parts):
    phi = azimuths(144)
    yb = band_y(F, phi, F.brow + 0.014, F.ear_lobe - 0.005, F.ear_lobe - 0.06)
    G = snug_crown(F, phi, yb, lambda U, Ph: 0.005 + 0.012 * geom.smoothstep(0.4, 0.0, U) * geom.smoothstep(0.9, PI, np.abs(Ph)), 40)
    U = np.linspace(0, 1, G.shape[0])[:, None] * np.ones_like(phi)[None]
    PP = np.ones_like(U) * phi[None]
    folds = 1 - 0.14 * np.abs(np.sin(PP * 7 + U * 3)) * geom.smoothstep(0.5, 0.0, U)
    hem = (U < 0.035)
    q = np.sin(PP * 10 + U * 18) * np.sin(PP * 10 - U * 18)
    _two_tone(P, G, hem | (q > 0.7), folds * _scarf_shade(G, U, PP), 0.003)
    i = np.argmin(np.abs(np.abs(phi) - PI))
    at = G[0][i] + np.array([0, 0.015, -0.006])
    knot(P, A, at, np.array([0, -0.3, -1.0]), 0.11, 0.022, spread=0.8)


def _fedora_like(F: Fit, P: Parts, height: float, width: float, crease: float, pinch: float, snap: float,
                 curl: float, band_w: float, straw_: bool = False, band_mat=None, shine: bool = False,
                 flat_brim: bool = False, top_k: float = 0.86):
    phi = azimuths(128)
    yb = band_y(F, phi, F.brow + 0.034, F.ear_top + 0.016, F.eye + 0.006)
    ring = F.point(F.band_elevation(phi, yb, 0.006), phi, 0.006)

    def profile(v):
        return 1 - (1 - top_k) * v ** 1.6, v

    def top(r, ph):
        # A crease front to back and pinches at the front.
        x = np.sin(ph) * r
        dent = -crease * np.clip(1 - (np.abs(x) / 0.045) ** 2, 0, 1) * geom.smoothstep(0.0, 0.5, 1 - r) * (np.cos(ph) > -2)
        pin = -pinch * np.exp(-((ph - 0.5) ** 2 + 0.0) / 0.08) * geom.smoothstep(0.3, 1.0, r) - pinch * np.exp(-((ph + 0.5) ** 2) / 0.08) * geom.smoothstep(0.3, 1.0, r)
        return dent + pin + 0.006 * (1 - r ** 2)
    G = blocked_crown(F, ring, height, profile, top, 28, 14, 0.006)
    U = np.linspace(0, 1, G.shape[0])[:, None] * np.ones_like(phi)[None]
    PP = np.ones_like(U) * phi[None]
    shade = straw(G) if straw_ else 1 + 0.04 * cloth.noise3(G.reshape(-1, 3), 0.01).reshape(U.shape)
    side_rows = 28
    band = (U * (G.shape[0] - 1) < side_rows * band_w)
    mat = GLOSS if shine else A
    c, t = grid_mesh(G)
    c2, t2 = fan_top(G)
    tt = np.vstack([t, t2])
    k = np.r_[shade.reshape(-1), 1.0]
    cc, tri = solid(c2, tt, 0.003)
    m = np.r_[band.reshape(-1), False]
    mm = np.r_[m, m]
    tb = mm[tri].all(1)
    kk = np.r_[k, k * 0.8]
    P.add(mat, cc, tri[~tb], colours(len(cc), kk))
    P.add(band_mat or B_, cc, tri[tb], colours(len(cc), kk))
    if band_w:
        bow_i = np.argmin(np.abs(phi - 1.9))
        p = G[int(side_rows * band_w * 0.5)][bow_i]
        out = p - F.centre
        out[1] = 0
        out /= np.linalg.norm(out)
        c, t = geom.box(p + out * 0.003, (0.004, 0.016, 0.018), None)
        c = p + out * 0.003 + (c - (p + out * 0.003)) @ np.array([[out[2], 0, -out[0]], [0, 1, 0], [out[0], 0, out[2]]])
        P.add(band_mat or B_, c, t, colours(len(c), 0.9))

    def lift(t, ph):
        if flat_brim:
            return 0.0 * t
        front = np.cos(ph)
        return t ** 1.6 * (-snap * np.clip(front, 0, 1) ** 2 + snap * 0.6 * np.clip(-front, 0, 1) ** 2 + curl * np.sin(ph) ** 2)
    br = brim(G[0], F.centre, lambda ph: width * (1 + 0.08 * np.cos(ph) ** 2), lift, 16)
    tt = np.linspace(0, 1, br.shape[0])[:, None] * np.ones(br.shape[1])[None]
    bshade = (straw(br) if straw_ else 1.0) * stitches(tt, [0.96], 0.03, 0.2)
    sheet(P, mat, br, bshade, 0.0035)
    # A rolled edge.
    ring_tube(P, mat, br[-1], 0.0022, 0.9, 6)


def hat_fedora(F, P):
    _fedora_like(F, P, 0.105, 0.058, 0.034, 0.016, 0.02, 0.006, 0.28)


def hat_panama(F, P):
    _fedora_like(F, P, 0.095, 0.064, 0.028, 0.014, 0.012, 0.004, 0.24, straw_=True, band_mat=cloth.BLACK)


def hat_cowboy(F, P):
    _fedora_like(F, P, 0.125, 0.085, 0.04, 0.02, 0.01, 0.05, 0.16, top_k=0.82)


def hat_boater(F, P):
    _fedora_like(F, P, 0.062, 0.058, 0.0, 0.0, 0.0, 0.0, 0.45, straw_=True, flat_brim=True, top_k=0.98)


def hat_tophat(F, P):
    phi = azimuths(128)
    yb = band_y(F, phi, F.brow + 0.034, F.ear_top + 0.016, F.eye + 0.006)
    ring = F.point(F.band_elevation(phi, yb, 0.006), phi, 0.006)
    G = blocked_crown(F, ring, 0.165, lambda v: (1 + 0.06 * v ** 2, v), lambda r, ph: 0.0 * r, 30, 10, 0.006)
    U = np.linspace(0, 1, G.shape[0])[:, None] * np.ones_like(phi)[None]
    band = U * (G.shape[0] - 1) < 30 * 0.22
    _gl_two(P, G, band, 1 + 0.03 * np.cos(np.ones_like(U) * phi[None] * 2))
    br = brim(G[0], F.centre, lambda ph: 0.045 * (1 - 0.15 * np.cos(ph) ** 2),
              lambda t, ph: t ** 2 * (0.022 * np.sin(ph) ** 2 - 0.004 * np.cos(ph) ** 2), 14)
    sheet(P, GLOSS, br, 0.95, 0.0035)
    ring_tube(P, GLOSS, br[-1], 0.002, 0.9, 6)


def _gl_two(P: Parts, G, band, shade):
    shade = np.broadcast_to(np.asarray(shade, float), G.shape[:2])
    c, t = grid_mesh(G)
    c2, t2 = fan_top(G)
    tt = np.vstack([t, t2])
    k = np.r_[np.asarray(shade).reshape(-1), 1.0]
    cc, tri = solid(c2, tt, 0.003)
    m = np.r_[band.reshape(-1), False]
    mm = np.r_[m, m]
    tb = mm[tri].all(1)
    kk = np.r_[k, k * 0.8]
    P.add(GLOSS, cc, tri[~tb], colours(len(cc), kk))
    P.add(B_, cc, tri[tb], colours(len(cc), kk))


def hat_bowler(F, P):
    phi = azimuths(128)
    yb = band_y(F, phi, F.brow + 0.034, F.ear_top + 0.016, F.eye + 0.006)
    ring = F.point(F.band_elevation(phi, yb, 0.006), phi, 0.006)
    G = blocked_crown(F, ring, 0.06, lambda v: (1 + 0.04 * np.sin(v * PI * 0.6) - 0.05 * v ** 3, v),
                      lambda r, ph: 0.04 * (1 - r ** 2) ** 0.7, 20, 16, 0.006)
    U = np.linspace(0, 1, G.shape[0])[:, None] * np.ones_like(phi)[None]
    _gl_two(P, G, U * (G.shape[0] - 1) < 20 * 0.25, 1.0)
    br = brim(G[0], F.centre, lambda ph: 0.034 + 0.008 * np.cos(ph) ** 2,
              lambda t, ph: t ** 2 * (0.02 * np.sin(ph) ** 2 - 0.003), 12)
    sheet(P, GLOSS, br, 0.95, 0.003)
    ring_tube(P, GLOSS, br[-1], 0.0024, 0.9, 6)


def hat_sunhat(F, P):
    phi = azimuths(160)
    yb = band_y(F, phi, F.brow + 0.032, F.ear_top + 0.014, F.eye + 0.0)
    ring = F.point(F.band_elevation(phi, yb, 0.008), phi, 0.008)
    G = blocked_crown(F, ring, 0.07, lambda v: (1 - 0.1 * v ** 2, v), lambda r, ph: 0.025 * (1 - r ** 2), 18, 14, 0.008)
    U = np.linspace(0, 1, G.shape[0])[:, None] * np.ones_like(phi)[None]
    c, t = grid_mesh(G)
    c2, t2 = fan_top(G)
    tt = np.vstack([t, t2])
    sh = straw(G)
    k = np.r_[sh.reshape(-1), 1.0]
    cc, tri = solid(c2, tt, 0.003)
    m = np.r_[(U * (G.shape[0] - 1) < 18 * 0.3).reshape(-1), False]
    mm = np.r_[m, m]
    tb = mm[tri].all(1)
    P.add(A, cc, tri[~tb], colours(len(cc), np.r_[k, k * 0.8]))
    P.add(B_, cc, tri[tb], colours(len(cc), np.r_[k, k * 0.8]))
    br = brim(G[0], F.centre, lambda ph: 0.12 + 0.0 * ph,
              lambda t, ph: -0.035 * t ** 1.8 + 0.012 * np.sin(ph * 5 + 0.4) * t ** 2 + 0.01 * np.cos(ph) * t, 20)
    sheet(P, A, br, straw(br), 0.003)
    ring_tube(P, A, br[-1], 0.002, 0.85, 6)
    # A ribbon bow at the back.
    i = np.argmin(np.abs(np.abs(phi) - PI))
    knot(P, B_, G[2][i], np.array([0, 0, -1.0]), 0.05, 0.012, spread=0.4)


def hat_bucket(F, P):
    phi = azimuths(128)
    yb = band_y(F, phi, F.brow + 0.032, F.ear_top + 0.012, F.eye + 0.0)
    ring = F.point(F.band_elevation(phi, yb, 0.006), phi, 0.006)
    G = blocked_crown(F, ring, 0.07, lambda v: (1 - 0.12 * v, v), lambda r, ph: 0.006 * (1 - r ** 2), 18, 12, 0.006)
    U = np.linspace(0, 1, G.shape[0])[:, None] * np.ones_like(phi)[None]
    sh = stitches(U, [0.25, 0.5, 0.75], 0.012, 0.15) * (1 + 0.05 * cloth.noise3(G.reshape(-1, 3), 0.008).reshape(U.shape))
    crown_mesh(P, A, G, sh, 0.003)
    br = brim(G[0], F.centre, lambda ph: 0.052 + 0 * ph, lambda t, ph: -0.028 * t + 0.003 * np.sin(ph * 4) * t, 12)
    tt = np.linspace(0, 1, br.shape[0])[:, None] * np.ones(br.shape[1])[None]
    sheet(P, A, br, stitches(tt, [0.2, 0.4, 0.6, 0.8], 0.02, 0.18), 0.003)
    # Eyelets.
    for s_ in (-1, 1):
        i = np.argmin(np.abs(phi - s_ * 1.5))
        p = G[10][i]
        n = p - F.centre
        n /= np.linalg.norm(n)
        c, t = geom.torus(p, n, 0.004, 0.0012, 12, 5)
        P.add(cloth.STEEL, c, t, colours(len(c)))


def hat_flatcap(F, P):
    phi = azimuths(144)
    yb = band_y(F, phi, F.brow + 0.03, F.ear_top + 0.01, F.eye + 0.002)

    def shape(G, U, Ph):
        # Flat on top and pulled forwards over the peak.
        t = geom.smoothstep(0.25, 1.0, U)
        y0 = G[0, :, 1].max()
        G = G.copy()
        G[..., 1] = np.where(G[..., 1] > y0 + 0.035, y0 + 0.035 + (G[..., 1] - y0 - 0.035) * 0.35, G[..., 1])
        G[..., 2] = G[..., 2] + 0.03 * t * (0.4 + 0.6 * np.clip(np.cos(Ph), 0, 1))
        G[..., 0] = G[..., 0] * (1 + 0.06 * t)
        return G
    G = snug_crown(F, phi, yb, 0.005, 30, 1.0, shape)
    U = np.linspace(0, 1, G.shape[0])[:, None] * np.ones_like(phi)[None]
    X, Z = G[..., 0], G[..., 2]
    tweed = 1 - 0.16 * ((np.sin(X * 260) > 0.6) | (np.sin(Z * 260) > 0.6)) + 0.06 * cloth.noise3(G.reshape(-1, 3), 0.002).reshape(U.shape)
    crown_mesh(P, A, G, tweed, 0.003)
    pk = _peak(F, G, 0.042, 0.012, 0.006, 8)
    sheet(P, A, pk, 0.85, 0.004, wrap=False)
    top = G[-1].mean(axis=0) + np.array([0, 0.002, 0])
    c, t = geom.sphere(top, 0.005, 6, 10, scale=(1, 0.4, 1))
    P.add(A, c, t, colours(len(c), 0.8))


def hat_beret(F, P):
    phi = azimuths(144)
    yb = band_y(F, phi, F.brow + 0.04, F.ear_top + 0.022, F.eye + 0.015)
    ring = F.point(F.band_elevation(phi, yb, 0.004), phi, 0.004)

    def profile(v):
        return 1 + 0.42 * np.sin(np.clip(v, 0, 1) * PI * 0.62), v
    G = blocked_crown(F, ring, 0.05, profile, lambda r, ph: 0.012 * (1 - r ** 2), 16, 16, 0.004)
    # Tilt to the right and forwards.
    ang = -0.22
    ctr = F.centre + np.array([0, 0.05, 0])
    Rm = np.array([[np.cos(ang), -np.sin(ang), 0], [np.sin(ang), np.cos(ang), 0], [0, 0, 1]])
    G = (G - ctr) @ Rm.T + ctr
    G = F.outside(G, 0.004)
    U = np.linspace(0, 1, G.shape[0])[:, None] * np.ones_like(phi)[None]
    PP = np.ones_like(U) * phi[None]
    crown_mesh(P, A, G, knit(G, PP, 0.04) * (1 - 0.25 * (U < 0.1)), 0.004)
    top = G[-1].mean(axis=0)
    c, t = geom.tube(np.array([top, top + np.array([0.002, 0.01, 0])]), 0.0025, 6)
    P.add(A, c, t, colours(len(c), 0.8))


def hat_hardhat(F, P, chef: bool = False):
    phi = azimuths(128)
    yb = band_y(F, phi, F.brow + 0.03, F.ear_top + 0.012, F.eye + 0.0)
    G = snug_crown(F, phi, yb, 0.02, 30)
    G = G + np.array([0, 0.008, 0]) * np.linspace(0, 1, G.shape[0])[:, None, None]
    U = np.linspace(0, 1, G.shape[0])[:, None] * np.ones_like(phi)[None]
    PP = np.ones_like(U) * phi[None]
    # A ridge front to back.
    x = np.sin(PP) * (1 - U)
    ridge = np.exp(-(x / 0.05) ** 2) * geom.smoothstep(0.3, 0.7, U)
    G = G + (G - F.centre) / np.linalg.norm(G - F.centre, axis=-1, keepdims=True) * (0.007 * ridge)[..., None]
    crown_mesh(P, GLOSS, G, 1 - 0.1 * (np.abs(np.abs(x) - 0.03) < 0.004) * (U > 0.3), 0.004)
    br = brim(G[0], F.centre, lambda ph: 0.022 + 0.022 * np.clip(np.cos(ph), 0, 1) ** 2, lambda t, ph: -0.008 * t, 8)
    sheet(P, GLOSS, br, 0.95, 0.004)
    ring_tube(P, GLOSS, br[-1], 0.003, 0.9, 6)
    # The suspension band inside.
    ring_tube(P, cloth.BLACK, F.point(F.band_elevation(phi, yb, 0.004), phi, 0.005), 0.004, 1.0, 6, 0.4)


def hat_helmet(F, P):
    phi = azimuths(144)
    yb = band_y(F, phi, F.brow + 0.03, F.ear_top + 0.02, F.eye - 0.01)

    def shape(G, U, Ph):
        back = np.clip(-np.cos(Ph), 0, 1) ** 2 * geom.smoothstep(0.0, 0.5, U) * geom.smoothstep(1.0, 0.5, U)
        return G + np.array([0, -0.2, -1.0]) * (0.03 * back)[..., None]
    G = snug_crown(F, phi, yb, 0.014, 34, 1.0, shape)
    U = np.linspace(0, 1, G.shape[0])[:, None] * np.ones_like(phi)[None]
    PP = np.ones_like(U) * phi[None]
    # Vents: rounded slots running front to back, either side of the middle.
    vents = np.zeros_like(U, dtype=bool)
    for a in (-0.95, -0.55, -0.18, 0.18, 0.55, 0.95):
        vents |= (np.abs(PP - a * (1 - 0.35 * U)) < 0.08 * np.sin(np.clip((U - 0.32) / 0.45, 0, 1) * PI) ** 0.5) & (U > 0.32) & (U < 0.77)
    shell = np.where(vents, 0.08, 1.0)
    _two_tone(P, G, (np.abs(PP) > 2.2) & (U < 0.5), shell, 0.018)
    # Straps under the chin.
    for sx in (-1, 1):
        i_f = np.argmin(np.abs(phi - sx * 1.25))
        i_b = np.argmin(np.abs(phi - sx * 1.95))
        y_ = F.ear_lobe - 0.01
        chin = np.array([F.centre[0], F.chin - 0.02, F.centre[2] + 0.055])
        for i in (i_f, i_b):
            p0 = G[0][i]
            mid = np.array([sx * 0.065, y_, F.centre[2] + 0.02])
            path = np.array([p0, (p0 + mid) / 2 + np.array([sx * 0.006, 0, 0]), mid, (mid + chin) / 2 + np.array([sx * 0.01, 0, 0]), chin])
            c, t = geom.tube(path, 0.004, 6, caps=True, flat=0.25)
            P.add(cloth.BLACK, c, t, colours(len(c), 0.9))
    c, t = geom.box(np.array([F.centre[0], F.chin - 0.022, F.centre[2] + 0.055]), (0.02, 0.012, 0.008))
    P.add(cloth.BLACK, c, t, colours(len(c), 0.6))


def hat_sailor(F, P):
    phi = azimuths(128)
    yb = band_y(F, phi, F.brow + 0.036, F.ear_top + 0.02, F.eye + 0.008)
    ring = F.point(F.band_elevation(phi, yb, 0.005), phi, 0.005)
    G = blocked_crown(F, ring, 0.04, lambda v: (1 - 0.06 * v, v), lambda r, ph: 0.02 * (1 - r ** 2), 14, 12, 0.005)
    U = np.linspace(0, 1, G.shape[0])[:, None] * np.ones_like(phi)[None]
    crown_mesh(P, A, G, stitches(U, [0.4, 0.7], 0.02, 0.12), 0.003)
    # The upturned brim, stitched round.
    br = brim(G[0], F.centre, lambda ph: 0.02 + 0 * ph, lambda t, ph: 0.05 * t, 10)
    tt = np.linspace(0, 1, br.shape[0])[:, None] * np.ones(br.shape[1])[None]
    sheet(P, A, br, stitches(tt, [0.2, 0.35, 0.5, 0.65, 0.8], 0.03, 0.15), 0.003)
    ring_tube(P, A, br[-1], 0.0025, 0.95, 6)


def hat_party(F, P):
    top_e = 1.25
    base_c = F.point(np.array(top_e), np.array(0.3), 0.0)
    up = (base_c - F.centre)
    up /= np.linalg.norm(up)
    side = np.cross(up, [0, 0, 1.0])
    side /= np.linalg.norm(side)
    fwd = np.cross(side, up)
    rows = 26
    ang = np.linspace(-PI, PI, 64, endpoint=False)
    G = []
    for v in np.linspace(0, 1, rows):
        r = 0.055 * (1 - v)
        p = base_c - up * 0.012 + up * 0.17 * v + (np.cos(ang)[:, None] * side + np.sin(ang)[:, None] * fwd) * max(r, 0.0006)
        G.append(p)
    G = np.array(G)
    G[:2] = F.outside(G[:2], 0.002)
    V = np.linspace(0, 1, rows)[:, None] * np.ones_like(ang)[None]
    Ang = np.ones_like(V) * ang[None]
    stripes = np.sin(Ang * 3 + V * 18) > 0.3
    _two_tone(P, G, stripes, 1.0, 0.002, close=False)
    fuzzball(P, B_, base_c - up * 0.012 + up * 0.175, 0.016, 1.0)
    # Elastic under the chin.
    for sx in (-1, 1):
        a = G[0][np.argmin(np.abs(ang - (PI / 2 if sx > 0 else -PI / 2)))]
        chin = np.array([0, F.chin - 0.012, F.centre[2] + 0.05])
        mid = np.array([sx * 0.072, F.eye - 0.02, F.centre[2] + 0.01])
        c, t = geom.tube(np.array([a, (a + mid) / 2 + np.array([sx * 0.02, 0, 0]), mid, chin]), 0.0009, 5)
        P.add(cloth.BLACK, c, t, colours(len(c)))


def hat_chefhat(F, P):
    phi = azimuths(160)
    yb = band_y(F, phi, F.brow + 0.03, F.ear_top + 0.014, F.eye + 0.0)
    ring = F.point(F.band_elevation(phi, yb, 0.005), phi, 0.005)

    def profile(v):
        h = v
        s = np.where(v < 0.3, 1.0, 1 + 0.35 * geom.smoothstep(0.3, 0.6, v) * (1 - 0.3 * geom.smoothstep(0.8, 1.0, v)))
        return s, h
    G = blocked_crown(F, ring, 0.165, profile, lambda r, ph: 0.035 * (1 - r ** 2) ** 0.6 + 0.006 * np.cos(ph * 12) * r, 34, 16, 0.005)
    U = np.linspace(0, 1, G.shape[0])[:, None] * np.ones_like(phi)[None]
    PP = np.ones_like(U) * phi[None]
    # Pleats in the puff.
    pleat = geom.smoothstep(0.3 * 34 / 50, 0.5 * 34 / 50, U)
    d = G - F.centre
    d[..., 1] = 0
    d /= np.linalg.norm(d, axis=-1, keepdims=True) + 1e-9
    G = G + d * (0.006 * np.cos(PP * 24) * pleat)[..., None]
    sh = 1 - 0.18 * (0.5 - 0.5 * np.cos(PP * 24)) * pleat - 0.25 * (np.abs(U - 0.3 * 34 / 50) < 0.012)
    crown_mesh(P, A, G, sh, 0.003)


def hat_cowboy_(F, P):  # pragma: no cover (alias kept for clarity)
    hat_cowboy(F, P)


HATS: dict[str, tuple[str, Callable, str]] = {
    # id: (name, builder, hair under it)
    "cap": ("Cap", hat_cap, "hat"),
    "beanie": ("Beanie", hat_beanie, "hat"),
    "sunhat": ("Sun hat", hat_sunhat, "hat"),
    "helmet": ("Cycle helmet", hat_helmet, "hat"),
    "bucket": ("Bucket hat", hat_bucket, "hat"),
    "fedora": ("Fedora", hat_fedora, "hat"),
    "flatcap": ("Flat cap", hat_flatcap, "hat"),
    "beret": ("Beret", hat_beret, "hat"),
    "hardhat": ("Hard hat", hat_hardhat, "hat"),
    "tophat": ("Top hat", hat_tophat, "hat"),
    "bandana": ("Bandana", hat_bandana, "hat"),
    "snapback": ("Snapback", hat_snapback, "hat"),
    "visor": ("Sun visor", hat_visor, "hat"),
    "panama": ("Panama", hat_panama, "hat"),
    "cowboy": ("Cowboy hat", hat_cowboy, "hat"),
    "bobble": ("Bobble hat", hat_bobble, "hat"),
    "trapper": ("Trapper hat", hat_trapper, "hat"),
    "headband": ("Headband", hat_headband, "hat"),
    "headscarf": ("Headscarf", hat_headscarf, "none"),
    "bowler": ("Bowler", hat_bowler, "hat"),
    "boater": ("Boater", hat_boater, "hat"),
    "sailor": ("Sailor hat", hat_sailor, "hat"),
    "party": ("Party hat", hat_party, "hat"),
    "tiara": ("Tiara", hat_tiara, "hat"),
    "chefhat": ("Chef's hat", hat_chefhat, "hat"),
}


def hat_nodes(build: str, hat_id: str) -> list[glb.Node]:
    F = fit(build)
    P = Parts()
    HATS[hat_id][1](F, P)
    return P.nodes(F)
