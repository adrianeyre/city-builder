"""
A Figure's face: every choice of every feature as its own node (`face-<feature>-<choice>`), as the
game expects. The eyes, nose and mouth are the Figure's own skin around them, reshaped for each
choice with MakeHuman's targets and expression units (faded to nothing at the edge, so every
choice meets the rest of the head without a seam); the eyes add eyeballs and lashes, open mouths
teeth and a tongue. Brows, beards, glasses, details and earrings are modelled on the face.
"""
from __future__ import annotations

from dataclasses import dataclass

import numpy as np

import body
import geom
import glb
import mh
import skin

# Choices (ids as the game knows them) and how each is made.
EYES = {
    "round": [("eyes/{s}-eye-height2-incr", 0.6), ("eyes/{s}-eye-scale-incr", 0.15)],
    "almond": [("eyes/{s}-eye-corner1-up", 0.35), ("eyes/{s}-eye-corner2-up", 0.5), ("eyes/{s}-eye-height2-decr", 0.25)],
    "large": [("eyes/{s}-eye-scale-incr", 0.55), ("eyes/{s}-eye-height2-incr", 0.4)],
    "narrow": [("eyes/{s}-eye-height2-decr", 0.6), ("eyes/{s}-eye-height1-decr", 0.3)],
    "lashes": [("eyes/{s}-eye-height2-incr", 0.4)],
    "hooded": [("eyes/{s}-eye-eyefold-down", 0.8), ("eyes/{s}-eye-eyefold-convex", 0.4)],
    "upturned": [("eyes/{s}-eye-corner2-up", 0.9), ("eyes/{s}-eye-corner1-down", 0.2)],
    "downturned": [("eyes/{s}-eye-corner2-down", 0.9), ("eyes/{s}-eye-corner1-up", 0.2)],
    "monolid": [("eyes/{s}-eye-epicanthus-in", 0.8), ("eyes/{s}-eye-eyefold-down", 0.5), ("eyes/{s}-eye-height2-decr", 0.3)],
}
NOSES = {
    "rounded": [("nose/nose-volume-incr", 0.35), ("nose/nose-point-width-incr", 0.4)],
    "button": [("nose/nose-scale-vert-decr", 0.45), ("nose/nose-point-up", 0.5), ("nose/nose-scale-depth-decr", 0.3)],
    "straight": [("nose/nose-hump-decr", 0.6), ("nose/nose-point-width-decr", 0.2)],
    "broad": [("nose/nose-width1-incr", 0.5), ("nose/nose-flaring-incr", 0.6), ("nose/nose-nostrils-width-incr", 0.5)],
    "long": [("nose/nose-scale-vert-incr", 0.6), ("nose/nose-point-down", 0.3)],
    "roman": [("nose/nose-hump-incr", 0.8), ("nose/nose-point-down", 0.35), ("nose/nose-scale-depth-incr", 0.2)],
    "snub": [("nose/nose-point-up", 0.9), ("nose/nose-curve-concave", 0.5)],
    "wide": [("nose/nose-nostrils-width-incr", 0.8), ("nose/nose-scale-depth-decr", 0.4), ("nose/nose-flaring-incr", 0.5)],
    "pointed": [("nose/nose-point-width-decr", 0.8), ("nose/nose-scale-depth-incr", 0.35)],
}
X = "expression/units/{race}/"
MOUTHS = {
    "smile": [(X + "mouth-corner-puller", 0.55), (X + "mouth-elevation", 0.1)],
    "beam": [(X + "mouth-corner-puller", 0.95), (X + "mouth-upward-retraction", 0.3), (X + "mouth-open", 0.08), (X + "mouth-parling", 0.25)],
    "grin": [(X + "mouth-corner-puller", 0.9), (X + "mouth-parling", 0.3), (X + "mouth-open", 0.1), (X + "mouth-upward-retraction", 0.4)],
    "neutral": [],
    "smirk": [(X + "mouth-corner-puller", 0.7)],  # one side only, see below
    "full": [("mouth/mouth-upperlip-volume-incr", 0.8), ("mouth/mouth-lowerlip-volume-incr", 0.8), (X + "mouth-corner-puller", 0.25)],
    "pout": [(X + "mouth-protusion", 0.6), (X + "mouth-pursing", 0.45), ("mouth/mouth-lowerlip-volume-incr", 0.3)],
    "laugh": [(X + "mouth-corner-puller", 1.0), (X + "mouth-open", 0.55), (X + "mouth-parling", 0.5), (X + "mouth-upward-retraction", 0.4)],
    "thin": [("mouth/mouth-upperlip-volume-decr", 0.8), ("mouth/mouth-lowerlip-volume-decr", 0.7), (X + "mouth-corner-puller", 0.2)],
    "surprised": [(X + "mouth-open", 0.5), (X + "mouth-pursing", 0.45), (X + "mouth-parling", 0.2)],
}
OPEN_MOUTHS = {"beam", "grin", "laugh", "surprised"}

LASH = glb.Material("lashes", (0.025, 0.02, 0.018), rough=0.6, double=True)
EYE_WHITE = glb.Material("eye_white", rough=0.12)
IRIS = glb.Material("iris", rough=0.1)
CORNEA = glb.Material("eye_shine", (1, 1, 1), rough=0.02, alpha=0.06)
TEETH = glb.Material("teeth", rough=0.3)
MOUTH = glb.Material("mouth_dark", rough=1.0)
TONGUE = glb.Material("mouth_tongue", rough=0.45)
LIPS = glb.Material("lips", rough=0.38)


def race_targets(f: body.FigureSpec, entries: list[tuple[str, float]], side: str | None = None) -> list[tuple[str, float]]:
    out = []
    for name, w in entries:
        if "{race}" in name:
            for race, rw in (("african", f.african), ("asian", f.asian), ("caucasian", f.caucasian)):
                if rw > 1e-3:
                    out.append((name.format(race=race), w * rw))
        elif "{s}" in name:
            for s in ("l", "r"):
                out.append((name.format(s=s), w))
        else:
            out.append((name, w))
    return [(n, w) for n, w in out if mh.target_exists(n)]


@dataclass
class Regions:
    """Which head triangles each reshaped feature owns, and how strongly each vertex follows it."""

    tri_region: np.ndarray  # per body triangle: '' or eyes / nose / mouth
    follow: dict[str, np.ndarray]  # per vertex, 0..1


def regions(tris: np.ndarray, segments: np.ndarray) -> Regions:
    b = mh.base()
    n = len(b.coords)
    infl = {}
    for name in ("eyes", "nose", "mouth"):
        f = FIGURES_ANY
        names = []
        table = {"eyes": EYES, "nose": NOSES, "mouth": MOUTHS}[name]
        for entries in table.values():
            names += [t for t, _ in race_targets(f, entries)]
        m = np.zeros(n)
        for t in set(names):
            idx, d = mh.target(t)
            m[idx] = np.maximum(m[idx], np.linalg.norm(d, axis=1))
        infl[name] = m / (m.max() or 1)
    # Each vertex goes to the feature that moves it most; a triangle to its corners' feature.
    stack = np.stack([infl["eyes"], infl["nose"], infl["mouth"]])
    best = np.argmax(stack, axis=0)
    strength = stack.max(axis=0)
    names = np.array(["eyes", "nose", "mouth"])
    vreg = np.where(strength > 0.03, names[best], "")
    tri_region = np.full(len(tris), "", dtype=object)
    head = segments == "head"
    for i, t in enumerate(tris):
        if not head[i]:
            continue
        r = vreg[t]
        if r[0] and r[0] == r[1] == r[2]:
            tri_region[i] = r[0]
        elif any(r):
            # A triangle between two features (or a feature and the head) goes to the stronger.
            k = int(np.argmax(strength[t]))
            tri_region[i] = r[k]
    follow = {}
    for k, name in enumerate(names):
        own = tris[tri_region == name]
        other = tris[tri_region != name]
        f = geom.smoothstep(0.06, 0.3, infl[name])
        mask = np.zeros(n)
        mask[np.unique(own)] = 1
        mask[np.unique(other)] = 0  # shared with another node: must not move
        follow[name] = f * mask
    return Regions(tri_region, follow)


# Any Figure's race mix will do for choosing regions (all races' units are considered).
FIGURES_ANY = body.FigureSpec("any", "", "average", "#000000", "", "#000000", "#000000", "#000000", 0.5, 0.5, 1, 1, 1)


def morph(bd: body.Body, entries: list[tuple[str, float]], follow: np.ndarray, side_mask: np.ndarray | None = None) -> np.ndarray:
    """The posed body with targets added on the head (the head is not turned by the rest pose)."""
    delta = mh.apply_targets(np.zeros_like(bd.coords), entries) * bd.scale
    m = follow if side_mask is None else follow * side_mask
    return bd.coords + delta * m[:, None]


