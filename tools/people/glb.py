"""
A small GLB writer for the people's pieces: named nodes, each a mesh of one or more materials,
with positions, normals and colours, and (for skinned pieces) each vertex's game joints and
weights as the custom attributes `_JOINTS` (four joint indices) and `_WEIGHTS` (four weights).
The joint names those indices refer to are listed in the asset's `extras.joints` (the game's
fifteen joints, `body.JOINTS`).
"""
from __future__ import annotations

import json
import struct
from dataclasses import dataclass, field

import numpy as np


@dataclass
class Material:
    name: str
    colour: tuple[float, float, float] = (1.0, 1.0, 1.0)  # linear
    rough: float = 0.6
    metal: float = 0.0
    alpha: float = 1.0
    emissive: tuple[float, float, float] = (0.0, 0.0, 0.0)
    double: bool = False


@dataclass
class Primitive:
    material: Material
    positions: np.ndarray  # (n, 3), relative to the node's origin
    normals: np.ndarray
    colours: np.ndarray  # (n, 3) linear
    indices: np.ndarray  # (m, 3)
    joints: np.ndarray | None = None  # (n, 4) uint8
    weights: np.ndarray | None = None  # (n, 4) float


@dataclass
class Node:
    name: str
    origin: tuple[float, float, float]
    primitives: list[Primitive] = field(default_factory=list)

    @property
    def triangles(self) -> int:
        return int(sum(len(p.indices) for p in self.primitives))


class _Buffer:
    def __init__(self) -> None:
        self.data = bytearray()
        self.views: list[dict] = []
        self.accessors: list[dict] = []

    def add(self, arr: np.ndarray, ctype: int, kind: str, target: int | None, normalized: bool = False,
            minmax: bool = False) -> int:
        while len(self.data) % 4:
            self.data.append(0)
        raw = arr.tobytes()
        view = {"buffer": 0, "byteOffset": len(self.data), "byteLength": len(raw)}
        if target:
            view["target"] = target
        self.data.extend(raw)
        self.views.append(view)
        acc = {
            "bufferView": len(self.views) - 1,
            "componentType": ctype,
            "count": int(arr.shape[0]),
            "type": kind,
        }
        if normalized:
            acc["normalized"] = True
        if minmax:
            acc["min"] = [float(x) for x in arr.min(axis=0)]
            acc["max"] = [float(x) for x in arr.max(axis=0)]
        self.accessors.append(acc)
        return len(self.accessors) - 1


FLOAT, UBYTE, USHORT, UINT = 5126, 5121, 5123, 5125


