"""
Tops and bottoms: each a spec turned into a `cloth.Garment` on a build's base. They are built from
a few shared parts (necklines, sleeves, hems, drape, folds, collars, hoods, plackets, pockets,
zips, buttons, waistbands, belts, skirts) so they hang and layer alike.

Layering: tops lie over bottoms (a top's hem stands further off the body than a waistband), and
trousers' hems over shoes.
"""
from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np

import cloth
import geom
from cloth import Base, Extra, Garment, smin

# ---------------------------------------------------------------------------------------------
# Fields shared by tops and bottoms.


def top_drapes(B: Base, slope: float = 0.3, sleeve_slope: float = 0.05) -> list:
    torso = ((B.arm < 0.0) & (B.leg < 0.0)).astype(float)
    arms = (B.arm > 0.0).astype(float)
    armpit = -(B.j["shoulder_l"][1] - 0.1)
    out = [("torso", torso, slope, armpit, None, None)]
    for s, sg in (("l", 1), ("r", -1)):
        out.append(("arm", arms * (B.side == sg), sleeve_slope, 0.02, s, None))
    return out


def leg_drapes(B: Base, slope: float = 0.1, start: float = 0.04) -> list:
    out = []
    for s, sg in (("l", 1), ("r", -1)):
        out.append(("leg", (B.leg > 0.0) * (B.side == sg) * 1.0, slope, start, s, 0.0))
    return out


def seat_drape(B: Base, slope: float = 0.25) -> list:
    hips = ((B.arm < 0.0) & (B.leg < 0.0) & (B.coords[:, 1] < B.j["pelvis"][1] + 0.05)).astype(float)
    return [("torso", hips, slope, -(B.j["pelvis"][1] + 0.05), None, None)]


def torso_hem(B: Base, below_pelvis: float) -> np.ndarray:
    """> 0 above a hem `below_pelvis` metres below the pelvis joint (level all round)."""
    return B.coords[:, 1] - (B.j["pelvis"][1] - below_pelvis)


def sleeve(B: Base, length: float) -> np.ndarray:
    """> 0 up the arm from a cuff `length` m down it from the shoulder."""
    return length - B.arm


def no_legs(B: Base) -> np.ndarray:
    return 0.02 - B.leg


def body_folds(B: Base, amp: float, seed: float = 0.0) -> np.ndarray:
    """Soft drape on the torso: long folds from the chest to the waist, and bunching at the waist."""
    c = B.coords
    y = c[:, 1] - B.j["pelvis"][1]
    ph = c[:, 0] * 50 + y * 14 * np.sign(c[:, 0]) + seed + 2 * np.sin(c[:, 2] * 30)
    lower = geom.smoothstep(0.35, 0.05, y)
    return amp * lower * np.clip(np.sin(ph), 0, None) ** 2 * (B.arm < 0) * (B.leg < 0.02)


def arm_folds(B: Base, amp: float, start: float = 0.0) -> np.ndarray:
    """Folds round the sleeves: bunched at the inside of the elbow and above the cuff."""
    ang = cloth.limb_angle(B, "arm")
    elbow = B.arm_len[0]
    near_elbow = np.exp(-((B.arm - elbow) / 0.06) ** 2)
    inner = 0.5 + 0.5 * np.cos(ang)
    return cloth.ring_folds(B.arm, (B.arm > start) * (0.35 + 0.8 * near_elbow * inner), 95, amp, ang)


def leg_folds(B: Base, amp: float, hem: float) -> np.ndarray:
    ang = cloth.limb_angle(B, "leg")
    knee = B.leg_len[0]
    near_knee = np.exp(-((B.leg - knee) / 0.07) ** 2) * (0.5 - 0.5 * np.cos(ang))
    stack = geom.smoothstep(hem - 0.14, hem - 0.01, B.leg)
    crotch = np.exp(-((B.leg - 0.05) / 0.06) ** 2) * (0.5 + 0.5 * np.cos(ang))
    return cloth.ring_folds(B.leg, (B.leg > 0.02) * (0.2 + 0.6 * near_knee + 1.0 * stack + 0.5 * crotch), 70, amp, ang, 1.0)


def side_seam(B: Base) -> np.ndarray:
    """Distance (m) from the side seams of the torso and the underarm seams."""
    c = B.coords
    torso = np.abs(np.abs(B.theta) - np.pi / 2) * np.hypot(c[:, 0], c[:, 2] - B.j["spine"][2])
    ang = cloth.limb_angle(B, "arm")
    under = np.abs(np.abs(ang) - np.pi) * 0.04
    return np.where(B.arm > 0.02, under, torso)


def armhole(B: Base, at: float = 0.035) -> np.ndarray:
    return np.where(B.arm > -0.05, B.arm - at, 1.0)


def front(B: Base) -> np.ndarray:
    return (np.cos(B.theta) > 0) & (B.arm < 0) & (B.leg < 0.02)


def centre_dist(B: Base) -> np.ndarray:
    """Distance (m) from the centre front line."""
    return np.where(front(B), np.abs(B.coords[:, 0]), 1.0)


def weave(B: Base, scale: float = 0.012, amount: float = 0.06) -> np.ndarray:
    return 1 + amount * cloth.noise3(B.coords, scale) + amount * 0.6 * cloth.noise3(B.coords, scale * 2.7, 1.3)


def check(B: Base, size: float = 0.04, depth: float = 0.22) -> np.ndarray:
    """A check in shading: crossing bands round the body and along it."""
    c = B.coords
    a = cloth.limb_angle(B, "arm")
    u = np.where(B.arm > 0.02, a * 0.045, B.theta * np.hypot(c[:, 0], c[:, 2] - B.j["spine"][2]))
    v = np.where(B.arm > 0.02, B.arm, c[:, 1])
    bu = geom.smoothstep(0.2, 0.5, np.sin(u * 2 * np.pi / size))
    bv = geom.smoothstep(0.2, 0.5, np.sin(v * 2 * np.pi / size))
    return 1 - depth * (0.5 * bu + 0.5 * bv)


def quilting(B: Base, pitch: float) -> np.ndarray:
    """0 in a quilted puffer's stitched channels, 1 in the middle of each baffle."""
    v = np.where(B.arm > 0.02, B.arm, -B.coords[:, 1])
    ph = (v / pitch) % 1.0
    return np.sin(np.pi * ph) ** 0.6


# ---------------------------------------------------------------------------------------------
# Pieces made after cutting: collars, hoods, drawstrings, buttons, zips, belts.


def neck_loop(B: Base, C: np.ndarray, T: np.ndarray) -> np.ndarray | None:
    loops = cloth.boundary_loops(T)
    if not loops:
        return None
    nk = B.j["neck"]
    best = min(loops, key=lambda l: np.linalg.norm(C[l].mean(0) - nk))
    if np.linalg.norm(C[best].mean(0) - nk) > 0.14:
        return None
    return best


def _loop_frame(B: Base, C: np.ndarray, loop: np.ndarray, n: int = 72):
    """A neck loop resampled evenly (by angle round the neck, from the back round by the left),
    with its outward directions and angles (0 at the front)."""
    p = C[loop]
    nk = B.j["neck"]
    ang = np.arctan2(p[:, 0] - nk[0], p[:, 2] - nk[2])
    order = np.argsort(ang)
    p, ang = p[order], ang[order]
    A = np.linspace(-np.pi, np.pi, n, endpoint=False)
    Pw = np.vstack([p[-1:], p, p[:1]])
    Aw = np.r_[ang[-1] - 2 * np.pi, ang, ang[0] + 2 * np.pi]
    pts = np.c_[[np.interp(A, Aw, Pw[:, i]) for i in range(3)]].T
    out = pts - np.array([nk[0], 0, nk[2]])
    out[:, 1] = 0
    out /= np.linalg.norm(out, axis=1, keepdims=True)
    return pts, out, A


def sweep(pts: np.ndarray, out: np.ndarray, profile, closed: bool, colour=1.0) -> geom.Mesh:
    """A strip along `pts` with a cross-section `profile` of (out, up) offsets, (k, 2) or per point (n, k, 2)."""
    up = np.array([0, 1.0, 0])
    prof = np.asarray(profile, float)
    if prof.ndim == 2:
        prof = np.broadcast_to(prof, (len(pts),) + prof.shape)
    k = prof.shape[1]
    V = pts[:, None, :] + out[:, None, :] * prof[..., 0:1] + up * prof[..., 1:2]
    coords = V.reshape(-1, 3)
    rows, cols = len(pts), k
    tris = []
    rr = rows if closed else rows - 1
    for i in range(rr):
        i2 = (i + 1) % rows
        for j in range(cols - 1):
            a, b, c, d = i * cols + j, i * cols + j + 1, i2 * cols + j, i2 * cols + j + 1
            tris += [(a, b, c), (b, d, c)]
    col = np.ones((len(coords), 3)) * np.asarray(colour)
    return geom.Mesh().add(coords, np.array(tris), col)


def crew_collar(height: float = 0.012, roll: float = 0.004):
    """A ribbed band round a crew neck."""
    def f(B: Base, C, T, surf) -> list[Extra]:
        loop = neck_loop(B, C, T)
        if loop is None:
            return []
        pts, out, _ = _loop_frame(B, C, loop)
        prof = [(-0.002, -0.004), (roll, -0.001), (roll * 0.9, height * 0.6), (0.001, height), (-0.003, height * 0.8)]
        return [Extra(cloth.TINT_A, sweep(pts, out, prof, True, 0.85))]
    return f


