"""
The MakeHuman base data the people are built from (CC0, see README.md): the base mesh, its
morph targets, the default skeleton and its skin weights. Everything is plain numpy so it runs in
Blender's Python or any other.

Coordinates are converted to the game's: metres, +y up, the figure facing +z with its left at +x
(MakeHuman's own axes already match; its unit is the decimetre).
"""
from __future__ import annotations

import json
import os
from dataclasses import dataclass, field
from functools import lru_cache

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.environ.get("MH_DATA", os.path.join(HERE, ".cache", "makehuman", "data"))
SCALE = 0.1  # decimetres to metres


@dataclass
class Base:
    """The base mesh: vertices (metres), polygons, and which group each polygon is in."""

    coords: np.ndarray
    polys: list[tuple[int, ...]]
    uvs: np.ndarray
    poly_uvs: list[tuple[int, ...]]
    poly_group: list[str]
    groups: dict[str, list[int]] = field(default_factory=dict)

    def group_verts(self, *names: str) -> np.ndarray:
        out: set[int] = set()
        for n in names:
            for p in self.groups.get(n, []):
                out.update(self.polys[p])
        return np.array(sorted(out), dtype=np.int64)


@lru_cache(maxsize=1)
def base() -> Base:
    coords: list[list[float]] = []
    uvs: list[list[float]] = []
    polys: list[tuple[int, ...]] = []
    poly_uvs: list[tuple[int, ...]] = []
    poly_group: list[str] = []
    group = "body"
    with open(os.path.join(DATA, "3dobjs", "base.obj")) as f:
        for line in f:
            if line.startswith("v "):
                coords.append([float(x) for x in line.split()[1:4]])
            elif line.startswith("vt "):
                uvs.append([float(x) for x in line.split()[1:3]])
            elif line.startswith("g "):
                group = line.split()[1]
            elif line.startswith("f "):
                parts = [p.split("/") for p in line.split()[1:]]
                polys.append(tuple(int(p[0]) - 1 for p in parts))
                poly_uvs.append(tuple(int(p[1]) - 1 if len(p) > 1 and p[1] else 0 for p in parts))
                poly_group.append(group)
    b = Base(np.array(coords) * SCALE, polys, np.array(uvs), poly_uvs, poly_group)
    for i, g in enumerate(poly_group):
        b.groups.setdefault(g, []).append(i)
    return b


@lru_cache(maxsize=4096)
def target(name: str) -> tuple[np.ndarray, np.ndarray]:
    """A morph target: the vertices it moves and by how much (metres)."""
    path = os.path.join(DATA, "targets", name if name.endswith(".target") else name + ".target")
    idx: list[int] = []
    delta: list[list[float]] = []
    with open(path) as f:
        for line in f:
            if not line.strip() or line.startswith("#"):
                continue
            p = line.split()
            idx.append(int(p[0]))
            delta.append([float(p[1]), float(p[2]), float(p[3])])
    return np.array(idx, dtype=np.int64), np.array(delta).reshape(-1, 3) * SCALE


def target_exists(name: str) -> bool:
    return os.path.exists(os.path.join(DATA, "targets", name + ".target"))


def apply_targets(coords: np.ndarray, targets: list[tuple[str, float]], mask: np.ndarray | None = None) -> np.ndarray:
    """Adds weighted targets to `coords` (optionally scaled per vertex by `mask`)."""
    out = coords.copy()
    for name, w in targets:
        if abs(w) < 1e-6:
            continue
        idx, d = target(name)
        if mask is not None:
            out[idx] += d * (w * mask[idx])[:, None]
        else:
            out[idx] += d * w
    return out


def _split3(v: float, lo: str, mid: str, hi: str) -> list[tuple[str, float]]:
    """MakeHuman's three-point interpolation of a 0..1 slider (0.5 is the middle)."""
    if v < 0.5:
        return [(lo, (0.5 - v) / 0.5), (mid, v / 0.5)]
    return [(mid, (1 - v) / 0.5), (hi, (v - 0.5) / 0.5)]


