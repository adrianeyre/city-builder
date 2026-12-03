"""
Garments made on a build's own body, so they fit it and move with it exactly.

A build's body below the head (and its neck) is subdivided once and smoothed (`Base`), and each
vertex is given fields that garments are cut by: how far down the arm or the leg it is, its height,
its angle round the body, how far from the neck. A garment is:

- a signed-distance-like `inside` field (metres, > 0 inside the garment) its edges are cut along,
  snapped to the field's zero so hems, cuffs and necklines are clean curves;
- its ease off the skin (`thick`), relaxed outwards so the cloth bridges hollows (between the
  breasts, the small of the back, the navel) instead of clinging to them;
- folds pushed out of the surface (at elbows, knees, cuffs, the waist), shaded in their hollows;
- a turned-back edge on every opening so the cloth has thickness;
- which parts take the trim colour (`tint_b`), and seams, stitching and fabric shading in the vertex
  colours (the tints multiply them in the game);
- extra pieces (buttons, zips, pockets, hoods, collars, laces, soles...) skinned to the body
  vertex nearest them.

Every vertex keeps the skin weights of the body under it, so cloth bends exactly as the body does.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Callable

import numpy as np
from mathutils.kdtree import KDTree

import body
import figure
import geom
import glb
import skin

TINT_A = glb.Material("tint_a", rough=0.85)
TINT_B = glb.Material("tint_b", rough=0.8)
TINT_A_SHINY = glb.Material("tint_a_gloss", rough=0.35)
STEEL = glb.Material("steel", colour=(0.78, 0.78, 0.8), rough=0.3, metal=1.0)
STEEL_DARK = glb.Material("steel_dark", colour=(0.18, 0.18, 0.2), rough=0.35, metal=1.0)
GOLD = glb.Material("gilt", colour=(0.95, 0.72, 0.36), rough=0.25, metal=1.0)
RUBBER = glb.Material("rubber", colour=(0.9, 0.9, 0.88), rough=0.75)
RUBBER_DARK = glb.Material("rubber_dark", colour=(0.07, 0.07, 0.075), rough=0.8)
LINING = glb.Material("shoe_lining", colour=(0.16, 0.16, 0.17), rough=0.9)
BLACK = glb.Material("paint_black", colour=(0.03, 0.03, 0.035), rough=0.5)
WHITE = glb.Material("paint_white", colour=(0.92, 0.92, 0.9), rough=0.6)
LEATHER = glb.Material("leather_brown", colour=(0.3, 0.16, 0.08), rough=0.5)
GLASS = glb.Material("glass_watch", colour=(0.05, 0.06, 0.07), rough=0.05, metal=0.2)

MATERIALS = {m.name: m for m in (TINT_A, TINT_B, TINT_A_SHINY, STEEL, STEEL_DARK, GOLD, RUBBER, RUBBER_DARK, LINING,
                                 BLACK, WHITE, LEATHER, GLASS)}


# ---------------------------------------------------------------------------------------------
# The base: a build's body, subdivided where clothes go, with fields to cut garments by.


def _subdivide(coords: np.ndarray, tris: np.ndarray, attrs: list[np.ndarray]) -> tuple[np.ndarray, np.ndarray, list[np.ndarray]]:
    edges: dict[tuple[int, int], int] = {}
    n0 = len(coords)
    mids_a, mids_b = [], []
    out = np.empty((len(tris) * 4, 3), dtype=np.int64)

    def mid(a: int, b: int) -> int:
        k = (a, b) if a < b else (b, a)
        i = edges.get(k)
        if i is None:
            i = n0 + len(mids_a)
            edges[k] = i
            mids_a.append(k[0])
            mids_b.append(k[1])
        return i

    for i, (a, b, c) in enumerate(tris):
        ab, bc, ca = mid(a, b), mid(b, c), mid(c, a)
        out[4 * i:4 * i + 4] = ((a, ab, ca), (b, bc, ab), (c, ca, bc), (ab, bc, ca))
    ia, ib = np.array(mids_a), np.array(mids_b)
    coords = np.vstack([coords, (coords[ia] + coords[ib]) / 2])
    attrs = [np.concatenate([x, (x[ia] + x[ib]) / 2]) for x in attrs]
    return coords, out, attrs


def neighbours(tris: np.ndarray, n: int) -> tuple[np.ndarray, np.ndarray]:
    """Each vertex's neighbours as (sorted edge list a->b) for fast averaging."""
    e = np.concatenate([tris[:, [0, 1]], tris[:, [1, 2]], tris[:, [2, 0]]])
    e = np.concatenate([e, e[:, ::-1]])
    e = np.unique(e, axis=0)
    return e[:, 0], e[:, 1]


