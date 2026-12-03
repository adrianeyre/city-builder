"""
Shoes on a build's own feet: an upper over the foot (toes merged into a toe box, lengthened and
shaped round, pointed or square), cut at its collar or up the shin for boots; a sole extruded from
the foot's outline with a bevelled edge, tread and toe spring; laces, a tongue, eyelets, heel tabs,
side stripes, toe caps, elastic gussets, buckles and straps as each style asks.
"""
from __future__ import annotations

from dataclasses import dataclass, field, replace

import numpy as np

import cloth
import geom
from cloth import Base, Extra, Garment

# ---------------------------------------------------------------------------------------------
# The foot's own frame.


@dataclass
class Foot:
    side: float
    heel: np.ndarray
    toe: np.ndarray
    u: np.ndarray       # heel -> toe (in xz)
    v: np.ndarray       # across, outwards
    length: float
    width: float


def feet(B: Base) -> dict[str, Foot]:
    out = {}
    for s, sg in (("l", 1.0), ("r", -1.0)):
        sel = (B.side == sg) & (B.coords[:, 1] < 0.03)
        c = B.coords[sel]
        h = c[np.argmin(c[:, 2])]
        t = c[np.argmax(c[:, 2])]
        u = np.array([t[0] - h[0], 0, t[2] - h[2]])
        L = np.linalg.norm(u)
        u /= L
        v = np.cross([0, 1.0, 0], u) * -sg
        v = v * np.sign(v[0] * sg)
        w = np.ptp(c @ v)
        out[s] = Foot(sg, np.array([h[0], 0, h[2]]), t, u, v, float(L), float(w))
    return out


def foot_fields(B: Base, F: dict[str, Foot]) -> tuple[np.ndarray, np.ndarray]:
    """Per vertex: how far along its foot (0 heel, 1 toe) and across it (m, + outwards)."""
    along = np.zeros(len(B.coords))
    across = np.zeros(len(B.coords))
    for s, f in F.items():
        on = B.side == f.side
        d = B.coords - f.heel
        along = np.where(on, (d @ f.u) / f.length, along)
        across = np.where(on, d @ f.v, across)
    return along, across


# ---------------------------------------------------------------------------------------------
# Specs.


@dataclass
class ShoeSpec:
    collar: float = 0.07          # opening's height at the heel (m)
    front: float = 0.1            # opening's height at the throat (over the tongue)
    shaft: float = 0.0            # boots: height of the top (m); 0 for shoes
    sole: float = 0.022
    sole_material: object = None
    toe: str = "round"            # round, pointed, square, chunky
    laces: int = 0                # eyelet pairs
    ease: float = 0.003
    stripe: bool = False          # a stripe along the outside in the trim colour
    toecap: bool = False          # the toe in the trim colour
    heel_tab: bool = False
    gusset: bool = False          # elastic sides (Chelsea boots) in the trim colour
    heel: float = 0.0             # a heel block (m tall) at the back
    material: object = None
    straps: list = field(default_factory=list)   # sandals: (along, width) bands over the foot
    toe_post: bool = False        # flip-flops
    saddle: bool = False          # loafers: a strap across the vamp in the trim colour
    brogue: bool = False          # punched wing-tip
    welt: bool = False            # stitched welt (a raised rim above the sole)
    shine: bool = False
    pull_loops: bool = False      # boots
    tread: float = 0.5
    platform: float = 0.0         # extra sole thickness (m)
    quilted: bool = False
    upper_trim: object = None     # fn(along, across, y) -> mask
    relax: int = 12
    backless: bool = False        # mules and clogs


def upper_inside(B: Base, s: ShoeSpec, along: np.ndarray, across: np.ndarray, F: dict[str, Foot]) -> np.ndarray:
    y = B.coords[:, 1]
    if s.shaft:
        top = s.shaft - 0.012 * np.clip(-np.cos(np.arctan2(across, along)), 0, 1)
        return top - y
    # The collar: from the heel round under the ankle bones to the throat over the tongue.
    side_dip = 0.012 * np.exp(-((along - 0.22) / 0.12) ** 2)
    line = np.interp(along, [-0.2, 0.08, 0.3, 0.45, 0.7, 1.2], [s.collar, s.collar, s.collar - 0.01, s.front, s.front, s.front])
    line = line - side_dip * (np.abs(across) > 0.02)
    if s.backless:
        return np.minimum(line - y, (along - 0.42) * 0.25 + 0.0)
    return line - y