def roll_neck(height: float = 0.065):
    """A turtleneck's folded-over roll up the neck."""
    def f(B: Base, C, T, surf) -> list[Extra]:
        loop = neck_loop(B, C, T)
        if loop is None:
            return []
        pts, out, ang = _loop_frame(B, C, loop)
        fr = np.clip(np.cos(ang), 0, 1)[:, None]
        h = height * (1 - 0.4 * fr)
        z = np.zeros_like(h)
        prof = np.stack([np.c_[z - 0.004, z - 0.004], np.c_[z + 0.004, z + h * 0.2], np.c_[z + 0.0, z + h * 0.6],
                         np.c_[z + 0.004, z + h * 0.95], np.c_[z + 0.011, z + h * 1.0], np.c_[z + 0.016, z + h * 0.75],
                         np.c_[z + 0.015, z + h * 0.45]], axis=1)
        return [Extra(cloth.TINT_A, sweep(pts, out, prof, True, 0.9))]
    return f


def shirt_collar(stand: float = 0.025, fall: float = 0.04, spread: float = 0.6, trim: bool = False, gap: float = 0.15):
    """A shirt or polo collar: a stand up the neck and a fall folded down over it, pointed at the front."""
    def f(B: Base, C, T, surf) -> list[Extra]:
        loop = neck_loop(B, C, T)
        if loop is None:
            return []
        pts, out, ang = _loop_frame(B, C, loop)
        # From the front-left round the back to the front-right (open at the front).
        a2 = np.where(ang < 0, ang + 2 * np.pi, ang)
        keep = (a2 > gap) & (a2 < 2 * np.pi - gap)
        order = np.argsort(a2[keep])
        pts, out, ang = pts[keep][order], out[keep][order], ang[keep][order]
        fr = np.clip(np.cos(ang), 0, 1) ** 4
        z = np.zeros(len(pts))
        fl = fall * (1 + spread * fr)
        prof = np.stack([np.c_[z - 0.003, z - 0.003], np.c_[z - 0.001, z + stand * 0.95], np.c_[z + 0.004, z + stand + 0.003],
                         np.c_[z + 0.01 + 0.03 * fr, z + stand - fl * 0.55], np.c_[z + 0.014 + 0.045 * fr, z + stand - fl]], axis=1)
        mat = cloth.TINT_B if trim else cloth.TINT_A
        return [Extra(mat, sweep(pts, out, prof, False, 0.95))]
    return f


def stand_collar(height: float = 0.05, trim: bool = True, ribbed: bool = False):
    """A jacket's stand-up collar (open at the zip)."""
    def f(B: Base, C, T, surf) -> list[Extra]:
        loop = neck_loop(B, C, T)
        if loop is None:
            return []
        pts, out, ang = _loop_frame(B, C, loop)
        a2 = np.where(ang < 0, ang + 2 * np.pi, ang)
        keep = (a2 > 0.06) & (a2 < 2 * np.pi - 0.06)
        order = np.argsort(a2[keep])
        pts, out, ang = pts[keep][order], out[keep][order], ang[keep][order]
        h = height * (1 - 0.25 * np.clip(np.cos(ang), 0, 1))
        z = np.zeros(len(pts))
        prof = np.stack([np.c_[z - 0.002, z - 0.004], np.c_[z + 0.006, z], np.c_[z + 0.004, z + h * 0.9],
                         np.c_[z - 0.001, z + h], np.c_[z - 0.006, z + h * 0.8]], axis=1)
        m = sweep(pts, out, prof, False, 0.92)
        if ribbed:
            c, t, k = m.arrays()
            k = k * (0.85 + 0.15 * np.sin(np.repeat(np.arange(len(pts)), 5) * 2.0))[:, None]
            m = geom.Mesh().add(c, t, k)
        return [Extra(cloth.TINT_B if trim else cloth.TINT_A, m)]
    return f


def hood(depth: float = 0.17):
    """A hood lying down over the upper back: a deep fold from shoulder to shoulder round the neck."""
    def f(B: Base, C, T, surf) -> list[Extra]:
        loop = neck_loop(B, C, T)
        if loop is None:
            return []
        pts, out, ang = _loop_frame(B, C, loop)
        a2 = np.where(ang < 0, ang + 2 * np.pi, ang)
        keep = (a2 > 0.45) & (a2 < 2 * np.pi - 0.45)
        order = np.argsort(a2[keep])
        pts, out = pts[keep][order], out[keep][order]
        s = np.sin(np.linspace(0, np.pi, len(pts))) ** 0.8
        size = 0.2 + 0.8 * s
        z = np.zeros(len(pts))
        d = depth * size
        prof = np.stack([np.c_[z, z - 0.006], np.c_[z + 0.008, z + 0.028 * size], np.c_[z + 0.03 * size, z + 0.045 * size],
                         np.c_[z + 0.052 * size, z + 0.02 * size], np.c_[z + 0.06 * size, z - d * 0.4],
                         np.c_[z + 0.045 * size, z - d * 0.8], np.c_[z + 0.024 * size, z - d], np.c_[z + 0.006, z - d * 0.92]], axis=1)
        outer = sweep(pts, out, prof, False, np.array([0.95, 0.95, 0.95]))
        c, t, k = outer.arrays()
        # Darker in the fold's underside.
        shade = np.tile(np.array([0.7, 0.85, 1.0, 1.0, 0.95, 0.85, 0.75, 0.6]), len(pts))
        outer = geom.Mesh().add(c, t, k * shade[:, None])
        lining = sweep(pts, out, prof[:, :3] * np.array([0.55, 0.85]) + np.array([0.004, 0.003]), False, 0.75)
        return [Extra(cloth.TINT_A, outer), Extra(cloth.TINT_B, lining)]
    return f


def drawstrings(length: float = 0.16, material=None, at: str = "neck"):
    def f(B: Base, C, T, surf) -> list[Extra]:
        m = geom.Mesh()
        if at == "neck":
            loop = neck_loop(B, C, T)
            if loop is None:
                return []
            pts, out, ang = _loop_frame(B, C, loop)
            starts = [(pts[int(np.argmin(np.abs(ang - sx * 0.35)))], sx) for sx in (-1, 1)]
        else:
            y = B.j["pelvis"][1] + 0.0
            starts = []
            for sx in (-1, 1):
                cand = np.where(front(B) & (np.abs(B.coords[:, 1] - y) < 0.01) & (np.abs(B.coords[:, 0] - sx * 0.025) < 0.012))[0]
                if len(cand):
                    starts.append((surf[cand[0]], sx))
        for p0, sx in starts:
            path = [p0]
            for k in range(1, 12):
                t = k / 11
                q = p0 + np.array([sx * 0.008 * t, -length * t, 0.0])
                _, n, vi = B.nearest(q)
                off = np.dot(q - surf[vi], n)
                if off < 0.004:
                    q = q + n * (0.004 - off)
                path.append(q)
            path = np.array(path)
            cc, tt = geom.tube(path, 0.0028, 6, caps=True)
            m.add(cc, tt, np.array([1.0, 1.0, 1.0]))
            cc, tt = geom.tube(np.array([path[-1], path[-1] + np.array([0, -0.02, 0.001])]), 0.0032, 6, caps=True)
            m.add(cc, tt, np.array([0.55, 0.55, 0.55]))
        return [Extra(material or cloth.TINT_B, m)]
    return f


def button_row(xs: float, ys: list[float], r: float = 0.0065, material=None, lift: float = 0.0015):
    """Buttons at heights `ys` (m from the pelvis joint) on the centre front (x = xs)."""
    def f(B: Base, C, T, surf) -> list[Extra]:
        m = geom.Mesh()
        for y in ys:
            ty = B.j["pelvis"][1] + y
            cand = np.where(front(B) & (np.abs(B.coords[:, 1] - ty) < 0.012))[0]
            if not len(cand):
                continue
            i = cand[np.argmin(np.abs(B.coords[cand, 0] - xs))]
            n = B.normals[i]
            p = surf[i] + n * lift
            cc, tt = geom.torus(p, n, r * 0.72, r * 0.3, 16, 6)
            m.add(cc, tt, np.array([1.0, 1.0, 1.0]))
            cc, tt = geom.disc(p + n * r * 0.12, n, r * 0.75, 14)
            m.add(cc, tt, np.array([0.85, 0.85, 0.85]))
            u = np.cross(n, [0, 1.0, 0])
            u /= np.linalg.norm(u)
            v = np.cross(n, u)
            for hx in (-1, 1):
                for hy in (-1, 1):
                    cc, tt = geom.disc(p + n * r * 0.14 + (u * hx + v * hy) * r * 0.22, n, r * 0.1, 6)
                    m.add(cc, tt, np.array([0.25, 0.25, 0.25]))
        return [Extra(material or cloth.TINT_B, m)]
    return f


def zip_front(top_rel: float, bottom_rel: float, material=None, pull: bool = True):
    """A zip up the centre front from `bottom_rel` to `top_rel` (m from the pelvis joint)."""
    def f(B: Base, C, T, surf) -> list[Extra]:
        m = geom.Mesh()
        y0, y1 = B.j["pelvis"][1] + bottom_rel, B.j["pelvis"][1] + top_rel
        path = []
        for y in np.arange(y0, y1, 0.006):
            cand = np.where(front(B) & (np.abs(B.coords[:, 1] - y) < 0.01) & (np.abs(B.coords[:, 0]) < 0.02))[0]
            if not len(cand):
                continue
            path.append(np.array([0.0, y, surf[cand, 2].max() + 0.0015]))
        if len(path) < 3:
            return []
        path = np.array(path)
        path[:, 2] = np.convolve(np.pad(path[:, 2], 2, mode="edge"), np.ones(5) / 5, mode="valid")
        cc, tt = geom.tube(path, 0.0035, 4, caps=True, flat=0.3, up_hint=np.array([0, 0, 1.0]))
        m.add(cc, tt, np.array([0.9, 0.9, 0.9]))
        if pull:
            p = path[-2] + np.array([0, -0.012, 0.003])
            cc, tt = geom.box(p, (0.009, 0.022, 0.0035))
            m.add(cc, tt, np.array([1.0, 1.0, 1.0]))
        return [Extra(material or cloth.STEEL, m)]
    return f


