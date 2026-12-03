"""
A Figure's GLB: its body split into the game's segments (each with smooth skin weights across
its joints), the right hand also closed round a handle (`hand_grip_r`) and round something wider
(`hand_hold_r`), and every choice of every face feature (`face.py`).
"""
from __future__ import annotations

import numpy as np

import body
import glb
import mh
import skin

SKIN = glb.Material("skin", rough=0.55)


def body_tris() -> tuple[np.ndarray, np.ndarray]:
    """The body's triangles and, for each, the polygon it came from."""
    b = mh.base()
    polys = [b.polys[i] for i in b.groups["body"]]
    tris = []
    src = []
    for pi, p in zip(b.groups["body"], polys):
        for k in range(1, len(p) - 1):
            tris.append((p[0], p[k], p[k + 1]))
            src.append(pi)
    return np.array(tris, dtype=np.int64), np.array(src)


def segment_of_tris(W: np.ndarray, tris: np.ndarray) -> np.ndarray:
    """The segment each triangle belongs to: that of the joint weighing most on its corners."""
    w = W[tris].sum(axis=1)
    j = np.argmax(w, axis=1)
    return np.array([body.JOINT_SEGMENT[body.JOINTS[k]] for k in j])


def figure_nodes(fig_id: str) -> tuple[list[glb.Node], body.Body, dict]:
    """Every node of a Figure's GLB: its body's segments, closed hands and its face's choices."""
    import face
    tris, _ = body_tris()
    bd0 = body.make_body(body.FIGURE[fig_id].build, fig_id)
    seg = segment_of_tris(bd0.weights, tris)
    reg = face.regions(tris, seg)
    exclude = np.where(reg.tri_region != "")[0]
    nodes, bd, info = body_nodes(fig_id, exclude)
    nodes += face.reshaped_nodes(body.FIGURE[fig_id], bd, info, reg)
    nodes += face.modelled_nodes(body.FIGURE[fig_id], bd, info)
    return nodes, bd, info


def body_nodes(fig_id: str, exclude: np.ndarray | None = None) -> tuple[list[glb.Node], body.Body, dict]:
    """The bare body's segment nodes (triangles in `exclude` are left to the face's nodes)."""
    f = body.FIGURE[fig_id]
    bd = body.make_body(f.build, fig_id)
    tris, _ = body_tris()
    normals = glb.vertex_normals(bd.coords, tris)
    ao = skin.ambient_occlusion(bd.coords, tris, normals, verts=np.unique(tris))
    ao = skin.smooth_field(ao, tris, 2)
    col = skin.skin_colours(f.skin, bd.coords, normals, ao, body.region)
    seg = segment_of_tris(bd.weights, tris)
    keep = np.ones(len(tris), dtype=bool)
    if exclude is not None:
        keep[exclude] = False
    nodes: list[glb.Node] = []
    for s, j in body.SEGMENT_JOINT.items():
        sel = keep & (seg == s)
        if not sel.any():
            continue
        origin = bd.joints[j]
        nodes.append(glb.Node(s, tuple(origin), [glb.piece(SKIN, bd.coords, normals, col, tris[sel], origin, bd.weights)]))
    # The right hand, closed.
    for hand in ("grip", "hold"):
        hb = body.make_body(f.build, fig_id, hand=hand)
        hn = glb.vertex_normals(hb.coords, tris)
        sel = keep & (seg == "hand_r")
        origin = bd.joints["wrist_r"]
        hcol = col.copy()
        used = np.unique(tris[sel])
        hao = skin.ambient_occlusion(hb.coords, tris, hn, verts=used, rays=32, reach=0.06)
        hcol[used] = col[used] * (0.75 + 0.25 * hao[used, None])
        nodes.append(glb.Node(f"hand_{hand}_r", tuple(origin), [glb.piece(SKIN, hb.coords, hn, hcol, tris[sel], origin, hb.weights)]))
    info = {
        "tris": tris,
        "normals": normals,
        "colours": col,
        "ao": ao,
        "segments": seg,
    }
    return nodes, bd, info
