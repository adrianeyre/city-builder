"""
The Figures' bodies: the base mesh shaped by MakeHuman's macros for each build (every Figure of
a build shares its body below the neck, so the build's clothes fit both), with each Figure's own
head and face blended in above the neck, posed into the game's rest pose (arms hanging a little
out from the sides, hands relaxed) and skinned to the game's fifteen joints.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from functools import lru_cache

import numpy as np

import mh

# The game's joints (`src/explore/scene/figure.ts`), parents first.
JOINTS = [
    "pelvis", "spine", "neck",
    "shoulder_l", "elbow_l", "wrist_l",
    "shoulder_r", "elbow_r", "wrist_r",
    "hip_l", "knee_l", "ankle_l",
    "hip_r", "knee_r", "ankle_r",
]
JOINT_INDEX = {j: i for i, j in enumerate(JOINTS)}
# Body segments and the joint each turns about.
SEGMENT_JOINT = {
    "pelvis": "pelvis", "torso": "spine", "head": "neck",
    "upperarm_l": "shoulder_l", "forearm_l": "elbow_l", "hand_l": "wrist_l",
    "upperarm_r": "shoulder_r", "forearm_r": "elbow_r", "hand_r": "wrist_r",
    "thigh_l": "hip_l", "shin_l": "knee_l", "foot_l": "ankle_l",
    "thigh_r": "hip_r", "shin_r": "knee_r", "foot_r": "ankle_r",
}
JOINT_SEGMENT = {j: s for s, j in SEGMENT_JOINT.items()}


def mh_to_game(bone: str) -> list[tuple[str, float]]:
    """Which game joints a MakeHuman bone's weight goes to (and how much of it)."""
    side = "_l" if bone.endswith(".L") else "_r" if bone.endswith(".R") else ""
    b = bone.split(".")[0]
    if b in ("root", "spine05") or b.startswith("pelvis"):
        return [("pelvis", 1)]
    if b in ("spine04",):
        return [("pelvis", 0.45), ("spine", 0.55)]
    if b in ("spine03", "spine02", "spine01", "breast", "clavicle"):
        return [("spine", 1)]
    if b == "shoulder01":
        return [("spine", 0.45), ("shoulder" + side, 0.55)]
    if b.startswith("neck"):
        return [("spine", 0.35), ("neck", 0.65)] if b == "neck01" else [("neck", 1)]
    if b.startswith("upperarm"):
        return [("shoulder" + side, 1)]
    if b.startswith("lowerarm"):
        return [("elbow" + side, 1)]
    if b in ("wrist",) or b.startswith("metacarpal") or b.startswith("finger"):
        return [("wrist" + side, 1)]
    if b.startswith("upperleg"):
        return [("hip" + side, 1)]
    if b.startswith("lowerleg"):
        return [("knee" + side, 1)]
    if b == "foot" or b.startswith("toe"):
        return [("ankle" + side, 1)]
    return [("neck", 1)]  # the head and every face bone


@dataclass
class BuildSpec:
    id: str
    name: str
    height: float
    macro: mh.Macro
    extra: list[tuple[str, float]] = field(default_factory=list)


BUILDS: dict[str, BuildSpec] = {
    "slim": BuildSpec("slim", "Slim", 1.69, mh.Macro(gender=0.12, muscle=0.45, weight=0.36, height=0.62, proportions=0.85, cup=0.5, firmness=0.6)),
    "average": BuildSpec("average", "Average", 1.76, mh.Macro(gender=0.55, muscle=0.52, weight=0.48, height=0.55, proportions=0.8, cup=0.3)),
    "sturdy": BuildSpec("sturdy", "Sturdy", 1.81, mh.Macro(gender=0.95, muscle=0.6, weight=0.66, height=0.58, proportions=0.7)),
    "petite": BuildSpec("petite", "Petite", 1.60, mh.Macro(gender=0.0, muscle=0.42, weight=0.48, height=0.3, proportions=0.8, cup=0.55, firmness=0.6)),
    "tall": BuildSpec("tall", "Tall", 1.90, mh.Macro(gender=0.5, muscle=0.62, weight=0.4, height=0.9, proportions=0.9, cup=0.3)),
    "broad": BuildSpec("broad", "Broad", 1.84, mh.Macro(gender=1.0, muscle=0.85, weight=0.68, height=0.65, proportions=0.7)),
}