def patch(B: Base, under: np.ndarray, inside: np.ndarray, lift: float, material, shade: np.ndarray | None = None,
          trim: bool = False) -> Extra:
    """A piece of cloth sewn on over a garment's surface (pockets, flaps, panels, lapels)."""
    if not (inside > 0).any():
        return Extra(material, geom.Mesh())
    g = Garment(inside, lift, relax=2, under=under, shade=shade, hem=0.002)
    try:
        C, T, K, W, tt, _ = cloth.make(B, g)
    except ValueError:
        return Extra(material, geom.Mesh())
    if len(T) == 0:
        return Extra(material, geom.Mesh())
    used = np.unique(T)
    remap = -np.ones(len(C), dtype=np.int64)
    remap[used] = np.arange(len(used))
    m = geom.Mesh().add(C[used], remap[T], K[used])
    return Extra(cloth.TINT_B if trim else material, m, W[used])


def patch_post(fn):
    """A post step making patches from the garment's own outer surface."""
    def f(B: Base, C, T, surf) -> list[Extra]:
        return fn(B, surf)
    return f


def rect_field(u: np.ndarray, v: np.ndarray, hu: float, hv: float, round_: float = 0.006) -> np.ndarray:
    """> 0 inside a rounded rectangle of half sizes (hu, hv) in coordinates (u, v)."""
    du = np.abs(u) - hu + round_
    dv = np.abs(v) - hv + round_
    outside = np.hypot(np.maximum(du, 0), np.maximum(dv, 0)) + np.minimum(np.maximum(du, dv), 0)
    return round_ - outside


def pocket_on_front(cx: float, cy: float, hw: float, hh: float, lift: float = 0.0018, flap: bool = False, trim: bool = False):
    """Patch pockets on the front (centre x, y from the pelvis joint), mirrored to both sides."""
    def make_(B: Base, surf: np.ndarray) -> list[Extra]:
        c = B.coords
        res = []
        for sx in (1, -1):
            u = c[:, 0] - sx * cx
            v = c[:, 1] - (B.j["pelvis"][1] + cy)
            rf = rect_field(u, v, hw, hh)
            ins = np.where(front(B), rf, -1)
            res.append(patch(B, surf, ins, lift, cloth.TINT_A, cloth.line_shade(rf - 0.004, 0.0035, 0.25), trim))
            if flap:
                rf2 = rect_field(u, v - hh + 0.012, hw + 0.003, 0.014)
                res.append(patch(B, surf, np.where(front(B), rf2, -1), lift + 0.003, cloth.TINT_A, None, trim))
        return res
    return make_


def side_pocket(cy: float, hw: float = 0.05, hh: float = 0.065, flap: bool = True, trim: bool = False):
    """Cargo pockets on the outsides of the thighs (cy: down the leg, m)."""
    def make_(B: Base, surf: np.ndarray) -> list[Extra]:
        ang = cloth.limb_angle(B, "leg")
        u = (np.abs(ang) - np.pi / 2) * 0.075
        v = -(B.leg - cy)
        rf = rect_field(u, v, hw, hh)
        res = [patch(B, surf, np.where(B.leg > 0.05, rf, -1), 0.004, cloth.TINT_A, cloth.line_shade(rf - 0.004, 0.0035, 0.25), trim)]
        if flap:
            rf2 = rect_field(u, v - hh + 0.016, hw + 0.004, 0.018)
            res.append(patch(B, surf, np.where(B.leg > 0.05, rf2, -1), 0.0075, cloth.TINT_A, None, trim))
        return res
    return make_


def back_pockets(B: Base, surf: np.ndarray) -> list[Extra]:
    rel = B.coords - B.j["pelvis"]
    back = (np.cos(B.theta) < -0.3) & (B.arm < 0)
    res = []
    for sx in (1, -1):
        u = rel[:, 0] - sx * 0.075
        v = rel[:, 1] + 0.065
        point = np.where(v < 0, np.abs(u) * 0.5, 0)
        rf = rect_field(u, v + point, 0.06, 0.068, 0.004)
        res.append(patch(B, surf, np.where(back, rf, -1), 0.0018, cloth.TINT_A, cloth.line_shade(rf - 0.005, 0.0035, 0.3)))
    return res


def belt(material=None, buckle: bool = True, height: float = 0.032, at: float = 0.012):
    """A belt round the waistband (at: m above the pelvis joint)."""
    def f(B: Base, C, T, surf) -> list[Extra]:
        y = B.j["pelvis"][1] + at
        pz = B.j["spine"][2]
        ring = []
        for a in np.linspace(-np.pi, np.pi, 72, endpoint=False):
            da = (B.theta - a + np.pi) % (2 * np.pi) - np.pi
            cand = np.where((np.abs(B.coords[:, 1] - y) < 0.012) & (np.abs(da) < 0.12) & (B.arm < 0))[0]
            if not len(cand):
                continue
            r = np.max(np.hypot(surf[cand, 0], surf[cand, 2] - pz))
            ring.append(np.array([np.sin(a) * (r + 0.003), y, pz + np.cos(a) * (r + 0.003)]))
        if len(ring) < 10:
            return []
        ring = np.array(ring)
        out = ring - np.array([0, y, pz])
        out /= np.linalg.norm(out, axis=1, keepdims=True)
        prof = [(-0.002, -height / 2), (0.002, -height / 2), (0.002, height / 2), (-0.002, height / 2)]
        res = [Extra(material or cloth.LEATHER, sweep(ring, out, prof, True, 1.0))]
        if buckle:
            i = int(np.argmin(np.abs(np.arctan2(out[:, 0], out[:, 2]))))
            p = ring[i] + out[i] * 0.004
            m = geom.Mesh()
            cc, tt = geom.box(p, (0.045, height * 1.15, 0.005))
            m.add(cc, tt, np.array([1.0, 1.0, 1.0]))
            res.append(Extra(cloth.STEEL, m))
        return res
    return f


def belt_loops(B: Base, surf: np.ndarray) -> list[Extra]:
    res = []
    y = B.j["pelvis"][1] + 0.012
    for a in (-2.6, -1.4, -0.6, 0.6, 1.4, 2.6, np.pi):
        u = ((B.theta - a + np.pi) % (2 * np.pi) - np.pi) * 0.13
        v = B.coords[:, 1] - y
        res.append(patch(B, surf, np.where(B.arm < 0, rect_field(u, v, 0.005, 0.022, 0.002), -1), 0.0022, cloth.TINT_A))
    return res


def frayed_hem(B: Base, C, T, surf) -> list[Extra]:
    """Loose threads hanging from cut-off hems."""
    m = geom.Mesh()
    rng = np.random.default_rng(3)
    for loop in cloth.boundary_loops(T):
        p = C[loop]
        if p[:, 1].mean() > B.j["pelvis"][1] - 0.05:
            continue
        for i in range(len(loop)):
            if rng.random() < 0.4:
                continue
            a = p[i]
            L = rng.uniform(0.005, 0.014)
            path = np.array([a, a + np.array([0, -L * 0.5, 0]) + rng.normal(0, 0.001, 3), a + np.array([0, -L, 0]) + rng.normal(0, 0.002, 3)])
            cc, tt = geom.strand(path, 0.004, 0.0012, np.array([0, 0, 1.0]))
            m.add(cc, tt, np.array([0.95, 0.95, 0.95]))
    return [Extra(cloth.TINT_A, m)]


def turnups(h: float):
    def f(B: Base, C, T, surf) -> list[Extra]:
        res = []
        for loop in cloth.boundary_loops(T):
            p = C[loop]
            if p[:, 1].mean() > B.j["pelvis"][1] - 0.1 or len(loop) < 8:
                continue
            ctr = p.mean(0)
            out = p - ctr
            out[:, 1] = 0
            out /= np.linalg.norm(out, axis=1, keepdims=True) + 1e-9
            prof = [(-0.001, -0.001), (0.004, 0.001), (0.004, h), (-0.001, h + 0.002)]
            res.append(Extra(cloth.TINT_A, sweep(p, out, prof, True, 0.9)))
        return res
    return f


# ---------------------------------------------------------------------------------------------
# Tops.


@dataclass
class TopSpec:
    neck: str = "crew"            # crew, v, scoop, collar, roll, stand, lapel, boat, square, halter
    sleeve: float | None = 0.4    # as a fraction of the arm's length to the wrist (None: none)
    hem: float = 0.07             # m below the pelvis joint (negative: above it)
    ease: float = 0.004
    slope: float = 0.3            # how sharply the cloth follows the body in below the chest
    sleeve_slope: float = 0.05
    folds: float = 0.004
    cuff: float = 0.0             # ribbed cuff (m)
    trim_cuffs: bool = False
    band: float = 0.0             # ribbed waistband (m)
    trim_band: bool = False
    shade: str = "jersey"         # jersey, knit, check, denim, quilted, smooth, sports, stripes, leather
    front: str | None = None      # open (an opening down the centre front)
    post: list = field(default_factory=list)
    patches: list = field(default_factory=list)
    trim_region: object = None    # fn(B) -> mask of tint_b
    armhole: float = 0.0          # sleeveless: how far in from the shoulder the armhole cuts
    puffy: float = 0.0
    neck_drop: float = 0.012
    neck_width: float = 1.0
    shoulders: float = 0.0        # padded shoulders
    material: object = None
    skirt: dict | None = None     # a skirt or coat's lower part: skirt_mesh args (+ open: front opening)


