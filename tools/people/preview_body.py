"""blender -b -P preview_body.py -- <build> <figure> <out.png>: a quick look at a bare body."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np  # noqa: E402
from mathutils import Vector  # noqa: E402

import bl  # noqa: E402
import body  # noqa: E402
import mh  # noqa: E402

args = sys.argv[sys.argv.index("--") + 1:]
build, figure, out = args[0], args[1], args[2]
view = args[3] if len(args) > 3 else "full"
bl.clear_scene()
b = body.make_body(build, figure if figure != "-" else None)
base = mh.base()
polys = [base.polys[i] for i in base.groups["body"]]
f = body.FIGURE.get(figure)
skin = np.array([int((f.skin if f else "#c89070")[i:i + 2], 16) / 255 for i in (1, 3, 5)]) ** 2.2
col = np.tile(skin, (len(b.coords), 1))
mat = bl.vc_material("skin", rough=0.5, sss=0.15)
bl.mesh_object("body", bl.to_blender(b.coords), polys, col, [mat])
h = b.height
if view == "face":
    t = Vector((0, 0, h - 0.12))
    bl.studio(t, 0.9, h - 0.1, yaw_deg=25, lens=85, res=(800, 800), samples=48)
else:
    t = Vector((0, 0, h / 2))
    bl.studio(t, 4.2, h / 2 + 0.1, yaw_deg=25, lens=75, res=(700, 1000), samples=48)
bl.render(out)
print("JOINTS", {k: [round(float(x), 4) for x in v] for k, v in b.joints.items()})