@dataclass
class FigureSpec:
    id: str
    name: str
    build: str
    skin: str
    hair_style: str
    hair_colour: str
    eye_colour: str
    lips: str
    # The head's own macros (gender, age, ancestry) and shaping targets.
    gender: float
    age: float
    african: float
    asian: float
    caucasian: float
    head: list[tuple[str, float]] = field(default_factory=list)
    face: dict[str, str | None] = field(default_factory=dict)


def _face(**over: str | None) -> dict[str, str | None]:
    f: dict[str, str | None] = {
        "eyes": "round", "brows": "natural", "nose": "rounded", "mouth": "smile",
        "beard": None, "glasses": None, "details": None, "earrings": None,
    }
    f.update(over)
    return f


FIGURES: list[FigureSpec] = [
    FigureSpec("ana", "Ana", "slim", "#d6a27c", "long", "#3b2619", "#5a3622", "#b06a5c", 0.0, 0.5, 0.1, 0.05, 0.85,
               [("head/head-oval", 0.6), ("cheek/l-cheek-bones-incr", 0.3), ("cheek/r-cheek-bones-incr", 0.3)], _face()),
    FigureSpec("mei", "Mei", "slim", "#f3d6c2", "bun", "#1d1716", "#2b1a12", "#c97f78", 0.0, 0.48, 0.0, 0.95, 0.05,
               [("head/head-round", 0.4), ("chin/chin-prominent-decr", 0.3)], _face()),
    FigureSpec("sam", "Adrian", "average", "#b98159", "crop", "#6a3f24", "#5a3622", "#9c5a4c", 0.85, 0.52, 0.15, 0.1, 0.75,
               [("head/head-rectangular", 0.5), ("chin/chin-width-incr", 0.3)], _face()),
    FigureSpec("priya", "Priya", "average", "#8a5a3c", "ponytail", "#22160f", "#2b1a12", "#7a4038", 0.05, 0.5, 0.3, 0.25, 0.45,
               [("head/head-oval", 0.7), ("nose/nose-width1-decr", 0.2)], _face()),
    FigureSpec("kofi", "Kofi", "sturdy", "#5b3a27", "shaved", "#17110e", "#2b1a12", "#5e3328", 1.0, 0.55, 1.0, 0.0, 0.0,
               [("head/head-square", 0.5)], _face()),
    FigureSpec("jonah", "Jonah", "sturdy", "#ecc2a2", "curly", "#9a4a26", "#466b34", "#c07a6c", 1.0, 0.5, 0.0, 0.0, 1.0,
               [("head/head-round", 0.4), ("head/head-fat-incr", 0.3)], _face()),
    FigureSpec("yuki", "Yuki", "petite", "#f6dcc8", "bob", "#17110e", "#2b1a12", "#d08a84", 0.0, 0.45, 0.0, 1.0, 0.0,
               [("head/head-round", 0.6)], _face()),
    FigureSpec("rosa", "Rosa", "petite", "#c68e66", "pixie", "#b8b4ae", "#5a3622", "#a86858", 0.05, 0.92, 0.1, 0.0, 0.9,
               [("head/head-oval", 0.4)], _face(glasses="round")),
    FigureSpec("amara", "Amara", "tall", "#43291c", "braids", "#17110e", "#2b1a12", "#4a2a22", 0.0, 0.5, 1.0, 0.0, 0.0,
               [("head/head-oval", 0.6), ("cheek/l-cheek-bones-incr", 0.4), ("cheek/r-cheek-bones-incr", 0.4)], _face()),
    FigureSpec("tomas", "Tomás", "tall", "#e0b18c", "quiff", "#3b2619", "#7a5a2c", "#b0705f", 1.0, 0.5, 0.05, 0.0, 0.95,
               [("head/head-rectangular", 0.4), ("chin/chin-prominent-incr", 0.3)], _face()),
    FigureSpec("malik", "Malik", "broad", "#734a30", "buzz", "#17110e", "#2b1a12", "#6a3a2e", 1.0, 0.55, 0.85, 0.0, 0.15,
               [("head/head-square", 0.5), ("neck/neck-scale-horiz-incr", 0.4)], _face(beard="short")),
    FigureSpec("arthur", "Arthur", "broad", "#f3d6c2", "sidepart", "#d9d6d0", "#355f94", "#c07c72", 1.0, 0.9, 0.0, 0.0, 1.0,
               [("head/head-rectangular", 0.4)], _face(beard="moustache")),
]
FIGURE = {f.id: f for f in FIGURES}