def neckline(B: Base, s: TopSpec) -> np.ndarray:
    c = B.coords
    if s.neck in ("v", "lapel"):
        drop = {"v": 0.1, "lapel": 0.2}[s.neck]
        nd = cloth.neck_dist(B, width=s.neck_width)
        top = B.j["neck"][1] - 0.03
        depth = top - c[:, 1]
        half = 0.07 * s.neck_width * np.clip(1 - depth / drop, 0, 1)
        vee = np.where(front(B) & (depth > -0.04), np.abs(c[:, 0]) - half, 1.0)
        return np.minimum(nd, vee)
    if s.neck == "scoop":
        return cloth.neck_dist(B, front_drop=0.08, width=1.3 * s.neck_width)
    if s.neck == "boat":
        return cloth.neck_dist(B, front_drop=0.0, width=1.6 * s.neck_width, back_rise=0.0)
    if s.neck == "square":
        top = B.j["neck"][1] - 0.1
        sq = np.where(front(B), np.maximum(top - c[:, 1], np.abs(c[:, 0]) - 0.08), 1.0)
        return np.minimum(cloth.neck_dist(B, width=1.35), sq)
    if s.neck == "halter":
        # Straps round the neck: bare shoulders and back.
        back = np.cos(B.theta) < -0.1
        strap = np.abs(np.abs(c[:, 0]) - 0.045) - 0.018
        h = np.where(back, B.j["spine"][1] + 0.12 - c[:, 1], np.where(c[:, 1] > B.j["shoulder_l"][1] - 0.12, -strap, 1.0))
        return np.minimum(h, B.j["neck"][1] - 0.012 - c[:, 1])
    if s.neck in ("roll", "stand"):
        h = 0.05 if s.neck == "roll" else 0.035
        return B.j["neck"][1] + h - c[:, 1] - 0.025 * np.clip(np.cos(B.theta), 0, 1)
    return cloth.neck_dist(B, front_drop=s.neck_drop, width=s.neck_width)


def make_top(B: Base, s: TopSpec) -> Garment:
    c = B.coords
    nd = neckline(B, s)
    if s.sleeve is None:
        inside = smin(nd, -B.arm - s.armhole, 0.01)
    else:
        L = (B.arm_len[0] + B.arm_len[1]) * s.sleeve
        inside = smin(nd, sleeve(B, L), 0.006)
    # The hem is level round the body; the sleeves keep their own length.
    hem_f = np.where(B.arm > 0.03, np.maximum(torso_hem(B, s.hem), 0.05), torso_hem(B, s.hem))
    inside = smin(inside, smin(hem_f, no_legs(B), 0.01), 0.008)
    y_rel = c[:, 1] - B.j["pelvis"][1]
    # Over a waistband and belt: the cloth blouses out a little round the waist.
    over = 0.012 if s.hem > 0.0 else 0.004
    thick = s.ease + 0.002 * (B.arm > 0.03) + over * geom.smoothstep(0.12, 0.0, y_rel) * (B.arm < 0)
    if s.puffy:
        thick = thick + s.puffy * (0.35 + 0.65 * quilting(B, 0.085))
    if s.shoulders:
        sh = np.exp(-(B.arm / 0.05) ** 2) * (c[:, 1] > B.j["shoulder_l"][1] - 0.03)
        thick = thick + s.shoulders * sh
    folds = body_folds(B, s.folds) + arm_folds(B, s.folds * 0.9, 0.03)
    shade = cloth.line_shade(side_seam(B), 0.004, 0.18) * cloth.line_shade(armhole(B), 0.004, 0.22) * weave(B)
    trim = np.zeros(len(c))
    L = (B.arm_len[0] + B.arm_len[1]) * (s.sleeve or 0)
    cuffs = ((B.arm > L - s.cuff) & (s.cuff > 0) & (B.arm > 0.05)).astype(float)
    band = ((c[:, 1] < B.j["pelvis"][1] - s.hem + s.band) & (s.band > 0) & (B.arm < 0)).astype(float)
    if s.trim_cuffs:
        trim = np.maximum(trim, cuffs)
    if s.trim_band:
        trim = np.maximum(trim, band)
    rib = np.maximum(cuffs, band)
    shade = shade * (1 - 0.14 * rib * (0.5 + 0.5 * np.sin(np.where(B.arm > 0, cloth.limb_angle(B, "arm") * 40, B.theta * 90))))
    thick = thick - 0.002 * rib
    if s.shade == "knit":
        u = B.theta * np.hypot(c[:, 0], c[:, 2] - B.j["spine"][2])
        col = np.sin(u * 2 * np.pi / 0.045)
        twist = np.sin(c[:, 1] * 2 * np.pi / 0.05 + np.sign(col))
        shade = shade * (1 - 0.14 * (col > 0.3) * (0.5 + 0.5 * twist)) * (1 + 0.05 * cloth.noise3(c, 0.006))
        thick = thick + 0.0015 * (col > 0.3) * (B.arm < 0) * (1 - rib)
    elif s.shade == "check":
        shade = shade * check(B)
    elif s.shade == "buffalo":
        shade = shade * check(B, 0.08, 0.42)
    elif s.shade == "stripes":
        shade = shade * (1 - 0.3 * (np.sin(np.where(B.arm > 0.02, B.arm, c[:, 1]) * 2 * np.pi / 0.03) > 0.3))
    elif s.shade == "denim":
        shade = shade * (1 + 0.1 * cloth.noise3(c, 0.015) + 0.06 * cloth.noise3(c, 0.04, 2.0))
        yoke = c[:, 1] - (B.j["shoulder_l"][1] - 0.07)
        shade = shade * cloth.line_shade(yoke, 0.004, 0.3) * cloth.line_shade(np.where(front(B), np.abs(c[:, 0]) - 0.07, 1), 0.004, 0.25)
    elif s.shade == "quilted":
        shade = shade * (0.74 + 0.26 * quilting(B, 0.085))
    elif s.shade == "leather":
        shade = shade * (1 + 0.08 * cloth.noise3(c, 0.02))
    if s.trim_region is not None:
        tr = s.trim_region(B)
        # A signed field (mm, > 0 in the trim colour) gives crisp pattern edges; masks are combined.
        trim = tr if tr.min() < 0 else np.maximum(trim, tr)
    if s.front == "open":
        inside = np.minimum(inside, np.where(front(B), np.abs(c[:, 0]) - 0.004, 1.0))
    g = Garment(inside, thick, relax=14, folds=folds, shade=shade, trim=trim, hem=0.0035,
                drapes=top_drapes(B, s.slope, s.sleeve_slope), post=list(s.post))
    if s.material is not None:
        g.material = s.material
    for p in s.patches:
        g.post.append(patch_post(p))
    return g


def side_panels(B: Base) -> np.ndarray:
    return ((np.abs(np.abs(B.theta) - np.pi / 2) < 0.35) & (B.arm < 0)).astype(float)


def v_inset(depth_m: float = 0.2):
    """The shirt seen in a jacket's V."""
    def f(B: Base) -> np.ndarray:
        c = B.coords
        top = B.j["neck"][1] - 0.03
        depth = top - c[:, 1]
        vee = np.abs(c[:, 0]) - 0.07 * np.clip(1 - depth / depth_m, 0, 1)
        return (front(B) & (vee < 0) & (depth > -0.04) & (depth < depth_m)).astype(float)
    return f


def lapels(B: Base, surf: np.ndarray) -> list[Extra]:
    c = B.coords
    res = []
    top = B.j["neck"][1] - 0.03
    depth = top - c[:, 1]
    edge = np.abs(c[:, 0]) - 0.07 * np.clip(1 - depth / 0.2, 0, 1)
    width = 0.03 + 0.03 * np.clip(1 - depth / 0.2, 0, 1)
    notch = (np.abs(depth - 0.03) < 0.007) & (edge > 0.03)
    for sx in (1, -1):
        ins = np.where(front(B) & (np.sign(c[:, 0]) == sx) & (depth > -0.04) & ~notch, np.minimum(edge, width - edge), -1)
        ins = np.minimum(ins, 0.2 - depth)
        res.append(patch(B, surf, ins, 0.003, cloth.TINT_A, cloth.line_shade(ins, 0.003, 0.3)))
    return res


def flap_pockets(B: Base, surf: np.ndarray) -> list[Extra]:
    c = B.coords
    res = []
    for sx in (1, -1):
        u = c[:, 0] - sx * 0.1
        v = c[:, 1] - (B.j["pelvis"][1] - 0.01)
        rf = rect_field(u, v, 0.06, 0.016)
        res.append(patch(B, surf, np.where(front(B), rf, -1), 0.003, cloth.TINT_A, cloth.line_shade(rf, 0.003, 0.3)))
    return res


def kangaroo(B: Base, surf: np.ndarray) -> list[Extra]:
    c = B.coords
    v = c[:, 1] - B.j["pelvis"][1]
    slant = np.abs(c[:, 0]) - 0.13 + np.clip(v, 0, None) * 0.5
    ins = np.where(front(B), np.minimum(-slant, 0.075 - np.abs(v)), -1)
    return [patch(B, surf, ins, 0.0035, cloth.TINT_A, cloth.line_shade(ins - 0.004, 0.0035, 0.25))]


