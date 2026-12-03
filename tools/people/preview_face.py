"""blender -b -P preview_face.py -- <figure> <out.png> [feature=choice ...] [view=face|bust|full]"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bl  # noqa: E402
import body  # noqa: E402
import figure  # noqa: E402
import preview  # noqa: E402

args = sys.argv[sys.argv.index("--") + 1:]
fig, out = args[0], args[1]
opts = dict(a.split("=") for a in args[2:])
view = opts.pop("view", "face")
yaw = float(opts.pop("yaw", 25))
f = body.FIGURE[fig]
face = {**{k: v for k, v in f.face.items() if v}, **opts}
chosen = {f"face-{k}-{v}" for k, v in face.items() if v and v != "none"}
bl.clear_scene()
nodes, bd, _ = figure.figure_nodes(fig)
extra = []
if os.environ.get("WITH_HAIR"):
    import hair
    extra = hair.hair_nodes(fig, os.environ["WITH_HAIR"], bd)
preview.build(nodes + extra, lambda n: (n.startswith("face-") and n in chosen) or (not n.startswith("face-") and n not in ("hand_grip_r", "hand_hold_r", "hair_hat")))
preview.shot(view, bd.height, out, yaw=yaw)
