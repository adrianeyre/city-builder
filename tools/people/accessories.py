"""
Neckwear, bags, wristwear and gloves.

Neckwear and bags lie on whatever is under them: a support surface `S` (per vertex of the build's
body base) that is the bare body, or the envelope of a class of tops (fitted, shirts, knits,
jackets, bulky coats). The pieces made over each class are written once and shared by every top of
the class as `<segment>~<top>` variants, so a chain lies on a T-shirt and on a parka alike.

Wristwear fits the bare forearm above the wrist (long sleeves cover the wrist slot); gloves are
cloth over the hands (each hand pose: relaxed, grip and hold), cut at the cuff and, for fingerless
styles, across the fingers.
"""
from __future__ import annotations

from typing import Callable

import numpy as np

import body
import cloth
import geom
import glb
from cloth import Base

PI = np.pi
A, B_, GLOSS = cloth.TINT_A, cloth.TINT_B, cloth.TINT_A_SHINY
GOLD, STEEL, BLACK, WHITE = cloth.GOLD, cloth.STEEL, cloth.BLACK, cloth.WHITE
PEARL = glb.Material("pearl", (0.9, 0.88, 0.84), rough=0.15)
SCREEN = glb.Material("glass_screen", (0.02, 0.025, 0.035), rough=0.05)
WATCH_GLASS = glb.Material("glass_crystal", (0.9, 0.95, 1.0), rough=0.02, alpha=0.15)

# ---------------------------------------------------------------------------------------------
# Laying things on the support surface.


class Support:
    """The surface things lie on (per base vertex) and look-ups on it."""

    def __init__(self, B: Base, S: np.ndarray) -> None:
        self.B = B
        self.S = S
        J = B.j
        self.neck = J["neck"]
        self.yb = J["neck"][1] - 0.045                 # the neck's base (where a collar sits)
        self.sh = J["shoulder_l"][1]
        self.pel = J["pelvis"][1]
        self.nz = J["neck"][2]
        self.torso = (B.arm < 0.0) & (B.leg < 0.02)

    def at(self, x: float, y: float, facing: str = "front", lift: float = 0.0, region=None) -> tuple[np.ndarray, np.ndarray, int]:
        """The surface point over the body at (x, y) on its front or back (or `side` l/r)."""
        B = self.B
        c = B.coords
        reg = self.torso if region is None else region
        if facing == "front":
            ok = reg & (B.normals[:, 2] > 0.05)
        elif facing == "back":
            ok = reg & (B.normals[:, 2] < -0.05)
        else:
            ok = reg & (B.normals[:, 0] * (1 if facing == "l" else -1) > 0.05)
        if facing in ("front", "back"):
            d = (c[:, 0] - x) ** 2 + (c[:, 1] - y) ** 2
        else:
            d = (c[:, 2] - x) ** 2 + (c[:, 1] - y) ** 2
        d = np.where(ok, d, np.inf)
        i = int(np.argmin(d))
        return self.S[i] + B.normals[i] * lift, B.normals[i], i

    def round_neck(self, y_fn: Callable, lift: float, n: int = 96, rmin: float = 0.0, skin: bool = False) -> tuple[np.ndarray, np.ndarray]:
        """A loop round the neck at heights y_fn(angle) (0 at the front), on the outermost surface."""
        B = self.B
        c = B.coords
        S = B.coords if skin else self.S
        ang_v = np.arctan2(c[:, 0], c[:, 2] - self.nz)
        pts, nrm = [], []
        for a in np.linspace(-PI, PI, n, endpoint=False):
            y = y_fn(a)
            da = np.abs((ang_v - a + PI) % (2 * PI) - PI)
            cand = np.where((da < 0.09) & (np.abs(c[:, 1] - y) < 0.012) & (B.arm < 0.0))[0]
            if not len(cand):
                if pts:
                    pts.append(pts[-1])
                    nrm.append(nrm[-1])
                continue
            # The innermost (round the neck, not out over the shoulders at the same height).
            r = np.hypot(S[cand, 0], S[cand, 2] - self.nz)
            i = cand[np.argmin(r)]
            out = np.array([np.sin(a), 0, np.cos(a)])
            nn = B.normals[i] * 0.5 + out * 0.5
            nn /= np.linalg.norm(nn)
            p = S[i] + nn * lift
            p[1] = y if skin else p[1]
            pts.append(p)
            nrm.append(nn)
        P = np.array(pts)
        N = np.array(nrm)
        for _ in range(4):
            P = 0.5 * P + 0.25 * (np.roll(P, 1, 0) + np.roll(P, -1, 0))
        return P, N

    def path(self, anchors: list[tuple], lift: float, steps: int = 10) -> tuple[np.ndarray, np.ndarray]:
        """A strap along anchors (x, y, facing) laid on the surface, smoothed."""
        pts = []
        for k in range(len(anchors) - 1):
            a0, a1 = anchors[k], anchors[k + 1]
            for t in np.linspace(0, 1, steps, endpoint=False):
                pts.append(tuple(a0[j] * (1 - t) + a1[j] * t for j in range(2)) + (a0[2] if t < 0.5 else a1[2],))
        pts.append(anchors[-1])
        P, N = [], []
        for x, y, f in pts:
            p, n, _ = self.at(x, y, f, lift)
            P.append(p)
            N.append(n)
        P, N = np.array(P), np.array(N)
        for _ in range(3):
            P[1:-1] = 0.5 * P[1:-1] + 0.25 * (P[:-2] + P[2:])
        return P, N


def ribbon(path: np.ndarray, across: np.ndarray, width, thick: float, cols: int = 2) -> tuple[np.ndarray, np.ndarray]:
    """A flat strip along a path: `across` per point, `width` (scalar or per point), closed section."""
    n = len(path)
    w = np.broadcast_to(np.asarray(width, float), (n,))
    a = across / (np.linalg.norm(across, axis=1, keepdims=True) + 1e-9)
    t = np.gradient(path, axis=0)
    t /= np.linalg.norm(t, axis=1, keepdims=True) + 1e-9
    up = np.cross(t, a)
    up /= np.linalg.norm(up, axis=1, keepdims=True) + 1e-9
    xs = np.linspace(-0.5, 0.5, cols + 1)
    ring = [(x, 0.5) for x in xs] + [(x, -0.5) for x in xs[::-1]]
    m = len(ring)
    coords = np.zeros((n, m, 3))
    for j, (x, y) in enumerate(ring):
        coords[:, j] = path + a * (x * w)[:, None] + up * (y * thick)
    tris = geom.grid_tris(n, m, wrap=True)
    c = coords.reshape(-1, 3)
    # Close the ends.
    e0, e1 = [], []
    for j in range(1, m - 1):
        e0.append((0, j + 1, j))
        e1.append(((n - 1) * m, (n - 1) * m + j, (n - 1) * m + j + 1))
    return c, np.vstack([tris, np.array(e0), np.array(e1)])


def rbox(centre, U, V, N, w: float, h: float, d: float, p: float = 6.0, rows: int = 20, cols: int = 40,
         taper: float = 0.0, bulge: float = 0.0) -> tuple[np.ndarray, np.ndarray]:
    """A rounded box (superellipsoid) of size w x h x d along axes U, V, N."""
    th = np.linspace(-PI / 2, PI / 2, rows)
    ph = np.linspace(-PI, PI, cols, endpoint=False)
    T, P = np.meshgrid(th, ph, indexing="ij")
    e = 2 / p

    def sp(x):
        return np.sign(x) * np.abs(x) ** e
    x = sp(np.cos(T)) * sp(np.cos(P)) * w / 2
    y = sp(np.sin(T)) * h / 2
    z = sp(np.cos(T)) * sp(np.sin(P)) * d / 2
    x = x * (1 - taper * (y / h + 0.5))
    z = z * (1 + bulge * np.cos(T) ** 2)
    c = (np.asarray(centre) + x[..., None] * U + y[..., None] * V + z[..., None] * N).reshape(-1, 3)
    return c, geom.grid_tris(rows, cols, wrap=True)