def chest_pocket(B: Base, surf: np.ndarray) -> list[Extra]:
    c = B.coords
    u = c[:, 0] - 0.085
    v = c[:, 1] - (B.j["shoulder_l"][1] - 0.13)
    rf = rect_field(u, v, 0.045, 0.05)
    return [patch(B, surf, np.where(front(B), rf, -1), 0.0015, cloth.TINT_A, cloth.line_shade(rf - 0.004, 0.003, 0.25))]


def denim_chest_pockets(B: Base, surf: np.ndarray) -> list[Extra]:
    c = B.coords
    res = []
    for sx in (1, -1):
        u = c[:, 0] - sx * 0.085
        v = c[:, 1] - (B.j["shoulder_l"][1] - 0.12)
        rf = rect_field(u, v, 0.045, 0.05)
        res.append(patch(B, surf, np.where(front(B), rf, -1), 0.0018, cloth.TINT_A, cloth.line_shade(rf - 0.004, 0.003, 0.3)))
        rf2 = rect_field(u, v - 0.04, 0.05, 0.016)
        res.append(patch(B, surf, np.where(front(B), rf2, -1), 0.004, cloth.TINT_A, cloth.line_shade(rf2, 0.003, 0.3)))
    return res


def sleeve_pocket(B: Base, surf: np.ndarray) -> list[Extra]:
    ang = cloth.limb_angle(B, "arm")
    u = (ang - np.pi / 2) * 0.045
    v = B.arm - 0.12
    rf = rect_field(u, v, 0.025, 0.035)
    return [patch(B, surf, np.where((B.side > 0) & (B.arm > 0.05), rf, -1), 0.003, cloth.TINT_A, cloth.line_shade(rf - 0.004, 0.003, 0.3))]


def placket(B: Base, surf: np.ndarray) -> list[Extra]:
    c = B.coords
    y0 = B.j["neck"][1] - 0.035
    rf = rect_field(c[:, 0], c[:, 1] - (y0 - 0.06), 0.014, 0.06, 0.003)
    return [patch(B, surf, np.where(front(B), rf, -1), 0.0015, cloth.TINT_A, cloth.line_shade(rf - 0.002, 0.002, 0.25))]


# ---------------------------------------------------------------------------------------------
# More pieces for the wider wardrobe.


def hoops(width: float = 0.05, below: float = 0.06):
    """Wide horizontal bands (rugby hoops) in the trim colour, body and sleeves."""
    def f(B: Base) -> np.ndarray:
        y = np.where(B.arm > 0.06, B.j["shoulder_l"][1] - B.arm * 0.7, B.coords[:, 1])
        m = (np.sin(y * 2 * np.pi / (2 * width)) > 0) & (B.coords[:, 1] < B.j["neck"][1] - below)
        return m.astype(float)
    return f


def breton(pitch: float = 0.05, below: float = 0.07):
    """Stripes round the body below the chest and on the sleeves to the elbow."""
    def f(B: Base) -> np.ndarray:
        y = np.where(B.arm > 0.06, B.j["shoulder_l"][1] - 0.05 - B.arm * 0.9, B.coords[:, 1])
        # Whole stripes only (each the lower half of one pitch), so none is cut short at either end.
        base = np.floor(y / pitch) * pitch
        m = (np.sin(y * 2 * np.pi / pitch) > 0.1) & (base + pitch * 0.5 < B.j["shoulder_l"][1] - below) & (B.arm < 0.36)
        # Not over the waist, where the cloth gathers (the stripes would break up there).
        m &= (base > B.j["pelvis"][1] + 0.055) | (B.arm > 0.06)
        return m.astype(float)
    return f


def arm_stripes(width: float = 0.026):
    """A stripe down the outside of each sleeve (track tops)."""
    def f(B: Base) -> np.ndarray:
        a = cloth.limb_angle(B, "arm")
        d = np.abs(np.abs(a) - np.pi / 2) * 0.045
        return ((d < width / 2) & (B.arm > 0.04)).astype(float)
    return f


def chest_block(top_off: float = 0.08, depth: float = 0.1):
    """A colour block across the chest and upper arms."""
    def f(B: Base) -> np.ndarray:
        y = B.j["shoulder_l"][1] - top_off
        yy = np.where(B.arm > 0.05, B.j["shoulder_l"][1] - B.arm * 0.5, B.coords[:, 1])
        return ((yy < y) & (yy > y - depth)).astype(float)
    return f


def sleeves_and(fn=None):
    """The sleeves in the trim colour (a shirt under a waistcoat), plus another region."""
    def f(B: Base) -> np.ndarray:
        m = (B.arm > 0.035).astype(float)
        return np.maximum(m, fn(B)) if fn else m
    return f


def back_only(B: Base) -> np.ndarray:
    return ((np.cos(B.theta) < -0.25) & (B.arm < 0)).astype(float)


def double_buttons(ys: list[float], dx: float = 0.055, r: float = 0.0075, material=None):
    def f(B: Base, C, T, surf) -> list[Extra]:
        return button_row(dx, ys, r, material)(B, C, T, surf) + button_row(-dx, ys, r, material)(B, C, T, surf)
    return f


def epaulettes(B: Base, surf: np.ndarray) -> list[Extra]:
    res = []
    for sx in (1, -1):
        on = (np.sign(B.coords[:, 0]) == sx) & (B.coords[:, 1] > B.j["shoulder_l"][1] - 0.02)
        d = np.hypot(B.coords[:, 2] - B.j["shoulder_l"][2], 0) 
        ins = np.where(on & (B.arm < 0.03) & (B.arm > -0.09), 0.013 - d, -1)
        res.append(patch(B, surf, ins, 0.003, cloth.TINT_A, cloth.line_shade(ins, 0.002, 0.3)))
    return res


def waist_belt(material=None, at: float = 0.09, buckle: bool = True):
    """A belt at the natural waist over a coat."""
    def f(B: Base, C, T, surf) -> list[Extra]:
        return belt(material or cloth.TINT_A, buckle, 0.04, at)(B, C, T, surf)
    return f


def bib(B: Base, surf: np.ndarray) -> list[Extra]:
    """Dungarees: a bib on the chest and straps over the shoulders to the back."""
    c = B.coords
    pel = B.j["pelvis"][1]
    sh = B.j["shoulder_l"][1]
    res = []
    u, v = c[:, 0], c[:, 1] - (pel + 0.15)
    bib_ = np.where(front(B), rect_field(u, v, 0.11, 0.13, 0.01), -1)
    # The straps: 3.5 cm wide over each shoulder, crossing at the back.
    out = []
    for sx in (1, -1):
        x0 = sx * 0.085
        fr = np.cos(B.theta) > 0
        xs = np.where(fr, x0, sx * (0.07 - 0.12 * np.clip((sh - c[:, 1]) / 0.3, 0, 1)) * -1 + sx * 0.0)
        strap = np.where((B.arm < -0.005) & (c[:, 1] > pel + 0.1), 0.0175 - np.abs(c[:, 0] - xs), -1)
        out.append(strap)
    ins = np.maximum(bib_, np.maximum(out[0], out[1]))
    ins = np.minimum(ins, (B.j["neck"][1] + 0.1) - c[:, 1])
    shade = cloth.line_shade(ins - 0.004, 0.0025, 0.3) * (1 + 0.1 * cloth.noise3(c, 0.015))
    res.append(patch(B, surf, ins, 0.012, cloth.TINT_A, shade))
    # A chest pocket and the strap buckles.
    rf = rect_field(u, v - 0.03, 0.055, 0.05)
    res.append(patch(B, surf, np.where(front(B), rf, -1), 0.0135, cloth.TINT_A, cloth.line_shade(rf - 0.004, 0.0025, 0.3)))
    m = geom.Mesh()
    for sx in (1, -1):
        ty = pel + 0.27
        cand = np.where(front(B) & (np.abs(c[:, 1] - ty) < 0.01))[0]
        if not len(cand):
            continue
        i = cand[np.argmin(np.abs(c[cand, 0] - sx * 0.085))]
        n = B.normals[i]
        p = surf[i] + n * 0.015
        cc, tt = geom.box(p, (0.03, 0.02, 0.004))
        m.add(cc, tt, np.array([1.0, 1.0, 1.0]))
        cc, tt = geom.sphere(p + np.array([0, -0.02, 0.002]), 0.006, 6, 10, scale=(1, 1, 0.4))
        m.add(cc, tt, np.array([1.0, 1.0, 1.0]))
    res.append(Extra(cloth.STEEL, m))
    return res


def hood_fur(B: Base, C, T, surf) -> list[Extra]:
    return []


def coat_skirt_items(B: Base, top: "TopSpec", sk: dict) -> list[tuple]:
    """A coat's (or dress's) lower part: a skirt from the top's hem, open at the front if a coat."""
    kw = dict(sk)
    opening = kw.pop("open", 0.0)
    trim = kw.pop("trim", False)
    shade_buttons = kw.pop("buttons", None)
    kw.setdefault("waist", 0.03 - top.hem)
    kw.setdefault("ease", 0.012)
    C, T, K, W = skirt_mesh(B, **kw)
    if opening:
        pz = B.j["spine"][2]
        cen = C[T].mean(axis=1)
        a = np.arctan2(cen[:, 0], cen[:, 2] - pz)
        T = T[~(np.abs(a) < opening)]
        # The front edges a little darker (facing).
        av = np.arctan2(C[:, 0], C[:, 2] - pz)
        K = K * np.where((np.abs(av) < opening + 0.05)[:, None], 0.82, 1.0)
    N = cloth.glb.vertex_normals(C, T)
    if top.shade == "check" or top.shade == "tartan":
        a = np.arctan2(C[:, 0], C[:, 2] - B.j["spine"][2])
        u, v = a * 0.15, C[:, 1]
        K = K * (1 - 0.22 * (0.5 * geom.smoothstep(0.2, 0.5, np.sin(u * 2 * np.pi / 0.04)) + 0.5 * geom.smoothstep(0.2, 0.5, np.sin(v * 2 * np.pi / 0.04))))[:, None]
    mat = top.material or cloth.TINT_A
    return [(cloth.TINT_B if trim else mat, C, N, K, T, W)]