def body_polys() -> list[int]:
    """Indices of the base mesh's body polygons (no helpers or joint markers)."""
    b = mh.base()
    return b.groups["body"]


@lru_cache(maxsize=1)
def neck_mask() -> np.ndarray:
    """1 on the head, 0 on the body, blending smoothly up the neck (base mesh)."""
    b = mh.base()
    bones = mh.bones_for(b.coords)
    y0 = bones["neck01"].head[1] + 0.01
    y1 = bones["neck02"].tail[1] + 0.005
    y = b.coords[:, 1]
    t = np.clip((y - y0) / (y1 - y0), 0, 1)
    return t * t * (3 - 2 * t)


def _region_from_targets(names: list[str]) -> np.ndarray:
    b = mh.base()
    m = np.zeros(len(b.coords))
    for n in names:
        idx, d = mh.target(n)
        m[idx] = np.maximum(m[idx], np.linalg.norm(d, axis=1))
    return m / (m.max() or 1)


@dataclass
class Body:
    """A posed, skinned figure on the base mesh's topology (all vertices, helpers too)."""

    coords: np.ndarray
    rest: np.ndarray  # the same, before posing (MakeHuman's A pose), for fitting
    weights: np.ndarray  # vertices x JOINTS
    joints: dict[str, np.ndarray]
    bones: dict[str, mh.Bone]  # MakeHuman's bones, posed
    transforms: dict[str, np.ndarray]  # MakeHuman bone transforms from the A pose to the rest pose
    scale: float
    height: float


def game_weights(n: int) -> np.ndarray:
    names = list(mh.skin_weights().keys())
    Wm = mh.weight_matrix(names, n)
    M = np.zeros((len(names), len(JOINTS)))
    for i, name in enumerate(names):
        for j, w in mh_to_game(name):
            M[i, JOINT_INDEX[j]] += w
    W = Wm @ M
    return W / np.maximum(W.sum(axis=1, keepdims=True), 1e-9)


def rest_rotations(bones: dict[str, mh.Bone], fingers: str = "relaxed") -> dict[str, np.ndarray]:
    """
    Turns from MakeHuman's A pose to the game's rest pose: legs straight down, upper arms 11°
    out from the sides, forearms 13° out and a little forward, palms to the thighs, fingers
    relaxed (or closed round a handle, `grip`, or round something wider, `hold`).
    """
    R: dict[str, np.ndarray] = {}
    down = np.array([0.0, -1.0, 0.0])
    for s, sx in (("L", 1.0), ("R", -1.0)):
        # Legs: the thigh and shin straight down (feet a hand apart), feet forward.
        hip = bones[f"upperleg01.{s}"]
        ankle = bones[f"foot.{s}"].head
        want = np.array([sx * 0.012, -1.0, 0.004])
        R[f"upperleg01.{s}"] = mh.rotation_between(ankle - hip.head, want)
        # Arms: upper arm 11° out, forearm 13° out and 9° forward (a relaxed elbow).
        sh = bones[f"upperarm01.{s}"]
        el = bones[f"lowerarm01.{s}"]
        wr = bones[f"wrist.{s}"]
        a = np.radians(11)
        up_dir = np.array([sx * np.sin(a), -np.cos(a), -0.02])
        R_up = mh.rotation_between(el.head - sh.head, up_dir)
        # Twist the arm so the inside of the elbow faces forwards (palms then face the body).
        R[f"upperarm01.{s}"] = R_up
        f = np.radians(13)
        fo = np.radians(9)
        fore_dir = np.array([sx * np.sin(f), -np.cos(f) * np.cos(fo), np.sin(fo)])
        fore_now = R_up @ (wr.head - el.head)
        R_fore = mh.rotation_between(fore_now, fore_dir)
        # Turn the forearm about its own axis so the palm faces in (thumb forward).
        R[f"lowerarm01.{s}"] = R_fore
        # A little shoulder drop: the clavicles relax.
        R[f"clavicle.{s}"] = mh.rotation(np.array([0, 0, 1.0]), -sx * np.radians(6))
    return R


