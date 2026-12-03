"""
Hair styles, fitted to each Figure's own head. Every style is built the same way:

- a shell over the scalp (inside the hairline), on a fine grid round the head, lifted off the
  skin by the style's volume and streaked along the way the hair is combed;
- strands combed over that shell, so the surface reads as hair rather than a helmet;
- for longer styles, clumps of hair that fall from the scalp under gravity, kept outside the
  head, neck and shoulders (and a little off them, over clothes); tails, buns, braids and locs
  are modelled on top.

Each style has a `hair` node and a cropped `hair_hat` node worn under headwear (close to the head
above the hat line, the falling hair kept below it). The hair is skinned: to the head, and, where it
falls below the neck, more and more to the torso, so it moves with the body.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Callable

import numpy as np

import body
import face
import geom
import glb
import mh
import skin

HAIR = glb.Material("hair", rough=0.65, double=True)

STYLES = [
    ("shaved", "Close shave"), ("buzz", "Buzz cut"), ("crop", "Short crop"), ("curly", "Curly"),
    ("sidepart", "Side part"), ("quiff", "Quiff"), ("undercut", "Undercut"), ("cornrows", "Cornrows"),
    ("pixie", "Pixie cut"), ("afro", "Afro"), ("manbun", "Man bun"), ("bun", "Bun"),
    ("spacebuns", "Space buns"), ("ponytail", "Ponytail"), ("highpony", "High ponytail"),
    ("bob", "Bob"), ("wavy", "Shoulder-length waves"), ("long", "Long straight"),
    ("bangs", "Long with fringe"), ("longcurly", "Long curls"), ("braids", "Box braids"), ("locs", "Locs"),
    ("mohawk", "Mohawk"), ("slickback", "Slicked back"), ("mullet", "Mullet"), ("pigtails", "Pigtails"),
    ("curtains", "Curtains"), ("fade", "Skin fade"),
]


@dataclass
class Head:
    """A Figure's head for fitting hair: its surface, landmarks and the body to fall over."""

    coords: np.ndarray
    tris: np.ndarray
    normals: np.ndarray
    surf: geom.Surface
    lm: face.Landmarks
    centre: np.ndarray
    scalp: np.ndarray  # per vertex, 0..1 inside the hairline
    grid: "SphereGrid"
    colour: np.ndarray
    bd: body.Body
    joints: dict = field(default_factory=dict)


class SphereGrid(geom.ShellGrid):
    """A fine grid over the head from rays cast in towards its centre from every direction."""

    def __init__(self, surf: geom.Surface, centre: np.ndarray, step: float = 0.0032) -> None:
        self.step = step
        r_mid = 0.09
        el = np.linspace(-1.05, np.pi / 2, int((np.pi / 2 + 1.05) * r_mid / step))
        az = np.linspace(-np.pi, np.pi, int(2 * np.pi * r_mid / step), endpoint=False)
        self.thetas, self.ys = az, el
        self.rows, self.cols = len(el), len(az)
        pts = np.zeros((self.rows, self.cols, 3))
        nrm = np.zeros((self.rows, self.cols, 3))
        tri = -np.ones((self.rows, self.cols), dtype=np.int64)
        R = 0.35
        for i, e in enumerate(el):
            for j, a in enumerate(az):
                d = np.array([np.cos(e) * np.sin(a), np.sin(e), np.cos(e) * np.cos(a)])
                o = centre + d * R
                hit = surf.cast(o, -d, R * 1.2)
                if hit is None:
                    continue
                p, n, idx = hit
                if np.dot(n, d) < 0:
                    n = -n
                pts[i, j], nrm[i, j], tri[i, j] = p, n, idx
        self.points = pts.reshape(-1, 3)
        self.normals = nrm.reshape(-1, 3)
        self.tri = tri.reshape(-1)
        self.valid = self.tri >= 0
        self.az = np.tile(az, self.rows)
        self.el = np.repeat(el, self.cols)

    def tris_wrapped(self) -> np.ndarray:
        return geom.grid_tris(self.rows, self.cols, wrap=True)


def scalp_mask(c: np.ndarray, lm: face.Landmarks, recede: float = 0.0) -> np.ndarray:
    """1 inside the hairline (soft at its edge), from the face's landmarks."""
    eye_y = lm.eye["l"][1]
    brow_y = eye_y + 0.032
    ear_z = (lm.ear_top["l"][2] + lm.ear_lobe["l"][2]) / 2
    top_ear = eye_y + 0.014  # (the ears' landmark can sit above the ear)
    lobe = lm.ear_lobe["l"][1]
    x, y, z = c[:, 0], c[:, 1], c[:, 2]
    ax = np.abs(x)
    front_z = lm.eye["l"][2] - 0.02
    # How far forward each point is (0 at the ears, 1 at the forehead).
    fwd = np.clip((z - ear_z) / max(front_z - ear_z, 1e-3), -1.5, 1.2)
    # The hairline's height: high on the forehead, dipping at the temples to the sideburns, over
    # the ears, and down to the nape behind.
    forehead = brow_y + 0.052 + recede
    temple = eye_y + 0.042 + recede * 0.6
    front = forehead - (forehead - temple) * geom.smoothstep(0.02, 0.07, ax)
    # Round the side: down to the sideburns in front of the ear, over the ear, down to the nape.
    nape = lobe - 0.012
    side = np.interp(fwd, [-1.5, -0.55, -0.32, 0.05, 0.22, 0.32, 0.48, 0.62, 0.78],
                     [nape, nape, top_ear + 0.004, top_ear + 0.004, top_ear - 0.004, eye_y + 0.004 + recede * 0.3,
                      eye_y + 0.014 + recede * 0.3, eye_y + 0.03 + recede * 0.5, temple])
    line = np.where(fwd >= 0.78, front, np.maximum(side, np.where(fwd > 0.55, front, -1)))
    m = geom.smoothstep(-0.004, 0.004, y - line)
    # Never on the face's front below the brows, nor below the nape.
    m *= geom.smoothstep(lobe - 0.04, lobe - 0.02, y)
    return m


