"""
blender -b -P render_job.py -- <out dir> <id> [<id>...]: the map sprites of each model, as 4x
masters in `<out dir>/sprites4x/`: a vehicle heading four ways (`_xp`, `_yp`, `_xn`, `_yn`), a
Building from all four sides (`_r1` to `_r3` turned), and a Building's tool icon render.
"""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import sprite  # noqa: E402

HEADINGS = {"xp": 0, "yp": 1, "xn": 2, "yn": 3}


def main():
    argv = sys.argv[sys.argv.index("--") + 1:]
    out, names = argv[0], argv[1:]
    samples = int(os.environ.get("SAMPLES", "48"))
    for name in names:
        meta = json.load(open(os.path.join(out, "meta", name + ".json")))
        glb = os.path.join(out, "raw", meta["group"], meta["file"] + ".glb")
        dst = os.path.join(out, "sprites4x", meta["group"])
        os.makedirs(dst, exist_ok=True)
        if meta["group"] == "vehicles":
            for h, turns in HEADINGS.items():
                sprite.render(glb, (1, 1), os.path.join(dst, f"{name}_l1_1x1_{h}.png"), turns, samples=samples,
                              catcher=True)
        else:
            w, d = meta["footprint"]
            base = meta["frame"].split("/")[-1]
            withprops = os.path.join(out, "raw", "sprite", base + ".glb")
            if os.path.exists(withprops):
                glb = withprops
            for t in range(4):
                suffix = "" if t == 0 else f"_r{t}"
                sprite.render(glb, (w, d), os.path.join(dst, f"{base}{suffix}.png"), t, samples=samples)
        print("RENDERED", name)


main()