def pronate(bones: dict[str, mh.Bone], T: dict[str, np.ndarray], R: dict[str, np.ndarray]) -> None:
    """Turns each hand about its forearm so the palm faces the thigh, thumb forward."""
    for s, sx in (("L", 1.0), ("R", -1.0)):
        wr = bones[f"wrist.{s}"]
        M = T[f"wrist.{s}"][:3, :3]
        el = bones[f"lowerarm01.{s}"]
        axis = M @ (wr.head - el.head)
        axis /= np.linalg.norm(axis)
        # The palm's normal: from the middle knuckle row, the back of the hand is "up" in the A pose.
        m2 = bones[f"metacarpal2.{s}"]
        f1 = bones[f"finger1-1.{s}"]  # the thumb
        thumb = M @ (f1.tail - m2.head)
        thumb -= axis * np.dot(thumb, axis)
        thumb /= np.linalg.norm(thumb) or 1
        want = np.array([0.0, 0.0, 1.0])
        want -= axis * np.dot(want, axis)
        want /= np.linalg.norm(want)
        ang = np.arctan2(np.dot(np.cross(thumb, want), axis), np.dot(thumb, want))
        R[f"lowerarm02.{s}"] = mh.rotation(axis, ang * 0.85) @ R.get(f"lowerarm02.{s}", np.eye(3))


FINGERS = ["finger2", "finger3", "finger4", "finger5"]


def finger_curl(bones: dict[str, mh.Bone], R: dict[str, np.ndarray], side: str, curls: list[float], thumb: tuple[float, float, float]) -> None:
    """Curls the fingers (radians per joint, base to tip) about each knuckle's own axis."""
    sx = 1.0 if side == "L" else -1.0
    for fi, f in enumerate(FINGERS):
        for k in (1, 2, 3):
            b = bones[f"{f}-{k}.{side}"]
            d = b.tail - b.head
            d /= np.linalg.norm(d)
            # The knuckle axis: across the hand (towards the thumb side), perpendicular to the finger.
            across = bones[f"finger2-1.{side}"].head - bones[f"finger5-1.{side}"].head
            axis = np.cross(d, across)
            axis = np.cross(axis, d)
            axis /= np.linalg.norm(axis) or 1
            R[f"{f}-{k}.{side}"] = mh.rotation(axis, -sx * curls[k - 1] * (1 + 0.06 * fi) * (1 if side == "L" else -1))
    t = bones[f"finger1-1.{side}"]
    across = bones[f"finger2-1.{side}"].head - bones[f"finger5-1.{side}"].head
    for k, a in zip((1, 2, 3), thumb):
        b = bones[f"finger1-{k}.{side}"]
        d = b.tail - b.head
        d /= np.linalg.norm(d)
        axis = np.cross(d, across)
        axis /= np.linalg.norm(axis) or 1
        R[f"finger1-{k}.{side}"] = mh.rotation(axis, a * (1 if side == "L" else -1))


def head_targets(f: FigureSpec, build: BuildSpec) -> list[tuple[str, float]]:
    m = mh.Macro(**{**build.macro.__dict__})
    m.gender = f.gender
    m.age = f.age
    m.african, m.asian, m.caucasian = f.african, f.asian, f.caucasian
    return mh.macro_targets(m) + f.head