def laplacian(values: np.ndarray, nb: tuple[np.ndarray, np.ndarray]) -> np.ndarray:
    a, b = nb
    acc = np.zeros_like(values)
    np.add.at(acc, a, values[b])
    cnt = np.bincount(a, minlength=len(values)).astype(float)
    cnt[cnt == 0] = 1
    shape = (-1,) + (1,) * (values.ndim - 1)
    return acc / cnt.reshape(shape)


@dataclass
class Base:
    build: str
    bd: body.Body
    coords: np.ndarray
    tris: np.ndarray
    W: np.ndarray
    ao: np.ndarray
    normals: np.ndarray
    nb: tuple[np.ndarray, np.ndarray]
    j: dict
    # Fields.
    arm: np.ndarray       # distance down the arm from the shoulder (m); negative on the torso
    leg: np.ndarray       # distance down the leg from the hip (m); negative above
    side: np.ndarray      # +1 on the left (x > 0), -1 on the right
    theta: np.ndarray     # angle round the body, 0 at the front, +pi/2 on the left
    arm_len: tuple[float, float]  # shoulder-elbow, elbow-wrist
    leg_len: tuple[float, float]
    tree: KDTree = None
    smooth: np.ndarray | None = None  # the body with its small detail smoothed away (cloth lies on this)
    bridge: np.ndarray | None = None  # where cloth may span bumps (chest, crotch): 0..1

    def weights_at(self, pts: np.ndarray) -> np.ndarray:
        """Skin weights for extra pieces: those of the nearest base vertices (blended)."""
        W = np.zeros((len(pts), self.W.shape[1]))
        for i, p in enumerate(pts):
            near = self.tree.find_n(tuple(map(float, p)), 4)
            tot = 0.0
            for co, idx, d in near:
                w = 1 / (d + 0.004)
                W[i] += self.W[idx] * w
                tot += w
            W[i] /= tot
        return W

    def nearest(self, p: np.ndarray) -> tuple[np.ndarray, np.ndarray, int]:
        co, idx, d = self.tree.find(tuple(map(float, p)))
        return self.coords[idx], self.normals[idx], idx


def _chain(p: np.ndarray, a: np.ndarray, b: np.ndarray, c: np.ndarray) -> np.ndarray:
    """Distance along a two-bone chain a -> b -> c of points projected onto it."""
    u1 = (b - a) / np.linalg.norm(b - a)
    u2 = (c - b) / np.linalg.norm(c - b)
    l1 = np.linalg.norm(b - a)
    t1 = (p - a) @ u1
    t2 = l1 + (p - b) @ u2
    # Blend round the joint (the bend): by which side of the plane through b.
    k = geom.smoothstep(-0.02, 0.02, (p - b) @ ((u1 + u2) / np.linalg.norm(u1 + u2)))
    return t1 * (1 - k) + t2 * k


_BASES: dict[tuple[str, str], Base] = {}