@dataclass
class Landmarks:
    eye: dict[str, np.ndarray]  # eyeball centres
    eye_r: float
    eye_axis: dict[str, np.ndarray]
    mouth: np.ndarray
    nose_tip: np.ndarray
    chin: np.ndarray
    ear_lobe: dict[str, np.ndarray]
    ear_top: dict[str, np.ndarray]
    brow: dict[str, np.ndarray]
    head_top: float
    head_back: float


def landmarks(bd: body.Body) -> Landmarks:
    b = mh.base()
    c = bd.coords
    eye = {}
    axis = {}
    r = 0.0
    for s, g in (("l", "helper-l-eye"), ("r", "helper-r-eye")):
        v = b.group_verts(g)
        p = c[v]
        centre = (p.max(axis=0) + p.min(axis=0)) / 2
        eye[s] = centre
        r = max(r, float((p.max(axis=0) - p.min(axis=0)).min() / 2))
        bone = bd.bones["eye.L" if s == "l" else "eye.R"]
        d = bone.tail - bone.head
        axis[s] = d / np.linalg.norm(d)
    lips = body.region("lips")
    w = lips ** 2
    mouth = (c * w[:, None]).sum(0) / w.sum()
    nose = body.region("nose")
    nidx = np.where(nose > 0.2)[0]
    tip = c[nidx[np.argmax(c[nidx, 2])]]
    head = body.neck_mask() > 0.99
    body_v = b.group_verts("body")
    hv = np.intersect1d(np.where(head)[0], body_v)
    jaw = skin.bone_weight("jaw", len(c))
    jv = body_v[(jaw[body_v] > 0.3) & (np.abs(c[body_v, 0]) < 0.008) & (c[body_v, 2] > mouth[2] - 0.035)]
    chin_i = jv[np.argmin(c[jv, 1])] if len(jv) else hv[0]
    ears = body.region("ears")
    lobe = {}
    top = {}
    for s, sx in (("l", 1), ("r", -1)):
        e = np.where((ears > 0.25) & (np.sign(c[:, 0]) == sx) & (np.abs(c[:, 0]) > 0.055)
                     & (c[:, 2] < eye["l"][2] - 0.075) & (c[:, 1] > eye["l"][1] - 0.075))[0]
        e = np.intersect1d(e, body_v)
        lobe[s] = c[e[np.argmin(c[e, 1])]]
        top[s] = c[e[np.argmax(c[e, 1])]]
    brow = {s: eye[s] + np.array([0, r * 1.35, r * 0.6]) for s in eye}
    return Landmarks(eye, r, axis, mouth, tip, c[chin_i], lobe, top, brow, float(c[hv, 1].max()), float(c[hv, 2].min()))


def eyeball(centre: np.ndarray, axis: np.ndarray, r: float, iris_col: np.ndarray, seed: int) -> tuple[geom.Mesh, geom.Mesh, geom.Mesh]:
    """Sclera, iris (and pupil) and cornea meshes for one eye, the iris round `axis`."""
    rng = np.random.default_rng(seed)
    rows, cols = 26, 40
    # Rows bunched towards the front, where the iris is.
    phi = np.concatenate([np.linspace(0, 0.47, 14), np.linspace(0.53, np.pi, rows - 14)])
    th = np.linspace(0, 2 * np.pi, cols, endpoint=False)
    P, T = np.meshgrid(phi, th, indexing="ij")
    # Local frame: z along the axis.
    z = axis / np.linalg.norm(axis)
    xx = np.cross([0, 1.0, 0], z)
    xx /= np.linalg.norm(xx)
    yy = np.cross(z, xx)
    loc = np.stack([np.sin(P) * np.cos(T), np.sin(P) * np.sin(T), np.cos(P)], -1).reshape(-1, 3)
    # The iris is a little flattened and set back under the cornea.
    pf = P.ravel()
    loc[:, 2] = np.where(pf < 0.47, np.minimum(loc[:, 2], np.cos(0.47) + 0.012), loc[:, 2])
    pos = centre + r * (loc[:, 0:1] * xx + loc[:, 1:2] * yy + loc[:, 2:3] * z)
    tris = geom.grid_tris(rows, cols, wrap=True)
    # Colour: pupil, iris with radial fibres and a dark limbal ring, sclera with a little warmth.
    th_f = T.ravel()
    fibre = 0.82 + 0.3 * np.abs(np.sin(th_f * 23 + rng.random() * 6)) * rng.uniform(0.85, 1.15, len(pf))
    iris_t = pf / 0.47
    col = np.zeros((len(pf), 3))
    pupil = pf < 0.165
    iris = (pf >= 0.165) & (pf < 0.47)
    col[pupil] = 0.004
    inner = np.clip(1 - (iris_t - 0.36) / 0.64, 0, 1)
    icol = iris_col[None, :] * fibre[:, None] * (0.75 + 0.6 * inner[:, None])
    limbal = geom.smoothstep(0.82, 1.0, iris_t)
    icol = icol * (1 - 0.7 * limbal[:, None])
    col[iris] = icol[iris]
    sclera = pf >= 0.47
    warm = geom.smoothstep(0.7, 1.5, pf)
    col[sclera] = (np.array([0.7, 0.66, 0.62]) * (1 - 0.2 * warm[:, None]) + np.array([0.12, 0.03, 0.02]) * warm[:, None])[sclera]
    is_iris_tri = (pf[tris] < 0.47).all(axis=1)
    m_scl = geom.Mesh().add(pos, tris[~is_iris_tri], col)
    m_iris = geom.Mesh().add(pos, tris[is_iris_tri], col)
    # The cornea: a clear dome over the iris.
    cphi = np.linspace(0, 0.75, 8)
    CP, CT = np.meshgrid(cphi, th, indexing="ij")
    cl = np.stack([np.sin(CP) * np.cos(CT), np.sin(CP) * np.sin(CT), np.cos(CP)], -1).reshape(-1, 3)
    bulge = 1.0 + 0.09 * np.cos(np.clip(CP.ravel() / 0.75, 0, 1) * np.pi / 2)
    cl *= bulge[:, None] * 1.004
    cpos = centre + r * (cl[:, 0:1] * xx + cl[:, 1:2] * yy + cl[:, 2:3] * z)
    m_cor = geom.Mesh().add(cpos, geom.grid_tris(8, cols, wrap=True), np.ones(3))
    return m_scl, m_iris, m_cor


def hole_loops(tris: np.ndarray) -> list[list[int]]:
    """Boundary loops of a triangle set (vertex indices in order)."""
    from collections import defaultdict
    count: dict[tuple[int, int], int] = defaultdict(int)
    for a, b, c in tris:
        for e in ((a, b), (b, c), (c, a)):
            count[(min(e), max(e))] += 1
    directed = {}
    for a, b, c in tris:
        for u, v in ((a, b), (b, c), (c, a)):
            if count[(min(u, v), max(u, v))] == 1:
                directed[v] = u  # reversed: walk the hole
    loops = []
    seen = set()
    for start in directed:
        if start in seen:
            continue
        loop = [start]
        seen.add(start)
        nxt = directed.get(start)
        while nxt is not None and nxt not in seen:
            loop.append(nxt)
            seen.add(nxt)
            nxt = directed.get(nxt)
        loops.append(loop)
    return loops


def eye_margins(coords: np.ndarray, tris: np.ndarray, lm: Landmarks) -> dict[str, tuple[np.ndarray, np.ndarray]]:
    """
    The lid margins round each eye, seen from the front: for each direction out from the eye's
    middle, where the eyeball stops showing and the lid begins. Upper and lower lids, inner to
    outer corner.
    """
    surf = geom.Surface(coords, tris)
    out = {}
    for s in ("l", "r"):
        c = lm.eye[s]
        sx = 1 if s == "l" else -1
        upper, lower = [], []
        for th in np.linspace(0, 2 * np.pi, 72, endpoint=False):
            d = np.array([np.cos(th), np.sin(th), 0.0])
            last = None
            for rr in np.linspace(0.0, lm.eye_r * 1.4, 40):
                p = c + d * rr
                hit = surf.cast((p[0], p[1], c[2] + 0.2), (0, 0, -1.0), 0.4)
                # The skin is in front of where the eyeball's surface would be: the lid.
                ball_z = c[2] + np.sqrt(max(lm.eye_r ** 2 - rr ** 2, 0)) if rr < lm.eye_r else -1
                if hit is not None and hit[0][2] > ball_z + 0.0006:
                    last = hit[0]
                    break
            if last is None:
                continue
            (upper if np.sin(th) > 0 else lower).append((np.cos(th) * sx, last))
        for lst, name in ((upper, "u"), (lower, "d")):
            lst.sort(key=lambda t: t[0])
        out[s] = (np.array([p for _, p in sorted(upper, key=lambda t: -t[0])]), np.array([p for _, p in sorted(lower, key=lambda t: -t[0])]))
    return out