def build_coords(build: BuildSpec, figure: FigureSpec | None) -> np.ndarray:
    """The base mesh shaped as the build, with the Figure's head above the neck."""
    b = mh.base()
    body = mh.apply_targets(b.coords, mh.macro_targets(build.macro) + build.extra)
    if figure is None:
        return body
    head = mh.apply_targets(b.coords, head_targets(figure, build))
    # Line the heads up at the base of the neck before blending.
    neck = mh.skeleton_def()["joints"]["neck01____head"]
    head += body[neck].mean(axis=0) - head[neck].mean(axis=0)
    m = neck_mask()[:, None]
    return body * (1 - m) + head * m


def make_body(build_id: str, figure_id: str | None = None, hand: str = "relaxed") -> Body:
    build = BUILDS[build_id]
    figure = FIGURE[figure_id] if figure_id else None
    a_pose = build_coords(build, figure)
    ref = build_coords(build, None)
    bones = mh.bones_for(a_pose)
    # Scale and stand: the build's own body (without a Figure's head) sets the height.
    body_idx = mh.base().group_verts("body")
    top = ref[body_idx, 1].max()
    bottom = ref[body_idx, 1].min()
    scale = build.height / (top - bottom)
    R = rest_rotations(bones)
    # First pass to know the wrists' frames, then turn the palms in.
    _, T, _ = mh.pose(a_pose, bones, R)
    pronate(bones, T, R)
    if hand == "relaxed":
        for s in ("L", "R"):
            finger_curl(bones, R, s, [0.22, 0.3, 0.2], (0.1, 0.12, 0.1))
    else:
        finger_curl(bones, R, "L", [0.22, 0.3, 0.2], (0.1, 0.12, 0.1))
        if hand == "grip":
            finger_curl(bones, R, "R", [1.35, 1.45, 0.9], (0.5, 0.6, 0.5))
        else:  # hold: cupped round something wider
            finger_curl(bones, R, "R", [0.75, 0.75, 0.45], (0.35, 0.3, 0.25))
    posed, T, pb = mh.pose(a_pose, bones, R)
    # Feet on the ground at y = 0, centred on x and z at the hips.
    floor = posed[body_idx, 1].min()
    hips = (pb["upperleg01.L"].head + pb["upperleg01.R"].head) / 2
    offset = np.array([-hips[0], -floor, -hips[2]])
    posed = (posed + offset) * scale
    rest = (a_pose + offset) * scale
    for k, bn in pb.items():
        pb[k] = mh.Bone(bn.name, bn.parent, (bn.head + offset) * scale, (bn.tail + offset) * scale)
    S = np.diag([scale, scale, scale, 1.0])
    Tr = np.eye(4)
    Tr[:3, 3] = offset
    for k in T:
        T[k] = S @ Tr @ T[k] @ np.linalg.inv(Tr) @ np.linalg.inv(S)
    joints = game_joints(pb)
    W = game_weights(len(posed))
    posed = soften(posed, joints)
    return Body(posed, rest, W, joints, pb, T, scale, build.height)


_EDGES = None


def _edges() -> tuple[np.ndarray, np.ndarray]:
    global _EDGES
    if _EDGES is None:
        b = mh.base()
        e = []
        for i in b.groups["body"]:
            p = b.polys[i]
            for k in range(len(p)):
                e.append((p[k], p[(k + 1) % len(p)]))
        e = np.array(e)
        e = np.unique(np.r_[e, e[:, ::-1]], axis=0)
        _EDGES = (e[:, 0], e[:, 1])
    return _EDGES


