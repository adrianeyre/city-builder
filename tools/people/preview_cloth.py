"""blender -b -P preview_cloth.py -- <figure> <out.png> top=tshirt bottom=jeans [view=full] [yaw=25] [a=#hex] [b=#hex]"""
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np  # noqa: E402

import bl  # noqa: E402
import body  # noqa: E402
import cloth  # noqa: E402
import figure  # noqa: E402
import garments  # noqa: E402
import preview  # noqa: E402
import skin  # noqa: E402

args = sys.argv[sys.argv.index("--") + 1:]
fig, out = args[0], args[1]
opt = dict(a.split("=", 1) for a in args[2:])
f = body.FIGURE[fig]
t0 = time.time()
bl.clear_scene()
nodes, bd, info = figure.figure_nodes(fig)
chosen = {f"face-{k}-{v}" for k, v in f.face.items() if v}
B = cloth.base(f.build)
print("base", len(B.coords), len(B.tris), round(time.time() - t0, 1))
pieces = []
for slot, table in (("top", garments.TOPS), ("bottom", garments.BOTTOMS)):
    if slot in opt:
        g = table[opt[slot]](B)
        items = cloth.garment_items(B, g)
        pieces += cloth.nodes_for(B, items)
        print(slot, sum(len(p.indices) for n in cloth.nodes_for(B, items) for p in n.primitives), "tris")
if os.environ.get("WITH_HAIR"):
    import hair
    nodes += hair.hair_nodes(fig, f.hair_style, bd)
tint = {"tint_a": skin.hex_linear(opt.get("a", "#2f4f7f")), "tint_b": skin.hex_linear(opt.get("b", "#d8d2c4"))}
preview.build(nodes + pieces, lambda n: (n in chosen) if n.startswith("face-") else (n == "hair" if n.startswith("hair") else n not in ("hand_grip_r", "hand_hold_r")), tint=tint)
preview.shot(opt.get("view", "full"), bd.height, out, yaw=float(opt.get("yaw", 25)), res=(700, 900) if opt.get("view", "full") == "full" else (700, 700))