TOP_SPECS: dict[str, TopSpec] = {
    "tshirt": TopSpec(neck="crew", sleeve=0.4, hem=0.07, slope=0.15, post=[crew_collar()]),
    "hoodie": TopSpec(neck="crew", sleeve=1.0, hem=0.1, ease=0.007, slope=0.05, sleeve_slope=0.02, folds=0.006,
                      cuff=0.05, band=0.06, neck_width=1.08, post=[hood(), drawstrings()], patches=[kangaroo]),
    "jacket": TopSpec(neck="stand", sleeve=1.0, hem=0.06, ease=0.01, slope=0.12, sleeve_slope=0.02, folds=0.007,
                      cuff=0.05, trim_cuffs=True, band=0.055, trim_band=True, shade="smooth",
                      post=[zip_front(0.4, -0.06), stand_collar(0.035, True, True)], patches=[sleeve_pocket]),
    "jumper": TopSpec(neck="crew", sleeve=1.0, hem=0.09, ease=0.006, slope=0.08, sleeve_slope=0.02, folds=0.005,
                      cuff=0.05, band=0.06, shade="knit", post=[crew_collar(0.016, 0.006)]),
    "vest": TopSpec(neck="scoop", sleeve=None, armhole=0.045, hem=0.06, ease=0.0025, slope=0.5, folds=0.002, neck_width=1.1),
    "shirt": TopSpec(neck="crew", sleeve=1.0, hem=0.11, ease=0.006, slope=0.1, sleeve_slope=0.03, folds=0.006,
                     cuff=0.06, trim_cuffs=True, shade="check", neck_drop=0.02,
                     post=[shirt_collar(trim=True), button_row(0.0, [-0.05, 0.05, 0.15, 0.25, 0.35])], patches=[chest_pocket]),
    "polo": TopSpec(neck="crew", sleeve=0.4, hem=0.07, ease=0.005, slope=0.15, folds=0.004, cuff=0.025, trim_cuffs=True,
                    post=[shirt_collar(0.02, 0.03, 0.3, trim=True), button_row(0.0, [0.33, 0.37])], patches=[placket]),
    "sports": TopSpec(neck="v", sleeve=0.38, hem=0.09, ease=0.006, slope=0.1, folds=0.004, shade="sports", neck_width=0.6,
                      trim_region=lambda B: np.maximum(side_panels(B), (B.arm > 0.2).astype(float))),
    "crop": TopSpec(neck="scoop", sleeve=0.3, hem=-0.12, ease=0.0025, slope=0.6, folds=0.002, neck_width=1.15),
    "turtleneck": TopSpec(neck="roll", sleeve=1.0, hem=0.08, ease=0.004, slope=0.35, sleeve_slope=0.04, folds=0.004,
                          cuff=0.06, band=0.05, shade="knit", post=[roll_neck()]),
    "cardigan": TopSpec(neck="v", sleeve=1.0, hem=0.12, ease=0.007, slope=0.08, sleeve_slope=0.02, folds=0.005,
                        cuff=0.05, band=0.05, shade="knit", neck_width=0.85,
                        post=[button_row(0.0, [-0.08, 0.0, 0.08, 0.16, 0.24], 0.007)],
                        patches=[pocket_on_front(0.1, -0.03, 0.05, 0.055)],
                        trim_region=lambda B: (centre_dist(B) < 0.018).astype(float)),
    "denim": TopSpec(neck="crew", sleeve=1.0, hem=0.05, ease=0.009, slope=0.15, sleeve_slope=0.02, folds=0.007,
                     cuff=0.05, band=0.05, shade="denim", neck_drop=0.02,
                     post=[shirt_collar(0.02, 0.05, 0.4, trim=True), button_row(0.0, [-0.02, 0.07, 0.16, 0.25, 0.34], 0.007, cloth.STEEL)],
                     patches=[denim_chest_pockets]),
    "puffer": TopSpec(neck="stand", sleeve=1.0, hem=0.09, ease=0.012, slope=0.08, sleeve_slope=0.01, folds=0.0,
                      cuff=0.03, trim_cuffs=True, shade="quilted", puffy=0.018,
                      post=[zip_front(0.45, -0.09, cloth.TINT_B), stand_collar(0.06, False)]),
    "blazer": TopSpec(neck="crew", neck_drop=0.02, sleeve=1.0, hem=0.17, ease=0.007, slope=0.12, sleeve_slope=0.03, folds=0.004,
                      shade="smooth", shoulders=0.006, trim_region=v_inset(),
                      post=[shirt_collar(0.022, 0.035, 0.5, trim=True), button_row(0.0, [0.02, 0.1], 0.008)],
                      patches=[lapels, flap_pockets]),
    "dress": TopSpec(neck="scoop", sleeve=0.3, hem=-0.03, ease=0.003, slope=0.6, folds=0.002, neck_width=1.05,
                     skirt=dict(length=0.5, flare=0.3, ease=0.008), post=[waist_belt(cloth.TINT_B, 0.03, False)]),
    # ---- New tops.
    "longsleeve": TopSpec(neck="crew", sleeve=1.0, hem=0.08, slope=0.15, sleeve_slope=0.03, cuff=0.035, post=[crew_collar()]),
    "henley": TopSpec(neck="crew", sleeve=1.0, hem=0.08, ease=0.004, slope=0.2, sleeve_slope=0.03, cuff=0.04, shade="knit",
                      post=[crew_collar(0.01, 0.004), button_row(0.0, [0.3, 0.335, 0.37], 0.0055)], patches=[placket]),
    "breton": TopSpec(neck="boat", sleeve=0.75, hem=0.06, ease=0.003, slope=0.6, sleeve_slope=0.03, folds=0.0015, trim_region=breton()),
    "rugby": TopSpec(neck="crew", sleeve=1.0, hem=0.1, ease=0.007, slope=0.08, sleeve_slope=0.02, folds=0.005, cuff=0.05,
                     neck_drop=0.02, trim_region=hoops(),
                     post=[shirt_collar(0.02, 0.035, 0.4, trim=True), button_row(0.0, [0.3, 0.35], 0.006, cloth.WHITE)],
                     patches=[placket]),
    "flannel": TopSpec(neck="crew", sleeve=1.0, hem=0.11, ease=0.008, slope=0.08, sleeve_slope=0.03, folds=0.006, cuff=0.06,
                       shade="buffalo", neck_drop=0.02,
                       post=[shirt_collar(), button_row(0.0, [-0.05, 0.05, 0.15, 0.25, 0.35], 0.006, cloth.WHITE)],
                       patches=[denim_chest_pockets]),
    "sweatshirt": TopSpec(neck="crew", sleeve=1.0, hem=0.09, ease=0.007, slope=0.06, sleeve_slope=0.02, folds=0.006,
                          cuff=0.05, band=0.06, post=[crew_collar(0.016, 0.006)]),
    "ziphoodie": TopSpec(neck="crew", sleeve=1.0, hem=0.1, ease=0.007, slope=0.05, sleeve_slope=0.02, folds=0.006,
                         cuff=0.05, band=0.06, trim_cuffs=True, trim_band=True, neck_width=1.08,
                         post=[hood(), drawstrings(), zip_front(0.38, -0.095)], patches=[side_pocket(0.04, 0.045, 0.06, False)]),
    "tracktop": TopSpec(neck="stand", sleeve=1.0, hem=0.06, ease=0.006, slope=0.1, sleeve_slope=0.02, folds=0.004,
                        cuff=0.04, band=0.05, shade="sports", trim_region=arm_stripes(),
                        post=[zip_front(0.42, -0.055), stand_collar(0.04, True, True)]),
    "windbreaker": TopSpec(neck="stand", sleeve=1.0, hem=0.07, ease=0.012, slope=0.06, sleeve_slope=0.01, folds=0.008,
                           cuff=0.03, band=0.03, shade="smooth", material=cloth.TINT_A_SHINY, trim_region=chest_block(),
                           post=[hood(0.16), zip_front(0.42, -0.065)]),
    "raincoat": TopSpec(neck="stand", sleeve=1.0, hem=0.0, ease=0.012, slope=0.05, sleeve_slope=0.01, folds=0.006,
                        cuff=0.0, shade="smooth", material=cloth.TINT_A_SHINY,
                        skirt=dict(length=0.32, flare=0.18, ease=0.02, open=0.035),
                        post=[hood(0.17), button_row(0.0, [0.0, 0.1, 0.2, 0.3], 0.008, cloth.TINT_B)]),
    "trench": TopSpec(neck="crew", neck_drop=0.02, sleeve=1.0, hem=0.0, ease=0.011, slope=0.06, sleeve_slope=0.02, folds=0.006,
                      shade="smooth", shoulders=0.004, trim_region=v_inset(0.16),
                      skirt=dict(length=0.48, flare=0.22, ease=0.022, open=0.06),
                      post=[shirt_collar(0.025, 0.05, 0.6), double_buttons([0.12, 0.2, 0.28]), waist_belt(None, 0.08)],
                      patches=[lapels, epaulettes]),
    "parka": TopSpec(neck="stand", sleeve=1.0, hem=0.0, ease=0.014, slope=0.04, sleeve_slope=0.01, folds=0.007, cuff=0.04,
                     shade="smooth", puffy=0.004, skirt=dict(length=0.22, flare=0.12, ease=0.026, open=0.03),
                     post=[hood(0.18), zip_front(0.42, 0.0), drawstrings(0.1, at="waist")],
                     patches=[flap_pockets, sleeve_pocket]),
    "peacoat": TopSpec(neck="crew", neck_drop=0.02, sleeve=1.0, hem=0.0, ease=0.011, slope=0.06, sleeve_slope=0.02, folds=0.004,
                       shade="smooth", shoulders=0.005, trim_region=v_inset(0.14),
                       skirt=dict(length=0.18, flare=0.1, ease=0.02, open=0.0),
                       post=[shirt_collar(0.03, 0.05, 0.55), double_buttons([0.06, 0.15, 0.24], 0.06, 0.008, cloth.BLACK)],
                       patches=[lapels, flap_pockets]),
    "gilet": TopSpec(neck="stand", sleeve=None, armhole=0.01, hem=0.08, ease=0.012, slope=0.08, folds=0.0, shade="quilted",
                     puffy=0.016, post=[zip_front(0.44, -0.075, cloth.TINT_B), stand_collar(0.05, False)]),
    "waistcoat": TopSpec(neck="v", sleeve=1.0, hem=0.04, ease=0.004, slope=0.3, sleeve_slope=0.03, folds=0.003, cuff=0.05,
                         shade="smooth", neck_width=0.8,
                         trim_region=sleeves_and(v_inset(0.22)),
                         post=[shirt_collar(0.02, 0.035, 0.5, trim=True), button_row(0.0, [0.02, 0.07, 0.12, 0.17], 0.006)],
                         patches=[pocket_on_front(0.08, 0.06, 0.04, 0.007, 0.002, flap=True)]),
    "labcoat": TopSpec(neck="crew", neck_drop=0.02, sleeve=1.0, hem=0.0, ease=0.01, slope=0.06, sleeve_slope=0.02, folds=0.005,
                       shade="smooth", trim_region=v_inset(0.17),
                       skirt=dict(length=0.45, flare=0.14, ease=0.02, open=0.04),
                       post=[shirt_collar(0.02, 0.05, 0.6), button_row(0.0, [0.03, 0.12, 0.21], 0.007, cloth.WHITE)],
                       patches=[lapels, chest_pocket, flap_pockets]),
    "halter": TopSpec(neck="halter", sleeve=None, armhole=0.0, hem=0.0, ease=0.003, slope=0.5, folds=0.002),
    "boatneck": TopSpec(neck="boat", sleeve=0.7, hem=0.07, ease=0.004, slope=0.25, sleeve_slope=0.04, folds=0.003),
    "sundress": TopSpec(neck="square", sleeve=None, armhole=0.04, hem=-0.03, ease=0.003, slope=0.6, folds=0.002,
                        skirt=dict(length=0.42, flare=0.38, ease=0.008, tiers=1), post=[waist_belt(cloth.TINT_B, 0.03, False)]),
    "maxidress": TopSpec(neck="v", sleeve=0.25, hem=-0.03, ease=0.003, slope=0.6, folds=0.002, neck_width=0.7,
                         skirt=dict(length=0.86, flare=0.26, ease=0.01, tiers=2)),
}