def base(build: str, hand: str = "relaxed", part: str = "body") -> Base:
    """A build's body for clothes (`body`: below the head), shoes (`feet`: feet and shins) or
    gloves (`hands`: hands and forearms)."""
    key = (build, hand, part)
    if key in _BASES:
        return _BASES[key]
    bd = body.make_body(build, hand=hand)
    tris, _ = figure.body_tris()
    seg = figure.segment_of_tris(bd.weights, tris)
    J = bd.joints
    neck_y = J["neck"][1]
    if part == "body":
        keep = np.array([s not in ("head", "hand_l", "hand_r", "foot_l", "foot_r") for s in seg])
        # The neck (below the jaw) too.
        cy = bd.coords[tris, 1]
        keep |= (seg == "head") & (cy.max(axis=1) < neck_y + 0.075) & (bd.coords[tris, 2].max(axis=1) < J["neck"][2] + 0.075)
    elif part == "feet":
        keep = np.isin(seg, ["foot_l", "foot_r", "shin_l", "shin_r"])
    else:
        keep = np.isin(seg, ["hand_l", "hand_r", "forearm_l", "forearm_r"])
    sub = tris[keep]
    used = np.unique(sub)
    remap = -np.ones(len(bd.coords), dtype=np.int64)
    remap[used] = np.arange(len(used))
    coords = bd.coords[used]
    W = bd.weights[used]
    nrm0 = glb.vertex_normals(bd.coords, tris)
    ao0 = skin.ambient_occlusion(bd.coords, tris, nrm0, verts=used, rays=32)
    ao = ao0[used]
    t = remap[sub]
    if part in ("body", "feet"):
        coords, t, (W, ao) = _subdivide(coords, t, [W, ao])
    nb = neighbours(t, len(coords))
    # Smooth the new vertices into a rounder surface (Taubin: no shrinking), leaving the open
    # edges (wrists, ankles, jaw) where they are.
    e = np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]])
    e.sort(axis=1)
    _, cnt = np.unique(e, axis=0, return_counts=True)
    ue = np.unique(e, axis=0)
    border = np.zeros(len(coords), dtype=bool)
    border[ue[cnt == 1].ravel()] = True
    for _ in range(4 if part == "body" else 0):
        for lam in (0.5, -0.53):
            d = laplacian(coords, nb) - coords
            d[border] = 0
            coords = coords + lam * d
    normals = glb.vertex_normals(coords, t)
    ao = skin.smooth_field(ao, t, 2)
    JI = body.JOINT_INDEX
    side = np.where(coords[:, 0] >= 0, 1.0, -1.0)
    arm = np.full(len(coords), -0.08)
    leg = np.full(len(coords), -0.08)
    arm_len = leg_len = (0.0, 0.0)
    for s, sg in (("l", 1.0), ("r", -1.0)):
        on = side == sg
        a, b, c = J[f"shoulder_{s}"], J[f"elbow_{s}"], J[f"wrist_{s}"]
        armness = W[:, JI[f"shoulder_{s}"]] + W[:, JI[f"elbow_{s}"]] + W[:, JI[f"wrist_{s}"]]
        d = _chain(coords, a, b, c)
        k = geom.smoothstep(0.35, 0.75, armness)
        arm = np.where(on, -0.08 * (1 - k) + np.maximum(d, -0.08) * k, arm)
        arm_len = (float(np.linalg.norm(b - a)), float(np.linalg.norm(c - b)))
        a, b, c = J[f"hip_{s}"], J[f"knee_{s}"], J[f"ankle_{s}"]
        legness = W[:, JI[f"hip_{s}"]] + W[:, JI[f"knee_{s}"]] + W[:, JI[f"ankle_{s}"]]
        d = _chain(coords, a, b, c)
        k = geom.smoothstep(0.3, 0.7, legness)
        leg = np.where(on, -0.08 * (1 - k) + np.maximum(d, -0.08) * k, leg)
        leg_len = (float(np.linalg.norm(b - a)), float(np.linalg.norm(c - b)))
    theta = np.arctan2(coords[:, 0], coords[:, 2] - J["spine"][2])
    tree = KDTree(len(coords))
    for i, p in enumerate(coords):
        tree.insert(tuple(map(float, p)), i)
    tree.balance()
    # The body as cloth sees it: nipples, navel, ribs and muscle smoothed away, never inside it.
    sm = coords.copy()
    for _ in range(40):
        d = laplacian(sm, nb) - sm
        d[border] = 0
        sm = sm + 0.6 * d
    delta = coords - sm
    for _ in range(40):
        dd = laplacian(delta, nb) - delta
        dd[border] = 0
        delta = delta + 0.6 * dd
    sm = sm + delta
    # Never more than a little inside the skin (only small bumps are bridged).
    under = ((coords - sm) * normals).sum(1)
    sm = sm + normals * np.maximum(under - 0.003, 0)[:, None]
    # Flatten the crotch (cloth spans it).
    py = J["pelvis"][1]
    crotch = (geom.smoothstep(0.08, 0.04, np.abs(coords[:, 0])) * geom.smoothstep(py - 0.17, py - 0.12, coords[:, 1])
              * geom.smoothstep(py + 0.0, py - 0.04, coords[:, 1]) * (coords[:, 2] > J["spine"][2]))
    for _ in range(60):
        d = laplacian(sm, nb) - sm
        sm = sm + 0.5 * d * crotch[:, None]
    sy = J["shoulder_l"][1]
    chest = (geom.smoothstep(0.02, 0.05, np.abs(coords[:, 0])) * geom.smoothstep(0.17, 0.12, np.abs(coords[:, 0]))
             * geom.smoothstep(sy - 0.26, sy - 0.2, coords[:, 1]) * geom.smoothstep(sy - 0.03, sy - 0.08, coords[:, 1])
             * (coords[:, 2] > J["spine"][2] + 0.03) * (arm < 0))
    bridge = np.maximum(chest, crotch)
    b = Base(build, bd, coords, t, W, ao, normals, nb, J, arm, leg, side, theta, arm_len, leg_len, tree, sm, bridge)
    _BASES[key] = b
    return b


