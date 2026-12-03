"""
Renders generated nodes in Blender for checking: `show(nodes, keep, view, out)` builds a mesh per
primitive (posed at rest, coloured by its vertex colours) and renders a studio shot.
"""
from __future__ import annotations

import numpy as np
from mathutils import Vector

import bl
import glb

_mats: dict[str, object] = {}


def material(m: glb.Material):
    if m.name in _mats:
        return _mats[m.name]
    n = m.name
    if n.startswith("skin") or n == "lips":
        bm = bl.vc_material(n, rough=0.5 if n != "lips" else 0.35, sss=0.12)
    elif m.alpha < 1:
        bm = bl.vc_material(n, rough=m.rough, alpha=max(m.alpha, 0.05))
        bm.blend_method = "BLEND" if hasattr(bm, "blend_method") else None
    elif m.metal > 0.5:
        bm = bl.vc_material(n, rough=m.rough, metal=1.0)
    elif n in ("hair", "lashes"):
        bm = bl.vc_material(n, rough=0.55, coat=0.0, sheen=0.0)
    else:
        bm = bl.vc_material(n, rough=m.rough)
    # The material's own colour multiplies the vertex colours, as in the game.
    nt = bm.node_tree
    if any(abs(x - 1) > 1e-3 for x in m.colour):
        mix = nt.nodes.new("ShaderNodeMix")
        mix.data_type = "RGBA"
        mix.blend_type = "MULTIPLY"
        mix.inputs["Factor"].default_value = 1.0
        vc = [nd for nd in nt.nodes if nd.type == "VERTEX_COLOR"][0]
        p = nt.nodes["Principled BSDF"]
        nt.links.new(vc.outputs["Color"], mix.inputs[6])
        mix.inputs[7].default_value = (*m.colour, 1)
        nt.links.new(mix.outputs[2], p.inputs["Base Color"])
    _mats[m.name] = bm
    return bm


def build(nodes: list[glb.Node], keep, offset=(0.0, 0.0, 0.0), tint: dict[str, np.ndarray] | None = None) -> None:
    for node in nodes:
        if not keep(node.name):
            continue
        for i, p in enumerate(node.primitives):
            c = p.positions + np.asarray(node.origin) + np.asarray(offset)
            col = p.colours
            if tint and p.material.name in tint:
                col = col * tint[p.material.name]
            bl.mesh_object(f"{node.name}.{i}", bl.to_blender(c), [tuple(t) for t in p.indices], col, [material(p.material)],
                           normals=bl.to_blender(p.normals))


def shot(view: str, height: float, out: str, res=(800, 800), samples: int = 64, yaw: float = 25) -> None:
    if view == "face":
        bl.studio(Vector((0, 0, height - 0.11)), 0.75, height - 0.09, yaw_deg=yaw, lens=85, res=res, samples=samples)
    elif view == "hat":
        bl.studio(Vector((0, 0, height - 0.06)), 1.05, height + 0.02, yaw_deg=yaw, lens=85, res=res, samples=samples)
    elif view == "bust":
        bl.studio(Vector((0, 0, height - 0.3)), 1.6, height - 0.2, yaw_deg=yaw, lens=85, res=res, samples=samples)
    else:
        bl.studio(Vector((0, 0, height / 2)), 4.4, height / 2 + 0.1, yaw_deg=yaw, lens=75, res=res, samples=samples)
    bl.render(out)
