"""
Triangle budgets: pieces are decimated (Blender's edge collapse) to a budget, keeping every open
edge where it is (so a garment's trim and main colour, and the nodes of a split garment, still
meet exactly), then each new vertex takes the colour, skin weights and joints of the nearest
original vertex and its normal is recomputed (smooth, from the decimated surface).
"""
from __future__ import annotations

import bpy
import numpy as np
from mathutils.kdtree import KDTree

import glb


def _boundary(tris: np.ndarray, n: int) -> np.ndarray:
    e = np.concatenate([tris[:, [0, 1]], tris[:, [1, 2]], tris[:, [2, 0]]])
    e.sort(axis=1)
    u, cnt = np.unique(e, axis=0, return_counts=True)
    b = np.zeros(n, dtype=bool)
    b[u[cnt == 1].ravel()] = True
    return b


def decimate(p: glb.Primitive, ratio: float) -> glb.Primitive:
    if ratio >= 0.98 or len(p.indices) < 200:
        return p
    pos = p.positions.astype(float)
    tris = p.indices.astype(np.int64)
    n = len(pos)
    # Weld coincident vertices first (tube seams and the like), remembering where each went.
    key = np.round(pos / 1e-6).astype(np.int64)
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    inv = inv.ravel()
    wpos = pos[first]
    wtris = inv[tris]
    wtris = wtris[(wtris[:, 0] != wtris[:, 1]) & (wtris[:, 1] != wtris[:, 2]) & (wtris[:, 0] != wtris[:, 2])]
    me = bpy.data.meshes.new("lod")
    me.from_pydata([tuple(v) for v in wpos], [], [tuple(t) for t in wtris])
    me.validate()
    ob = bpy.data.objects.new("lod", me)
    bpy.context.scene.collection.objects.link(ob)
    border = _boundary(np.array([tuple(pl.vertices) for pl in me.polygons]), len(me.vertices))
    vg = ob.vertex_groups.new(name="free")
    vg.add([int(i) for i in np.where(~border)[0]], 1.0, "REPLACE")
    vg.add([int(i) for i in np.where(border)[0]], 0.0, "REPLACE")
    mod = ob.modifiers.new("dec", "DECIMATE")
    mod.decimate_type = "COLLAPSE"
    mod.ratio = ratio
    mod.vertex_group = "free"
    mod.vertex_group_factor = 1000.0
    mod.use_collapse_triangulate = True
    dg = bpy.context.evaluated_depsgraph_get()
    ev = ob.evaluated_get(dg)
    m2 = ev.to_mesh()
    m2.calc_loop_triangles()
    npos = np.array([tuple(v.co) for v in m2.vertices])
    ntri = np.array([tuple(t.vertices) for t in m2.loop_triangles], dtype=np.int64)
    ev.to_mesh_clear()
    bpy.data.objects.remove(ob)
    bpy.data.meshes.remove(me)
    if len(ntri) == 0:
        return p
    tree = KDTree(n)
    for i, v in enumerate(pos):
        tree.insert(tuple(v), i)
    tree.balance()
    src = np.array([tree.find(tuple(v))[1] for v in npos])
    # Smooth normals from the new surface, but keep the original's where the vertex didn't move.
    nrm = glb.vertex_normals(npos, ntri)
    same = np.linalg.norm(npos - pos[src], axis=1) < 1e-6
    nrm[same] = p.normals[src[same]]
    return glb.Primitive(p.material, npos, nrm, p.colours[src], ntri,
                         None if p.joints is None else p.joints[src], None if p.weights is None else p.weights[src])


def to_budget(nodes: list[glb.Node], budget: int) -> list[glb.Node]:
    """Decimates every primitive by one ratio so the nodes' triangles total about `budget`."""
    total = sum(n.triangles for n in nodes)
    if total <= budget:
        return nodes
    ratio = budget / total
    cache: dict[int, glb.Primitive] = {}
    out = []
    for nd in nodes:
        prims = []
        for p in nd.primitives:
            if id(p) not in cache:
                cache[id(p)] = decimate(p, ratio)
            prims.append(cache[id(p)])
        out.append(glb.Node(nd.name, nd.origin, prims))
    return out