def make_head(fig_id: str, bd: body.Body | None = None) -> Head:
    import figure
    f = body.FIGURE[fig_id]
    bd = bd or body.make_body(f.build, fig_id)
    tris, _ = figure.body_tris()
    normals = glb.vertex_normals(bd.coords, tris)
    # Fit to the outermost of the face's choices (the eyes' and brows' shapes reach the forehead).
    seg = figure.segment_of_tris(bd.weights, tris)
    reg = face.regions(tris, seg)
    out = np.zeros(len(bd.coords))
    for feature, table in (("eyes", face.EYES), ("nose", face.NOSES), ("mouth", face.MOUTHS)):
        follow = reg.follow[feature]
        for entries in table.values():
            c = face.morph(bd, face.race_targets(f, entries), follow)
            out = np.maximum(out, ((c - bd.coords) * normals).sum(1))
    env = bd.coords + normals * out[:, None]
    surf = geom.Surface(env, tris)
    lm = face.landmarks(bd)
    ear_z = (lm.ear_top["l"][2] + lm.ear_lobe["l"][2]) / 2
    centre = np.array([0.0, lm.eye["l"][1] + 0.012, ear_z + 0.012])
    grid = SphereGrid(surf, centre)
    geom.smooth_grid_normals(grid, normals, bd.coords, tris)
    scalp = scalp_mask(bd.coords, lm)
    return Head(bd.coords, tris, normals, surf, lm, centre, scalp, grid, skin.hex_linear(f.hair_colour), bd, bd.joints)


# ---------------------------------------------------------------------------------------------
# Building blocks.


def flow(h: Head, p: np.ndarray, part: float | None, back: float = 1.0, forward: float = 0.0) -> np.ndarray:
    """
    The way hair is combed at points `p` on the scalp: away from a side parting at x = `part`
    (none: back from the forehead and down from the crown), with `forward` bringing it over the
    forehead instead.
    """
    rel = p - h.centre
    down = np.array([0, -1.0, 0])
    back_dir = np.array([0, -0.25, -1.0])
    d = np.zeros_like(p)
    if part is not None:
        side = np.sign(rel[:, 0] - part)[:, None]
        d += side * np.array([1.0, 0, 0]) * 0.9 + down * 0.6
    d += back_dir * back * (1 - forward) + np.array([0, -0.2, 1.0]) * forward
    # Fall down at the back and sides.
    d += down * np.clip(-rel[:, 1:2] / 0.06 + 0.4, 0, 2) * 0.8
    return d / (np.linalg.norm(d, axis=1, keepdims=True) + 1e-9)


def project_tangent(d: np.ndarray, n: np.ndarray) -> np.ndarray:
    t = d - n * (d * n).sum(1, keepdims=True)
    return t / (np.linalg.norm(t, axis=1, keepdims=True) + 1e-9)


@dataclass
class Style:
    """How a style is built from the blocks."""

    lift: Callable[[Head, np.ndarray, np.ndarray], np.ndarray]  # thickness at grid points
    part: float | None = None
    forward: float = 0.0
    strands: int = 1500
    strand_len: float = 0.03
    recede: float = 0.0
    curl: float = 0.0
    extra: Callable[[Head, geom.Mesh, bool], None] | None = None
    cap_mask: Callable[[Head, np.ndarray], np.ndarray] | None = None
    # How much of the shell a hat leaves: the crop keeps this much volume (metres).
    hat_lift: float = 0.004