def frame_from(n: np.ndarray, up=(0, 1.0, 0)) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    N = n / np.linalg.norm(n)
    V = np.asarray(up, float) - N * np.dot(up, N)
    V /= np.linalg.norm(V)
    U = np.cross(V, N)
    return U, V, N


class Items:
    """Pieces by material, each with skin weights (rigid to a vertex, or following the body)."""

    def __init__(self, B: Base) -> None:
        self.B = B
        self.out: list[tuple] = []

    def add(self, mat, c, t, colour=1.0, rigid: int | None = None, weights: np.ndarray | None = None) -> None:
        c = np.asarray(c, float)
        k = np.broadcast_to(np.asarray(colour, float), (len(c),)) if np.ndim(colour) <= 1 and np.size(colour) in (1, len(c)) else colour
        K = np.repeat(np.asarray(k, float).reshape(-1, 1), 3, axis=1) if np.ndim(k) == 1 else np.asarray(k)
        if weights is not None:
            W = weights
        elif rigid is not None:
            W = np.repeat(self.B.W[rigid][None], len(c), axis=0)
        else:
            W = self.B.weights_at(c)
        self.out.append((mat, c, glb.vertex_normals(c, t), K, np.asarray(t), W))


# ---------------------------------------------------------------------------------------------
# Neckwear.


def chain_links(I: Items, path: np.ndarray, mat, link: float = 0.0055, r: float = 0.0007, closed: bool = True) -> None:
    P = np.vstack([path, path[:1]]) if closed else path
    seg = np.linalg.norm(np.diff(P, axis=0), axis=1)
    s = np.r_[0, np.cumsum(seg)]
    ts = np.arange(0, s[-1], link * 0.8)
    pts = np.stack([np.interp(ts, s, P[:, k]) for k in range(3)], -1)
    for k in range(len(pts) - 1):
        a, b = pts[k], pts[k + 1]
        t = (b - a) / (np.linalg.norm(b - a) + 1e-9)
        side = np.cross(t, [0, 0, 1.0]) if k % 2 else np.cross(t, np.cross(t, [0, 0, 1.0]))
        side /= np.linalg.norm(side) + 1e-9
        c, tr = geom.torus((a + b) / 2, side, link * 0.45, r, 10, 4)
        c = (a + b) / 2 + ((c - (a + b) / 2) * np.array([1, 1, 1]))
        I.add(mat, c, tr, 1.0)


def neck_drop(S: Support, drop: float, up: float = 0.0, power: float = 1.6):
    return lambda a: S.yb + up - drop * np.clip(np.cos(a), 0, 1) ** power


def beads_on(I: Items, path: np.ndarray, r: float, mat, spacing: float, shade_every: int = 0) -> None:
    P = np.vstack([path, path[:1]])
    seg = np.linalg.norm(np.diff(P, axis=0), axis=1)
    s = np.r_[0, np.cumsum(seg)]
    ts = np.arange(0, s[-1], spacing)
    pts = np.stack([np.interp(ts, s, P[:, k]) for k in range(3)], -1)
    for k, p in enumerate(pts):
        c, t = geom.sphere(p, r, 8, 12)
        I.add(mat, c, t, 0.75 if shade_every and k % shade_every == 0 else 1.0)


def neck_chain(I, S):
    P, N = S.round_neck(neck_drop(S, 0.07), 0.002)
    chain_links(I, P, GOLD)
    front = P[np.argmin(np.abs(np.arctan2(P[:, 0], P[:, 2] - S.nz)))]
    c, t = geom.torus(front + np.array([0, -0.006, 0.002]), np.array([1.0, 0, 0]), 0.004, 0.001, 14, 5)
    I.add(GOLD, c, t)


def neck_beads(I, S):
    P, N = S.round_neck(neck_drop(S, 0.05), 0.006)
    beads_on(I, P, 0.0055, A, 0.0118, 5)


def neck_pearls(I, S):
    P, N = S.round_neck(neck_drop(S, 0.11, power=1.3), 0.005)
    beads_on(I, P, 0.0048, PEARL, 0.0098)


def neck_locket(I, S):
    P, N = S.round_neck(neck_drop(S, 0.1), 0.0015)
    c, t = geom.tube(np.vstack([P, P[:1]]), 0.0007, 5, caps=False)
    I.add(GOLD, c, t)
    i = np.argmin(np.abs(np.arctan2(P[:, 0], P[:, 2] - S.nz)))
    p, n = P[i], N[i]
    U, V, Nn = frame_from(n)
    c, t = geom.torus(p + V * -0.004, U, 0.003, 0.0008, 12, 5)
    I.add(GOLD, c, t)
    c, t = geom.sphere(p + V * -0.018 + Nn * 0.004, 0.012, 14, 18, scale=(1, 1.25, 0.3))
    c = p + V * -0.018 + Nn * 0.004 + (c - (p + V * -0.018 + Nn * 0.004)) @ np.c_[U, V, Nn].T
    I.add(GOLD, c, t)
    c, t = geom.sphere(p + V * -0.018 + Nn * 0.0075, 0.0025, 8, 10, scale=(1, 1, 0.5))
    I.add(A, c, t)


def neck_choker(I, S):
    y = S.neck[1] + 0.012
    P, N = S.round_neck(lambda a: y, 0.0015, skin=True)
    c, t = ribbon(P, np.tile([0, 1.0, 0], (len(P), 1)), 0.013, 0.0025)
    c2, t2 = ribbon(np.vstack([P, P[:1]]), np.tile([0, 1.0, 0], (len(P) + 1, 1)), 0.013, 0.0025)
    I.add(A, c2, t2, 0.9)
    i = np.argmin(np.abs(np.arctan2(P[:, 0], P[:, 2] - S.nz)))
    c, t = geom.torus(P[i] + N[i] * 0.002 + np.array([0, -0.006, 0]), N[i], 0.0035, 0.0008, 14, 5)
    I.add(GOLD, c, t)
    _ = (c, t)


def _strip_down(S: Support, x0: float, y0: float, length: float, lift: float, drift: float = 0.0, n: int = 16, facing="front"):
    pts, nrm = [], []
    for k in range(n):
        y = y0 - length * k / (n - 1)
        p, nn, _ = S.at(x0 + drift * k / (n - 1), y, facing, lift)
        pts.append(p)
        nrm.append(nn)
    P, N = np.array(pts), np.array(nrm)
    for _ in range(3):
        P[1:-1] = 0.5 * P[1:-1] + 0.25 * (P[:-2] + P[2:])
    return P, N


