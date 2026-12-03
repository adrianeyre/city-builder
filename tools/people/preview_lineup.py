"""
blender -b -P preview_lineup.py -- <out.png> [yaw=] [view=full|upper] <figure:top:bottom[:a:b]> ...
Several figures side by side, each in a top and bottoms (tints a, b as hex without #).
"""
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np  # noqa: E402
from mathutils import Vector  # noqa: E402

import bl  # noqa: E402
import body  # noqa: E402
import cloth  # noqa: E402
import figure  # noqa: E402
import garments  # noqa: E402
import shoes  # noqa: E402
import preview  # noqa: E402
import skin  # noqa: E402

args = sys.argv[sys.argv.index("--") + 1:]
out = args[0]
opts = {a.split("=")[0]: a.split("=")[1] for a in args[1:] if "=" in a}
looks = [a for a in args[1:] if "=" not in a]
bl.clear_scene()
gap = 0.75
t0 = time.time()
for i, look in enumerate(looks):
    parts = look.split(":")
    fig, top, bottom = parts[0], parts[1], parts[2]
    shoe = opts.get("shoes", "-") if True else "-"
    if "/" in fig:
        fig, shoe = fig.split("/")
    a = (parts[3] if len(parts) > 3 else "2f4f7f").ljust(6, parts[3][-1] if len(parts) > 3 else "f")
    b = (parts[4] if len(parts) > 4 else "d8d2c4").ljust(6, parts[4][-1] if len(parts) > 4 else "f")
    f = body.FIGURE[fig]
    nodes, bd, info = figure.figure_nodes(fig)
    chosen = {f"face-{k}-{v}" for k, v in f.face.items() if v}
    B = cloth.base(f.build)
    pieces = []
    tris = {}
    if top != "-":
        items, _ = garments.top_items(B, top)
        n = cloth.nodes_for(B, items)
        tris["top"] = sum(len(p.indices) for x in n for p in x.primitives)
        pieces += n
    if bottom != "-":
        n = cloth.nodes_for(B, garments.bottom_items(B, bottom))
        tris["bottom"] = sum(len(p.indices) for x in n for p in x.primitives)
        pieces += n
    if shoe != "-":
        FB = cloth.base(f.build, part="feet")
        n = cloth.nodes_for(FB, shoes.shoe_items(FB, shoe))
        tris["shoes"] = sum(len(p.indices) for x in n for p in x.primitives)
        pieces += n
    if os.environ.get("WITH_HAIR"):
        import hair
        nodes += hair.hair_nodes(fig, f.hair_style, bd)
    print("LOOK", look, tris, round(time.time() - t0, 1))
    off = ((i - (len(looks) - 1) / 2) * gap, 0.0, 0.0)
    tint = {"tint_a": skin.hex_linear("#" + a), "tint_b": skin.hex_linear("#" + b)}
    preview._mats.clear() if False else None
    # Each figure's own tints: give its garment materials unique names.
    for nd in pieces:
        for p in nd.primitives:
            if p.material.name.startswith(("tint_a", "tint_b")):
                p.colours = p.colours * tint[p.material.name[:6]]
    bare = shoe == "-" or not shoes.SHOE_SPECS[shoe].shaft
    if not bare:
        nodes = [x for x in nodes if x.name not in ("foot_l", "foot_r")]
    keep = lambda n: (n in chosen) if n.startswith("face-") else (n == "hair" if n.startswith("hair") else n not in ("hand_grip_r", "hand_hold_r"))  # noqa: E731
    preview.build(nodes + pieces, keep, offset=off)
view = opts.get("view", "full")
yaw = float(opts.get("yaw", 20))
w = len(looks)
if view == "full":
    bl.studio(Vector((0, 0, 0.92)), 2.6 + 1.25 * w, 1.1, yaw_deg=yaw, lens=50, res=(min(520 * w, 2600), 1000), samples=48)
elif view == "feet":
    bl.studio(Vector((0, 0, 0.12)), 0.6 + 0.85 * w, 0.4, yaw_deg=yaw, lens=50, res=(min(560 * w, 2800), 560), samples=48)
else:
    bl.studio(Vector((0, 0, 1.28)), 1.4 + 0.9 * w, 1.4, yaw_deg=yaw, lens=50, res=(min(560 * w, 2800), 760), samples=48)
bl.render(out)