def cap(h: Head, st: Style, hat: bool, rng: np.random.Generator) -> geom.Mesh:
    """The shell over the scalp and the strands combed over it."""
    g = h.grid
    m = scalp_mask(g.points, h.lm, st.recede)
    if st.cap_mask is not None:
        m = m * st.cap_mask(h, g.points)
    p, n = g.points, g.normals
    lift = st.lift(h, p, n) * geom.smoothstep(0.5, 0.95, m)
    lift = np.maximum(lift, 0.0006)
    if hat:
        lift = np.minimum(lift, st.hat_lift)
    keep = m > 0.5
    tris = g.tris_wrapped()
    k = keep & g.valid
    tris = tris[k[tris].any(axis=1) & g.valid[tris].all(axis=1)]
    # Not across gaps (where neighbouring rays hit far-apart parts of the body).
    e = np.stack([np.linalg.norm(p[tris[:, a]] - p[tris[:, b]], axis=1) for a, b in ((0, 1), (1, 2), (2, 0))], 1).max(1)
    tris = tris[e < g.step * 3.5]
    # Smooth the lift over the grid so volumes are soft.
    lift = _smooth_on(lift, tris, 2)
    # Fine relief (curls) shaded darker in its hollows.
    detail = lift - _smooth_on(lift, tris, 8)
    relief = np.clip(0.5 + detail / 0.006, 0, 1)
    coords_all = p + n * lift[:, None]
    # Edge: pull outside corners to the hairline.
    used = np.unique(tris)
    remap = -np.ones(len(p), dtype=np.int64)
    remap[used] = np.arange(len(used))
    coords = coords_all[used].copy()
    acc = np.zeros((len(used), 3))
    cnt = np.zeros(len(used))
    for a, b in ((0, 1), (1, 2), (2, 0), (1, 0), (2, 1), (0, 2)):
        va, vb = tris[:, a], tris[:, b]
        sel = ~k[va] & k[vb]
        va, vb = va[sel], vb[sel]
        t = np.clip((0.5 - m[va]) / np.where(np.abs(m[vb] - m[va]) < 1e-9, 1e-9, m[vb] - m[va]), 0, 1)
        q = p[va] * (1 - t[:, None]) + p[vb] * t[:, None] + n[vb] * 0.0006
        np.add.at(acc, remap[va], q)
        np.add.at(cnt, remap[va], 1)
    moved = cnt > 0
    coords[moved] = acc[moved] / cnt[moved, None]
    # Colour: streaks along the combing, darker at the roots and in the partings.
    d = flow(h, p[used], st.part, forward=st.forward)
    d = project_tangent(d, n[used])
    q = coords - h.centre
    across = np.cross(d, n[used])
    phase = (q * across).sum(1) * 2200 + rng.random() * 6
    streak = 0.82 + 0.16 * np.sin(phase) + 0.1 * np.sin(phase * 2.7 + 1.1) + 0.06 * rng.standard_normal(len(used))
    depth = geom.smoothstep(0.0006, 0.006, lift[used])
    col = h.colour[None, :] * (streak * (0.55 + 0.45 * depth) * (0.55 + 0.6 * relief[used]))[:, None]
    out = geom.Mesh().add(coords, remap[tris], col)
    # Strands combed over the shell.
    n_str = (st.strands if not hat else st.strands // 2) // 3
    inside = np.where(k[used] & (lift[used] > 0.0012))[0]
    if len(inside) and n_str:
        for _ in range(n_str):
            i = inside[rng.integers(len(inside))]
            gi = used[i]
            start = coords[i] + n[gi] * 0.0004
            dd = d[i]
            ln = st.strand_len * rng.uniform(0.5, 1.1)
            if hat:
                ln *= 0.5
            path = [start]
            pt = start.copy()
            dirv = dd.copy()
            steps = 5
            for s_ in range(steps):
                pt = pt + dirv * ln / steps
                near = h.surf.nearest(pt)
                if near is not None:
                    nn = near[1] if np.dot(near[1], pt - near[0]) >= 0 else -near[1]
                    want = lift[gi] + 0.0005
                    pt = near[0] + nn * max(np.dot(pt - near[0], nn), want)
                    dirv = dirv - nn * np.dot(dirv, nn)
                    dirv /= np.linalg.norm(dirv) + 1e-9
                    if st.curl:
                        dirv = dirv + np.cross(nn, dirv) * st.curl * np.sin(s_ * 1.7)
                        dirv /= np.linalg.norm(dirv)
                path.append(pt)
            cc, tt = geom.strand(np.array(path), 0.0022, 0.0003, n[gi])
            out.add(cc, tt, h.colour * rng.uniform(0.7, 1.15))
    return out


def _smooth_on(values: np.ndarray, tris: np.ndarray, rounds: int) -> np.ndarray:
    v = values.copy()
    for _ in range(rounds):
        acc = np.zeros_like(v)
        cnt = np.zeros_like(v)
        for a, b in ((0, 1), (1, 2), (2, 0)):
            np.add.at(acc, tris[:, a], v[tris[:, b]])
            np.add.at(cnt, tris[:, a], 1)
            np.add.at(acc, tris[:, b], v[tris[:, a]])
            np.add.at(cnt, tris[:, b], 1)
        nz = cnt > 0
        v[nz] = 0.5 * v[nz] + 0.5 * acc[nz] / cnt[nz]
    return v


def keep_out(h: Head, p: np.ndarray, margin: float, torso_margin: float) -> np.ndarray:
    """Pushes a point out of the body (by `margin` on the head, more below the neck, for clothes)."""
    near = h.surf.nearest(p)
    if near is None:
        return p
    q, n, _, _ = near
    if np.dot(n, p - q) < 0 and np.linalg.norm(p - q) > 0.02:
        n = -n
    neck_y = h.joints["neck"][1]
    m = margin + (torso_margin - margin) * geom.smoothstep(neck_y + 0.02, neck_y - 0.04, p[1])
    off = np.dot(p - q, n)
    if off < m:
        p = p + n * (m - off)
    return p


def fall(h: Head, roots: np.ndarray, dirs: np.ndarray, length: np.ndarray, rng: np.random.Generator,
         stiff: float = 0.85, margin: float = 0.004, torso_margin: float = 0.03, steps: int = 18,
         wave: float = 0.0, curl: float = 0.0, max_x: float | None = None, drape: float = 0.07) -> list[np.ndarray]:
    """
    Paths of hair falling from roots: combed out along `dirs`, then down under gravity, kept off
    the head and, below the neck, lying on the body (within `drape` of it) over the clothes.
    """
    paths = []
    g = np.array([0, -1.0, 0])
    neck_y = h.joints["neck"][1]
    for r0, d0, L in zip(roots, dirs, length):
        pts = [r0]
        p = r0.copy()
        d = d0 / np.linalg.norm(d0)
        seg = L / steps
        ph = rng.random() * 6
        for s in range(steps):
            d = d * stiff + g * (1 - stiff)
            d /= np.linalg.norm(d)
            step_d = d
            if wave:
                side = np.cross(d, np.array([0, 0, 1.0]))
                if np.linalg.norm(side) > 1e-6:
                    step_d = d + side / np.linalg.norm(side) * wave * np.sin(s * 0.9 + ph)
            if curl:
                a = s * 1.3 + ph
                ax1 = np.cross(d, np.array([1.0, 0, 0]))
                ax1 /= np.linalg.norm(ax1) + 1e-9
                ax2 = np.cross(d, ax1)
                step_d = d + (ax1 * np.cos(a) + ax2 * np.sin(a)) * curl
            prev = p
            p = p + step_d / np.linalg.norm(step_d) * seg
            p = keep_out(h, p, margin, torso_margin)
            if p[1] < neck_y - 0.01 and drape:
                near = h.surf.nearest(p)
                if near is not None:
                    q, n = near[0], near[1]
                    if np.dot(n, p - q) < 0:
                        n = -n
                    dist = np.dot(p - q, n)
                    if dist < drape:
                        t = geom.smoothstep(drape, drape * 0.4, dist) * geom.smoothstep(neck_y - 0.01, neck_y - 0.08, p[1])
                        p = p + n * (torso_margin - dist) * t
                # Over the shoulders, not outside the arms.
                if max_x is not None:
                    lim = max_x * (1 + 0.6 * geom.smoothstep(neck_y - 0.12, neck_y - 0.3, p[1]) * 0)
                    if abs(p[0]) > lim:
                        p[0] = np.sign(p[0]) * (lim + (abs(p[0]) - lim) * 0.3)
            # Follow the way it has gone, so it slides over what it lies on.
            moved = p - prev
            if np.linalg.norm(moved) > 1e-6:
                d = d * 0.4 + moved / np.linalg.norm(moved) * 0.6
                d /= np.linalg.norm(d)
            pts.append(p.copy())
        path = np.array(pts)
        for _ in range(2):
            path[1:-1] = path[1:-1] * 0.5 + (path[:-2] + path[2:]) * 0.25
        paths.append(path)
    return paths


def ribbons(paths: list[np.ndarray], width: float, colour: np.ndarray, rng: np.random.Generator, h: Head,
            thick: float = 0.18, sides: int = 4) -> geom.Mesh:
    """Clumps of hair along paths: flattened tubes tapering to their tips, streaked."""
    m = geom.Mesh()
    for path in paths:
        n = len(path)
        taper = np.clip(np.linspace(1.15, 0.0, n), 0.06, 1.0) ** 0.6
        w = width * rng.uniform(0.75, 1.2) * taper
        # Flat facing out from the head.
        out = path.mean(axis=0) - h.centre
        out[1] *= 0.3
        across = np.cross(path[-1] - path[0], out)
        cc, tt = geom.tube(path, w, sides, caps=False, flat=thick, up_hint=across / (np.linalg.norm(across) + 1e-9))
        shade = rng.uniform(0.72, 1.12)
        tip = np.repeat(np.linspace(0.85, 1.08, n), sides)
        m.add(cc, tt, colour[None, :] * (shade * tip)[:, None])
    return m


def scalp_roots(h: Head, n: int, rng: np.random.Generator, where: Callable[[np.ndarray], np.ndarray], lift: float = 0.0) -> tuple[np.ndarray, np.ndarray]:
    """Random points on the scalp's grid (and their normals) where `where` holds."""
    g = h.grid
    m = scalp_mask(g.points, h.lm)
    ok = np.where(g.valid & (m > 0.6) & where(g.points))[0]
    if len(ok) == 0:
        return np.zeros((0, 3)), np.zeros((0, 3))
    pick = ok[rng.integers(len(ok), size=n)]
    return g.points[pick] + g.normals[pick] * lift, g.normals[pick]


def braid(path: np.ndarray, radius: float, colour: np.ndarray, plies: int = 3) -> geom.Mesh:
    """A plaited braid along a path: three twisted strands round its middle."""
    m = geom.Mesh()
    t, nor, bi = geom.frames(path)
    seglen = np.r_[0, np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))]
    for k in range(plies):
        ph = seglen / (radius * 4.0) * 2 * np.pi + k * 2 * np.pi / plies
        off = radius * 0.55 * (np.cos(ph)[:, None] * nor + np.sin(ph)[:, None] * bi)
        cc, tt = geom.tube(path + off, radius * 0.62, 6, caps=True)
        m.add(cc, tt, colour * (0.85 + 0.1 * k))
    return m