def eye_opening(coords: np.ndarray, tris: np.ndarray, bd: body.Body) -> float:
    """How far open the narrower eye is, top lid to bottom lid (m)."""
    lm = landmarks(body.Body(coords, bd.rest, bd.weights, bd.joints, bd.bones, bd.transforms, bd.scale, bd.height))
    out = []
    for upper, lower in eye_margins(coords, tris, lm).values():
        out.append(upper[:, 1].max() - lower[:, 1].min() if len(upper) and len(lower) else 0.0)
    return float(min(out)) if out else 0.0


def lashes(margin: tuple[np.ndarray, np.ndarray], lm: Landmarks, s: str, long: bool, seed: int) -> geom.Mesh:
    """Lashes along the lid margins, curling up and out (fewer, shorter ones under the eye)."""
    rng = np.random.default_rng(seed)
    centre = lm.eye[s]
    m = geom.Mesh()
    upper, lower = margin
    for pts, n_l, length, lift in ((upper, 120 if long else 90, 0.0072 if long else 0.0048, 1.0), (lower, 40, 0.0019, -1.0)):
        if len(pts) < 3:
            continue
        seg = np.linalg.norm(np.diff(pts, axis=0), axis=1)
        cum = np.r_[0, np.cumsum(seg)]
        if cum[-1] < 0.002:
            continue
        for k in range(n_l):
            t = (k + rng.random()) / n_l * cum[-1]
            i = int(np.clip(np.searchsorted(cum, t) - 1, 0, len(pts) - 2))
            f = (t - cum[i]) / max(seg[i], 1e-9)
            base = pts[i] * (1 - f) + pts[i + 1] * f
            edge_t = t / cum[-1]  # 0 inner corner, 1 outer
            ln = length * (0.45 + 0.55 * np.sin(np.pi * np.clip(0.15 + edge_t * 0.8, 0, 1))) * rng.uniform(0.8, 1.15)
            out = base - centre
            out[2] = 0
            out /= np.linalg.norm(out) + 1e-9
            d0 = np.array([0, 0, 1.0]) + out * 0.35
            d0 /= np.linalg.norm(d0)
            curl = np.array([0, lift, 0.0])
            path = np.array([base + (d0 * a + curl * a * a * 0.7) * ln for a in np.linspace(0, 1, 5)])
            c, t2 = geom.strand(path, 0.00055, 0.00006, out + np.array([0, 0, 0.3]))
            m.add(c, t2, np.array([0.02, 0.016, 0.014]))
    return m


def teeth_and_mouth(coords: np.ndarray, tris: np.ndarray, lm: Landmarks, opening: float) -> tuple[geom.Mesh, geom.Mesh, geom.Mesh]:
    """
    Upper and lower rows of teeth, a tongue and the dark of the mouth, set behind the lips: each
    row an arched band, scalloped along its biting edge with the gaps between teeth shaded.
    """
    surf = geom.Surface(coords, tris)
    mc = lm.mouth
    # The opening between the lips, straight ahead of the mouth's middle: where a ray from the
    # front passes the lips.
    gap = []
    hits = []
    for dy in np.linspace(-0.016, 0.016, 65):
        hit = surf.cast((0.0, mc[1] + dy, mc[2] + 0.2), (0, 0, -1.0), 0.4)
        if hit is None or hit[0][2] < mc[2] - 0.03:
            gap.append(mc[1] + dy)
        else:
            hits.append((mc[1] + dy, hit[0][2]))
    if gap:
        gap_bot, gap_top = min(gap), max(gap)
    else:
        gap_bot = gap_top = mc[1]
    up = [z for y, z in hits if y > gap_top and y < gap_top + 0.012]
    lo = [z for y, z in hits if y < gap_bot and y > gap_bot - 0.012]
    upper_front = max(up) if up else mc[2]
    lower_front = max(lo) if lo else mc[2]
    z0 = upper_front - 0.0072
    half = 0.025
    teeth = geom.Mesh()
    cols = 72
    xs = np.linspace(-half, half, cols)
    a = xs / half
    zs = z0 - 0.019 * a ** 2
    gap = 0.0016
    for row in ("upper", "lower"):
        h = gap_top - gap_bot
        if row == "upper":
            edge = gap_bot + h * (0.62 if h > 0.008 else 0.05)
            top = max(gap_top, edge) + 0.009
        else:
            edge = gap_bot + h * 0.12 if h > 0.008 else gap_bot - 0.0012
            top = gap_bot - 0.009
        rows = 6
        coords_t = []
        colours = []
        # Teeth widths: incisors wide in the middle, narrowing to the canines and premolars.
        widths = np.array([0.0045, 0.0042, 0.0036, 0.0034, 0.0033, 0.0032])
        bounds = np.cumsum(np.r_[0, widths])
        for r in range(rows):
            t = r / (rows - 1)
            y = top + (edge - top) * t
            for k in range(cols):
                x = xs[k]
                ax = abs(x)
                tooth = min(np.searchsorted(bounds, ax) - 1, len(widths) - 1)
                f = (ax - bounds[tooth]) / widths[tooth] if tooth < len(widths) else 0.5
                # Scallop: each tooth's corners rounded off at the biting edge.
                round_off = (1 - np.sin(np.pi * np.clip(f, 0, 1)) ** 0.5) * 0.0011 * t ** 3
                yy = y + (round_off if row == "upper" else -round_off)
                bulge = 0.0007 * np.sin(np.pi * np.clip(f, 0, 1))
                z = zs[k] + bulge if row == "upper" else zs[k] + bulge - max(0.0012, z0 - (lower_front - 0.0075))
                coords_t.append((x, yy, z))
                groove = np.exp(-((f % 1.0) * widths[tooth] / 0.00045) ** 2) + np.exp(-((1 - f % 1.0) * widths[tooth] / 0.00045) ** 2)
                shade = (0.9 - 0.18 * min(groove, 1) - 0.45 * (ax / half) ** 1.5) * (0.78 + 0.22 * t)
                gum = (1 - t) ** 5
                colours.append(np.array([0.7, 0.66, 0.58]) * shade * (1 - gum) + np.array([0.45, 0.14, 0.14]) * gum)
        coords_t = np.array(coords_t)
        teeth.add(coords_t, geom.grid_tris(rows, cols), np.array(colours))
    dark = geom.Mesh()
    # The dark of the mouth: an arched sheet behind the teeth, hidden by the lips but in the gap.
    ys = np.linspace(gap_bot - 0.014, gap_top + 0.012, 8)
    xs2 = np.linspace(-half * 1.25, half * 1.25, 24)
    zback = min(z0, lower_front - 0.0075) - 0.011
    sheet = np.array([(x, y, zback - 0.03 * (x / half) ** 2) for y in ys for x in xs2])
    dark.add(sheet, geom.grid_tris(len(ys), len(xs2)), np.array([0.03, 0.008, 0.008]))
    tongue = geom.Mesh()
    c, t = geom.sphere((0.0, gap_bot - 0.0045, zback + 0.004), 0.016, 8, 14, scale=(1.05, 0.3, 0.55))
    tongue.add(c, t, np.array([0.5, 0.17, 0.17]))
    return teeth, dark, tongue


def neck_weights(n: int) -> np.ndarray:
    W = np.zeros((n, len(body.JOINTS)))
    W[:, body.JOINT_INDEX["neck"]] = 1
    return W


def prim_from_mesh(material: glb.Material, m: geom.Mesh, origin: np.ndarray) -> glb.Primitive | None:
    if m.empty:
        return None
    c, t, k = m.arrays()
    nrm = glb.vertex_normals(c, t)
    return glb.piece(material, c, nrm, k, t, origin, neck_weights(len(c)))