@dataclass
class Macro:
    """MakeHuman's macro sliders, each 0..1 (0.5 average; age 0.5 is 25 years, 1 is 90)."""

    gender: float = 0.5
    age: float = 0.5
    muscle: float = 0.5
    weight: float = 0.5
    height: float = 0.5
    proportions: float = 0.5
    african: float = 1 / 3
    asian: float = 1 / 3
    caucasian: float = 1 / 3
    cup: float = 0.5
    firmness: float = 0.5


def macro_targets(m: Macro) -> list[tuple[str, float]]:
    genders = [("female", 1 - m.gender), ("male", m.gender)]
    if m.age < 0.5:
        ages = [("child", (0.5 - m.age) / 0.5 * 0), ("young", 1.0)]  # adults only here
    else:
        ages = [("young", (1 - m.age) / 0.5), ("old", (m.age - 0.5) / 0.5)]
    muscles = [(n, w) for n, w in _split3(m.muscle, "minmuscle", "averagemuscle", "maxmuscle")]
    weights = [(n, w) for n, w in _split3(m.weight, "minweight", "averageweight", "maxweight")]
    out: list[tuple[str, float]] = []
    for g, gw in genders:
        for a, aw in ages:
            if gw * aw < 1e-6:
                continue
            for mu, mw in muscles:
                for we, ww in weights:
                    base_w = gw * aw * mw * ww
                    if base_w < 1e-6:
                        continue
                    out.append((f"macrodetails/universal-{g}-{a}-{mu}-{we}", base_w))
                    if m.height < 0.5:
                        out.append((f"macrodetails/height/{g}-{a}-{mu}-{we}-minheight", base_w * (0.5 - m.height) / 0.5))
                    elif m.height > 0.5:
                        out.append((f"macrodetails/height/{g}-{a}-{mu}-{we}-maxheight", base_w * (m.height - 0.5) / 0.5))
                    if m.proportions < 0.5:
                        out.append((f"macrodetails/proportions/{g}-{a}-{mu}-{we}-uncommonproportions", base_w * (0.5 - m.proportions) / 0.5))
                    elif m.proportions > 0.5:
                        out.append((f"macrodetails/proportions/{g}-{a}-{mu}-{we}-idealproportions", base_w * (m.proportions - 0.5) / 0.5))
                    if g == "female":
                        cups = _split3(m.cup, "mincup", "averagecup", "maxcup")
                        firms = _split3(m.firmness, "minfirmness", "averagefirmness", "maxfirmness")
                        for c, cw in cups:
                            for fi, fw in firms:
                                if c == "averagecup" and fi == "averagefirmness":
                                    continue
                                name = f"breast/female-{a}-{mu}-{we}-{c}-{fi}"
                                if target_exists(name):
                                    out.append((name, base_w * cw * fw))
        for race, rw in (("african", m.african), ("asian", m.asian), ("caucasian", m.caucasian)):
            for a, aw in ages:
                w = rw * gw * aw
                if w > 1e-6:
                    out.append((f"macrodetails/{race}-{g}-{a}", w))
    return [(n, w) for n, w in out if target_exists(n)]


@lru_cache(maxsize=1)
def skeleton_def() -> dict:
    with open(os.path.join(DATA, "rigs", "default.mhskel")) as f:
        return json.load(f)


@lru_cache(maxsize=1)
def skin_weights() -> dict[str, tuple[np.ndarray, np.ndarray]]:
    with open(os.path.join(DATA, "rigs", "default_weights.mhw")) as f:
        raw = json.load(f)["weights"]
    return {
        bone: (np.array([i for i, _ in pairs], dtype=np.int64), np.array([w for _, w in pairs]))
        for bone, pairs in raw.items()
    }