def resample(path: np.ndarray, n: int) -> np.ndarray:
    seg = np.linalg.norm(np.diff(path, axis=0), axis=1)
    cum = np.r_[0, np.cumsum(seg)]
    t = np.linspace(0, cum[-1], n)
    return np.c_[[np.interp(t, cum, path[:, i]) for i in range(3)]].T


# ---------------------------------------------------------------------------------------------
# The styles.


def _top(h: Head, p: np.ndarray) -> np.ndarray:
    """0 at the ears' tops, 1 at the crown."""
    return geom.smoothstep(h.lm.ear_top["l"][1] - 0.01, h.lm.head_top - 0.01, p[:, 1])


def _front(h: Head, p: np.ndarray) -> np.ndarray:
    return geom.smoothstep(h.centre[2], h.lm.eye["l"][2] - 0.01, p[:, 2])


def lift_const(v: float):
    return lambda h, p, n: np.full(len(p), v)


def lift_crop(h, p, n):
    return 0.004 + 0.009 * _top(h, p) + 0.003 * _front(h, p)


def _curls(p: np.ndarray, scale: float, seed: float = 0.0) -> np.ndarray:
    """Bumps 0..1 like packed curls."""
    q = p / scale
    v = (np.sin(q[:, 0] + seed) * np.sin(q[:, 1] * 1.07 + 1.3 + seed) * np.sin(q[:, 2] * 0.93 + 2.1)
         + 0.5 * np.sin(q[:, 0] * 2.1 + q[:, 2] * 1.3) * np.sin(q[:, 1] * 2.3 + 0.7))
    return np.clip(0.5 + 0.5 * v, 0, 1)


