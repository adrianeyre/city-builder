"""blender -b -P preview_hair.py -- <figure> <style> <out.png> [view] [yaw] [hat]"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bl  # noqa: E402
import body  # noqa: E402
import figure  # noqa: E402
import hair  # noqa: E402
import preview  # noqa: E402

args = sys.argv[sys.argv.index("--") + 1:]
fig, style, out = args[0], args[1], args[2]
view = args[3] if len(args) > 3 else "bust"
yaw = float(args[4]) if len(args) > 4 else 30
hat = len(args) > 5 and args[5] == "hat"
f = body.FIGURE[fig]
chosen = {f"face-{k}-{v}" for k, v in f.face.items() if v}
bl.clear_scene()
nodes, bd, info = figure.figure_nodes(fig)
hn = hair.hair_nodes(fig, style, bd)
keep_hair = "hair_hat" if hat else "hair"
preview.build(nodes + hn, lambda n: (n in chosen) if n.startswith("face-") else (n == keep_hair if n.startswith("hair") else n not in ("hand_grip_r", "hand_hold_r")))
preview.shot(view, bd.height, out, yaw=yaw, res=(700, 700))
