"""blender -b -P preview_hairs.py -- <figure> <style,style,...> <outdir> [yaw] [hat]: one bust render per style."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bl  # noqa: E402
import body  # noqa: E402
import figure  # noqa: E402
import hair  # noqa: E402
import preview  # noqa: E402

args = sys.argv[sys.argv.index("--") + 1:]
fig, styles, outdir = args[0], args[1].split(","), args[2]
yaw = float(args[3]) if len(args) > 3 else 30
hat = len(args) > 4 and args[4] == "hat"
f = body.FIGURE[fig]
chosen = {f"face-{k}-{v}" for k, v in f.face.items() if v}
nodes, bd, info = figure.figure_nodes(fig)
head = hair.make_head(fig, bd)
for st in styles:
    bl.clear_scene()
    preview._mats.clear()
    hn = hair.hair_nodes(fig, st, bd, head)
    keep_hair = "hair_hat" if hat else "hair"
    tri = sum(len(p.indices) for n in hn if n.name == keep_hair for p in n.primitives)
    print("TRIS", st, tri)
    if os.environ.get("HAIR_ONLY"):
        nodes = []
    preview.build(nodes + hn, lambda n: (n in chosen and not os.environ.get("NOFACE")) if n.startswith("face-") else (n == keep_hair if n.startswith("hair") else n not in ("hand_grip_r", "hand_hold_r")))
    preview.shot(os.environ.get("VIEW", "bust"), bd.height, f"{outdir}/hs_{st}{'_hat' if hat else ''}.png", yaw=yaw, res=(420, 420), samples=32)