def lift_curly(h, p, n):
    return 0.008 + 0.012 * _top(h, p) + 0.006 * _curls(p, 0.0035)


def lift_sidepart(h, p, n):
    part = 0.028
    dip = 1 - 0.6 * np.exp(-((p[:, 0] - part) / 0.006) ** 2) * _top(h, p)
    return (0.005 + 0.012 * _top(h, p) + 0.006 * _front(h, p)) * dip


def lift_quiff(h, p, n):
    top = _top(h, p)
    front = _front(h, p)
    centre = np.exp(-(p[:, 0] / 0.05) ** 2)
    return 0.004 + 0.008 * top + 0.03 * top * front * centre


def lift_undercut(h, p, n):
    top = geom.smoothstep(h.lm.eye["l"][1] + 0.055, h.lm.eye["l"][1] + 0.075, p[:, 1])
    return 0.0012 + 0.022 * top * (0.7 + 0.3 * _front(h, p))


def lift_pixie(h, p, n):
    return 0.006 + 0.01 * _top(h, p) + 0.006 * _front(h, p)


def lift_afro(h, p, n):
    """Out to a rounded ellipsoid over the head, with curls."""
    c = h.centre + np.array([0, 0.03, -0.012])
    radii = np.array([0.122, 0.118, 0.128])
    d = p - c
    k = np.linalg.norm(d / radii, axis=1)
    want = np.linalg.norm(d, axis=1) * (1 / np.maximum(k, 1e-6) - 1)
    # Lower and closer round the face.
    face_side = geom.smoothstep(h.lm.eye["l"][2] - 0.06, h.lm.eye["l"][2] - 0.01, p[:, 2]) * geom.smoothstep(h.lm.eye["l"][1] + 0.09, h.lm.eye["l"][1] + 0.04, p[:, 1])
    return np.clip(want, 0.012, 0.06) * (1 - 0.7 * face_side) + 0.007 * _curls(p, 0.0045)


def lift_slick(h, p, n):
    return 0.004 + 0.004 * _top(h, p)


def lift_long_top(h, p, n):
    return 0.006 + 0.008 * _top(h, p)


def lift_volume(h, p, n):
    return 0.008 + 0.014 * _top(h, p)


def _hang(h: Head, rng: np.random.Generator, n: int, length: float, part: float | None, wave: float = 0.0,
          curl: float = 0.0, width: float = 0.008, front_cut: float | None = None, below_ear: bool = False,
          torso_margin: float = 0.03) -> geom.Mesh:
    """Hair falling from the whole scalp (not the forehead) to `length` below the crown."""
    lm = h.lm
    roots, normals = scalp_roots(h, n, rng, lambda q: (q[:, 2] < lm.eye["l"][2] - 0.03) | (q[:, 1] < lm.eye["l"][1] + 0.05), lift=0.006)
    if not len(roots):
        return geom.Mesh()
    dirs = flow(h, roots, part) + normals * 0.08
    # Hair from in front of the ears falls in front of the shoulders, the rest behind them.
    ear_z = (lm.ear_top["l"][2] + lm.ear_lobe["l"][2]) / 2
    dirs[:, 2] += np.where(roots[:, 2] > ear_z + 0.005, 0.35, -0.2)
    # Hair ends level-ish: shorter from lower roots.
    L = length - (lm.head_top - roots[:, 1]) * 0.6
    L *= rng.uniform(0.88, 1.08, len(L))
    if front_cut is not None:
        L = np.where(roots[:, 2] > h.centre[2] + 0.02, np.minimum(L, front_cut), L)
    shoulder_x = abs(h.joints["shoulder_l"][0]) - 0.035
    paths = fall(h, roots, dirs, L, rng, stiff=0.65, margin=0.008, torso_margin=torso_margin, wave=wave, curl=curl,
                 max_x=shoulder_x, drape=0.12)
    paths = [resample(pp, 16) for pp in paths]
    return ribbons(paths, width, h.colour, rng, h)