# ---------------------------------------------------------------------------------------------
# Garments.


@dataclass
class Extra:
    material: glb.Material
    mesh: geom.Mesh
    weights: np.ndarray | None = None  # per vertex, or from the nearest base vertices


@dataclass
class Garment:
    """What a garment is, as fields on a base."""

    inside: np.ndarray                    # > 0 inside (m)
    thick: np.ndarray | float             # ease off the skin (m)
    relax: int = 12                       # rounds of outward relaxing (bridging hollows)
    folds: np.ndarray | None = None       # extra displacement outwards (m)
    trim: np.ndarray | None = None        # > 0.5: tint_b
    shade: np.ndarray | None = None       # colour multiplier
    hem: float = 0.003                    # how far the edge turns back in
    material: glb.Material = field(default_factory=lambda: TINT_A)
    trim_material: glb.Material = field(default_factory=lambda: TINT_B)
    extras: list[Extra] = field(default_factory=list)
    surface: np.ndarray | None = None     # set when built: the outer surface (for layering)
    drapes: list = field(default_factory=list)  # (kind, region, slope, start, side, inner_limit)
    under: np.ndarray | None = None       # lie on this instead of the body (patches on a garment)
    post: list = field(default_factory=list)    # fn(B, C, T, surf) -> list[Extra], after cutting
    shape: list = field(default_factory=list)   # fn(B, surf) -> surf, after draping


def offset_surface(B: Base, thick: np.ndarray, relax: int, folds: np.ndarray | None = None,
                   start: np.ndarray | None = None) -> np.ndarray:
    """The base pushed out by `thick`, relaxed outwards so it bridges hollows, plus folds."""
    t = np.broadcast_to(np.asarray(thick, float), (len(B.coords),)).copy()
    under = B.smooth if start is None else start
    c = under + B.normals * t[:, None]
    floor = B.coords if start is None else start
    for _ in range(relax):
        c = c + 0.6 * (laplacian(c, B.nb) - c)
        d = ((c - under) * B.normals).sum(1)
        c = c + B.normals * np.maximum(t - d, 0)[:, None]
    # Never closer to the skin than a little.
    d = ((c - floor) * B.normals).sum(1)
    allow = 0.0008
    c = c + B.normals * np.maximum(allow - d, 0)[:, None]
    if folds is not None:
        c = c + B.normals * folds[:, None]
    return c