def reshaped_nodes(fig: body.FigureSpec, bd: body.Body, info: dict, reg: Regions) -> list[glb.Node]:
    """Every choice of eyes, nose and mouth as a node of the Figure's own reshaped skin."""
    tris = info["tris"]
    base_n = info["normals"]
    col = info["colours"]
    origin = bd.joints["neck"]
    lips = body.region("lips")
    lip_col = skin.hex_linear(fig.lips)
    lip_w = geom.smoothstep(0.15, 0.6, lips)
    ao = info["ao"]
    lcol = col * (1 - lip_w[:, None]) + (lip_col[None, :] * (0.55 + 0.45 * ao[:, None])) * lip_w[:, None]
    lm0 = landmarks(bd)
    nodes = []
    sx_mask = np.where(bd.coords[:, 0] > 0, 1.0, 0.0)  # the Figure's left side (a smirk)
    for feature, table in (("eyes", EYES), ("nose", NOSES), ("mouth", MOUTHS)):
        sel = reg.tri_region == feature
        ftris = tris[sel]
        follow = reg.follow[feature]
        moved = follow > 0
        for choice, entries in table.items():
            targets = race_targets(fig, entries)
            side = sx_mask if choice == "smirk" else None
            coords = morph(bd, targets, follow, side)
            if feature == "eyes":
                # On an older face (heavier lids) a narrowing shape can close the eye: ease it off
                # until the eye is open at least 6 mm.
                for ease in (0.7, 0.45, 0.2, 0.0):
                    if eye_opening(coords, tris, bd) >= 0.006:
                        break
                    coords = morph(bd, [(n, w * ease) for n, w in targets], follow, side)
            if choice == "smirk":
                coords = coords + (morph(bd, race_targets(fig, MOUTHS["smile"]), follow, 1 - sx_mask) - bd.coords) * 0.25
            nrm = glb.vertex_normals(coords, tris)
            nrm[~moved] = base_n[~moved]
            prims = []
            if feature == "mouth":
                lip_tri = lips[ftris].mean(axis=1) > 0.35
                prims.append(glb.piece(figure_skin(), coords, nrm, lcol, ftris[~lip_tri], origin, bd.weights))
                prims.append(glb.piece(LIPS, coords, nrm, lcol, ftris[lip_tri], origin, bd.weights))
                if choice in OPEN_MOUTHS:
                    opening = {"beam": 0.002, "grin": 0.003, "laugh": 0.012, "surprised": 0.011}[choice]
                    lm = landmarks_mouth(coords, lm0)
                    t_m, d_m, g_m = teeth_and_mouth(coords, tris, lm, opening)
                    for mat, m in ((MOUTH, d_m), (TONGUE, g_m), (TEETH, t_m)):
                        p = prim_from_mesh(mat, m, origin)
                        if p:
                            prims.append(p)
            else:
                prims.append(glb.piece(figure_skin(), coords, nrm, col, ftris, origin, bd.weights))
            if feature == "eyes":
                lm = landmarks(body.Body(coords, bd.rest, bd.weights, bd.joints, bd.bones, bd.transforms, bd.scale, bd.height))
                margins = eye_margins(coords, tris, lm)
                iris = skin.hex_linear(fig.eye_colour)
                scl = geom.Mesh()
                irs = geom.Mesh()
                cor = geom.Mesh()
                lash = geom.Mesh()
                for k, s in enumerate(("l", "r")):
                    a, b2, c2 = eyeball(lm.eye[s], lm.eye_axis[s], lm.eye_r * 0.98, iris, 11 + k)
                    scl.extend(a)
                    irs.extend(b2)
                    cor.extend(c2)
                    if s in margins:
                        lash.extend(lashes(margins[s], lm, s, choice == "lashes", 5 + k))
                for mat, m in ((EYE_WHITE, scl), (IRIS, irs), (LASH, lash)):
                    p = prim_from_mesh(mat, m, origin)
                    if p:
                        prims.append(p)
            nodes.append(glb.Node(f"face-{feature}-{choice}", tuple(origin), prims))
    return nodes


def landmarks_mouth(coords: np.ndarray, lm: Landmarks) -> Landmarks:
    lips = body.region("lips")
    w = lips ** 2
    mouth = (coords * w[:, None]).sum(0) / w.sum()
    return Landmarks(lm.eye, lm.eye_r, lm.eye_axis, mouth, lm.nose_tip, lm.chin, lm.ear_lobe, lm.ear_top, lm.brow, lm.head_top, lm.head_back)


def figure_skin() -> glb.Material:
    import figure
    return figure.SKIN


# ---------------------------------------------------------------------------------------------
# Brows, beards, glasses, details and earrings: modelled on the face.

HAIR = glb.Material("hair", rough=0.65, double=True)
STUBBLE = glb.Material("stubble", rough=0.8, alpha=0.55)
FRAMES = {
    "black": glb.Material("frame_black", (0.02, 0.02, 0.022), rough=0.25),
    "gold": glb.Material("frame_gold", (0.85, 0.62, 0.28), rough=0.22, metal=1.0),
    "silver": glb.Material("frame_silver", (0.8, 0.8, 0.82), rough=0.2, metal=1.0),
    "gunmetal": glb.Material("frame_gunmetal", (0.18, 0.19, 0.21), rough=0.3, metal=1.0),
    "tortoise": glb.Material("frame_tortoise", rough=0.22),
}
LENS_CLEAR = glb.Material("lens_clear", (0.85, 0.9, 0.95), rough=0.03, alpha=0.12)
LENS_DARK = glb.Material("lens_dark", (0.02, 0.025, 0.03), rough=0.03, alpha=0.86)
LENS_TINT = glb.Material("lens_tint", (0.35, 0.22, 0.08), rough=0.03, alpha=0.7)
METALS = {
    "gold": glb.Material("earring_gold", (0.95, 0.7, 0.3), rough=0.18, metal=1.0),
    "silver": glb.Material("earring_silver", (0.88, 0.88, 0.9), rough=0.16, metal=1.0),
    "pearl": glb.Material("earring_pearl", (0.92, 0.9, 0.86), rough=0.18),
    "stone": glb.Material("earring_stone", (0.1, 0.45, 0.55), rough=0.05),
    "silk": glb.Material("earring_silk", (0.62, 0.08, 0.12), rough=0.6),
}
FRECKLE = glb.Material("skin_freckle", rough=0.55)
MOLE = glb.Material("skin_mole", rough=0.5)
SCAR = glb.Material("skin_scar", rough=0.4)
BLUSH = glb.Material("skin_blush", rough=0.55, alpha=0.55)
LINER = glb.Material("liner", (0.03, 0.025, 0.025), rough=0.4)


@dataclass
class FaceKit:
    """What the modelled features need: the head's surface, landmarks and colours."""

    surf: geom.Surface
    coords: np.ndarray
    tris: np.ndarray
    normals: np.ndarray
    colours: np.ndarray
    lm: Landmarks
    hair: np.ndarray
    margins: dict


def on_skin(kit: FaceKit, x: float, y: float, lift: float = 0.0, side_hint: float = 0.0):
    """The point of the face straight in front at (x, y), lifted off the skin, and its normal."""
    hit = kit.surf.cast((x, y, 0.5), (0, 0, -1.0), 1.0)
    if hit is None:
        return None
    p, n, _ = hit
    if n[2] < -0.2:
        return None
    return p + n * lift, n


BROWS = {
    #            arch  peak   inner  outer  hairs length  up
    "natural":   (0.28, 0.62, 0.34, 0.13, 260, 1.0, 0.25),
    "thick":     (0.24, 0.6, 0.46, 0.22, 420, 1.1, 0.25),
    "thin":      (0.3, 0.62, 0.2, 0.08, 170, 0.85, 0.2),
    "arched":    (0.6, 0.58, 0.32, 0.12, 260, 1.0, 0.25),
    "straight":  (0.05, 0.6, 0.34, 0.16, 270, 1.0, 0.18),
    "bushy":     (0.3, 0.6, 0.5, 0.26, 480, 1.35, 0.45),
    "rounded":   (0.42, 0.5, 0.32, 0.14, 260, 1.0, 0.25),
    "angled":    (0.48, 0.66, 0.34, 0.12, 260, 1.0, 0.22),
    "feathered": (0.3, 0.62, 0.36, 0.15, 320, 1.05, 0.7),
}


def brow(kit: FaceKit, style: str, seed: int) -> geom.Mesh:
    arch, peak, w_in, w_out, n_hairs, length, up = BROWS[style]
    lm = kit.lm
    r = lm.eye_r
    rng = np.random.default_rng(seed)
    m = geom.Mesh()
    for s, sx in (("l", 1.0), ("r", -1.0)):
        c = lm.eye[s]
        ax = abs(c[0])
        inner = np.array([ax - 0.85 * r, c[1] + 1.18 * r])
        outer = np.array([ax + 1.35 * r, c[1] + 0.95 * r])

        def centre(u: float) -> np.ndarray:
            p = inner + (outer - inner) * u
            if style == "angled":
                lift = arch * r * (u / peak if u < peak else (1 - u) / (1 - peak))
            else:
                lift = arch * r * np.sin(np.pi * np.clip(u / (2 * peak) if u < peak else 0.5 + (u - peak) / (2 * (1 - peak)), 0, 1))
            return p + np.array([0, lift])

        for _ in range(n_hairs):
            u = rng.random() ** 0.9
            width = (w_in + (w_out - w_in) * u) * r * (1 - 0.6 * max(0, u - 0.85) / 0.15)
            v = (rng.random() - 0.5) * width
            cu = centre(u)
            tang = centre(min(u + 0.02, 1)) - centre(max(u - 0.02, 0))
            tang /= np.linalg.norm(tang)
            nrm2 = np.array([-tang[1], tang[0]])
            p2 = cu + nrm2 * v
            hit = on_skin(kit, sx * p2[0], p2[1], 0.0002)
            if hit is None:
                continue
            p, n = hit
            # Inner hairs point up, the rest along the brow (outwards), a little up.
            inner_t = np.clip(1 - u / 0.22, 0, 1)
            d2 = tang * (1 - inner_t) + np.array([0.25, 1.0]) * inner_t + np.array([0, up]) * (0.4 + 0.6 * rng.random()) * (1 - inner_t)
            d2 /= np.linalg.norm(d2)
            d2 += rng.normal(0, 0.18, 2)
            d = np.array([sx * d2[0], d2[1], 0.0])
            d -= n * np.dot(d, n)
            d /= np.linalg.norm(d) + 1e-9
            ln = 0.0055 * length * rng.uniform(0.7, 1.2) * (1.15 - 0.4 * u)
            path = np.array([p + d * ln * a + n * (0.0006 * np.sin(np.pi * a)) for a in np.linspace(0, 1, 4)])
            cc, tt = geom.strand(path, 0.0005, 0.00008, n)
            shade = rng.uniform(0.8, 1.15)
            m.add(cc, tt, kit.hair * shade)
    return m