def extra_long(length: float, wave: float = 0.0, curl: float = 0.0, width: float = 0.015, n: int = 380):
    def f(h: Head, m: geom.Mesh, hat: bool) -> None:
        rng = np.random.default_rng(int(length * 1000))
        m.extend(_hang(h, rng, n if not hat else int(n * 0.75), length, 0.0 if not hat else None, wave, curl, width))
    return f


def extra_bob(h: Head, m: geom.Mesh, hat: bool) -> None:
    rng = np.random.default_rng(11)
    chin = h.lm.chin[1]
    length = h.lm.head_top - chin + 0.01
    m.extend(_hang(h, rng, 360, length, 0.018, width=0.016, torso_margin=0.02))


def extra_bangs(h: Head, m: geom.Mesh, hat: bool) -> None:
    extra_long(0.42)(h, m, hat)
    # A fringe over the forehead, to just above the brows.
    rng = np.random.default_rng(5)
    lm = h.lm
    roots, normals = scalp_roots(h, 130, rng, lambda q: (q[:, 2] > lm.eye["l"][2] - 0.045) & (np.abs(q[:, 0]) < 0.05), lift=0.004)
    if len(roots):
        dirs = np.tile(np.array([0, -0.4, 1.0]), (len(roots), 1)) + normals * 0.2
        L = (roots[:, 1] - (lm.eye["l"][1] + 0.022)) * 1.15 + 0.02
        paths = fall(h, roots, dirs, np.maximum(L, 0.02), rng, stiff=0.7, margin=0.006, steps=10)
        m.extend(ribbons([resample(pp, 10) for pp in paths], 0.006, h.colour, rng, h))


def _bun(h: Head, m: geom.Mesh, centre: np.ndarray, r: float, rng: np.random.Generator) -> None:
    """A bun: a coil of hair wound round on itself, with a band."""
    out = centre - h.centre
    out /= np.linalg.norm(out)
    turns = 3.2
    n = 140
    a = np.linspace(0, turns * 2 * np.pi, n)
    u = np.cross(out, [0, 1.0, 0])
    if np.linalg.norm(u) < 1e-3:
        u = np.array([1.0, 0, 0])
    u /= np.linalg.norm(u)
    v = np.cross(out, u)
    rad = r * (0.35 + 0.65 * a / a[-1])
    height = r * 0.55 * np.sin(np.pi * a / a[-1]) ** 0.5
    path = centre + (np.cos(a)[:, None] * u + np.sin(a)[:, None] * v) * rad[:, None] + out * (height - r * 0.15)[:, None]
    cc, tt = geom.tube(path, r * 0.42, 10, caps=True, flat=0.8, twist=40)
    k = len(cc)
    col = h.colour[None, :] * (0.8 + 0.25 * np.sin(np.arange(k) * 0.9))[:, None]
    m.add(cc, tt, col)
    cc, tt = geom.torus(centre - out * r * 0.3, out, r * 0.62, r * 0.13, 24, 6)
    m.add(cc, tt, h.colour * 0.5)


def extra_bun(h: Head, m: geom.Mesh, hat: bool) -> None:
    rng = np.random.default_rng(3)
    back = h.centre + np.array([0, 0.055, -0.07])
    near = h.surf.nearest(back)
    c = near[0] + (back - h.centre) / np.linalg.norm(back - h.centre) * 0.022 if near else back
    if hat:
        c = h.centre + np.array([0, 0.0, -0.105])
    _bun(h, m, c, 0.034, rng)


def extra_manbun(h: Head, m: geom.Mesh, hat: bool) -> None:
    rng = np.random.default_rng(4)
    if hat:
        c = h.centre + np.array([0, 0.0, -0.1])
    else:
        top = h.centre + np.array([0, 0.09, -0.04])
        near = h.surf.nearest(top)
        c = near[0] + np.array([0, 0.018, -0.006]) if near else top
    _bun(h, m, c, 0.028, rng)


def extra_spacebuns(h: Head, m: geom.Mesh, hat: bool) -> None:
    rng = np.random.default_rng(6)
    for sx in (1, -1):
        if hat:
            p = h.centre + np.array([sx * 0.06, -0.01, -0.07])
        else:
            q = h.centre + np.array([sx * 0.06, 0.085, -0.01])
            near = h.surf.nearest(q)
            out = q - h.centre
            out /= np.linalg.norm(out)
            p = near[0] + out * 0.02 if near else q
        _bun(h, m, p, 0.027, rng)


def _tail(h: Head, m: geom.Mesh, base: np.ndarray, length: float, rng: np.random.Generator, n: int = 90,
          spread: float = 0.012, up: float = 0.0, curl: float = 0.0) -> None:
    """A tail of hair gathered by a band at `base` and falling from it."""
    out = base - h.centre
    out /= np.linalg.norm(out)
    roots = base + rng.normal(0, spread * 0.4, (n, 3))
    dirs = np.tile(out * 0.8 + np.array([0, up, 0]), (n, 1)) + rng.normal(0, 0.06, (n, 3))
    L = length * rng.uniform(0.75, 1.05, n)
    paths = fall(h, roots, dirs, L, rng, stiff=0.72, margin=0.01, torso_margin=0.035, steps=16, curl=curl, drape=0.1)
    m.extend(ribbons([resample(pp, 14) for pp in paths], 0.007, h.colour, rng, h, thick=0.5))
    cc, tt = geom.torus(base + out * 0.004, out, 0.011, 0.004, 20, 6)
    m.add(cc, tt, np.array([0.05, 0.05, 0.06]))