def cut(B: Base, inside: np.ndarray, c: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    """
    The triangles inside the field's zero, with their outside corners moved onto it.
    Returns coords (all base vertices, the moved ones on the edge), triangles, the edge vertices
    (as a mask) and the base vertex each output vertex came from (itself).
    """
    t = B.tris
    ins = inside > 0
    keep = ins[t].any(axis=1)
    tk = t[keep]
    c = c.copy()
    acc = np.zeros_like(c)
    cnt = np.zeros(len(c))
    for a, b in ((0, 1), (1, 2), (2, 0), (1, 0), (2, 1), (0, 2)):
        va, vb = tk[:, a], tk[:, b]
        sel = ~ins[va] & ins[vb]
        va, vb = va[sel], vb[sel]
        fa, fb = inside[va], inside[vb]
        s = np.clip(fa / (fa - fb), 0, 1)
        np.add.at(acc, va, c[va] * (1 - s[:, None]) + c[vb] * s[:, None])
        np.add.at(cnt, va, 1)
    edge = cnt > 0
    c[edge] = acc[edge] / cnt[edge, None]
    # Drop slivers whose corners all collapsed onto the edge.
    allout = (~ins[tk]).all(axis=1)
    tk = tk[~allout]
    return c, tk, edge, ins


def boundary_loops(tris: np.ndarray) -> list[np.ndarray]:
    """Open edges of a triangle set, chained into loops (in winding order)."""
    e = np.concatenate([tris[:, [0, 1]], tris[:, [1, 2]], tris[:, [2, 0]]])
    key = np.minimum(e[:, 0], e[:, 1]) * 10_000_000 + np.maximum(e[:, 0], e[:, 1])
    u, cnt = np.unique(key, return_counts=True)
    once = set(u[cnt == 1].tolist())
    nxt: dict[int, int] = {}
    for a, b, k in zip(e[:, 0], e[:, 1], key):
        if int(k) in once:
            nxt[int(a)] = int(b)
    loops = []
    seen = set()
    for s in list(nxt):
        if s in seen:
            continue
        loop = [s]
        seen.add(s)
        v = nxt.get(s)
        while v is not None and v not in seen:
            loop.append(v)
            seen.add(v)
            v = nxt.get(v)
        if len(loop) > 2:
            loops.append(np.array(loop))
    return loops


def make(B: Base, g: Garment) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    """
    Builds a garment: (coords, triangles, colours, weights, trim mask per triangle, outer surface
    over every base vertex).
    """
    surf = offset_surface(B, g.thick, g.relax, None, g.under)
    if g.drapes:
        moved = surf.copy()
        for kind, region, slope, start, side, inner in g.drapes:
            moved = drape(B, moved, kind, region, slope, start, side, inner_limit=inner)
        # Blend the drape smoothly into the rest.
        dd = moved - surf
        for _ in range(6):
            dd = 0.5 * dd + 0.5 * laplacian(dd, B.nb)
        surf = surf + dd
    for fn in g.shape:
        surf = fn(B, surf)
    if g.folds is not None:
        surf = surf + B.normals * g.folds[:, None]
    col = np.ones((len(B.coords), 3))
    ao = 0.45 + 0.55 * B.ao
    if g.folds is not None:
        # Fold hollows darker, crests lighter.
        f = g.folds - laplacian(laplacian(g.folds, B.nb), B.nb)
        ao = ao * np.clip(1 + f * 60, 0.75, 1.12)
    col *= ao[:, None]
    if g.shade is not None:
        col *= g.shade[:, None] if g.shade.ndim == 1 else g.shade
    # The trim colour's parts are cut apart along a smooth line (a mask is smoothed into one).
    parts = [(g.inside, False)]
    signed = False
    if g.trim is not None and np.any(g.trim > 0.5):
        tf = g.trim.astype(float)
        signed = tf.min() < 0
        if tf.min() >= 0 and tf.max() <= 1:
            for _ in range(3):
                tf = 0.5 * tf + 0.5 * laplacian(tf, B.nb)
            tf = (tf - 0.5) * 0.02
        parts = [(np.minimum(g.inside, -tf), False), (np.minimum(g.inside, tf), True)]
    coords, tris, cols, Ws, flags = [], [], [], [], []
    n = 0
    for field_, is_trim in parts:
        c, tk, edge, ins = cut(B, field_, surf)
        if len(tk) == 0:
            continue
        if not signed:
            # (Signed pattern fields are smooth already; smoothing each part's edges apart would open gaps.)
            c = smooth_loops(c, tk)
        used = np.unique(tk)
        remap = -np.ones(len(c), dtype=np.int64)
        remap[used] = np.arange(len(used))
        pc, pt, pk, pw = c[used], remap[tk], col[used], B.W[used]
        # The turned-back edge along the garment's own edges (not where the colours meet).
        extra_c, extra_t, extra_k, extra_w = [], [], [], []
        m0 = len(pc)
        for loop in boundary_loops(pt):
            base_ids = used[loop]
            outer = g.inside[base_ids] <= 0
            k = len(loop)
            inner = pc[loop] - B.normals[base_ids] * max(g.hem, 0.002)
            idx = np.arange(k)
            ia = m0 + idx
            ib = m0 + (idx + 1) % k
            nxt = np.roll(loop, -1)
            ok = outer & np.roll(outer, -1)
            q1 = np.c_[nxt, loop, ia][ok]
            q2 = np.c_[nxt, ia, ib][ok]
            extra_c.append(inner)
            extra_t.append(np.r_[q1, q2])
            extra_k.append(pk[loop] * 0.7)
            extra_w.append(pw[loop])
            m0 += k
        if extra_c:
            pc = np.vstack([pc] + extra_c)
            pt = np.vstack([pt] + extra_t)
            pk = np.vstack([pk] + extra_k)
            pw = np.vstack([pw] + extra_w)
        coords.append(pc)
        tris.append(pt + n)
        cols.append(pk)
        Ws.append(pw)
        flags.append(np.full(len(pt), is_trim))
        n += len(pc)
    C = np.vstack(coords)
    T = np.vstack(tris)
    K = np.vstack(cols)
    W = np.vstack(Ws)
    tri_trim = np.concatenate(flags)
    return C, T, K, W, tri_trim, surf


def nodes_for(B: Base, items: list[tuple[glb.Material, np.ndarray, np.ndarray, np.ndarray, np.ndarray, np.ndarray]],
              suffix: str = "", only: set[str] | None = None) -> list[glb.Node]:
    """Nodes per segment from (material, coords, normals, colours, tris, weights) pieces."""
    by_seg: dict[str, list[glb.Primitive]] = {}
    for mat, C, N, K, T, W in items:
        if len(T) == 0:
            continue
        seg = figure.segment_of_tris(W, T)
        if only is not None:
            seg = np.array([s if s in only else sorted(only)[0] for s in seg])
        for s in np.unique(seg):
            sel = T[seg == s]
            j = body.SEGMENT_JOINT[str(s)]
            origin = B.j[j]
            by_seg.setdefault(str(s), []).append(glb.piece(mat, C, N, K, sel, origin, W))
    out = []
    for s, prims in by_seg.items():
        j = body.SEGMENT_JOINT[s]
        # Merge primitives of the same material.
        out.append(glb.Node(s + suffix, tuple(B.j[j]), merge_prims(prims)))
    return out


def merge_prims(prims: list[glb.Primitive]) -> list[glb.Primitive]:
    by: dict[str, list[glb.Primitive]] = {}
    for p in prims:
        by.setdefault(p.material.name, []).append(p)
    out = []
    for name, ps in by.items():
        if len(ps) == 1:
            out.append(ps[0])
            continue
        off = 0
        idx = []
        for p in ps:
            idx.append(p.indices + off)
            off += len(p.positions)
        out.append(glb.Primitive(ps[0].material, np.vstack([p.positions for p in ps]), np.vstack([p.normals for p in ps]),
                                 np.vstack([p.colours for p in ps]), np.vstack(idx),
                                 np.vstack([p.joints for p in ps]) if ps[0].joints is not None else None,
                                 np.vstack([p.weights for p in ps]) if ps[0].weights is not None else None))
    return out


def garment_items(B: Base, g: Garment) -> list[tuple]:
    """A built garment as pieces for `nodes_for` (cloth in tint_a/tint_b and its extras)."""
    C, T, K, W, tt, surf = make(B, g)
    g.surface = surf
    N = glb.vertex_normals(C, T)
    items = [(g.material, C, N, K, T[~tt], W), (g.trim_material, C, N, K, T[tt], W)]
    extras = list(g.extras)
    for fn in g.post:
        extras += fn(B, C, T, surf)
    for ex in extras:
        c, t, k = ex.mesh.arrays()
        if len(t) == 0:
            continue
        w = ex.weights if ex.weights is not None else B.weights_at(c)
        items.append((ex.material, c, glb.vertex_normals(c, t), k, t, w))
    return items


# ---------------------------------------------------------------------------------------------
# Field helpers.


def smin(a: np.ndarray, b: np.ndarray, k: float = 0.01) -> np.ndarray:
    """A smooth minimum (rounds the corners where two edges meet)."""
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b * (1 - h) + a * h - k * h * (1 - h)


def neck_dist(B: Base, front_drop: float = 0.0, width: float = 1.0, back_rise: float = 0.0) -> np.ndarray:
    """
    How far outside a neckline each vertex is (m, > 0 below/outside it): a curve round the base of
    the neck, dipping `front_drop` at the front (V and scoop necks), `width` times as wide.
    """
    J = B.j
    c = B.coords
    nk = J["neck"]
    sh = (J["shoulder_l"] + J["shoulder_r"]) / 2
    base_y = nk[1] - 0.045
    fr = np.clip(np.cos(B.theta), 0, 1)
    bk = np.clip(-np.cos(B.theta), 0, 1)
    ax = np.abs(c[:, 0])
    # A rising curve: at the neck's side it sits higher (over the trapezius).
    line = base_y - front_drop * fr ** 2 * (1 - geom.smoothstep(0.0, 0.07 * width, ax)) + back_rise * bk
    r = 0.062 * width
    # Points within r of the neck's axis above the line are outside the garment.
    radial = np.hypot(c[:, 0], (c[:, 2] - nk[2]) * 1.05) - r
    return np.minimum(np.maximum(line - c[:, 1], radial), nk[1] - 0.012 + back_rise - c[:, 1])


def ring_folds(param: np.ndarray, region: np.ndarray, freq: float, amp: float, theta: np.ndarray, seed: float = 0.0) -> np.ndarray:
    """Folds round a limb: ridges across `param` (m along the limb), wandering round it."""
    ph = param * freq + 1.7 * np.sin(theta * 2 + seed) + 0.8 * np.sin(theta * 3 + seed * 2.3)
    return amp * region * np.clip(np.sin(ph), 0, None) ** 1.5


def noise3(p: np.ndarray, scale: float, seed: float = 0.0) -> np.ndarray:
    q = p / scale
    return (np.sin(q[:, 0] * 1.3 + seed) * np.sin(q[:, 1] * 1.7 + 2 * seed) * np.sin(q[:, 2] * 1.1 + 0.7)
            + 0.5 * np.sin(q[:, 0] * 2.9 + q[:, 1] * 1.9 + seed) * np.sin(q[:, 2] * 2.3 - q[:, 1])) / 1.5


def limb_angle(B: Base, kind: str) -> np.ndarray:
    """Angle round the arm or leg (0 at the front)."""
    c = B.coords
    out = np.zeros(len(c))
    for s, sg in (("l", 1), ("r", -1)):
        on = B.side == sg
        if kind == "arm":
            a, b = B.j[f"shoulder_{s}"], B.j[f"wrist_{s}"]
        else:
            a, b = B.j[f"hip_{s}"], B.j[f"ankle_{s}"]
        d = c - a
        x = d[:, 0] * sg
        out = np.where(on, np.arctan2(x, d[:, 2]), out)
    return out


def line_shade(dist: np.ndarray, width: float = 0.0015, depth: float = 0.35) -> np.ndarray:
    """A seam: darker within `width` of the zero of a field."""
    return 1 - depth * (1 - geom.smoothstep(0, width, np.abs(dist)))


def stitch_shade(dist: np.ndarray, off: float, along: np.ndarray, width: float = 0.0009) -> np.ndarray:
    """Top stitching: a dashed light line `off` from a seam."""
    dash = np.sin(along * 900) > 0
    on = (1 - geom.smoothstep(0, width, np.abs(np.abs(dist) - off))) * dash
    return 1 + 0.25 * on


# ---------------------------------------------------------------------------------------------
# Drape: cloth hangs from the widest part above it rather than following every curve in.


def _axis_frame(B: Base, kind: str, side: str | None) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """For each vertex: its position along the axis (m, increasing downwards), the axis point, and
    the axis direction there."""
    c = B.coords
    if kind == "torso":
        z0 = B.j["spine"][2]
        d = -c[:, 1]
        pt = np.c_[np.zeros(len(c)), c[:, 1], np.full(len(c), z0)]
        ax = np.tile([0, -1.0, 0], (len(c), 1))
        return d, pt, ax
    names = ("shoulder", "elbow", "wrist") if kind == "arm" else ("hip", "knee", "ankle")
    a, b, e = (B.j[f"{n}_{side}"] for n in names)
    param = B.arm if kind == "arm" else B.leg
    l1 = np.linalg.norm(b - a)
    u1 = (b - a) / l1
    u2 = (e - b) / np.linalg.norm(e - b)
    k = geom.smoothstep(l1 - 0.03, l1 + 0.03, param)[:, None]
    p1 = a + np.clip(param, 0, None)[:, None] * u1
    p2 = b + (np.clip(param, 0, None) - l1)[:, None] * u2
    pt = p1 * (1 - k) + p2 * k
    ax = u1 * (1 - k) + u2 * k
    ax /= np.linalg.norm(ax, axis=1, keepdims=True)
    return param, pt, ax


def drape(B: Base, c: np.ndarray, kind: str, region: np.ndarray, slope: float, start: float | None = None,
          side: str | None = None, bins: int = 48, inner_limit: float | None = None) -> np.ndarray:
    """
    Moves cloth points `c` out so that, round the axis of the torso or a limb, the cloth's radius
    never shrinks faster than `slope` (m per m) going down from `start`: it hangs from the chest,
    the seat, the top of the sleeve.
    """
    d, pt, ax = _axis_frame(B, kind, side)
    rel = c - pt
    rel = rel - ax * (rel * ax).sum(1, keepdims=True)
    r = np.linalg.norm(rel, axis=1)
    dirs = rel / np.maximum(r, 1e-6)[:, None]
    # Angle round the axis.
    ref = np.array([0, 0, 1.0])
    side_v = np.cross(ax, ref)
    ang = np.arctan2((dirs * side_v).sum(1), (dirs * ref).sum(1))
    sel = region > 0.01
    if start is not None:
        sel &= d >= start
    if sel.sum() < 10:
        return c
    ai = np.clip(((ang + np.pi) / (2 * np.pi) * bins).astype(int), 0, bins - 1)
    step = 0.01
    lo, hi = d[sel].min(), d[sel].max()
    nb = int((hi - lo) / step) + 2
    di = np.clip(((d - lo) / step).astype(int), 0, nb - 1)
    rmax = np.zeros((bins, nb))
    np.maximum.at(rmax, (ai[sel], di[sel]), r[sel])
    # Neighbouring angles share (cloth spans between them).
    rmax = np.maximum(rmax, 0.5 * (np.roll(rmax, 1, 0) + np.roll(rmax, -1, 0)))
    env = rmax.copy()
    for k in range(1, nb):
        env[:, k] = np.maximum(env[:, k], env[:, k - 1] - slope * step)
    want = env[ai, di]
    if inner_limit is not None:
        # Toward the other leg: not past the middle.
        inward = np.clip(-(dirs[:, 0] * (1 if side == "l" else -1)), 0, 1)
        want = np.minimum(want, r + (want - r) * (1 - inward) + inward * inner_limit)
    extra = np.maximum(want - r, 0) * region
    if start is not None:
        extra *= geom.smoothstep(start - 0.02, start + 0.01, d)
    return c + dirs * extra[:, None]


def smooth_loops(C: np.ndarray, T: np.ndarray, rounds: int = 10) -> np.ndarray:
    """Smooths the open edges of a mesh along themselves (clean hems)."""
    C = C.copy()
    for loop in boundary_loops(T):
        p = C[loop]
        for _ in range(rounds):
            p = 0.5 * p + 0.25 * (np.roll(p, 1, 0) + np.roll(p, -1, 0))
        C[loop] = p
    return C


def crotch_bridge(B: Base, surf: np.ndarray) -> np.ndarray:
    """Trousers span the front and back between the thighs below the crotch, as cloth does."""
    py = B.j["pelvis"][1]
    pz = B.j["spine"][2]
    c = surf.copy()
    y = B.coords[:, 1]
    region = (np.abs(B.coords[:, 0]) < 0.13) & (y > py - 0.3) & (y < py + 0.02) & (B.arm < 0)
    ys = np.arange(py - 0.3, py + 0.03, 0.01)
    yi = np.clip(((y - ys[0]) / 0.01).astype(int), 0, len(ys) - 1)
    zf = np.full(len(ys), -np.inf)
    zb = np.full(len(ys), np.inf)
    np.maximum.at(zf, yi[region], c[region, 2])
    np.minimum.at(zb, yi[region], c[region, 2])
    for _ in range(3):
        zf = np.maximum(zf, np.convolve(np.pad(zf, 1, mode="edge"), [0.33, 0.34, 0.33], mode="valid"))
    ax = np.abs(B.coords[:, 0])
    w = geom.smoothstep(0.075, 0.0, ax) * geom.smoothstep(py - 0.24, py - 0.16, y) * geom.smoothstep(py + 0.02, py - 0.04, y)
    w = w * region
    tf = zf[yi] - 0.006 - 0.9 * ax ** 2 / 0.08
    tb = zb[yi] + 0.012 + 1.2 * ax ** 2 / 0.08
    fr = c[:, 2] > pz
    c[:, 2] = np.where(fr, np.maximum(c[:, 2], c[:, 2] * (1 - w) + np.maximum(c[:, 2], tf) * w), c[:, 2])
    c[:, 2] = np.where(~fr, np.minimum(c[:, 2], c[:, 2] * (1 - w) + np.minimum(c[:, 2], tb) * w), c[:, 2])
    return c