@dataclass
class Bone:
    name: str
    parent: str | None
    head: np.ndarray
    tail: np.ndarray


def bones_for(coords: np.ndarray) -> dict[str, Bone]:
    """The default skeleton's bones fitted to a (morphed) mesh."""
    d = skeleton_def()
    joints = d["joints"]

    def at(key: str) -> np.ndarray:
        return coords[np.array(joints[key])].mean(axis=0)

    out: dict[str, Bone] = {}
    for name, b in d["bones"].items():
        out[name] = Bone(name, b["parent"], at(b["head"]), at(b["tail"]))
    return out


def bone_order(bones: dict[str, Bone]) -> list[str]:
    """Bones parents first."""
    order: list[str] = []
    seen: set[str] = set()

    def visit(n: str) -> None:
        if n in seen:
            return
        p = bones[n].parent
        if p:
            visit(p)
        seen.add(n)
        order.append(n)

    for n in bones:
        visit(n)
    return order


def weight_matrix(names: list[str], n: int) -> np.ndarray:
    """Dense (vertices x bones) skin weights, normalised, for the bones in `names`."""
    W = np.zeros((n, len(names)))
    sw = skin_weights()
    for j, name in enumerate(names):
        if name in sw:
            idx, w = sw[name]
            idx_ok = idx < n
            W[idx[idx_ok], j] += w[idx_ok]
    s = W.sum(axis=1, keepdims=True)
    s[s == 0] = 1
    return W / s


def rotation(axis: np.ndarray, angle: float) -> np.ndarray:
    axis = np.asarray(axis, dtype=float)
    axis = axis / (np.linalg.norm(axis) or 1)
    x, y, z = axis
    c, s = np.cos(angle), np.sin(angle)
    C = 1 - c
    return np.array(
        [
            [c + x * x * C, x * y * C - z * s, x * z * C + y * s],
            [y * x * C + z * s, c + y * y * C, y * z * C - x * s],
            [z * x * C - y * s, z * y * C + x * s, c + z * z * C],
        ]
    )


def rotation_between(a: np.ndarray, b: np.ndarray) -> np.ndarray:
    a = a / np.linalg.norm(a)
    b = b / np.linalg.norm(b)
    v = np.cross(a, b)
    s = np.linalg.norm(v)
    c = float(np.dot(a, b))
    if s < 1e-9:
        return np.eye(3)
    return rotation(v / s, float(np.arctan2(s, c)))


def pose(
    coords: np.ndarray,
    bones: dict[str, Bone],
    rotations: dict[str, np.ndarray],
    W: np.ndarray | None = None,
    names: list[str] | None = None,
) -> tuple[np.ndarray, dict[str, np.ndarray], dict[str, Bone]]:
    """
    Linear blend skinning: each bone in `rotations` turns (a 3x3 matrix in the rest frame) about
    its head, carrying its children. Returns the posed vertices, each bone's 4x4 world transform
    and the posed bones.
    """
    order = bone_order(bones)
    names = names or order
    T: dict[str, np.ndarray] = {}
    for name in order:
        b = bones[name]
        R = rotations.get(name)
        local = np.eye(4)
        if R is not None:
            local[:3, :3] = R
            local[:3, 3] = b.head - R @ b.head
        T[name] = (T[b.parent] @ local) if b.parent else local
    if W is None:
        W = weight_matrix(names, len(coords))
    homo = np.c_[coords, np.ones(len(coords))]
    out = np.zeros_like(coords)
    for j, name in enumerate(names):
        w = W[:, j]
        nz = w > 0
        if not nz.any():
            continue
        out[nz] += (homo[nz] @ T[name].T)[:, :3] * w[nz, None]
    posed = {}
    for name, b in bones.items():
        M = T[name]
        posed[name] = Bone(name, b.parent, (M @ np.r_[b.head, 1])[:3], (M @ np.r_[b.tail, 1])[:3])
    return out, T, posed