def write(path: str, nodes: list[Node], extras: dict | None = None) -> dict:
    """Writes the nodes as a GLB; returns {triangles, bytes}."""
    buf = _Buffer()
    materials: list[Material] = []
    mat_index: dict[str, int] = {}
    meshes = []
    gnodes = []
    shared: dict[tuple[int, ...], int] = {}  # nodes with the same primitives share one mesh
    for node in nodes:
        key = tuple(id(p) for p in node.primitives if len(p.indices))
        if key and key in shared:
            gnode = {"name": node.name, "mesh": shared[key]}
            if any(node.origin):
                gnode["translation"] = [float(x) for x in node.origin]
            gnodes.append(gnode)
            continue
        prims = []
        for p in node.primitives:
            if len(p.indices) == 0:
                continue
            if not (np.isfinite(p.positions).all() and np.isfinite(p.normals).all()):
                raise ValueError(f"{path}: node {node.name} ({p.material.name}) has non-finite vertices")
            m = p.material
            if m.name not in mat_index:
                mat_index[m.name] = len(materials)
                materials.append(m)
            attrs = {
                "POSITION": buf.add(p.positions.astype(np.float32), FLOAT, "VEC3", 34962, minmax=True),
                "NORMAL": buf.add(p.normals.astype(np.float32), FLOAT, "VEC3", 34962),
                "COLOR_0": buf.add(np.clip(p.colours, 0, 1).astype(np.float32), FLOAT, "VEC3", 34962),
            }
            if p.joints is not None and p.weights is not None:
                attrs["_JOINTS"] = buf.add(p.joints.astype(np.uint8), UBYTE, "VEC4", 34962)
                w = np.round(p.weights * 255).astype(np.int32)
                # Keep each vertex's weights summing to exactly 255.
                w[:, 0] += 255 - w.sum(axis=1)
                attrs["_WEIGHTS"] = buf.add(np.clip(w, 0, 255).astype(np.uint8), UBYTE, "VEC4", 34962, normalized=True)
            idx = p.indices.astype(np.uint32).ravel()
            big = len(p.positions) > 65535
            ind = buf.add(idx if big else idx.astype(np.uint16), UINT if big else USHORT, "SCALAR", 34963)
            prims.append({"attributes": attrs, "indices": ind, "material": mat_index[m.name]})
        gnode: dict = {"name": node.name}
        if any(node.origin):
            gnode["translation"] = [float(x) for x in node.origin]
        if prims:
            meshes.append({"name": node.name, "primitives": prims})
            gnode["mesh"] = len(meshes) - 1
            shared[key] = gnode["mesh"]
        gnodes.append(gnode)
    gmats = []
    for m in materials:
        g: dict = {
            "name": m.name,
            "pbrMetallicRoughness": {
                "baseColorFactor": [*m.colour, m.alpha],
                "roughnessFactor": m.rough,
                "metallicFactor": m.metal,
            },
        }
        if m.double:
            g["doubleSided"] = True
        if m.alpha < 1:
            g["alphaMode"] = "BLEND"
        if any(m.emissive):
            g["emissiveFactor"] = list(m.emissive)
        gmats.append(g)
    while len(buf.data) % 4:
        buf.data.append(0)
    doc = {
        "asset": {"version": "2.0", "generator": "city-builder tools/people"},
        "scene": 0,
        "scenes": [{"nodes": list(range(len(gnodes)))}],
        "nodes": gnodes,
        "meshes": meshes,
        "materials": gmats,
        "accessors": buf.accessors,
        "bufferViews": buf.views,
        "buffers": [{"byteLength": len(buf.data)}],
    }
    if extras:
        doc["asset"]["extras"] = extras
    js = json.dumps(doc, separators=(",", ":")).encode()
    while len(js) % 4:
        js += b" "
    total = 12 + 8 + len(js) + 8 + len(buf.data)
    with open(path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total))
        f.write(struct.pack("<II", len(js), 0x4E4F534A))
        f.write(js)
        f.write(struct.pack("<II", len(buf.data), 0x004E4942))
        f.write(bytes(buf.data))
    return {"triangles": sum(n.triangles for n in nodes), "bytes": total, "meshes": len(meshes)}


def triangulate(polys: list[tuple[int, ...]]) -> np.ndarray:
    tris = []
    for p in polys:
        for k in range(1, len(p) - 1):
            tris.append((p[0], p[k], p[k + 1]))
    return np.array(tris, dtype=np.int64).reshape(-1, 3)


def vertex_normals(coords: np.ndarray, tris: np.ndarray) -> np.ndarray:
    a, b, c = coords[tris[:, 0]], coords[tris[:, 1]], coords[tris[:, 2]]
    fn = np.cross(b - a, c - a)
    n = np.zeros_like(coords)
    for k in range(3):
        np.add.at(n, tris[:, k], fn)
    ln = np.linalg.norm(n, axis=1, keepdims=True)
    ln[ln == 0] = 1
    return n / ln


def top4(W: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Each vertex's four strongest joints and their weights (normalised)."""
    idx = np.argsort(-W, axis=1)[:, :4]
    w = np.take_along_axis(W, idx, axis=1)
    w[w < 0.01] = 0
    s = w.sum(axis=1, keepdims=True)
    s[s == 0] = 1
    return idx.astype(np.uint8), w / s


def piece(material: Material, coords: np.ndarray, normals: np.ndarray, colours: np.ndarray, tris: np.ndarray,
          origin: np.ndarray, W: np.ndarray | None = None) -> Primitive:
    """A primitive from a subset of triangles of a larger mesh (vertices re-indexed)."""
    used = np.unique(tris)
    remap = -np.ones(len(coords), dtype=np.int64)
    remap[used] = np.arange(len(used))
    j = w = None
    if W is not None:
        j, w = top4(W[used])
    return Primitive(material, coords[used] - origin, normals[used], colours[used], remap[tris], j, w)
