"""
blender -b -P preview_acc.py -- <out.png> [yaw=] [view=upper|full|hands] <figure:top:kind:id[:hexA:hexB]> ...
Figures in a top with an accessory (kind: neck, bag, wrist, gloves) fitted over it.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from mathutils import Vector  # noqa: E402

import accessories as acc  # noqa: E402
import bl  # noqa: E402
import body  # noqa: E402
import cloth  # noqa: E402
import figure  # noqa: E402
import garments  # noqa: E402
import preview  # noqa: E402
import skin  # noqa: E402

args = sys.argv[sys.argv.index("--") + 1:]
out = args[0]
opts = {a.split("=")[0]: a.split("=")[1] for a in args[1:] if "=" in a}
looks = [a for a in args[1:] if "=" not in a]
bl.clear_scene()
for i, look in enumerate(looks):
    p = look.split(":")
    fig, top, kind, iid = p[:4]
    a = p[4] if len(p) > 4 else "2f4f7f"
    b = p[5] if len(p) > 5 else "d8d2c4"
    f = body.FIGURE[fig]
    nodes, bd, info = figure.figure_nodes(fig)
    chosen = {f"face-{k}-{v}" for k, v in f.face.items() if v}
    B = cloth.base(f.build)
    pieces = []
    if top != "-":
        items, g = garments.top_items(B, top)
        pieces += cloth.nodes_for(B, items)
    if kind in ("neck", "bag"):
        S = acc.support_for(B, [top]) if top != "-" else B.coords + B.normals * 0.0015
        fn = acc.NECKWEAR[iid][1] if kind == "neck" else acc.BAGS[iid][1]
        pieces += acc.piece_nodes(B, fn, S)
    elif kind == "wrist":
        pieces += acc.wrist_nodes(f.build, iid)
    elif kind == "gloves":
        pieces += [n for n in acc.glove_nodes(f.build, iid) if n.name in ("hand_l", "hand_r", "forearm_l", "forearm_r")]
    tint = {"tint_a": skin.hex_linear("#" + a), "tint_b": skin.hex_linear("#" + b)}
    for nd in pieces:
        for pr in nd.primitives:
            if pr.material.name.startswith(("tint_a", "tint_b")):
                pr.colours = pr.colours * tint[pr.material.name[:6]]
    print("LOOK", look, sum(n.triangles for n in pieces))
    off = ((i - (len(looks) - 1) / 2) * 0.75, 0.0, 0.0)
    keep = lambda n: (n in chosen) if n.startswith("face-") else (n not in ("hand_grip_r", "hand_hold_r"))  # noqa: E731
    preview.build(nodes, keep, offset=off)
    preview.build(pieces, lambda n: True, offset=off)
view = opts.get("view", "upper")
yaw = float(opts.get("yaw", 20))
w = len(looks)
if view == "full":
    bl.studio(Vector((0, 0, 0.92)), 2.6 + 1.25 * w, 1.1, yaw_deg=yaw, lens=50, res=(min(520 * w, 2600), 1000), samples=48)
elif view == "hands":
    bl.studio(Vector((0, 0, 0.8)), 0.8 + 0.8 * w, 0.85, yaw_deg=yaw, lens=50, res=(min(560 * w, 2800), 600), samples=48)
else:
    bl.studio(Vector((0, 0, 1.25)), 1.2 + 0.85 * w, 1.35, yaw_deg=yaw, lens=50, res=(min(560 * w, 2800), 760), samples=48)
bl.render(out)
