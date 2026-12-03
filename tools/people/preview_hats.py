"""blender -b -P preview_hats.py -- <figure> <hat,hat,...> <outdir> [yaw] [hexA] [hexB]: one bust render per hat."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bl  # noqa: E402
import body  # noqa: E402
import figure  # noqa: E402
import hair  # noqa: E402
import hats  # noqa: E402
import preview  # noqa: E402
import skin  # noqa: E402

args = sys.argv[sys.argv.index("--") + 1:]
fig, ids, outdir = args[0], args[1].split(","), args[2]
yaw = float(args[3]) if len(args) > 3 else 30
ta = skin.hex_linear("#" + (args[4] if len(args) > 4 else "2f4f7f"))
tb = skin.hex_linear("#" + (args[5] if len(args) > 5 else "d8d2c4"))
f = body.FIGURE[fig]
chosen = {f"face-{k}-{v}" for k, v in f.face.items() if v}
nodes, bd, info = figure.figure_nodes(fig)
head = hair.make_head(fig, bd)
hn = hair.hair_nodes(fig, os.environ.get("STYLE", f.hair_style), bd, head)
for hid in ids:
    bl.clear_scene()
    preview._mats.clear()
    hat = hats.hat_nodes(f.build, hid)
    for nd in hat:
        for p in nd.primitives:
            if p.material.name.startswith(("tint_a", "tint_b")):
                p.colours = p.colours * (ta if p.material.name.startswith("tint_a") else tb)
    tri = sum(len(p.indices) for n in hat for p in n.primitives)
    print("TRIS", hid, tri)
    mode = hats.HATS[hid][2]
    keep_hair = {"hat": "hair_hat", "full": "hair", "none": "-"}[mode]
    hat_named = [type(n)(n.name + "_hat", n.origin, n.primitives) for n in hat]
    preview.build(nodes + hn + hat_named, lambda n: (n in chosen) if n.startswith("face-") else (n == keep_hair if n.startswith("hair") else (n not in ("hand_grip_r", "hand_hold_r"))))
    preview.shot(os.environ.get("VIEW", "bust"), bd.height, f"{outdir}/hat_{hid}.png", yaw=yaw, res=(420, 420), samples=32)