def beard_mask(kit: FaceKit, style: str) -> np.ndarray:
    """How much of each vertex a beard style covers (0..1), before its edge is roughened."""
    c = kit.coords
    lm = kit.lm
    n = len(c)
    head = body.neck_mask() > 0.2
    jaw = skin.bone_weight("jaw", n)
    lips = body.region("lips")
    mx, my, mz = lm.mouth
    x, y, z = c[:, 0], c[:, 1], c[:, 2]
    ax = np.abs(x)
    nose_y = lm.nose_tip[1] - 0.007
    ear_y = (lm.ear_lobe["l"][1] + lm.ear_top["l"][1]) / 2
    ear_z = lm.ear_lobe["l"][2]
    corner = 0.026
    front = z > ear_z - 0.005
    # The cheek line: from the sideburn down to beside the mouth.
    lobe_y = lm.ear_lobe["l"][1]
    cheek_line = lobe_y + 0.006 + (my + 0.012 - (lobe_y + 0.006)) * np.clip((z - ear_z) / max(mz - 0.025 - ear_z, 1e-3), 0, 1)
    below_cheek = y < cheek_line
    under_chin = (y < lm.chin[1] + 0.012) & (y > lm.chin[1] - 0.055) & (z > ear_z - 0.02)
    lip_free = lips < 0.25
    upper_lip = (y > my + 0.002) & (y < nose_y) & (ax < corner + 0.006) & (z > mz - 0.03)
    chin = (y < my - 0.008) & (ax < 0.03) & (z > mz - 0.045) & front
    around = (ax < corner + 0.012) & (y < my + 0.004) & (y > my - 0.02) & (z > mz - 0.035)
    jawline = front & below_cheek & (jaw > 0.15) & (y < my + 0.01)
    side = front & below_cheek & (ax > 0.035) & (y > lm.ear_lobe["l"][1] - 0.025)
    sideburn = (ax > 0.05) & (y < ear_y + 0.012) & (y > lm.ear_lobe["l"][1] - 0.008) & (z > ear_z + 0.006) & (z < ear_z + 0.026)
    band = jawline & (y < lm.chin[1] + 0.03 + (ax - 0.02) * 0.6) & (z < mz - 0.01)
    soul = (ax < 0.007) & (y < my - 0.009) & (y > my - 0.019) & (z > mz - 0.02)
    full = (jawline | side | sideburn | chin | upper_lip | around | under_chin)
    sel = {
        "stubble": full,
        "moustache": upper_lip,
        "goatee": (chin & (ax < 0.024)) | around | upper_lip,
        "short": full,
        "full": full,
        "handlebar": upper_lip & (ax < corner + 0.004),
        "chinstrap": band | sideburn | (chin & (y < lm.chin[1] + 0.012)),
        "muttonchops": sideburn | (side & (ax > 0.04)) | (jawline & (ax > 0.045)),
        "soulpatch": soul,
        "vandyke": upper_lip | ((chin & (ax < 0.017 + (y - lm.chin[1]) * 0.2)) & (y < my - 0.012)),
    }[style]
    m = (sel & head & lip_free).astype(float)
    return skin.smooth_field(m, kit.tris, 2)


BEARD_LEN = {"stubble": 0.0, "moustache": 0.005, "goatee": 0.006, "short": 0.0035, "full": 0.0075,
             "handlebar": 0.005, "chinstrap": 0.004, "muttonchops": 0.006, "soulpatch": 0.004, "vandyke": 0.007}


def beard(kit: FaceKit, style: str, seed: int) -> tuple[geom.Mesh, geom.Mesh]:
    """
    A beard style, on a fine grid over the face (`geom.ShellGrid`): a shell fullest in the middle
    of the beard and thinning to nothing at its edge (which wanders a little, as a beard's does),
    streaked like hair, with fine loose hairs combed down over it and short ones round its edge.
    Stubble is a fine see-through shadow.
    """
    rng = np.random.default_rng(seed)
    lm = kit.lm
    mask_v = beard_mask(kit, style)
    grid = kit_grid(kit)
    mask = grid.sample(mask_v, kit.coords, kit.tris)
    p = grid.points
    # A wandering edge: low-frequency noise on the threshold.
    wob = 0.12 * np.sin(p[:, 0] * 420 + seed) * np.sin(p[:, 1] * 380 + 2 * seed) + 0.06 * np.sin(p[:, 2] * 900)
    m = mask + wob * geom.smoothstep(0.2, 0.6, mask) * (1 - geom.smoothstep(0.7, 1.0, mask))
    keep = m > 0.5
    solid = geom.Mesh()
    clear = geom.Mesh()
    if not keep.any():
        return solid, clear
    if style == "stubble":
        lift = np.full(len(p), 0.0004)
        c, t, used = grid.shell(keep, lift, field=m)
        dots = 0.5 + 0.5 * rng.random(len(c))
        fade = geom.smoothstep(0.5, 0.75, m[used])
        clear.add(c, t, kit.hair[None, :] * (dots * (0.6 + 0.4 * fade))[:, None])
        return solid, clear
    L = BEARD_LEN[style]
    longer = style in ("full", "goatee", "vandyke")
    chin_long = geom.smoothstep(lm.mouth[1] - 0.012, lm.chin[1] - 0.004, p[:, 1]) if longer else np.zeros(len(p))
    body_t = geom.smoothstep(0.5, 0.95, m)
    lumps = 0.9 + 0.12 * np.sin(p[:, 0] * 520 + 1.3) * np.sin(p[:, 1] * 470 + 0.4)
    lift = 0.0003 + L * body_t * lumps * (1 + 0.6 * chin_long)
    # Hair hangs below the jaw where it is long.
    c, t, used = grid.shell(keep, lift, field=m)
    c = c + np.array([0, -1.0, 0.25])[None, :] * (lift[used] * 0.3 * chin_long[used])[:, None]
    streak = 0.72 + 0.4 * rng.random(len(c))
    col = kit.hair[None, :] * (streak * (0.6 + 0.4 * body_t[used]))[:, None]
    solid.add(c, t, col)
    nrm = grid.normals[used]
    # Fine loose hairs over the shell, combed down (out and down on the upper lip).
    count = int(min(2600, len(t) * 0.35))
    for _ in range(count):
        k = rng.integers(len(t))
        w = rng.dirichlet([1, 1, 1])
        q = (c[t[k]] * w[:, None]).sum(0)
        n = nrm[t[k][0]]
        down = np.array([np.sign(q[0]) * 0.2, -1.0, 0.15])
        if q[1] > lm.mouth[1] + 0.002:
            down = np.array([np.sign(q[0]) * 0.85, -0.6, 0.15])
        d = down - n * np.dot(down, n) * 0.85
        d /= np.linalg.norm(d)
        ln = (L * 0.7 + 0.0015) * rng.uniform(0.4, 1.0)
        path = np.array([q - n * 0.0004 + (d * a + n * 0.12 * np.sin(np.pi * a)) * ln for a in np.linspace(0, 1, 4)])
        cc, tt = geom.strand(path, 0.00038, 0.00005, n)
        solid.add(cc, tt, kit.hair * rng.uniform(0.6, 1.1))
    if style == "handlebar":
        for sx in (1, -1):
            mc = lm.mouth
            pts = []
            for a in np.linspace(0, 1, 14):
                ang = a * 1.5 * np.pi
                pts.append((sx * (0.021 + 0.013 * a + 0.004 * np.sin(ang)), mc[1] + 0.005 + 0.009 * (1 - np.cos(ang * 0.6)) * a, mc[2] - 0.003 - 0.011 * a))
            pts = np.array(pts)
            cc, tt = geom.tube(pts, np.linspace(0.0021, 0.0005, len(pts)), 8)
            solid.add(cc, tt, kit.hair * 0.9)
    return solid, clear