def soften(c: np.ndarray, joints: dict[str, np.ndarray]) -> np.ndarray:
    """
    Softens the nipples and the crotch so clothes lie smoothly over them (and the bare body reads
    as a game character's): a local smoothing round each.
    """
    a, b = _edges()
    sy = joints["shoulder_l"][1]
    py = joints["pelvis"][1]
    z0 = joints["spine"][2]
    w = np.zeros(len(c))
    for sx in (1, -1):
        sel = (c[:, 0] * sx > 0.04) & (c[:, 0] * sx < 0.16) & (c[:, 1] > sy - 0.25) & (c[:, 1] < sy - 0.05) & (c[:, 2] > z0)
        if sel.any():
            i = np.where(sel)[0][np.argmax(c[sel, 2])]
            d = np.linalg.norm(c - c[i], axis=1)
            w = np.maximum(w, np.exp(-(d / 0.03) ** 2))
    cr = (np.abs(c[:, 0]) < 0.07) & (c[:, 1] > py - 0.17) & (c[:, 1] < py - 0.02) & (c[:, 2] > z0)
    if cr.any():
        i = np.where(cr)[0][np.argmax(c[cr, 2])]
        d = np.linalg.norm((c - c[i]) * np.array([1.0, 0.8, 1.0]), axis=1)
        w = np.maximum(w, np.exp(-(d / 0.065) ** 2))
    n = len(c)
    cnt = np.bincount(a, minlength=n).astype(float)
    cnt[cnt == 0] = 1
    for _ in range(80):
        acc = np.zeros_like(c)
        np.add.at(acc, a, c[b])
        c = c + 0.5 * w[:, None] * (acc / cnt[:, None] - c)
    return c


def game_joints(pb: dict[str, mh.Bone]) -> dict[str, np.ndarray]:
    hip_l = pb["upperleg01.L"].head
    hip_r = pb["upperleg01.R"].head
    mid = (hip_l + hip_r) / 2
    height = pb["head"].tail[1]
    j = {
        "pelvis": np.array([0.0, mid[1] + 0.034 * height, mid[2]]),
        "spine": np.array([0.0, pb["spine03"].head[1], pb["spine03"].head[2] * 0.3]),
        "neck": np.array([0.0, pb["neck01"].head[1] + 0.01, pb["neck01"].head[2]]),
    }
    for s, g in (("L", "_l"), ("R", "_r")):
        j["shoulder" + g] = pb[f"upperarm01.{s}"].head.copy()
        j["elbow" + g] = pb[f"lowerarm01.{s}"].head.copy()
        j["wrist" + g] = pb[f"wrist.{s}"].head.copy()
        j["hip" + g] = pb[f"upperleg01.{s}"].head.copy()
        j["knee" + g] = pb[f"lowerleg01.{s}"].head.copy()
        j["ankle" + g] = pb[f"foot.{s}"].head.copy()
    return j


REGIONS = {
    "lips": ["mouth/mouth-upperlip-volume-incr", "mouth/mouth-lowerlip-volume-incr"],
    "nose": ["nose/nose-scale-horiz-incr", "nose/nose-scale-vert-incr", "nose/nose-scale-depth-incr", "nose/nose-hump-incr", "nose/nose-point-width-incr", "nose/nose-flaring-incr", "nose/nose-trans-up"],
    "mouth": ["mouth/mouth-scale-horiz-incr", "mouth/mouth-scale-vert-incr", "mouth/mouth-trans-up", "mouth/mouth-trans-forward", "expression/units/caucasian/mouth-corner-puller", "expression/units/caucasian/mouth-open", "expression/units/caucasian/mouth-depression"],
    "eyes": ["eyes/l-eye-scale-incr", "eyes/r-eye-scale-incr", "eyes/l-eye-eyefold-down", "eyes/r-eye-eyefold-down", "eyes/l-eye-bag-incr", "eyes/r-eye-bag-incr", "expression/units/caucasian/eye-left-closure", "expression/units/caucasian/eye-right-closure"],
    "brows": ["eyebrows/eyebrows-trans-up", "eyebrows/eyebrows-angle-up"],
    "ears": ["ears/l-ear-scale-incr", "ears/r-ear-scale-incr"],
}


@lru_cache(maxsize=None)
def region(name: str) -> np.ndarray:
    return _region_from_targets(REGIONS[name])