def neck_scarf(I, S):
    P, N = S.round_neck(lambda a: S.yb + 0.02 - 0.012 * np.clip(np.cos(a), 0, 1), 0.016)
    loop = np.vstack([P, P[:1]])
    c, t = geom.tube(loop, 0.022, 14, caps=False, flat=0.6, up_hint=np.array([0, 1.0, 0]))
    knit = 1 - 0.12 * (np.sin(np.arange(len(c)) % 14 * 2) > 0)
    I.add(A, c, t, knit * (1 + 0.05 * cloth.noise3(c, 0.004)))
    # Two ends hanging down the front, one longer, striped at the ends with a fringe.
    for x0, L, dx in ((0.045, 0.3, 0.01), (0.075, 0.22, 0.02)):
        Pp, Nn = _strip_down(S, x0, S.yb - 0.0, L, 0.024 + 0.006 * (x0 > 0.06), dx)
        across = np.tile([1.0, 0, 0], (len(Pp), 1))
        c, t = ribbon(Pp, across, 0.075, 0.008, 4)
        v = np.repeat(np.linspace(0, 1, len(Pp)), len(c) // len(Pp))
        mask = (v > 0.72) & (np.sin(v * 70) > 0)
        cols = 1 + 0.05 * cloth.noise3(c, 0.004)
        tri_b = mask[t].all(1)
        I.add(A, c, t[~tri_b], cols)
        I.add(B_, c, t[tri_b], cols)
        end = Pp[-1]
        for k in range(9):
            q = end + np.array([(k - 4) * 0.0085, 0, 0.002])
            c, t = geom.tube(np.array([q, q + np.array([0, -0.028, 0.001])]), 0.0013, 4)
            I.add(B_, c, t)


def _knot(I, p, n, r=0.012, mat=A):
    U, V, Nn = frame_from(n)
    c, t = geom.sphere(p + Nn * r * 0.4, r, 10, 14, scale=(1.2, 0.9, 0.7))
    I.add(mat, c, t, 0.9)


def neck_neckerchief(I, S):
    P, N = S.round_neck(neck_drop(S, 0.02, 0.01), 0.004)
    c, t = ribbon(np.vstack([P, P[:1]]), np.tile([0, 1.0, 0], (len(P) + 1, 1)), 0.022, 0.004)
    I.add(A, c, t, 0.95)
    p, n, _ = S.at(0.0, S.yb - 0.02, "front", 0.008)
    _knot(I, p, n)
    # The triangle point below the knot.
    Pp, Nn = _strip_down(S, 0.0, S.yb - 0.025, 0.09, 0.007, 0.0, 8)
    w = np.linspace(0.11, 0.004, len(Pp))
    c, t = ribbon(Pp, np.tile([1.0, 0, 0], (len(Pp), 1)), w, 0.004, 6)
    v = np.arange(len(c)) % 16
    dots = (np.sin(c[:, 0] * 500) * np.sin(c[:, 1] * 500) > 0.6)
    tri_b = dots[t].all(1)
    I.add(A, c, t[~tri_b], 1.0)
    I.add(B_, c, t[tri_b], 1.0)
    _ = v


def neck_silkscarf(I, S):
    P, N = S.round_neck(neck_drop(S, 0.015, 0.012), 0.004)
    c, t = ribbon(np.vstack([P, P[:1]]), np.tile([0, 1.0, 0], (len(P) + 1, 1)), 0.026, 0.003, 3)
    pat = np.sin(c[:, 0] * 300 + c[:, 1] * 300) > 0.5
    tri_b = pat[t].all(1)
    I.add(GLOSS, c, t[~tri_b], 1.0)
    I.add(B_, c, t[tri_b], 1.0)
    p, n, _ = S.at(0.055, S.yb - 0.005, "front", 0.008)
    _knot(I, p, n, 0.011, GLOSS)
    for dx, L in ((0.02, 0.09), (0.045, 0.07)):
        Pp, Nn = _strip_down(S, 0.055 + dx * 0.3, S.yb - 0.01, L, 0.008, dx, 8)
        w = np.r_[np.linspace(0.03, 0.045, len(Pp) - 2), 0.025, 0.003]
        c, t = ribbon(Pp, np.tile([1.0, 0, 0.3], (len(Pp), 1)), w, 0.003, 3)
        pat = np.sin(c[:, 0] * 300 + c[:, 1] * 300) > 0.5
        tri_b = pat[t].all(1)
        I.add(GLOSS, c, t[~tri_b])
        I.add(B_, c, t[tri_b])


def neck_snood(I, S):
    for k, (up, drop, lift, r) in enumerate(((0.03, 0.0, 0.022, 0.026), (0.0, 0.03, 0.03, 0.03))):
        P, N = S.round_neck(neck_drop(S, drop, up), lift)
        loop = np.vstack([P, P[:1]])
        c, t = geom.tube(loop, r, 18, caps=False, flat=0.75, up_hint=np.array([0, 1.0, 0]))
        ring_i = np.arange(len(c)) // 18
        rib = 1 - 0.16 * (0.5 + 0.5 * np.sin(ring_i * 2.2))
        I.add(A, c, t, rib * (1 + 0.05 * cloth.noise3(c, 0.004)) * (0.92 if k else 1.0))


def neck_tie(I, S):
    top = S.yb - 0.008
    Pp, Nn = _strip_down(S, 0.0, top - 0.02, top - 0.02 - (S.pel + 0.07), 0.004, 0.0, 30)
    n = len(Pp)
    w = np.r_[np.linspace(0.036, 0.082, n - 2), 0.06, 0.004]
    Pp[-1] += np.array([0, -0.025, 0])
    c, t = ribbon(Pp, np.tile([1.0, 0, 0], (n, 1)), w, 0.005, 8)
    stripe = np.sin((c[:, 1] + c[:, 0]) * 2 * PI / 0.03) > 0.5
    tri_b = stripe[t].all(1)
    I.add(A, c, t[~tri_b], 1.0)
    I.add(B_, c, t[tri_b], 1.0)
    p, nn, _ = S.at(0.0, top - 0.008, "front", 0.009)
    U, V, Nn = frame_from(nn)
    c, t = rbox(p, U, V, Nn, 0.034, 0.03, 0.014, 3.0, 10, 20, taper=-0.35)
    I.add(A, c, t, 0.92)


def neck_bowtie(I, S):
    p, nn, _ = S.at(0.0, S.yb - 0.012, "front", 0.02)
    U, V, Nn = frame_from(nn)
    for sx in (-1, 1):
        c, t = geom.sphere(np.zeros(3), 1.0, 12, 18)
        x = (c[:, 0] * 0.5 + 0.5) * 0.05 * sx
        y = c[:, 1] * 0.012 * (0.55 + 0.9 * np.abs(x) / 0.05)
        z = c[:, 2] * 0.008
        pts = p + U[None] * x[:, None] + V[None] * y[:, None] + Nn[None] * z[:, None]
        I.add(A, pts, t, 1 - 0.15 * (np.abs(y) > 0.012))
    c, t = geom.sphere(p + Nn * 0.003, 0.008, 10, 12, scale=(0.9, 1.1, 0.8))
    I.add(A, c, t, 0.85)


def neck_lanyard(I, S):
    P, N = S.round_neck(neck_drop(S, 0.17, 0.005, 1.3), 0.003)
    c, t = ribbon(np.vstack([P, P[:1]]), N.take(np.r_[np.arange(len(N)), 0], 0) * 0 + np.array([0, 1.0, 0]), 0.014, 0.0016, 2)
    # (A ribbon standing up round the neck; flattened onto the chest at the front.)
    I.add(A, c, t)
    i = np.argmin(np.abs(np.arctan2(P[:, 0], P[:, 2] - S.nz)))
    p, n = P[i], N[i]
    U, V, Nn = frame_from(n)
    c, t = geom.box(p + V * -0.008 + Nn * 0.002, (0.012, 0.016, 0.005), np.c_[U, V, Nn].T)
    I.add(STEEL, c, t)
    card = p + V * -0.06 + Nn * 0.004
    c, t = geom.box(card, (0.056, 0.085, 0.0025), np.c_[U, V, Nn].T)
    I.add(WHITE, c, t)
    c, t = geom.box(card + V * 0.03 + Nn * 0.0015, (0.056, 0.018, 0.0012), np.c_[U, V, Nn].T)
    I.add(B_, c, t)
    c, t = geom.box(card + V * -0.005 + U * -0.012 + Nn * 0.0015, (0.02, 0.025, 0.0008), np.c_[U, V, Nn].T)
    I.add(BLACK, c, t, 0.4)


def neck_headphones(I, S):
    # A band round the back of the neck and the cups on the collarbones.
    P, N = S.round_neck(lambda a: S.yb + 0.035 + 0.01 * np.clip(-np.cos(a), 0, 1), 0.02)
    a = np.arctan2(P[:, 0], P[:, 2] - S.nz)
    back = np.abs(a) > 1.2
    idx = np.where(back)[0]
    order = idx[np.argsort(np.where(a[idx] > 0, a[idx] - 2 * PI, a[idx]))]
    band = P[order]
    c, t = geom.tube(band, 0.006, 10, caps=True, flat=0.5, up_hint=np.array([0, 1.0, 0]))
    I.add(A, c, t)
    for sx in (-1, 1):
        p, n, _ = S.at(sx * 0.072, S.yb - 0.01, "front", 0.018)
        out = np.array([sx * 0.8, 0.5, 0.4])
        out /= np.linalg.norm(out)
        U, V, Nn = frame_from(out, (0, 0, 1.0))
        c, t = rbox(p, U, V, Nn, 0.07, 0.07, 0.03, 2.6, 14, 28)
        I.add(A, c, t, 0.95)
        c, t = rbox(p - Nn * 0.016, U, V, Nn, 0.064, 0.064, 0.018, 2.2, 12, 24)
        I.add(BLACK, c, t, 0.6)
        end = band[0] if sx > 0 else band[-1]
        if (end[0] > 0) != (sx > 0):
            end = band[-1] if sx > 0 else band[0]
        c, t = geom.tube(np.array([end, (end + p) / 2 + np.array([0, 0.01, 0]), p + Nn * 0.012]), 0.005, 8, flat=0.5)
        I.add(A, c, t, 0.9)


NECKWEAR = {
    "chain": ("Chain", neck_chain, []),
    "beads": ("Beads", neck_beads, ["tint_a"]),
    "choker": ("Choker", neck_choker, ["tint_a"]),
    "scarf": ("Scarf", neck_scarf, ["tint_a", "tint_b"]),
    "neckerchief": ("Neckerchief", neck_neckerchief, ["tint_a", "tint_b"]),
    "tie": ("Tie", neck_tie, ["tint_a", "tint_b"]),
    "bowtie": ("Bow tie", neck_bowtie, ["tint_a"]),
    "lanyard": ("Lanyard", neck_lanyard, ["tint_a", "tint_b"]),
    "pearls": ("Pearls", neck_pearls, []),
    "silkscarf": ("Silk scarf", neck_silkscarf, ["tint_a", "tint_b"]),
    "snood": ("Snood", neck_snood, ["tint_a"]),
    "locket": ("Locket", neck_locket, ["tint_a"]),
    "headphones": ("Headphones", neck_headphones, ["tint_a"]),
}

# ---------------------------------------------------------------------------------------------
# Bags.


def strap(I: Items, S: Support, anchors, width: float, thick: float, lift: float, mat=B_, steps: int = 10):
    P, N = S.path(anchors, lift, steps)
    t = np.gradient(P, axis=0)
    across = np.cross(N, t)
    c, tt = ribbon(P, across, width, thick, 2)
    I.add(mat, c, tt, 1 - 0.1 * (np.arange(len(c)) % 6 == 0))
    return P


def _body_on(S: Support, x, y, facing, gap, d):
    p, n, i = S.at(x, y, facing, 0.0)
    if facing == "back":
        n = np.array([0.0, 0.0, -1.0]) * 0.8 + n * 0.2
    elif facing == "front":
        n = np.array([0.0, 0.0, 1.0]) * 0.7 + n * 0.3
    n /= np.linalg.norm(n)
    return p + n * (gap + d / 2), n, i


def _zip(I, a, b, rigid):
    c, t = geom.tube(np.array([a, b]), 0.0025, 4, flat=0.4)
    I.add(STEEL, c, t, 0.9, rigid=rigid)


def bag_backpack(I, S, w=0.3, h=0.42, d=0.13, kind="day"):
    y = S.sh - 0.2 - (0.04 if kind == "hiking" else 0.0)
    ctr, n, i = _body_on(S, 0.0, y, "back", 0.008, d)
    U, V, N = frame_from(n)
    tp = 0.08 if kind == "gym" else 0.0
    c, t = rbox(ctr, U, V, N, w, h, d, 2.6 if kind == "gym" else 5.0, 24, 48, taper=tp, bulge=0.15)
    shade = 1 + 0.05 * cloth.noise3(c, 0.01)
    I.add(A, c, t, shade, rigid=i)
    top = ctr + V * h / 2
    if kind in ("day", "hiking"):
        c, t = rbox(ctr - V * h * 0.18 + N * d * 0.5, U, V, N, w * 0.75, h * 0.38, d * 0.4, 5.0, 14, 28)
        I.add(B_, c, t, 1.0, rigid=i)
        _zip(I, ctr - V * 0.0 + N * d * 0.55 - U * w * 0.35, ctr + N * d * 0.55 + U * w * 0.35, i)
        c, t = geom.torus(top + N * 0.01, U, 0.025, 0.004, 14, 6, arc=PI, start=V * 0 + N)
        I.add(B_, c, t, rigid=i)
    if kind == "hiking":
        c, t = rbox(top + V * 0.02 + N * 0.01, U, V, N, w * 1.02, 0.09, d * 1.1, 4.0, 12, 28)
        I.add(B_, c, t, 0.95, rigid=i)
        for sx in (-1, 1):
            b0 = ctr + U * sx * (w / 2 + 0.025) - V * h * 0.2
            c, t = geom.tube(np.array([b0 - V * 0.09, b0 + V * 0.09]), 0.032, 14, caps=True)
            I.add(GLOSS, c, t, 0.9, rigid=i)
    if kind == "rolltop":
        c, t = geom.tube(np.array([top - U * w * 0.48, top + U * w * 0.48]) + N * 0.0, 0.03, 14, caps=True)
        I.add(A, c, t, 0.9, rigid=i)
        for sx in (-0.25, 0.25):
            a0 = top + U * w * sx + N * d * 0.55 + V * 0.03
            c, t = ribbon(np.array([a0, a0 - V * h * 0.45]), np.tile(U, (2, 1)), 0.025, 0.004)
            I.add(B_, c, t, rigid=i)
            c, t = geom.box(a0 - V * h * 0.25 + N * 0.004, (0.034, 0.024, 0.008), np.c_[U, V, N].T)
            I.add(BLACK, c, t, rigid=i)
    # Shoulder straps.
    sh = S.sh
    for sx in (-1, 1):
        if kind == "gym":
            pth = S.path([(sx * 0.06, y + h * 0.45, "back"), (sx * 0.08, sh + 0.03, "back"), (sx * 0.1, sh + 0.035, "front"),
                          (sx * 0.12, sh - 0.08, "front"), (sx * 0.16, sh - 0.2, sx > 0 and "l" or "r"),
                          (sx * 0.13, y - h * 0.45, "back")], 0.012, 8)[0]
            c, t = geom.tube(pth, 0.0025, 6)
            I.add(B_, c, t)
            continue
        strap(I, S, [(sx * 0.07, y + h * 0.42, "back"), (sx * 0.085, sh + 0.025, "back"), (sx * 0.095, sh + 0.03, "front"),
                     (sx * 0.1, sh - 0.08, "front"), (sx * 0.135, sh - 0.2, "front"), (sx * 0.16, sh - 0.25, "l" if sx > 0 else "r"),
                     (sx * 0.11, y - h * 0.4, "back")], 0.048, 0.009, 0.007)
    if kind == "hiking":
        strap(I, S, [(-0.09, sh - 0.12, "front"), (0.09, sh - 0.12, "front")], 0.02, 0.004, 0.017, A, 6)
        strap(I, S, [(-0.16, S.pel + 0.05, "r"), (-0.1, S.pel + 0.05, "front"), (0.1, S.pel + 0.05, "front"),
                     (0.16, S.pel + 0.05, "l")], 0.06, 0.012, 0.012, B_, 6)
    if kind == "gym":
        for sx in (-1, 1):
            c, t = geom.sphere(ctr + V * h * 0.47 + U * sx * w * 0.3, 0.008, 6, 8)
            I.add(B_, c, t, rigid=i)


def bag_hiking(I, S):
    bag_backpack(I, S, 0.34, 0.6, 0.2, "hiking")


def bag_rolltop(I, S):
    bag_backpack(I, S, 0.3, 0.46, 0.13, "rolltop")


def bag_gymsack(I, S):
    bag_backpack(I, S, 0.34, 0.42, 0.05, "gym")


def _cross_strap(I, S, to_right: bool, y_bag: float, width: float = 0.04, lift: float = 0.008, back_bag: bool = True):
    s = -1 if to_right else 1
    # Over the far shoulder, across the chest and the back to the bag.
    strap(I, S, [(-s * 0.1, S.sh + 0.03, "back"), (-s * 0.09, S.sh + 0.035, "front"), (0.0, S.sh - 0.16, "front"),
                 (s * 0.12, y_bag + 0.12, "front"), (s * 0.16, y_bag + 0.08, "l" if s > 0 else "r")], width, 0.005, lift)
    strap(I, S, [(-s * 0.1, S.sh + 0.03, "back"), (0.0, S.sh - 0.16, "back"), (s * 0.12, y_bag + 0.1, "back")], width, 0.005, lift)


def _flap_bag(I, S, w, h, d, flap: float, buckles: int, x: float = -0.1, y_off: float = 0.02, stripe: bool = False,
              trapezoid: float = 0.0, to_right: bool = True, clasp: bool = False):
    y = S.pel + y_off
    ctr, n, i = _body_on(S, x, y, "back", 0.01, d)
    U, V, N = frame_from(n)
    c, t = rbox(ctr, U, V, N, w, h, d, 6.0, 18, 40, taper=trapezoid)
    I.add(A, c, t, 1 + 0.06 * cloth.noise3(c, 0.012), rigid=i)
    fc = ctr + V * h * (0.5 - flap / 2) + N * d * 0.5
    if flap > 0:
        c, t = rbox(fc, U, V, N, w * 1.02 * (1 - trapezoid * 0.8), h * flap, 0.012, 6.0, 10, 30)
        I.add(A, c, t, 0.9, rigid=i)
    else:
        # No flap (a laptop sleeve): a zip along the top instead.
        top = ctr + V * h * 0.5 + N * 0.002
        _zip(I, top - U * w * 0.44, top + U * w * 0.44, i)
    if stripe:
        c, t = geom.box(fc + N * 0.007 - V * h * flap * 0.25, (w * 0.95, 0.018, 0.003), np.c_[U, V, N].T)
        I.add(B_, c, t, rigid=i)
    for k in range(buckles):
        bx = (k - (buckles - 1) / 2) * w * 0.5
        bp = fc - V * h * flap * 0.32 + U * bx + N * 0.008
        c, t = ribbon(np.array([bp + V * 0.05, bp - V * 0.035]), np.tile(U, (2, 1)), 0.02, 0.003)
        I.add(B_, c, t, rigid=i)
        c, t = geom.box(bp, (0.026, 0.02, 0.004), np.c_[U, V, N].T)
        I.add(STEEL, c, t, rigid=i)
    if clasp:
        c, t = geom.sphere(fc - V * h * flap * 0.42 + N * 0.009, 0.006, 8, 10, scale=(1.4, 1, 0.6))
        I.add(GOLD, c, t, rigid=i)
    _cross_strap(I, S, to_right, y)


def bag_satchel(I, S):
    _flap_bag(I, S, 0.28, 0.22, 0.08, 0.7, 2)


def bag_messenger(I, S):
    _flap_bag(I, S, 0.36, 0.28, 0.1, 0.95, 0, stripe=True)


def bag_laptop(I, S):
    _flap_bag(I, S, 0.38, 0.28, 0.04, 0.0, 0)


def bag_handbag(I, S):
    _flap_bag(I, S, 0.26, 0.18, 0.09, 0.45, 0, x=0.1, y_off=0.06, trapezoid=0.25, to_right=False, clasp=True)


def bag_tote(I, S):
    y = S.pel + 0.0
    ctr, n, i = _body_on(S, -0.1, y, "back", 0.01, 0.07)
    U, V, N = frame_from(n)
    c, t = rbox(ctr, U, V, N, 0.34, 0.36, 0.07, 8.0, 18, 40, taper=-0.1)
    I.add(A, c, t, 1 + 0.05 * cloth.noise3(c, 0.006), rigid=i)
    c, t = geom.box(ctr + N * 0.037 + V * 0.12, (0.3, 0.03, 0.002), np.c_[U, V, N].T)
    I.add(B_, c, t, rigid=i)
    for dx in (-0.025, 0.025):
        strap(I, S, [(-0.1 + dx - 0.05, y + 0.17, "back"), (-0.1 + dx, S.sh + 0.03, "back"), (-0.1 + dx, S.sh + 0.035, "front"),
                     (-0.13 + dx, S.sh - 0.1, "front")], 0.022, 0.004, 0.008)


def bag_crossbody(I, S):
    y = S.pel + 0.04
    ctr, n, i = _body_on(S, 0.11, y, "front", 0.006, 0.05)
    U, V, N = frame_from(n)
    c, t = rbox(ctr, U, V, N, 0.18, 0.13, 0.05, 5.0, 16, 32)
    I.add(A, c, t, 1 + 0.04 * cloth.noise3(c, 0.01), rigid=i)
    c, t = rbox(ctr + V * 0.03 + N * 0.024, U, V, N, 0.182, 0.075, 0.008, 6.0, 8, 24)
    I.add(B_, c, t, rigid=i)
    strap(I, S, [(-0.1, S.sh + 0.03, "front"), (0.0, S.sh - 0.15, "front"), (0.1, y + 0.07, "front")], 0.018, 0.003, 0.006)
    strap(I, S, [(-0.1, S.sh + 0.03, "back"), (0.05, S.sh - 0.2, "back"), (0.15, y + 0.04, "l")], 0.018, 0.003, 0.006)


def bag_bumbag(I, S):
    y = S.pel + 0.0
    ctr, n, i = _body_on(S, 0.0, y, "front", 0.004, 0.06)
    U, V, N = frame_from(n)
    c, t = rbox(ctr, U, V, N, 0.23, 0.11, 0.06, 4.0, 16, 36, bulge=0.2)
    I.add(A, c, t, 1 + 0.04 * cloth.noise3(c, 0.01), rigid=i)
    _zip(I, ctr + V * 0.02 + N * 0.032 - U * 0.1, ctr + V * 0.02 + N * 0.032 + U * 0.1, i)
    strap(I, S, [(-0.12, y, "front"), (-0.17, y, "r"), (0.0, y, "back"), (0.17, y, "l"), (0.12, y, "front")], 0.03, 0.004, 0.006, B_, 8)
    c, t = geom.box(ctr - U * 0.13 + N * -0.02, (0.03, 0.03, 0.01), np.c_[U, V, N].T)
    I.add(BLACK, c, t, rigid=i)


def bag_sling(I, S):
    y = S.sh - 0.16
    ctr, n, i = _body_on(S, 0.0, y, "back", 0.006, 0.06)
    U, V, N = frame_from(n)
    rot = 0.6
    U2 = U * np.cos(rot) + V * np.sin(rot)
    V2 = -U * np.sin(rot) + V * np.cos(rot)
    c, t = rbox(ctr, U2, V2, N, 0.3, 0.15, 0.06, 4.0, 16, 36, bulge=0.15)
    I.add(A, c, t, 1 + 0.04 * cloth.noise3(c, 0.01), rigid=i)
    _zip(I, ctr + N * 0.03 + V2 * 0.03 - U2 * 0.12, ctr + N * 0.03 + V2 * 0.03 + U2 * 0.12, i)
    strap(I, S, [(0.1, S.sh + 0.03, "back"), (0.09, S.sh + 0.035, "front"), (0.0, S.sh - 0.17, "front"), (-0.13, S.pel + 0.1, "front"),
                 (-0.16, S.pel + 0.1, "r"), (-0.12, y - 0.06, "back")], 0.03, 0.005, 0.008)


def bag_duffel(I, S):
    y = S.pel + 0.0
    ctr, n, i = _body_on(S, -0.05, y, "back", 0.01, 0.22)
    U, V, N = frame_from(n)
    c, t = rbox(ctr, U, V, N, 0.5, 0.22, 0.22, 2.4, 18, 40)
    I.add(A, c, t, 1 + 0.05 * cloth.noise3(c, 0.01), rigid=i)
    for sx in (-1, 1):
        c, t = geom.disc(ctr + U * sx * 0.247, U * sx, 0.07, 24)
        I.add(B_, c, t, rigid=i)
    _zip(I, ctr + V * 0.11 - U * 0.2, ctr + V * 0.11 + U * 0.2, i)
    for sx in (-1, 1):
        c, t = ribbon(np.array([ctr + U * sx * 0.12 + V * 0.11 + N * -0.06, ctr + U * sx * 0.12 + V * 0.16, ctr + U * sx * 0.12 + V * 0.11 + N * 0.06]),
                      np.tile(U, (3, 1)), 0.03, 0.004)
        I.add(B_, c, t, rigid=i)
    _cross_strap(I, S, True, y, 0.04)


BAGS = {
    "backpack": ("Backpack", bag_backpack),
    "satchel": ("Satchel", bag_satchel),
    "tote": ("Tote", bag_tote),
    "bumbag": ("Bum bag", bag_bumbag),
    "crossbody": ("Cross-body bag", bag_crossbody),
    "messenger": ("Messenger bag", bag_messenger),
    "duffel": ("Duffel bag", bag_duffel),
    "sling": ("Sling bag", bag_sling),
    "gymsack": ("Gym sack", bag_gymsack),
    "rolltop": ("Roll-top backpack", bag_rolltop),
    "hiking": ("Hiking pack", bag_hiking),
    "handbag": ("Handbag", bag_handbag),
    "laptop": ("Laptop bag", bag_laptop),
}

# ---------------------------------------------------------------------------------------------
# Supports for tops.

TOP_CLASS = {
    "fitted": ["tshirt", "vest", "sports", "crop", "turtleneck", "dress", "longsleeve", "henley", "breton", "halter",
               "boatneck", "sundress", "maxidress"],
    "shirt": ["shirt", "polo", "rugby", "flannel", "denim"],
    "knit": ["hoodie", "jumper", "cardigan", "sweatshirt", "ziphoodie", "waistcoat"],
    "jacket": ["jacket", "blazer", "tracktop", "windbreaker", "labcoat", "trench", "peacoat"],
    "bulky": ["puffer", "parka", "gilet", "raincoat"],
}


def top_offset(B: Base, top: str, items: list[tuple], g) -> np.ndarray:
    """How far one top's outer surface (collars, buttons and pockets too) stands off the body."""
    off = np.full(len(B.coords), 0.0015)
    d = ((g.surface - B.coords) * B.normals).sum(1)
    off = np.maximum(off, np.where(g.inside > 0, d + 0.002, 0.0))
    for mat, C, N, K, T, W in items[2:]:
        for v in C[:: max(1, len(C) // 4000)]:
            co, i, _ = B.tree.find(tuple(map(float, v)))
            dd = float(np.dot(v - B.coords[i], B.normals[i]))
            if 0 < dd < 0.06:
                off[i] = max(off[i], dd + 0.002)
    return off


def support_from(B: Base, offs: list[np.ndarray]) -> np.ndarray:
    """The envelope of several tops' offsets, dilated and smoothed so pieces lie over it."""
    off = np.max(np.stack(offs), axis=0) if offs else np.full(len(B.coords), 0.0015)
    for _ in range(4):
        off = np.maximum(off, 0.9 * cloth.laplacian(off[:, None], B.nb)[:, 0])
    for _ in range(2):
        off = 0.5 * off + 0.5 * cloth.laplacian(off[:, None], B.nb)[:, 0]
    return B.coords + B.normals * off[:, None]


def support_for(B: Base, tops: list[str]) -> np.ndarray:
    """The envelope of those tops' outer surfaces (the bare body where none covers)."""
    import garments
    offs = []
    for top in tops:
        items, g = garments.top_items(B, top)
        offs.append(top_offset(B, top, items, g))
    return support_from(B, offs)


def piece_nodes(B: Base, fn: Callable, S: np.ndarray, suffix: str = "") -> list[glb.Node]:
    I = Items(B)
    fn(I, Support(B, S))
    return cloth.nodes_for(B, I.out, suffix)


# ---------------------------------------------------------------------------------------------
# Wristwear.


def wrist_ring(B: Base, side: str, back: float, lift: float, n: int = 64) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """A loop round the forearm `back` m up from the wrist joint: points, outward normals, axis."""
    sg = 1.0 if side == "l" else -1.0
    J = B.j
    e, w = J[f"elbow_{side}"], J[f"wrist_{side}"]
    ax = (w - e) / np.linalg.norm(w - e)
    centre = w - ax * back
    c = B.coords
    on = (B.side == sg) & (np.abs((c - centre) @ ax) < 0.006) & (np.linalg.norm(c - centre, axis=1) < 0.06)
    p = c[on]
    u = np.cross(ax, [0, 0, 1.0])
    u /= np.linalg.norm(u)
    v = np.cross(ax, u)
    d = p - centre
    ang = np.arctan2(d @ v, d @ u)
    r = np.hypot(d @ u, d @ v)
    bins = ((ang + PI) / (2 * PI) * 32).astype(int) % 32
    R = np.zeros(32)
    np.maximum.at(R, bins, r)
    for _ in range(4):
        R = np.where(R == 0, np.maximum(np.roll(R, 1), np.roll(R, -1)), R)
    for _ in range(2):
        R = 0.5 * R + 0.25 * (np.roll(R, 1) + np.roll(R, -1))
    A_ = np.linspace(-PI, PI, n, endpoint=False)
    Rr = np.interp(A_, np.linspace(-PI, PI, 32, endpoint=False) + PI / 32, R, period=2 * PI) + lift
    out = np.cos(A_)[:, None] * u + np.sin(A_)[:, None] * v
    return centre + out * Rr[:, None], out, ax


def band(I: Items, P, out, ax, width: float, thick: float, mat, shade=1.0, rigid=None):
    n = len(P)
    pts = []
    for k, (x, y) in enumerate([(-0.5, 0.0), (0.5, 0.0), (0.5, 1.0), (-0.5, 1.0)]):
        pts.append(P + ax * (x * width) + out * (y * thick))
    G = np.stack(pts, 1)  # n x 4 x 3
    c = G.reshape(-1, 3)
    t = []
    for i in range(n):
        j = (i + 1) % n
        for k in range(4):
            k2 = (k + 1) % 4
            a, b, cc, d = i * 4 + k, i * 4 + k2, j * 4 + k, j * 4 + k2
            t += [(a, cc, b), (b, cc, d)]
    I.add(mat, c, np.array(t), shade, weights=I.B.weights_at(c) if rigid is None else None, rigid=rigid)


def _face_dir(B: Base, side: str, out: np.ndarray) -> int:
    """The ring index facing out of the back of the wrist (the outside of the arm)."""
    sg = 1.0 if side == "l" else -1.0
    return int(np.argmax(out @ np.array([sg, 0.0, 0.25])))


def _rigid_at(B: Base, p: np.ndarray) -> int:
    return B.nearest(p)[2]


def wrist_watch(I, B, style="classic"):
    side = "l"
    P, out, ax = wrist_ring(B, side, 0.03, 0.0015)
    i = _face_dir(B, side, out)
    rg = _rigid_at(B, P[i])
    if style == "gold":
        # A link bracelet.
        for k in range(0, len(P), 2):
            c, t = geom.box(P[k] + out[k] * 0.0015, (0.006, 0.003, 0.018), np.c_[np.cross(ax, out[k]), out[k], ax].T)
            I.add(GOLD, c, t, 0.95 if k % 4 else 0.8, rigid=rg)
    else:
        band(I, P, out, ax, 0.018 if style != "smart" else 0.02, 0.0028, A, 1.0, rigid=rg)
    o = out[i]
    U = np.cross(ax, o)
    face = P[i] + o * 0.004
    case = GOLD if style == "gold" else (BLACK if style == "smart" else STEEL)
    if style == "smart":
        c, t = rbox(face, U, ax, o, 0.036, 0.042, 0.009, 6.0, 12, 28)
        I.add(case, c, t, 0.7, rigid=rg)
        c, t = rbox(face + o * 0.0045, U, ax, o, 0.032, 0.038, 0.0015, 6.0, 8, 24)
        I.add(SCREEN, c, t, rigid=rg)
        c, t = geom.box(face + o * 0.0055 + ax * 0.006, (0.014, 0.0012, 0.0004), np.c_[U, o, ax].T)
        I.add(cloth.WHITE, c, t, rigid=rg)
        return
    r = 0.0175 if style != "gold" else 0.016
    c, t = geom.tube(np.array([face - o * 0.004, face + o * 0.004]), r, 32, caps=True)
    I.add(case, c, t, rigid=rg)
    c, t = geom.disc(face + o * 0.0042, o, r * 0.86, 32)
    I.add(cloth.WHITE if style != "gold" else cloth.WHITE, c, t, 0.95, rigid=rg)
    for k in range(12):
        a = k / 12 * 2 * PI
        dirv = np.cos(a) * U + np.sin(a) * ax
        c, t = geom.box(face + o * 0.0045 + dirv * r * 0.7, (0.0012, 0.0005, 0.0035 if k % 3 == 0 else 0.002),
                        np.c_[np.cross(o, dirv), o, dirv].T)
        I.add(BLACK, c, t, rigid=rg)
    for a, L in ((0.6, 0.009), (2.2, 0.013)):
        dirv = np.cos(a) * U + np.sin(a) * ax
        c, t = geom.box(face + o * 0.005 + dirv * L / 2, (0.0012, 0.0005, L), np.c_[np.cross(o, dirv), o, dirv].T)
        I.add(BLACK, c, t, rigid=rg)
    c, t = geom.disc(face + o * 0.0048, o, r * 0.86, 32)
    I.add(WATCH_GLASS, c, t, rigid=rg)
    c, t = geom.tube(np.array([face + U * r, face + U * (r + 0.003)]), 0.0015, 8)
    I.add(case, c, t, rigid=rg)


def wrist_fitband(I, B):
    P, out, ax = wrist_ring(B, "l", 0.03, 0.0015)
    i = _face_dir(B, "l", out)
    rg = _rigid_at(B, P[i])
    band(I, P, out, ax, 0.016, 0.0035, A, 1.0, rigid=rg)
    U = np.cross(ax, out[i])
    c, t = rbox(P[i] + out[i] * 0.004, U, ax, out[i], 0.016, 0.032, 0.004, 6.0, 8, 20)
    I.add(SCREEN, c, t, rigid=rg)


def wrist_bangles(I, B):
    for k, back in enumerate((0.022, 0.034, 0.046)):
        P, out, ax = wrist_ring(B, "r", back, 0.007 + 0.002 * k)
        c, t = geom.tube(np.vstack([P, P[:1]]), 0.0022, 8, caps=False)
        I.add(GLOSS, c, t, 1.0 - 0.08 * k)


def wrist_bracelet(I, B):
    P, out, ax = wrist_ring(B, "r", 0.03, 0.005)
    for k in range(0, len(P), 2):
        c, t = geom.sphere(P[k], 0.0042, 8, 10)
        I.add(A, c, t, 0.85 if k % 8 == 0 else 1.0)


def wrist_cuff(I, B):
    P, out, ax = wrist_ring(B, "r", 0.035, 0.002)
    i = _face_dir(B, "r", out)
    keep = np.abs(np.arange(len(P)) - (i + len(P) // 2) % len(P)) > 5
    idx = np.roll(np.arange(len(P)), -((i + len(P) // 2 + 6) % len(P)))
    idx = idx[: len(P) - 12]
    Q, O = P[idx], out[idx]
    c, t = ribbon(Q + O * 0.0015, np.tile(ax, (len(Q), 1)), 0.026, 0.0025, 4)
    I.add(GOLD, c, t, 1.0 - 0.1 * (np.arange(len(c)) % 12 == 0), rigid=_rigid_at(B, P[i]))
    _ = keep


def wrist_charm(I, B):
    P, out, ax = wrist_ring(B, "r", 0.03, 0.004)
    c, t = geom.tube(np.vstack([P, P[:1]]), 0.0008, 5, caps=False)
    I.add(STEEL, c, t)
    for k, j in enumerate(range(4, len(P), len(P) // 6)):
        p = P[j] + out[j] * 0.003 - ax * 0.0 + np.array([0, -0.004, 0])
        if k % 3 == 0:
            c, t = geom.sphere(p, 0.0035, 8, 10, scale=(1, 1, 0.5))
        elif k % 3 == 1:
            c, t = geom.box(p, (0.006, 0.006, 0.0018))
        else:
            c, t = geom.torus(p, out[j], 0.003, 0.001, 12, 5)
        I.add(A if k % 2 == 0 else STEEL, c, t)


def wrist_sweatband(I, B):
    P, out, ax = wrist_ring(B, "r", 0.04, 0.003)
    rg = _rigid_at(B, P[0])
    band(I, P, out, ax, 0.065, 0.007, A, 1 - 0.1 * (np.arange(len(P) * 4) % 8 < 2), rigid=rg)
    band(I, P + out * 0.0005, out, ax, 0.012, 0.0072, B_, 1.0, rigid=rg)


def wrist_friendship(I, B):
    P, out, ax = wrist_ring(B, "r", 0.026, 0.0025)
    n = len(P)
    for k in range(3):
        ph = k * 2 * PI / 3
        tw = np.linspace(0, 2 * PI * 9, n, endpoint=False) + ph
        Q = P + out * (0.0012 * np.cos(tw))[:, None] + ax * (0.0018 * np.sin(tw))[:, None]
        c, t = geom.tube(np.vstack([Q, Q[:1]]), 0.0011, 5, caps=False)
        I.add(A if k != 1 else B_, c, t)
    i = int(np.argmin(out @ np.array([1.0 if False else -1.0, 0, 0])))
    for dz in (-0.01, -0.018):
        c, t = geom.tube(np.array([P[i], P[i] + np.array([0, dz, 0.002])]), 0.001, 4)
        I.add(B_, c, t)


WRIST = {
    "watch": ("Watch", lambda I, B: wrist_watch(I, B, "classic"), ["tint_a"]),
    "fitband": ("Fitness band", wrist_fitband, ["tint_a"]),
    "bangles": ("Bangles", wrist_bangles, ["tint_a"]),
    "bracelet": ("Bracelet", wrist_bracelet, ["tint_a"]),
    "smartwatch": ("Smartwatch", lambda I, B: wrist_watch(I, B, "smart"), ["tint_a"]),
    "goldwatch": ("Gold watch", lambda I, B: wrist_watch(I, B, "gold"), []),
    "cuff": ("Cuff", wrist_cuff, []),
    "charm": ("Charm bracelet", wrist_charm, ["tint_a"]),
    "sweatband": ("Sweatband", wrist_sweatband, ["tint_a", "tint_b"]),
    "friendship": ("Friendship bracelet", wrist_friendship, ["tint_a", "tint_b"]),
}


def wrist_nodes(build: str, wid: str) -> list[glb.Node]:
    B = cloth.base(build)
    I = Items(B)
    WRIST[wid][1](I, B)
    return cloth.nodes_for(B, I.out, only={"forearm_l", "forearm_r", "hand_l", "hand_r"}
                           if False else None)


# ---------------------------------------------------------------------------------------------
# Gloves.

GLOVES = {
    # id: (name, ease, cuff up the forearm (m), fingers cut (m from the wrist or 0), shade, material, tints)
    "knit": ("Knitted gloves", 0.0024, 0.05, 0.0, "knit", A, ["tint_a", "tint_b"]),
    "leather": ("Leather gloves", 0.0011, 0.025, 0.0, "leather", GLOSS, ["tint_a"]),
    "fingerless": ("Fingerless gloves", 0.0022, 0.04, 0.072, "knit", A, ["tint_a", "tint_b"]),
    "winter": ("Winter gloves", 0.004, 0.05, 0.0, "mitten", A, ["tint_a", "tint_b"]),
    "cycling": ("Cycling mitts", 0.0016, 0.015, 0.072, "sport", A, ["tint_a", "tint_b"]),
    "ski": ("Ski gloves", 0.0055, 0.09, 0.0, "puffy", A, ["tint_a", "tint_b"]),
    "driving": ("Driving gloves", 0.0011, 0.012, 0.0, "driving", GLOSS, ["tint_a"]),
}


def _glove_field(B: Base, gid: str) -> tuple[np.ndarray, np.ndarray]:
    name, ease, cuff, cut, shade_kind, mat, tints = GLOVES[gid]
    c = B.coords
    Ltot = B.arm_len[0] + B.arm_len[1]
    inside = B.arm - (Ltot - cuff)
    wr = {s: B.j[f"wrist_{s}"] for s in ("l", "r")}
    dw = np.where(B.side > 0, np.linalg.norm(c - wr["l"], axis=1), np.linalg.norm(c - wr["r"], axis=1))
    if cut:
        inside = np.minimum(inside, cut - dw)
    return inside, dw


def glove_inside(B: Base, gid: str) -> np.ndarray:
    """Where a glove covers the hand (> 0). Driving gloves' holes show the skin: they cover none of it."""
    inside, _ = _glove_field(B, gid)
    return inside - 1.0 if GLOVES[gid][4] == "driving" else inside


def glove_items(B: Base, gid: str) -> list[tuple]:
    from cloth import Garment
    name, ease, cuff, cut, shade_kind, mat, tints = GLOVES[gid]
    c = B.coords
    Ltot = B.arm_len[0] + B.arm_len[1]
    inside, dw = _glove_field(B, gid)
    thick = np.full(len(c), ease)
    trim = np.zeros(len(c))
    shade = 1 + 0.04 * cloth.noise3(c, 0.004)
    relax = 4
    cuff_zone = B.arm < Ltot + 0.004
    if shade_kind == "knit":
        shade = shade * (1 - 0.12 * (np.sin(c[:, 1] * 900) > 0.3))
        trim = cuff_zone.astype(float)
        thick = thick + 0.0015 * cuff_zone
    elif shade_kind == "mitten":
        relax = 40
        thick = thick + 0.002 * (dw > 0.06)
        trim = cuff_zone.astype(float)
        shade = shade * (1 - 0.1 * (np.sin(c[:, 1] * 700 + c[:, 0] * 300) > 0.4))
    elif shade_kind == "puffy":
        relax = 24
        thick = thick + 0.006 * cuff_zone
        trim = ((dw > 0.03) & (dw < 0.07)).astype(float) * 0 + cuff_zone.astype(float)
        shade = shade * (1 - 0.15 * (np.abs(np.sin(dw * 160)) < 0.2))
    elif shade_kind == "sport":
        trim = ((dw > 0.03) & (dw < 0.06)).astype(float)
    elif shade_kind == "driving":
        # Holes over the knuckles' backs and a strap at the wrist.
        sg = B.side
        back = (B.normals[:, 0] * sg) > 0.4
        holes = back & (np.abs(dw - 0.075) < 0.006) & (np.sin(c[:, 2] * 380) > 0.4)
        inside = np.where(holes, -0.001, inside)
        trim = cuff_zone.astype(float)
    elif shade_kind == "leather":
        sg = B.side
        back = (B.normals[:, 0] * sg) > 0.4
        stitch = back & (np.abs(np.sin(c[:, 2] * 160)) < 0.06) & (dw > 0.03) & (dw < 0.08)
        shade = shade * (1 - 0.25 * stitch)
    g = Garment(inside, thick, relax=relax, shade=shade, trim=trim, hem=0.0025)
    g.material = mat
    if shade_kind in ("driving",):
        g.trim_material = B_ if "tint_b" in tints else mat
    return cloth.garment_items(B, g)


def glove_nodes(build: str, gid: str) -> list[glb.Node]:
    out = []
    for hand, names in (("relaxed", None), ("grip", "hand_grip_r"), ("hold", "hand_hold_r")):
        B = cloth.base(build, hand=hand, part="hands")
        nodes = cloth.nodes_for(B, glove_items(B, gid))
        if names is None:
            out += nodes
        else:
            for n in nodes:
                if n.name == "hand_r":
                    out.append(glb.Node(names, n.origin, n.primitives))
    return out


def joint_count() -> int:
    return len(body.JOINTS)