def make_last(B: Base, s: ShoeSpec, F: dict[str, Foot], along: np.ndarray, across: np.ndarray) -> np.ndarray:
    """
    The shoe's last: the foot as cloth sees it, with the toes replaced by a smooth toe box (the
    largest radius from a point inside the forefoot in each direction, blurred), lengthened and
    shaped round, pointed, square or chunky.
    """
    c = B.smooth.copy()
    nt, npf = 18, 36
    for k, f in F.items():
        on = np.where(B.side == f.side)[0]
        p = B.coords[on]
        a = along[on]
        up = np.array([0, 1.0, 0])
        ctr = f.heel + f.u * f.length * 0.62
        ctr[1] = 0.028
        mid = np.median(across[on][a > 0.5])
        ctr = ctr + f.v * mid
        d = p - ctr
        x, y, z = d @ f.u, d @ up, d @ f.v
        r = np.sqrt(x * x + y * y + z * z) + 1e-9
        th = np.arccos(np.clip(y / r, -1, 1))              # from up
        ph = np.arctan2(z, x)                              # round from forwards
        ti = np.clip((th / np.pi * nt).astype(int), 0, nt - 1)
        pi = ((ph + np.pi) / (2 * np.pi) * npf).astype(int) % npf
        R = np.zeros((nt, npf))
        low = (p[:, 1] < 0.09) & (a > 0.35)
        np.maximum.at(R, (ti[low], pi[low]), r[low])
        # Fill empty bins and blur (in both directions, phi wrapping).
        for _ in range(6):
            nb = np.maximum.reduce([np.roll(R, 1, 1), np.roll(R, -1, 1), np.vstack([R[1:], R[-1:]]), np.vstack([R[:1], R[:-1]])])
            R = np.where(R == 0, nb, R)
        for _ in range(2):
            R = np.maximum.reduce([R, np.roll(R, 1, 1), np.roll(R, -1, 1)])
        for _ in range(8):
            R = 0.4 * R + 0.15 * (np.roll(R, 1, 1) + np.roll(R, -1, 1)) + 0.15 * (np.vstack([R[1:], R[-1:]]) + np.vstack([R[:1], R[:-1]]))
        ext = {"round": 0.012, "pointed": 0.032, "square": 0.016, "chunky": 0.016}[s.toe]

        def onto(pts, R=R, ctr=ctr, f=f):
            d = pts - ctr
            x, y, z = d @ f.u, d[:, 1], d @ f.v
            r = np.sqrt(x * x + y * y + z * z) + 1e-9
            th = np.arccos(np.clip(y / r, -1, 1))
            ph = np.arctan2(z, x)
            tf = np.clip(th / np.pi * nt - 0.5, 0, nt - 1.001)
            pf = (ph + np.pi) / (2 * np.pi) * npf - 0.5
            t0 = np.floor(tf).astype(int)
            p0 = np.floor(pf).astype(int)
            ft, fp = tf - t0, pf - p0
            p0m, p1m = p0 % npf, (p0 + 1) % npf
            env = (R[t0, p0m] * (1 - ft) * (1 - fp) + R[t0, p1m] * (1 - ft) * fp
                   + R[t0 + 1, p0m] * ft * (1 - fp) + R[t0 + 1, p1m] * ft * fp)
            fwd = np.clip(x / r, 0, 1)
            env = env * 1.02 + 0.002 + ext * fwd ** 3
            if s.toe == "pointed":
                env = env * (1 - 0.1 * fwd ** 2 * np.abs(z / r))
            if s.toe == "chunky":
                env = env + 0.006 * (y > -0.01) * fwd
            q = ctr + (d / r[:, None]) * env[:, None]
            if s.toe == "square":
                qx = (q - ctr) @ f.u
                q = q - f.u * (np.maximum(qx - (f.length * 0.38 + ext * 0.6), 0) * 0.6)[:, None]
            q[:, 1] = np.maximum(q[:, 1], 0.003)
            return q

        w = geom.smoothstep(0.5, 0.66, a)[:, None]
        c[on] = c[on] * (1 - w) + onto(c[on]) * w
        # Untangle: relax over the surface, back onto it each round.
        sel = on[a > 0.45]
        ws = geom.smoothstep(0.5, 0.66, along[sel])[:, None]
        for _ in range(40):
            lap = cloth.laplacian(c, B.nb)[sel] - c[sel]
            p_ = c[sel] + 0.6 * lap
            c[sel] = p_ * (1 - ws) + onto(p_) * ws
    # Toe spring (as the sole's).
    c[:, 1] = c[:, 1] + 0.009 * geom.smoothstep(0.78, 1.08, along) * geom.smoothstep(0.08, 0.0, c[:, 1] - 0.0)
    return c