# ---------------------------------------------------------------------------------------------
# Skirts: a surface hanging from the waist over the hips and legs.


def skirt_mesh(B: Base, length: float, flare: float, pleats: int = 0, waist: float = 0.03, ease: float = 0.006,
               rows: int = 40, cols: int = 96, tiers: int = 0, wrap: bool = False):
    """
    A skirt from `waist` m above the pelvis joint down to `length` m below it, flaring out by
    `flare` (m of radius per m down) below the widest of the hips and thighs. Returns coords,
    triangles, colours and skin weights.
    """
    from body import JOINT_INDEX as JI
    J = B.j
    pz = J["spine"][2]
    y0 = J["pelvis"][1] + waist
    y1 = J["pelvis"][1] - length
    ys = np.linspace(y0, y1, rows)
    angs = np.linspace(-np.pi, np.pi, cols, endpoint=False)
    c = B.coords
    rel = c - np.array([0, 0, pz])
    rr = np.hypot(rel[:, 0], rel[:, 2])
    aa = np.arctan2(rel[:, 0], rel[:, 2])
    ok = B.arm < 0
    R = np.zeros((rows, cols))
    for i, y in enumerate(ys):
        sel = ok & (np.abs(c[:, 1] - y) < 0.015)
        if not sel.any():
            R[i] = R[i - 1]
            continue
        ai = ((aa[sel] + np.pi) / (2 * np.pi) * cols).astype(int) % cols
        np.maximum.at(R[i], ai, rr[sel])
        for _ in range(8):
            R[i] = np.maximum(R[i], 0.5 * (np.roll(R[i], 1) + np.roll(R[i], -1)) * 0.985)
    hip = int(np.argmax(R.mean(axis=1)))
    for i in range(1, rows):
        dy = ys[i - 1] - ys[i]
        if i > hip:
            R[i] = np.maximum(R[i], R[i - 1] + flare * dy)
        else:
            R[i] = np.maximum(R[i], R[i - 1] - 0.15 * dy)
    for _ in range(3):
        R = 0.5 * R + 0.25 * (np.roll(R, 1, 1) + np.roll(R, -1, 1))
    R = R + ease
    down = np.linspace(0, 1, rows)[:, None]
    if pleats:
        ph = (angs[None, :] * pleats / (2 * np.pi)) % 1.0
        tri = np.abs(ph - 0.5) * 2
        R = R + (0.004 + 0.018 * down) * (tri - 0.5) * (down > 0.04)
        shade = 0.72 + 0.28 * tri
    else:
        wave = np.sin(angs[None, :] * 9 + np.sin(angs[None, :] * 2) * 2)
        R = R + 0.01 * down ** 1.5 * wave
        shade = 0.86 + 0.14 * wave * down
    if tiers:
        t = (down * tiers) % 1.0
        R = R + 0.008 * (t < 0.08) * (down > 0.1)
        shade = shade * (1 - 0.25 * (t < 0.05) * (down > 0.1))
    X = np.sin(angs)[None, :] * R
    Z = np.cos(angs)[None, :] * R + pz
    Y = np.repeat(ys[:, None], cols, axis=1)
    coords = np.stack([X, Y, Z], -1).reshape(-1, 3)
    tris = geom.grid_tris(rows, cols, wrap=True)
    col = np.repeat((np.ones((rows, cols)) * shade).reshape(-1, 1), 3, axis=1)
    if wrap:
        # A wrap's overlapping edge down the front-left.
        edge = np.abs(angs - 0.35) < 0.04
        col = col * np.where(np.tile(edge, rows)[:, None], 0.7, 1.0)
    W = np.zeros((len(coords), B.W.shape[1]))
    t = 0.85 * geom.smoothstep(J["hip_l"][1], y1, coords[:, 1])
    left = np.clip(0.5 + coords[:, 0] / 0.16, 0, 1)
    W[:, JI["pelvis"]] = 1 - t
    W[:, JI["hip_l"]] = t * left
    W[:, JI["hip_r"]] = t * (1 - left)
    # A turned hem: a lip inside the bottom row.
    last = (rows - 1) * cols + np.arange(cols)
    inner = coords[last] - np.c_[np.sin(angs), np.zeros(cols), np.cos(angs)] * 0.004 + np.array([0, 0.015, 0])
    n0 = len(coords)
    k = np.arange(cols)
    extra = np.r_[np.c_[last[k], n0 + k, last[(k + 1) % cols]], np.c_[last[(k + 1) % cols], n0 + k, n0 + (k + 1) % cols]]
    coords = np.vstack([coords, inner])
    tris = np.vstack([tris, extra])
    col = np.vstack([col, col[last] * 0.55])
    W = np.vstack([W, W[last]])
    return coords, tris, col, W


def waistband(B: Base, waist: float, height: float = 0.035, ease: float = 0.007):
    """A waistband ring (for skirts) as a post step."""
    def f(B: Base, C, T, surf) -> list[Extra]:
        pz = B.j["spine"][2]
        y = B.j["pelvis"][1] + waist - height / 2
        ring = []
        for a in np.linspace(-np.pi, np.pi, 72, endpoint=False):
            da = (B.theta - a + np.pi) % (2 * np.pi) - np.pi
            cand = np.where((np.abs(B.coords[:, 1] - y) < 0.015) & (np.abs(da) < 0.12) & (B.arm < 0))[0]
            if not len(cand):
                continue
            r = np.max(np.hypot(B.coords[cand, 0], B.coords[cand, 2] - pz)) + ease
            ring.append(np.array([np.sin(a) * r, y, pz + np.cos(a) * r]))
        ring = np.array(ring)
        out = ring - np.array([0, y, pz])
        out /= np.linalg.norm(out, axis=1, keepdims=True)
        prof = [(-0.003, -height / 2), (0.001, -height / 2), (0.001, height / 2), (-0.004, height / 2)]
        return [Extra(cloth.TINT_B, sweep(ring, out, prof, True, 0.95))]
    return f


# ---------------------------------------------------------------------------------------------
# Bottoms.


@dataclass
class BottomSpec:
    length: float | None = 1.0    # fraction of the leg (hip to ankle); None: a skirt
    waist: float = 0.03           # m above the pelvis joint
    ease: float = 0.005
    slope: float = 0.1            # leg taper below the seat (m/m); larger: follows the leg
    folds: float = 0.004
    shade: str = "twill"          # twill, denim, jersey, smooth, check, leather
    cuff: float = 0.0             # gathered cuff at the hem (joggers)
    trim_cuffs: bool = False
    stripe: bool = False          # side stripes in the trim colour
    crease: bool = False
    turnup: float = 0.0
    post: list = field(default_factory=list)
    patches: list = field(default_factory=list)
    skirt_length: float = 0.0
    skirt_flare: float = 0.25
    pleats: int = 0
    tiers: int = 0
    wrap: bool = False
    trim_waist: bool = False
    frayed: bool = False
    flare: float = 0.0            # bootcut / flares: legs widening below the knee
    material: object = None