_grids: dict[int, geom.ShellGrid] = {}


def kit_grid(kit: FaceKit) -> geom.ShellGrid:
    """The face's fine grid for beards: round the jaw from ear to ear, brow to throat."""
    key = id(kit)
    if key not in _grids:
        lm = kit.lm
        axis_z = (lm.ear_lobe["l"][2] + lm.ear_lobe["r"][2]) / 2 + 0.005
        y0 = lm.chin[1] - 0.05
        y1 = lm.nose_tip[1] + 0.012
        def aim(y: float, th: float) -> np.ndarray:
            # Lower rows look up under the jaw.
            return np.array([0.0, y + 0.06 * geom.smoothstep(lm.chin[1] + 0.01, lm.chin[1] - 0.04, y), axis_z])
        g = geom.ShellGrid(kit.surf, axis_z, (-1.75, 1.75), (y0, y1), step=0.0014, aim=aim)
        geom.smooth_grid_normals(g, kit.normals, kit.coords, kit.tris)
        _grids[key] = g
    return _grids[key]


def lens_outline(style: str, w: float, h: float) -> np.ndarray:
    """A lens's outline (x, y), the eye's middle at the origin, x towards the temple."""
    a = np.linspace(0, 2 * np.pi, 48, endpoint=False)
    if style in ("round", "oversized"):
        r = w * (0.5 if style == "round" else 0.62)
        return np.c_[r * np.cos(a), r * np.sin(a) * (1.0 if style == "round" else 0.92)]
    if style == "aviators":
        x = np.cos(a) * w * 0.6
        y = np.sin(a) * h * 0.62
        y = np.where(y < 0, y * (1.25 - 0.45 * (x / (w * 0.6) + 1) / 2), y * 0.85)
        x = x + np.where(y < 0, -0.12 * w * (y / (h * 0.62)), 0)
        return np.c_[x, y]
    if style == "cateye":
        p = 5.0
        x = np.sign(np.cos(a)) * np.abs(np.cos(a)) ** (2 / p) * w * 0.56
        y = np.sign(np.sin(a)) * np.abs(np.sin(a)) ** (2 / p) * h * 0.45
        y = y + np.clip(x / (w * 0.56), 0, 1) ** 2 * h * 0.35 * (y > 0)
        return np.c_[x, y]
    if style == "sport":
        x = np.cos(a) * w * 0.66
        y = np.sin(a) * h * 0.5
        return np.c_[x, y]
    if style == "hexagon":
        k = np.linspace(0, 2 * np.pi, 7)[:-1]
        corners = np.c_[np.cos(k) * w * 0.55, np.sin(k) * h * 0.55]
        t = np.linspace(0, 6, 48, endpoint=False)
        i = t.astype(int)
        f = (t - i)[:, None]
        return corners[i] * (1 - f) + corners[(i + 1) % 6] * f
    if style == "wayfarer":
        p = 4.0
        x = np.sign(np.cos(a)) * np.abs(np.cos(a)) ** (2 / p) * w * 0.58
        y = np.sign(np.sin(a)) * np.abs(np.sin(a)) ** (2 / p) * h * 0.5
        # Wider at the top, the top outer corner lifted.
        x = x * (1 + 0.12 * (y / (h * 0.5)))
        y = y + np.clip(x / (w * 0.58), 0, 1) * h * 0.08 * (y > 0)
        return np.c_[x, y]
    if style == "halfmoon":
        x = np.cos(a) * w * 0.52
        y = np.sin(a) * h * 0.42
        y = np.where(y > 0, y * 0.12, y)
        return np.c_[x, y - h * 0.08]
    if style == "shield":
        x = np.cos(a) * w * 0.64
        y = np.sin(a) * h * 0.55
        y = np.where(y < 0, y * (1 - 0.3 * np.clip(x / (w * 0.64), 0, 1)), y)
        return np.c_[x, y]
    # square / sunglasses / browline / rectangle: rounded rectangles (superellipses)
    p = {"square": 6.0, "sunglasses": 4.0, "browline": 5.0, "rectangle": 7.0}[style]
    hh = {"square": 0.5, "sunglasses": 0.58, "browline": 0.46, "rectangle": 0.36}[style]
    ww = {"square": 0.54, "sunglasses": 0.6, "browline": 0.55, "rectangle": 0.58}[style]
    x = np.sign(np.cos(a)) * np.abs(np.cos(a)) ** (2 / p) * w * ww
    y = np.sign(np.sin(a)) * np.abs(np.sin(a)) ** (2 / p) * h * hh
    return np.c_[x, y]


GLASSES = {
    # frame material, rim radius, flat, lens
    "round": ("gold", 0.0009, 1.0, LENS_CLEAR),
    "square": ("black", 0.0022, 0.55, LENS_CLEAR),
    "sunglasses": ("black", 0.0024, 0.6, LENS_DARK),
    "aviators": ("gold", 0.0008, 1.0, LENS_TINT),
    "cateye": ("tortoise", 0.0024, 0.55, LENS_CLEAR),
    "browline": ("black", 0.0011, 1.0, LENS_CLEAR),
    "rectangle": ("gunmetal", 0.0010, 1.0, LENS_CLEAR),
    "oversized": ("tortoise", 0.0026, 0.55, LENS_CLEAR),
    "sport": ("black", 0.0018, 0.6, LENS_DARK),
    "hexagon": ("gold", 0.0009, 1.0, LENS_CLEAR),
    "wayfarer": ("black", 0.0026, 0.55, LENS_DARK),
    "halfmoon": ("silver", 0.0008, 1.0, LENS_CLEAR),
    "shield": ("silver", 0.0012, 1.0, LENS_TINT),
}