def sole_mesh(B: Base, f: Foot, s: ShoeSpec, last: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """The sole: the last's outline extruded, bevelled, with a tread and toe spring."""
    on = (B.side == f.side) & (last[:, 1] < 0.035)
    c = last[on]
    ctr = f.heel + f.u * f.length * 0.5
    d = c - ctr
    a_u = d @ f.u
    a_v = d @ f.v
    ang = np.arctan2(a_v, a_u)
    rad = np.hypot(a_u, a_v)
    n = 72
    bins = ((ang + np.pi) / (2 * np.pi) * n).astype(int) % n
    R = np.zeros(n)
    np.maximum.at(R, bins, rad)
    for _ in range(4):
        R = np.maximum(R, 0.5 * (np.roll(R, 1) + np.roll(R, -1)))
        R = 0.5 * R + 0.25 * (np.roll(R, 1) + np.roll(R, -1))
    A = np.linspace(-np.pi, np.pi, n, endpoint=False) + np.pi / n
    fwd = np.clip(np.cos(A), 0, 1)
    R = R + 0.005 + s.ease + (0.004 if s.toe == "chunky" else 0) + (0.003 if s.welt else 0)
    outline = ctr + (np.cos(A)[:, None] * f.u + np.sin(A)[:, None] * f.v) * R[:, None]
    along_o = ((outline - f.heel) @ f.u) / f.length
    h = s.sole + s.platform
    heel_rise = s.heel * geom.smoothstep(0.38, 0.25, along_o)
    spring = 0.009 * geom.smoothstep(0.78, 1.08, along_o)
    # Rows: bottom (inset), bottom edge, tread groove, top edge, top (inset).
    rows = [(-0.003, -0.004), (-0.001, 0.0), (h * 0.45, 0.0005), (h * 0.55, 0.0), (h - 0.002, 0.0), (h, -0.003)]
    pts = []
    for y, inset in rows:
        yy = y + spring + (heel_rise if y > 0 else 0) * (y / h if h else 0)
        p = ctr + (np.cos(A)[:, None] * f.u + np.sin(A)[:, None] * f.v) * (R + inset)[:, None]
        p[:, 1] = yy
        pts.append(p)
    pts = np.array(pts)
    rws = len(rows)
    coords = pts.reshape(-1, 3)
    tris = geom.grid_tris(rws, n, wrap=True)
    # Caps.
    cb = len(coords)
    bottom = ctr.copy()
    bottom[1] = -0.003
    top = ctr.copy()
    top[1] = h
    coords = np.vstack([coords, bottom, top])
    k = np.arange(n)
    tris = np.vstack([tris, np.c_[np.full(n, cb), (k + 1) % n, k], np.c_[np.full(n, cb + 1), (rws - 1) * n + k, (rws - 1) * n + (k + 1) % n]])
    col = np.ones((len(coords), 3))
    # Tread groove and bottom darker; the top edge lighter.
    col[2 * n:4 * n] *= 1 - 0.3 * s.tread
    col[:n] *= 0.6
    col[-2] *= 0.5
    return coords, tris, col


def _resample(P: np.ndarray, n: int) -> np.ndarray:
    d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
    t = np.linspace(0, d[-1], n)
    return np.stack([np.interp(t, d, P[:, k]) for k in range(3)], -1)


def throat(B: Base, f: Foot, surf: np.ndarray, along: np.ndarray, across: np.ndarray, top: float):
    """The lacing's centre line on the upper: over the instep from the toe box up to `top`."""
    on = B.side == f.side
    y = B.coords[:, 1]
    mid = on & (np.abs(across) < 0.012)
    pts = []
    for a in np.linspace(0.7, 0.42, 12):
        c = np.where(mid & (np.abs(along - a) < 0.025) & (y < top))[0]
        if len(c):
            pts.append(c[np.argmax(surf[c, 1])])
    for h in np.arange(0.1, top - 0.012, 0.012):
        c = np.where(mid & (np.abs(y - h) < 0.008) & (B.normals @ f.u > 0.2))[0]
        if len(c):
            pts.append(c[np.argmax(along[c])])
    if len(pts) < 3:
        return None
    idx = np.array(pts)
    P = surf[idx]
    N = B.normals[idx]
    for _ in range(3):
        P[1:-1] = 0.5 * P[1:-1] + 0.25 * (P[:-2] + P[2:])
    return P, N


def laces(B: Base, f: Foot, surf: np.ndarray, along: np.ndarray, across: np.ndarray, n: int, top: float) -> geom.Mesh:
    """Eyelets and criss-cross laces up the throat, with a bow at the top pair."""
    m = geom.Mesh()
    th = throat(B, f, surf, along, across, top)
    if th is None:
        return m
    P, N = th
    Q = _resample(P, n)
    NN = _resample(N, n)
    NN /= np.linalg.norm(NN, axis=1, keepdims=True)
    T = np.gradient(Q, axis=0)
    T /= np.linalg.norm(T, axis=1, keepdims=True) + 1e-9
    on = np.where(B.side == f.side)[0]
    S = surf[on]
    eyes = []
    for q, nrm, tg in zip(Q, NN, T):
        lat = np.cross(nrm, tg)
        lat /= np.linalg.norm(lat) + 1e-9
        row = []
        for sx in (-1, 1):
            want = q + lat * sx * 0.015
            i = np.argmin(((S - want) ** 2).sum(1))
            nn = B.normals[on[i]]
            row.append((S[i] + nn * 0.0012, nn))
        eyes.append(row)
    for i, row in enumerate(eyes):
        for (p, nrm) in row:
            cc, tt = geom.torus(p, nrm, 0.0026, 0.0008, 10, 4)
            m.add(cc, tt, np.array([0.3, 0.3, 0.3]))
        if i + 1 < len(eyes):
            nxt = eyes[i + 1]
            for a_, b_ in ((row[0], nxt[1]), (row[1], nxt[0])):
                mid = (a_[0] + b_[0]) / 2 + (a_[1] + b_[1]) / 2 * 0.0035
                cc, tt = geom.tube(np.array([a_[0], mid, b_[0]]), 0.0015, 5, caps=True, flat=0.55)
                m.add(cc, tt, np.array([1.0, 1.0, 1.0]))
    # The bow over the top pair.
    a_, b_ = eyes[-1]
    nrm = a_[1] + b_[1]
    nrm /= np.linalg.norm(nrm)
    p = (a_[0] + b_[0]) / 2 + nrm * 0.004
    lat = b_[0] - a_[0]
    lat /= np.linalg.norm(lat)
    down = -T[-1]
    for sx in (-1, 1):
        loop = p + lat * sx * 0.011 + down * 0.002
        cc, tt = geom.torus(loop, np.cross(nrm, lat) * 0.3 + nrm * 0.7, 0.008, 0.0014, 14, 5)
        m.add(cc, tt, np.array([1.0, 1.0, 1.0]))
        tail = np.array([p, p + lat * sx * 0.006 + down * 0.012 + nrm * 0.002, p + lat * sx * 0.01 + down * 0.028])
        cc, tt = geom.tube(tail, 0.0014, 5, caps=True, flat=0.55)
        m.add(cc, tt, np.array([1.0, 1.0, 1.0]))
    cc, tt = geom.sphere(p, 0.0032, 6, 8)
    m.add(cc, tt, np.array([1.0, 1.0, 1.0]))
    return m


def make_shoes(B: Base, s: ShoeSpec) -> list[tuple]:
    F = feet(B)
    along, across = foot_fields(B, F)
    y = B.coords[:, 1]
    inside = upper_inside(B, s, along, across, F)
    if s.straps or s.toe_post:
        # Sandals: only the straps.
        bands = np.full(len(y), -1.0)
        for a0, w in s.straps:
            bands = np.maximum(bands, w / 2 - np.abs(along - a0) * F["l"].length)
        bands = np.minimum(bands, 0.08 - y)
        bands = np.minimum(bands, y - 0.006)
        inside = bands
    thick = s.ease + 0.003 * geom.smoothstep(0.6, 0.9, along)
    if s.quilted:
        thick = thick + 0.006
    shade = 1 + 0.05 * cloth.noise3(B.coords, 0.006)
    trim = np.zeros(len(y))
    if s.stripe:
        line = 0.022 + 0.05 * np.clip(along - 0.2, 0, 1)
        trim = np.maximum(trim, ((np.abs(y - line) < 0.008) & (along > 0.22) & (along < 0.72) & (across > 0.01)).astype(float))
    if s.toecap:
        trim = np.maximum(trim, (along > 0.82).astype(float))
    if s.gusset:
        trim = np.maximum(trim, ((np.abs(along - 0.3) < 0.07) & (np.abs(across) > 0.02) & (y > 0.04)).astype(float))
    if s.heel_tab:
        trim = np.maximum(trim, ((along < 0.08) & (y > s.collar - 0.03)).astype(float))
    if s.saddle:
        trim = np.maximum(trim, ((np.abs(along - 0.6) < 0.05) & (y > 0.03)).astype(float))
    if s.upper_trim is not None:
        trim = np.maximum(trim, s.upper_trim(along, across, y))
    if s.brogue:
        wing = np.abs(along - (0.78 + 0.25 * (np.abs(across) / 0.05) ** 2))
        shade = shade * (1 - 0.35 * (wing < 0.012) * (np.sin(along * 400) > 0))
        shade = shade * (1 - 0.25 * (np.abs(along - 0.62) < 0.008))
    last = make_last(B, s, F, along, across)
    # The upper is cut and offset from the last itself (its own normals: no toes in them).
    B0 = B
    B = replace(B, coords=last, smooth=last, normals=cloth.glb.vertex_normals(last, B.tris))
    g = Garment(inside, thick, relax=s.relax, shade=shade, trim=trim, hem=0.003)
    if s.material is not None:
        g.material = s.material
    elif s.shine:
        g.material = cloth.TINT_A_SHINY
    if (inside > 0).any():
        items = cloth.garment_items(B, g)
        surf = g.surface
    else:
        items, surf = [], B.coords
    sole_mat = s.sole_material or cloth.RUBBER
    for k, f in F.items():
        c, t, col = sole_mesh(B, f, s, last)
        items.append((sole_mat, c, cloth.glb.vertex_normals(c, t), col, t, B.weights_at(c)))
        m = geom.Mesh()
        if s.laces:
            m.extend(laces(B, f, surf, along, across, s.laces, (s.shaft - 0.01) if s.shaft else s.front + 0.005))
        if s.toe_post:
            on = B.side == f.side
            cand = np.where(on & (np.abs(along - 0.86) < 0.04) & (np.abs(across + 0.012) < 0.012))[0]
            if len(cand):
                top = B.coords[cand[np.argmax(B.coords[cand, 1])]]
                for sx in (-1, 1):
                    end = f.heel + f.u * f.length * 0.55 + f.v * sx * f.width * 0.55
                    end[1] = 0.03
                    path = np.array([[top[0], s.sole, top[2]], top + np.array([0, 0.008, 0]), (top + end) / 2 + np.array([0, 0.02, 0]), end])
                    cc, tt = geom.tube(path, 0.004, 6, caps=True, flat=0.5)
                    m.add(cc, tt, np.array([1.0, 1.0, 1.0]))
        if s.pull_loops:
            on = B.side == f.side
            cand = np.where(on & (along < 0.1) & (np.abs(B.coords[:, 1] - (s.shaft - 0.02)) < 0.02))[0]
            if len(cand):
                i = cand[np.argmin(along[cand])]
                p = surf[i]
                cc, tt = geom.torus(p + np.array([0, 0.012, 0]), f.v, 0.009, 0.002, 12, 5)
                m.add(cc, tt, np.array([1.0, 1.0, 1.0]))
        if m.n:
            cc, tt, kk = m.arrays()
            items.append((cloth.TINT_B if s.laces else cloth.TINT_A, cc, cloth.glb.vertex_normals(cc, tt), kk, tt, B.weights_at(cc)))
    return items


SHOE_SPECS: dict[str, ShoeSpec] = {
    "trainers": ShoeSpec(collar=0.07, front=0.095, sole=0.024, laces=5, stripe=True, heel_tab=True),
    "boots": ShoeSpec(shaft=0.17, sole=0.028, sole_material=cloth.RUBBER_DARK, laces=7, toe="round", heel=0.01, tread=1.0,
                      ease=0.004, toecap=False, pull_loops=True),
    "smart": ShoeSpec(collar=0.058, front=0.085, sole=0.014, sole_material=cloth.RUBBER_DARK, laces=4, toe="pointed",
                      heel=0.012, shine=True, welt=True),
    "sandals": ShoeSpec(sole=0.02, sole_material=cloth.LEATHER, straps=[(0.7, 0.025), (0.45, 0.03)], ease=0.003),
    "hightops": ShoeSpec(shaft=0.13, sole=0.026, laces=8, toecap=True, stripe=False, heel_tab=True),
    "runners": ShoeSpec(collar=0.068, front=0.09, sole=0.032, laces=5, stripe=True, heel_tab=True, toe="chunky", tread=1.0),
    "loafers": ShoeSpec(collar=0.05, front=0.065, sole=0.014, sole_material=cloth.LEATHER, toe="round", saddle=True,
                        heel=0.01, shine=True),
    "chelsea": ShoeSpec(shaft=0.15, sole=0.022, sole_material=cloth.RUBBER_DARK, gusset=True, heel=0.018, shine=True,
                        pull_loops=True),
    "wellies": ShoeSpec(shaft=0.34, sole=0.024, sole_material=cloth.RUBBER_DARK, ease=0.012, toe="round", shine=True,
                        tread=1.0, upper_trim=lambda a, x, y: (y > 0.31).astype(float)),
    # ---- New styles.
    "canvas": ShoeSpec(collar=0.062, front=0.09, sole=0.02, sole_material=cloth.WHITE, laces=5, toecap=True, tread=0.3),
    "platforms": ShoeSpec(collar=0.07, front=0.095, sole=0.024, platform=0.03, sole_material=cloth.WHITE, laces=5,
                          heel_tab=True, tread=0.6),
    "brogues": ShoeSpec(collar=0.058, front=0.088, sole=0.016, sole_material=cloth.LEATHER, laces=5, brogue=True,
                        welt=True, shine=True, heel=0.012),
    "heels": ShoeSpec(collar=0.045, front=0.05, sole=0.01, sole_material=cloth.BLACK, toe="pointed", heel=0.03,
                      shine=True, ease=0.002),
    "flats": ShoeSpec(collar=0.04, front=0.046, sole=0.008, sole_material=cloth.RUBBER_DARK, toe="round", ease=0.002,
                      toecap=True),
    "ankleboots": ShoeSpec(shaft=0.12, sole=0.016, sole_material=cloth.RUBBER_DARK, heel=0.025, shine=True,
                           toe="round", pull_loops=True),
    "hikers": ShoeSpec(shaft=0.14, sole=0.032, sole_material=cloth.RUBBER_DARK, laces=7, toe="chunky", tread=1.0,
                       toecap=True, heel_tab=True, ease=0.005, quilted=False),
    "cowboy": ShoeSpec(shaft=0.27, sole=0.016, sole_material=cloth.LEATHER, toe="pointed", heel=0.035, shine=True,
                       pull_loops=True, ease=0.008, upper_trim=lambda a, x, y: (y > 0.13).astype(float)),
    "flipflops": ShoeSpec(sole=0.014, sole_material=cloth.TINT_B, toe_post=True),
    "mules": ShoeSpec(collar=0.06, front=0.08, sole=0.016, sole_material=cloth.LEATHER, backless=True, toe="square",
                      shine=True),
    "clogs": ShoeSpec(collar=0.07, front=0.09, sole=0.034, sole_material=cloth.LEATHER, backless=True, toe="chunky",
                      shine=True, ease=0.004),
    "skate": ShoeSpec(collar=0.072, front=0.1, sole=0.024, sole_material=cloth.WHITE, laces=6, toe="chunky", stripe=True,
                      heel_tab=True, ease=0.005, tread=0.3),
}


def shoe_items(B: Base, shoe_id: str) -> list[tuple]:
    return make_shoes(B, SHOE_SPECS[shoe_id])
