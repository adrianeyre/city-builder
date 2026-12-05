"""
python3 manifest.py <out dir> <repo root> <id>...: adds each built model to
`public/explore/manifest.json` (keeping every other entry as it is): a vehicle as four entries,
one per heading (the same file turned), with its wheels and moving nodes; a Building with its
props, actors and rides from the catalogue.
"""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import catalogue  # noqa: E402

C = 6.5


def turn(b, k):
    """Bounds turned k quarter turns about the tile centre (as the fleet's headings are)."""
    (x0, y0, z0), (x1, y1, z1) = b
    if k == 0:
        return [[x0, y0, z0], [x1, y1, z1]]
    if k == 2:
        return [[round(2 * C - x1, 3), y0, round(2 * C - z1, 3)], [round(2 * C - x0, 3), y1, round(2 * C - z0, 3)]]
    if k == 1:  # yn
        return [[z0, y0, round(2 * C - x1, 3)], [z1, y1, round(2 * C - x0, 3)]]
    return [[z0, y0, x0], [z1, y1, x1]]  # yp


RACECOURSE = "buildings/racecourse_l1_8x6_a"
# The racecourse's motorhomes and horse van, drivable, in place of the art's own (cut out in the
# game: `BAKED_VEHICLES`, `replaced`). The horse van stands in its old place at the end of the car
# park's top row (clear road ahead); the two motorhomes stand out on the infield grass, as owners'
# motorhomes do at a meeting, so each drives straight off (the car park is two shallow rows with
# no room to pull out of a line).
RACECOURSE_PROPS = [
    {"model": "van-motorhome-racecourse", "at": [88.0, 0.147, 46.0], "yaw": 3.1416},
    {"model": "motorhome-coachbuilt-gold", "at": [82.0, 0.147, 46.0], "yaw": 3.1416},
    {"model": "truck-horsebox-racecourse", "at": [94.6, 0.147, 74.4], "yaw": 1.5708},
]
WATERPARK = "buildings/waterpark_l1_5x5_a"


def patch_existing(models):
    """The racecourse's new vehicles and the water park's slides (`data/waterpark_slides.json`)."""
    rc = models.get(RACECOURSE)
    if rc is not None:
        mine = {p["model"] for p in RACECOURSE_PROPS}
        rc["props"] = [p for p in rc.get("props", []) if p["model"] not in mine] + RACECOURSE_PROPS
    wp = models.get(WATERPARK)
    if wp is not None:
        slides = json.load(open(os.path.join(HERE, "data", "waterpark_slides.json")))
        wp["rides"] = [r for r in wp.get("rides", []) if r.get("style") != "flume"] + slides


def main():
    out, root, *names = sys.argv[1:]
    path = os.path.join(root, "public", "explore", "manifest.json")
    man = json.load(open(path))
    models = man["models"]
    for name in names:
        meta = json.load(open(os.path.join(out, "meta", name + ".json")))
        group = meta["group"]
        rel = f"models/{group}/{meta['file']}.glb"
        lod = rel.replace(".glb", ".lod.glb")
        size = os.path.getsize(os.path.join(root, "public", "explore", rel))
        lsize = os.path.getsize(os.path.join(root, "public", "explore", lod))
        if group == "vehicles":
            for h, k in (("xp", 0), ("xn", 2), ("yp", 3), ("yn", 1)):
                e = {"file": rel, "lod": lod, "yaw": k, "bounds": turn(meta["bounds"], k), "bytes": size,
                     "triangles": meta["triangles"], "lodBytes": lsize, "lodTriangles": meta["lodTriangles"],
                     "kind": "vehicle", "footprint": [1, 1], "anchor": [C, 0, C]}
                if meta["wheels"]:
                    e["wheels"] = meta["wheels"]
                if meta["nodes"]:
                    e["nodes"] = meta["nodes"]
                models[f"vehicles/{name}_l1_1x1_{h}"] = e
        else:
            e = {"file": rel, "lod": lod, "yaw": 0, "bounds": meta["bounds"], "bytes": size,
                 "triangles": meta["triangles"], "lodBytes": lsize, "lodTriangles": meta["lodTriangles"],
                 "kind": "buildings", "footprint": meta["footprint"]}
            e.update({k: v for k, v in meta.get("extras", {}).items() if v})
            models[meta["frame"]] = e
            for role, part in meta.get("parts", {}).items():
                prel = f"models/rides/{part['file']}.glb"
                models[f"rides/{part['file']}"] = {
                    "file": prel, "yaw": 0, "bounds": part["bounds"],
                    "bytes": os.path.getsize(os.path.join(root, "public", "explore", prel)),
                    "triangles": part["triangles"], "kind": "rides", "footprint": meta["footprint"]}
    patch_existing(models)
    man["models"] = dict(models.items())
    with open(path, "w") as f:
        json.dump(man, f, indent=2)
        f.write("\n")
    print(f"manifest: {len(names)} models")


main()