def glasses(kit: FaceKit, style: str) -> list[tuple[glb.Material, geom.Mesh]]:
    lm = kit.lm
    frame_key, rim, flat, lens_mat = GLASSES[style]
    frame = FRAMES[frame_key]
    r = lm.eye_r
    eye_front = max(lm.eye["l"][2], lm.eye["r"][2]) + r
    bridge = on_skin(kit, 0.0, lm.eye["l"][1] + 0.002)
    z_plane = max(eye_front + 0.011, (bridge[0][2] if bridge else eye_front) + 0.006)
    w = r * 2.35
    h = r * 1.9
    frame_m = geom.Mesh()
    lens_m = geom.Mesh()
    tort = np.array([0.32, 0.14, 0.05])
    ends = {}
    rng = np.random.default_rng(4)

    def place(sx: float, pts2: np.ndarray, cx: float, cy: float) -> np.ndarray:
        x = cx + sx * pts2[:, 0]
        y = cy + pts2[:, 1]
        z = z_plane - 0.06 * (x ** 2) - 0.004 * np.clip(np.abs(x) - abs(cx), 0, None) / (w * 0.5)
        return np.c_[x, y, z]

    def frame_colour(n: int) -> np.ndarray:
        if frame_key == "tortoise":
            spots = rng.random(n)
            return tort[None, :] * (0.45 + 0.9 * spots[:, None]) + np.array([0.12, 0.06, 0.0]) * (spots[:, None] > 0.7)
        return np.ones((n, 3))

    if style == "sport":
        # One wrap-round visor over both eyes.
        a = np.linspace(-1, 1, 40)
        cy = lm.eye["l"][1] + 0.002
        span = abs(lm.eye["l"][0]) + w * 0.62
        top = cy + h * 0.5 - 0.004 * a ** 2
        bot = cy - h * 0.45 + 0.006 * np.abs(a) - 0.004 * (1 - np.abs(a))
        xs = a * span
        zs = z_plane - 0.25 * xs ** 2
        rows = 6
        pts = np.array([(xs[k], bot[k] + (top[k] - bot[k]) * j / (rows - 1), zs[k]) for j in range(rows) for k in range(len(a))])
        lens_m.add(pts, geom.grid_tris(rows, len(a)), np.ones(3))
        topline = np.c_[xs, top + 0.001, zs + 0.0005]
        cc, tt = geom.tube(topline, rim * 1.3, 8, flat=0.6, up_hint=np.array([0, 0, 1.0]))
        frame_m.add(cc, tt, frame_colour(len(cc)))
        ends = {1: topline[-1], -1: topline[0]}
    else:
        for sx in (1.0, -1.0):
            s = "l" if sx > 0 else "r"
            cx = lm.eye[s][0] + sx * 0.0015
            cy = lm.eye[s][1] + 0.001
            out2 = lens_outline(style, w, h)
            ring = place(sx, out2, cx, cy)
            # Lens: a fan from the middle.
            centre = place(sx, np.array([[0.0, 0.0]]), cx, cy)
            lens = np.vstack([centre, ring - np.array([0, 0, 0.0004])])
            k = len(ring)
            lens_m.add(lens, np.array([(0, 1 + i, 1 + (i + 1) % k) for i in range(k)]), np.ones(3))
            loop = np.vstack([ring, ring[:1]])
            if style == "browline":
                topi = out2[:, 1] > -h * 0.05
                thick = np.where(topi, rim * 2.4, rim * 0.6)
                thick = np.r_[thick, thick[:1]]
                cc, tt = geom.tube(loop, thick, 8, caps=False, flat=0.6, up_hint=np.array([0, 0, 1.0]))
                cols = np.ones((len(cc), 3))
                cols[:] = 1
                frame_m.add(cc, tt, cols)
            else:
                cc, tt = geom.tube(loop, rim, 8, caps=False, flat=flat, up_hint=np.array([0, 0, 1.0]))
                frame_m.add(cc, tt, frame_colour(len(cc)))
            # The hinge end: the outline's point furthest out, a little above the middle.
            ends[sx] = ring[np.argmax(sx * ring[:, 0] + 0.3 * ring[:, 1])]
            if style == "aviators":
                # A double bridge bar.
                pass
        # The bridge over the nose.
        li = place(1.0, lens_outline(style, w, h), lm.eye["l"][0] + 0.0015, lm.eye["l"][1] + 0.001)
        ri = place(-1.0, lens_outline(style, w, h), lm.eye["r"][0] - 0.0015, lm.eye["r"][1] + 0.001)
        a_in = li[np.argmin(li[:, 0] - 0.4 * li[:, 1])]
        b_in = ri[np.argmax(ri[:, 0] + 0.4 * ri[:, 1])]
        mid = (a_in + b_in) / 2 + np.array([0, 0.003, 0.002])
        path = np.array([b_in, (b_in + mid) / 2 + np.array([0, 0.0015, 0]), mid, (a_in + mid) / 2 + np.array([0, 0.0015, 0]), a_in])
        cc, tt = geom.tube(path, rim * (0.9 if flat == 1 else 1.1), 8, flat=1.0 if flat == 1 else 0.7, up_hint=np.array([0, 0, 1.0]))
        frame_m.add(cc, tt, frame_colour(len(cc)))
        if style == "aviators":
            path2 = path + np.array([0, 0.006, -0.0005])
            cc, tt = geom.tube(path2 * np.array([0.9, 1, 1]) + np.array([0, 0, 0]), rim * 0.8, 6)
            frame_m.add(cc, tt, frame_colour(len(cc)))
        # Nose pads for metal frames.
        if frame_key in ("gold", "silver", "gunmetal"):
            for sx in (1, -1):
                hit = on_skin(kit, sx * 0.008, lm.eye["l"][1] - 0.008, 0.0012)
                if hit:
                    cc, tt = geom.sphere(hit[0], 0.0022, 6, 10, scale=(0.5, 1.0, 0.35))
                    lens_m.add(cc, tt, np.ones(3))
    # Temples: back along the head to the ears, then down behind them.
    for sx in (1.0, -1.0):
        s = "l" if sx > 0 else "r"
        start = ends[sx]
        ear = lm.ear_top[s]
        # Over the root of the ear, which is about level with the eyes.
        ear_y = min(ear[1] - 0.006, lm.eye[s][1] + 0.006)
        over = np.array([ear[0], ear_y, ear[2] + 0.004])
        side = kit.surf.nearest(over)
        if side is not None:
            nn = side[1] if np.dot(side[1], [sx, 0, 0]) > 0 else -side[1]
            over = side[0] + nn * 0.003
        mid = start + (over - start) * 0.5
        head_side = kit.surf.nearest(mid)
        if head_side is not None:
            mid = head_side[0] + head_side[1] * 0.004
        behind = over + np.array([sx * -0.003, -0.022, -0.012])
        path = np.array([start + np.array([sx * 0.003, 0, -0.003]), mid, over, behind])
        # Smooth the path.
        t = np.linspace(0, 1, 16)
        from numpy.polynomial import polynomial as P  # noqa: F401
        k = np.linspace(0, 1, len(path))
        smooth = np.c_[[np.interp(t, k, path[:, i]) for i in range(3)]].T
        for _ in range(3):
            smooth[1:-1] = (smooth[:-2] + smooth[1:-1] * 2 + smooth[2:]) / 4
        r_t = rim * (0.9 if flat == 1 else 1.0)
        cc, tt = geom.tube(smooth, np.linspace(r_t * 1.1, r_t * 0.8, len(smooth)), 6, flat=1.0 if flat == 1 else 0.55, up_hint=np.array([sx, 0, 0]))
        frame_m.add(cc, tt, frame_colour(len(cc)))
        # A hinge block.
        cc, tt = geom.box(start + np.array([sx * 0.002, 0, -0.002]), (0.004, max(rim * 3, 0.0035), 0.004))
        frame_m.add(cc, tt, frame_colour(len(cc)))
    return [(frame, frame_m), (lens_mat, lens_m)]


def details(kit: FaceKit, style: str, seed: int) -> list[tuple[glb.Material, geom.Mesh]]:
    rng = np.random.default_rng(seed)
    lm = kit.lm
    out: list[tuple[glb.Material, geom.Mesh]] = []
    skin_mean = kit.colours[np.unique(kit.tris)].mean(axis=0)
    if style == "freckles":
        m = geom.Mesh()
        for _ in range(170):
            # Over the nose and cheeks, thickest across the nose's bridge.
            x = rng.normal(0, 0.026)
            y = lm.nose_tip[1] + 0.012 + rng.normal(0, 0.009) - 0.002 * abs(x) / 0.02
            if abs(x) < 0.006 and y > lm.eye["l"][1] - 0.006:
                continue
            hit = on_skin(kit, x, y, 0.00025)
            if hit is None:
                continue
            p, n = hit
            cc, tt = geom.disc(p, n, rng.uniform(0.0006, 0.0013), 7)
            m.add(cc, tt, skin_mean * rng.uniform(0.5, 0.7) * np.array([1.0, 0.85, 0.75]))
        out.append((FRECKLE, m))
    elif style == "beautyspot":
        hit = on_skin(kit, 0.024, lm.mouth[1] + 0.014, 0.0003)
        if hit:
            cc, tt = geom.disc(hit[0], hit[1], 0.0014, 10)
            out.append((MOLE, geom.Mesh().add(cc, tt, skin_mean * 0.32)))
    elif style in ("blush", "laughlines"):
        # A see-through layer over the skin, its own colour fading to the skin's at its edge.
        c, t, nrm = kit.coords, kit.tris, kit.normals
        if style == "blush":
            want = np.zeros(len(c))
            for sx in (1, -1):
                ctr = np.array([sx * 0.04, lm.nose_tip[1] + 0.006])
                d = np.hypot(c[:, 0] - ctr[0], (c[:, 1] - ctr[1]) * 1.3)
                want = np.maximum(want, 1 - geom.smoothstep(0.004, 0.02, d))
            tint = np.array([1.25, 0.72, 0.72])
            lift = 0.0003
        else:
            want = np.zeros(len(c))
            for sx in (1, -1):
                a = np.array([sx * 0.017, lm.nose_tip[1] - 0.004])
                b = np.array([sx * 0.03, lm.mouth[1] - 0.012])
                ab = b - a
                rel = np.c_[c[:, 0] - a[0], c[:, 1] - a[1]]
                tt_ = np.clip(rel @ ab / (ab @ ab), 0, 1)
                d = np.linalg.norm(rel - tt_[:, None] * ab, axis=1)
                want = np.maximum(want, (1 - geom.smoothstep(0.0005, 0.0035, d)) * np.sin(np.pi * tt_))
            tint = np.array([0.72, 0.62, 0.6])
            lift = 0.00025
        want *= (c[:, 2] > lm.mouth[2] - 0.04)
        sel = t[(want[t] > 0.02).any(axis=1)]
        if len(sel):
            used = np.unique(sel)
            remap = -np.ones(len(c), dtype=np.int64)
            remap[used] = np.arange(len(used))
            col = kit.colours[used] * (1 + (tint - 1) * want[used, None])
            m = geom.Mesh().add(c[used] + nrm[used] * lift, remap[sel], col)
            out.append((BLUSH, m))
    elif style == "eyeliner":
        m = geom.Mesh()
        for s, sx in (("l", 1), ("r", -1)):
            upper = kit.margins.get(s, (np.zeros((0, 3)), None))[0]
            if len(upper) < 3:
                continue
            pts = upper.copy()
            # Out past the outer corner in a little flick.
            outer = pts[0] if sx * pts[0][0] > sx * pts[-1][0] else pts[-1]
            if sx * pts[0][0] > sx * pts[-1][0]:
                pts = pts[::-1]
            flick = outer + np.array([sx * 0.0045, 0.0022, -0.002])
            pts = np.vstack([pts, flick])
            pts = pts + np.array([0, 0.0004, 0.0004])
            n_hint = np.array([0, 0.3, 1.0])
            cc, tt = geom.strand(pts, 0.0012, 0.0005, n_hint)
            m.add(cc, tt, np.ones(3))
        out.append((LINER, m))
    elif style == "scar":
        pts = []
        for a in np.linspace(0, 1, 14):
            x = 0.046 - 0.012 * a
            y = lm.eye["l"][1] + 0.022 - 0.04 * a
            hit = on_skin(kit, x, y, 0.0003)
            if hit:
                pts.append(hit[0])
        if len(pts) > 3:
            cc, tt = geom.tube(np.array(pts), 0.0009, 6, flat=0.35, up_hint=np.array([0, 0, 1.0]))
            out.append((SCAR, geom.Mesh().add(cc, tt, skin_mean * np.array([1.15, 0.92, 0.9]))))
    return out