def extra_ponytail(h: Head, m: geom.Mesh, hat: bool) -> None:
    rng = np.random.default_rng(7)
    q = h.centre + np.array([0, 0.0, -0.11])
    near = h.surf.nearest(q)
    base = near[0] + (q - h.centre) / np.linalg.norm(q - h.centre) * 0.012 if near else q
    _tail(h, m, base, 0.3, rng)


def extra_highpony(h: Head, m: geom.Mesh, hat: bool) -> None:
    rng = np.random.default_rng(8)
    q = h.centre + np.array([0, 0.075, -0.08]) if not hat else h.centre + np.array([0, -0.005, -0.11])
    near = h.surf.nearest(q)
    base = near[0] + (q - h.centre) / np.linalg.norm(q - h.centre) * 0.012 if near else q
    _tail(h, m, base, 0.3, rng, up=0.25 if not hat else 0.0)


def extra_braids(h: Head, m: geom.Mesh, hat: bool) -> None:
    rng = np.random.default_rng(9)
    lm = h.lm
    roots, normals = scalp_roots(h, 110, rng, lambda q: q[:, 2] < lm.eye["l"][2] - 0.025, lift=0.003)
    dirs = flow(h, roots, None) + normals * 0.3
    L = 0.46 - (lm.head_top - roots[:, 1]) * 0.5
    shoulder_x = abs(h.joints["shoulder_l"][0]) - 0.02
    paths = fall(h, roots, dirs, L * rng.uniform(0.92, 1.05, len(L)), rng, stiff=0.82, margin=0.007, torso_margin=0.032, max_x=shoulder_x)
    for pp in paths:
        pp = resample(pp, 40)
        m.extend(braid(pp, 0.0034, h.colour * rng.uniform(0.85, 1.1)))


def extra_locs(h: Head, m: geom.Mesh, hat: bool) -> None:
    rng = np.random.default_rng(10)
    lm = h.lm
    roots, normals = scalp_roots(h, 75, rng, lambda q: q[:, 2] < lm.eye["l"][2] - 0.02, lift=0.003)
    dirs = flow(h, roots, None) + normals * 0.35
    L = 0.3 - (lm.head_top - roots[:, 1]) * 0.45
    shoulder_x = abs(h.joints["shoulder_l"][0]) - 0.02
    paths = fall(h, roots, dirs, L * rng.uniform(0.85, 1.08, len(L)), rng, stiff=0.8, margin=0.008, torso_margin=0.032, wave=0.04, max_x=shoulder_x)
    for pp in paths:
        pp = resample(pp, 22)
        r = 0.0048 * rng.uniform(0.85, 1.2)
        rad = r * (1 + 0.12 * np.sin(np.arange(len(pp)) * 1.9 + rng.random() * 6))
        cc, tt = geom.tube(pp, rad, 7, caps=True)
        k = len(cc)
        m.add(cc, tt, h.colour[None, :] * (0.8 + 0.25 * rng.random(k))[:, None])


def extra_cornrows(h: Head, m: geom.Mesh, hat: bool) -> None:
    """Braids lying flat on the scalp, front to back."""
    lm = h.lm
    for k, x in enumerate(np.linspace(-0.055, 0.055, 9)):
        pts = []
        for t in np.linspace(0, 1, 40):
            # From the hairline over the crown to the nape.
            ang = -0.2 + t * 2.4
            q = h.centre + np.array([x * (1 - 0.3 * t), 0.12 * np.cos(ang - 0.6) - 0.01, 0.12 * np.sin(-ang + 0.6 + np.pi / 2) - 0.02])
            hit = h.surf.cast(q + (q - h.centre) * 0.5, h.centre - q, 0.4)
            if hit is not None and scalp_mask(hit[0][None, :], lm)[0] > 0.5:
                pts.append(hit[0] + hit[1] * 0.0035)
        if len(pts) > 6:
            pp = resample(np.array(pts), 60)
            m.extend(braid(pp, 0.0042, h.colour, plies=2))


def lift_mohawk(h, p, n):
    strip = geom.smoothstep(0.026, 0.012, np.abs(p[:, 0]))
    top = geom.smoothstep(h.lm.eye["l"][1] + 0.03, h.lm.head_top - 0.02, p[:, 1])
    return 0.0009 + strip * (0.008 + 0.04 * top * (0.75 + 0.25 * _front(h, p)))


def lift_slickback(h, p, n):
    return 0.005 + 0.007 * _top(h, p) + 0.004 * _front(h, p) * _top(h, p)


def lift_fade(h, p, n):
    up = geom.smoothstep(h.lm.eye["l"][1] + 0.0, h.lm.eye["l"][1] + 0.07, p[:, 1])
    return 0.0008 + 0.012 * up ** 1.5 + 0.004 * _front(h, p) * up


def extra_mullet(h: Head, m: geom.Mesh, hat: bool) -> None:
    rng = np.random.default_rng(21)
    m.extend(_hang(h, rng, 300, 0.3, None, wave=0.08, width=0.012, front_cut=0.05))