def make_bottom(B: Base, s: BottomSpec) -> Garment:
    c = B.coords
    L = (B.leg_len[0] + B.leg_len[1]) * (s.length or 0.0) - 0.004
    waist = B.j["pelvis"][1] + s.waist
    inside = smin(waist - c[:, 1], L - B.leg, 0.006)
    inside = np.where(B.arm > 0.02, -1.0, inside)
    thick = s.ease + 0.003 * geom.smoothstep(0.2, 0.6, B.leg)
    if s.flare:
        thick = thick + s.flare * np.clip(B.leg - B.leg_len[0], 0, None)
    rib = np.zeros(len(c))
    if s.cuff:
        rib = (B.leg > L - s.cuff).astype(float)
        thick = thick - 0.004 * geom.smoothstep(L - s.cuff - 0.01, L - s.cuff, B.leg)
    folds = leg_folds(B, s.folds, L)
    ang = cloth.limb_angle(B, "leg")
    shade = weave(B, 0.012, 0.07)
    outseam = np.where(B.leg > 0.0, np.abs(np.abs(ang) - np.pi / 2) * 0.06, 1)
    shade *= cloth.line_shade(outseam, 0.004, 0.25) * cloth.line_shade(waist - 0.04 - c[:, 1], 0.004, 0.35)
    if s.shade == "denim":
        frontness = np.clip(np.cos(ang), 0, 1) * (B.leg > 0.05)
        shade *= 1 + 0.3 * frontness * (np.exp(-((B.leg - 0.18) / 0.12) ** 2) + 0.7 * np.exp(-((B.leg - B.leg_len[0]) / 0.06) ** 2))
        rel = c - B.j["pelvis"]
        fp = np.hypot(np.abs(rel[:, 0]) - 0.16, rel[:, 1] - 0.04) - 0.085
        shade *= np.where((np.cos(B.theta) > 0.2) & (rel[:, 1] > -0.06), cloth.line_shade(fp, 0.004, 0.4), 1)
    elif s.shade == "check":
        shade *= check(B)
    elif s.shade == "leather":
        shade *= 1 + 0.08 * cloth.noise3(c, 0.02)
    if s.crease:
        ridge = 1 - geom.smoothstep(0, 0.012, np.abs(ang) * 0.07)
        shade *= 1 + 0.18 * ridge * (B.leg > 0.1)
        folds = folds + 0.002 * ridge * (B.leg > 0.1)
    trim = np.zeros(len(c))
    if s.stripe:
        trim = np.maximum(trim, ((np.abs(np.abs(ang) - np.pi / 2) * 0.07 < 0.012) & (B.leg > 0.0)).astype(float))
    if s.trim_cuffs and s.cuff:
        trim = np.maximum(trim, rib)
    if s.trim_waist:
        trim = np.maximum(trim, ((c[:, 1] > waist - 0.04) & (B.arm < 0)).astype(float))
    shade *= 1 - 0.14 * rib * (0.5 + 0.5 * np.sin(ang * 50))
    g = Garment(inside, thick, relax=10, folds=folds, shade=shade, trim=trim, hem=0.004,
                drapes=seat_drape(B) + leg_drapes(B, s.slope), post=list(s.post), shape=[cloth.crotch_bridge])
    if s.material is not None:
        g.material = s.material
    for p in s.patches:
        g.post.append(patch_post(p))
    if s.frayed:
        g.post.append(frayed_hem)
    if s.turnup:
        g.post.append(turnups(s.turnup))
    return g


def skirt_items(B: Base, s: BottomSpec) -> list[tuple]:
    """A skirt as pieces for `cloth.nodes_for` (its waistband in the trim colour if asked)."""
    C, T, K, W = skirt_mesh(B, s.skirt_length, s.skirt_flare, s.pleats, s.waist, tiers=s.tiers, wrap=s.wrap)
    if s.shade == "check":
        a = np.arctan2(C[:, 0], C[:, 2] - B.j["spine"][2])
        u, v = a * 0.15, C[:, 1]
        K = K * (1 - 0.22 * (0.5 * geom.smoothstep(0.2, 0.5, np.sin(u * 2 * np.pi / 0.04)) + 0.5 * geom.smoothstep(0.2, 0.5, np.sin(v * 2 * np.pi / 0.04))))[:, None]
    N = cloth.glb.vertex_normals(C, T)
    items = [(s.material or cloth.TINT_A, C, N, K, T, W)]
    for fn in ([waistband(B, s.waist)] if s.trim_waist else []) + list(s.post):
        for ex in fn(B, C, T, C):
            c, t, k = ex.mesh.arrays()
            if len(t):
                items.append((ex.material, c, cloth.glb.vertex_normals(c, t), k, t, ex.weights if ex.weights is not None else B.weights_at(c)))
    return items


BOTTOM_SPECS: dict[str, BottomSpec] = {
    "jeans": BottomSpec(1.0, shade="denim", slope=0.12, patches=[back_pockets, belt_loops]),
    "shorts": BottomSpec(0.36, ease=0.008, slope=0.0, shade="twill", turnup=0.025, patches=[back_pockets, belt_loops]),
    "chinos": BottomSpec(1.0, ease=0.006, slope=0.1, shade="twill", post=[belt(cloth.TINT_B)], patches=[back_pockets]),
    "skirt": BottomSpec(None, skirt_length=0.3, skirt_flare=0.3, trim_waist=True, shade="smooth"),
    "joggers": BottomSpec(1.0, ease=0.009, slope=0.05, folds=0.006, cuff=0.07, stripe=True, shade="jersey",
                          post=[drawstrings(0.09, at="waist")]),
    "cargo": BottomSpec(1.0, ease=0.011, slope=0.03, folds=0.007, shade="twill", post=[belt(cloth.TINT_B)],
                        patches=[side_pocket(0.24), back_pockets]),
    "leggings": BottomSpec(0.98, ease=0.0018, slope=1.0, folds=0.0015, shade="jersey"),
    "pleated": BottomSpec(None, skirt_length=0.36, skirt_flare=0.35, pleats=22, trim_waist=True, shade="smooth"),
    "suit": BottomSpec(1.0, ease=0.008, slope=0.06, folds=0.004, shade="smooth", crease=True, post=[belt(cloth.TINT_B)]),
    "capris": BottomSpec(0.75, ease=0.004, slope=0.3, shade="twill", turnup=0.03),
    "cutoffs": BottomSpec(0.2, ease=0.006, slope=0.0, shade="denim", frayed=True, patches=[back_pockets, belt_loops]),
    # ---- New bottoms.
    "widelegs": BottomSpec(1.0, ease=0.02, slope=0.0, folds=0.006, shade="smooth", flare=0.02, crease=True),
    "flares": BottomSpec(1.0, ease=0.004, slope=0.4, shade="denim", flare=0.07, patches=[back_pockets, belt_loops]),
    "skinny": BottomSpec(0.98, ease=0.0025, slope=0.9, folds=0.002, shade="denim", patches=[back_pockets, belt_loops]),
    "bootcut": BottomSpec(1.0, ease=0.005, slope=0.3, shade="denim", flare=0.035, patches=[back_pockets, belt_loops]),
    "trackpants": BottomSpec(1.0, ease=0.009, slope=0.04, folds=0.006, stripe=True, shade="jersey",
                             post=[drawstrings(0.09, at="waist")]),
    "bermuda": BottomSpec(0.5, ease=0.009, slope=0.0, shade="twill", turnup=0.02, post=[belt(cloth.TINT_B)], patches=[back_pockets]),
    "running": BottomSpec(0.2, ease=0.006, slope=0.0, folds=0.002, shade="jersey", stripe=True, post=[drawstrings(0.06, at="waist")]),
    "boardshorts": BottomSpec(0.42, ease=0.012, slope=0.0, folds=0.005, shade="smooth", stripe=True,
                              post=[drawstrings(0.12, at="waist")], patches=[side_pocket(-0.1, 0.045, 0.055, True)]),
    "mini": BottomSpec(None, skirt_length=0.2, skirt_flare=0.22, trim_waist=True, shade="smooth"),
    "midi": BottomSpec(None, skirt_length=0.55, skirt_flare=0.25, trim_waist=True, shade="smooth"),
    "maxi": BottomSpec(None, skirt_length=0.86, skirt_flare=0.24, tiers=2, shade="smooth"),
    "wrapskirt": BottomSpec(None, skirt_length=0.45, skirt_flare=0.28, wrap=True, trim_waist=True, shade="smooth"),
    "kilt": BottomSpec(None, skirt_length=0.42, skirt_flare=0.22, pleats=30, shade="check", trim_waist=True),
    "dungarees": BottomSpec(1.0, ease=0.008, slope=0.08, shade="denim", patches=[back_pockets, bib]),
}


def top_items(B: Base, top_id: str) -> tuple[list[tuple], Garment]:
    s = TOP_SPECS[top_id]
    g = make_top(B, s)
    items = cloth.garment_items(B, g)
    if s.skirt:
        items += coat_skirt_items(B, s, s.skirt)
    return items, g


def bottom_items(B: Base, bottom_id: str) -> list[tuple]:
    s = BOTTOM_SPECS[bottom_id]
    if s.length is None:
        return skirt_items(B, s)
    return cloth.garment_items(B, make_bottom(B, s))