EARRINGS = ("studs", "hoops", "pearls", "huggies", "dangles", "drops", "chandelier", "climbers", "tassels")


def earrings(kit: FaceKit, style: str) -> list[tuple[glb.Material, geom.Mesh]]:
    metal = METALS["gold"] if style in ("hoops", "huggies", "chandelier", "tassels") else METALS["silver"]
    m_metal = geom.Mesh()
    m_gem = geom.Mesh()
    gem_mat = METALS["pearl"] if style == "pearls" else METALS["silk"] if style == "tassels" else METALS["stone"]
    for s, sx in (("l", 1.0), ("r", -1.0)):
        lobe = kit.lm.ear_lobe[s]
        near = kit.surf.nearest(lobe + np.array([0, 0.004, 0.0]))
        p = near[0] if near else lobe
        n = near[1] if near else np.array([sx, 0, 0])
        if np.dot(n, [sx, 0, 0]) < 0:
            n = -n
        hole = p + np.array([0, 0.0005, 0])
        if style == "studs":
            cc, tt = geom.sphere(hole + n * 0.0012, 0.0019, 8, 12)
            m_gem.add(cc, tt, np.ones(3))
            cc, tt = geom.torus(hole + n * 0.0006, n, 0.0019, 0.00045, 16, 6)
            m_metal.add(cc, tt, np.ones(3))
        elif style == "hoops":
            cc, tt = geom.torus(hole + np.array([0, -0.0095, 0.001]), np.array([1.0, 0, 0]), 0.0105, 0.0009, 40, 8)
            m_metal.add(cc, tt, np.ones(3))
        elif style == "huggies":
            cc, tt = geom.torus(hole + np.array([0, -0.0022, 0.0004]), np.array([1.0, 0, 0]), 0.0042, 0.0013, 28, 8)
            m_metal.add(cc, tt, np.ones(3))
        elif style == "pearls":
            path = np.array([hole + n * 0.0008, hole + n * 0.0012 + np.array([0, -0.004, 0])])
            cc, tt = geom.tube(path, 0.00035, 5)
            m_metal.add(cc, tt, np.ones(3))
            cc, tt = geom.sphere(hole + n * 0.0012 + np.array([0, -0.0075, 0]), 0.0036, 10, 14)
            m_gem.add(cc, tt, np.ones(3))
        elif style == "drops":
            # A teardrop gem on a fine chain.
            top = hole + n * 0.001
            cc, tt = geom.tube(np.array([top, top + np.array([0, -0.006, 0])]), 0.0003, 5)
            m_metal.add(cc, tt, np.ones(3))
            cc, tt = geom.sphere(top + np.array([0, -0.0105, 0]), 0.0032, 12, 14, scale=(0.8, 1.35, 0.6))
            m_gem.add(cc, tt, np.ones(3))
            cc, tt = geom.torus(top + np.array([0, -0.0065, 0]), np.array([0, 1.0, 0]), 0.0014, 0.0004, 12, 5)
            m_metal.add(cc, tt, np.ones(3))
        elif style == "chandelier":
            top = hole + n * 0.001
            cc, tt = geom.sphere(top, 0.0016, 8, 10)
            m_gem.add(cc, tt, np.ones(3))
            for k, dx in enumerate((-0.005, -0.0025, 0.0, 0.0025, 0.005)):
                fan = np.array([top, top + np.array([0, -0.004, dx * 0.5]), top + np.array([0, -0.009 - 0.004 * (k % 2 == 0), dx])])
                cc, tt = geom.tube(fan, 0.00028, 5)
                m_metal.add(cc, tt, np.ones(3))
                cc, tt = geom.sphere(fan[-1] + np.array([0, -0.0012, 0]), 0.0013, 8, 10, scale=(1, 1.3, 1))
                m_gem.add(cc, tt, np.ones(3))
            cc, tt = geom.torus(top + np.array([0, -0.004, 0]), np.array([1.0, 0, 0]), 0.0035, 0.00035, 24, 5, arc=np.pi, start=np.array([0, 0, -1.0]))
            m_metal.add(cc, tt, np.ones(3))
        elif style == "climbers":
            # A line of small stones up the ear's edge.
            ear_t = kit.lm.ear_top[s]
            for k in range(6):
                q = lobe + (ear_t - lobe) * (k / 7) + np.array([0, 0.002, 0])
                hit = kit.surf.nearest(q)
                if hit is None:
                    continue
                nn = hit[1] if np.dot(hit[1], [sx, 0, 0]) > 0 else -hit[1]
                cc, tt = geom.sphere(hit[0] + nn * 0.0011, 0.0013 - 0.0001 * k, 8, 10)
                m_gem.add(cc, tt, np.ones(3))
                cc, tt = geom.torus(hit[0] + nn * 0.0005, nn, 0.0014, 0.0003, 12, 5)
                m_metal.add(cc, tt, np.ones(3))
        elif style == "tassels":
            top = hole + n * 0.001
            cc, tt = geom.sphere(top, 0.0018, 8, 10)
            m_metal.add(cc, tt, np.ones(3))
            cc, tt = geom.tube(np.array([top, top + np.array([0, -0.007, 0])]), 0.0012, 8, caps=True)
            m_metal.add(cc, tt, np.ones(3))
            for k in range(14):
                ang = k / 14 * 2 * np.pi
                off = np.array([np.cos(ang) * 0.0011, 0, np.sin(ang) * 0.0011])
                path = np.array([top + np.array([0, -0.007, 0]) + off, top + np.array([0, -0.022, 0]) + off * 1.8])
                cc, tt = geom.tube(path, 0.0003, 4)
                m_gem.add(cc, tt, np.ones(3))
        elif style == "dangles":
            top = hole + n * 0.001
            for k in range(5):
                cc, tt = geom.torus(top + np.array([0, -0.0016 * k - 0.0006, 0]), np.array([1.0, 0, 0]) if k % 2 else np.array([0, 0, 1.0]), 0.0008, 0.00025, 10, 5)
                m_metal.add(cc, tt, np.ones(3))
            cc, tt = geom.sphere(top + np.array([0, -0.0125, 0]), 0.0028, 10, 12, scale=(0.8, 1.5, 0.8))
            m_gem.add(cc, tt, np.ones(3))
    return [(metal, m_metal), (gem_mat, m_gem)]


def modelled_nodes(fig: body.FigureSpec, bd: body.Body, info: dict) -> list[glb.Node]:
    tris = info["tris"]
    c = bd.coords
    lm = landmarks(bd)
    kit = FaceKit(geom.Surface(c, tris), c, tris, info["normals"], info["colours"], lm,
                  skin.hex_linear(fig.hair_colour), eye_margins(c, tris, lm))
    origin = bd.joints["neck"]
    nodes = []

    def node(name: str, parts: list[tuple[glb.Material, geom.Mesh]]) -> None:
        prims = [p for p in (prim_from_mesh(mat, m, origin) for mat, m in parts) if p]
        nodes.append(glb.Node(name, tuple(origin), prims))

    for k, style in enumerate(BROWS):
        node(f"face-brows-{style}", [(HAIR, brow(kit, style, 100 + k))])
    for k, style in enumerate(BEARD_LEN):
        solid, clear = beard(kit, style, 200 + k)
        node(f"face-beard-{style}", [(HAIR, solid), (STUBBLE, clear)])
    for style in GLASSES:
        node(f"face-glasses-{style}", glasses(kit, style))
    for k, style in enumerate(("freckles", "blush", "beautyspot", "eyeliner", "scar", "laughlines")):
        node(f"face-details-{style}", details(kit, style, 300 + k))
    for style in EARRINGS:
        node(f"face-earrings-{style}", earrings(kit, style))
    return nodes