def extra_pigtails(h: Head, m: geom.Mesh, hat: bool) -> None:
    rng = np.random.default_rng(22)
    for sx in (-1, 1):
        q = h.centre + np.array([sx * 0.07, -0.01, -0.06])
        near = h.surf.nearest(q)
        base = near[0] + (q - h.centre) / np.linalg.norm(q - h.centre) * 0.012 if near else q
        _tail(h, m, base, 0.22, rng, n=70)


def extra_curtains(h: Head, m: geom.Mesh, hat: bool) -> None:
    rng = np.random.default_rng(23)
    length = h.lm.head_top - h.lm.chin[1] - 0.02
    m.extend(_hang(h, rng, 320, length, 0.0, wave=0.05, width=0.014, torso_margin=0.02))


STYLE: dict[str, Style] = {
    "shaved": Style(lift_const(0.0007), strands=0, hat_lift=0.0007),
    "buzz": Style(lift_const(0.002), strands=900, strand_len=0.006, hat_lift=0.002),
    "crop": Style(lift_crop, strands=1600, strand_len=0.028, forward=0.25),
    "curly": Style(lift_curly, strands=1400, strand_len=0.02, curl=0.9),
    "sidepart": Style(lift_sidepart, part=0.028, strands=1700, strand_len=0.04),
    "quiff": Style(lift_quiff, strands=1700, strand_len=0.04, forward=-0.4),
    "undercut": Style(lift_undercut, strands=1500, strand_len=0.04),
    "cornrows": Style(lift_const(0.0012), strands=0, extra=extra_cornrows, hat_lift=0.0012),
    "pixie": Style(lift_pixie, part=0.03, strands=1600, strand_len=0.035, forward=0.5),
    "afro": Style(lift_afro, strands=1800, strand_len=0.018, curl=1.2, hat_lift=0.006),
    "manbun": Style(lift_slick, strands=1400, strand_len=0.05, extra=extra_manbun),
    "bun": Style(lift_slick, strands=1400, strand_len=0.05, extra=extra_bun),
    "spacebuns": Style(lift_slick, part=0.0, strands=1400, strand_len=0.05, extra=extra_spacebuns),
    "ponytail": Style(lift_slick, strands=1400, strand_len=0.05, extra=extra_ponytail),
    "highpony": Style(lift_slick, strands=1400, strand_len=0.05, extra=extra_highpony),
    "bob": Style(lift_volume, part=0.018, strands=1300, strand_len=0.05, extra=extra_bob),
    "wavy": Style(lift_volume, part=0.0, strands=1300, strand_len=0.05, extra=extra_long(0.34, wave=0.12, width=0.01)),
    "long": Style(lift_long_top, part=0.0, strands=1300, strand_len=0.05, extra=extra_long(0.5)),
    "bangs": Style(lift_long_top, strands=1300, strand_len=0.05, extra=extra_bangs, forward=0.6),
    "longcurly": Style(lift_volume, part=0.0, strands=1300, strand_len=0.03, curl=0.8, extra=extra_long(0.42, curl=0.35, width=0.011)),
    "braids": Style(lift_const(0.004), strands=500, strand_len=0.03, extra=extra_braids),
    "locs": Style(lift_const(0.005), strands=500, strand_len=0.03, extra=extra_locs),
    "mohawk": Style(lift_mohawk, strands=1400, strand_len=0.03, forward=-0.2, hat_lift=0.003),
    "slickback": Style(lift_slickback, strands=1700, strand_len=0.05, forward=-0.9),
    "mullet": Style(lift_crop, strands=1500, strand_len=0.03, forward=0.2, extra=extra_mullet),
    "pigtails": Style(lift_slick, part=0.0, strands=1400, strand_len=0.05, extra=extra_pigtails),
    "curtains": Style(lift_volume, part=0.0, strands=1500, strand_len=0.05, forward=0.55, extra=extra_curtains),
    "fade": Style(lift_fade, strands=1300, strand_len=0.02, forward=0.1, hat_lift=0.003),
}


def hair_weights(h: Head, c: np.ndarray) -> np.ndarray:
    """Skin weights for hair: the head, blending to the torso as it falls below the neck."""
    W = np.zeros((len(c), len(body.JOINTS)))
    neck_y = h.joints["neck"][1]
    t = geom.smoothstep(neck_y + 0.01, neck_y - 0.12, c[:, 1]) * 0.85
    W[:, body.JOINT_INDEX["neck"]] = 1 - t
    W[:, body.JOINT_INDEX["spine"]] = t
    return W


def build(h: Head, style_id: str, hat: bool) -> geom.Mesh:
    st = STYLE[style_id]
    rng = np.random.default_rng(abs(hash(style_id)) % 1000)
    m = cap(h, st, hat, rng)
    if st.extra:
        st.extra(h, m, hat)
    return m


def hair_nodes(fig_id: str, style_id: str, bd: body.Body | None = None, head: Head | None = None) -> list[glb.Node]:
    h = head or make_head(fig_id, bd)
    origin = h.joints["neck"]
    nodes = []
    for name, hat in (("hair", False), ("hair_hat", True)):
        m = build(h, style_id, hat)
        c, t, k = m.arrays()
        nrm = glb.vertex_normals(c, t)
        W = hair_weights(h, c)
        nodes.append(glb.Node(name, tuple(origin), [glb.piece(HAIR, c, nrm, k, t, origin, W)]))
    return nodes
