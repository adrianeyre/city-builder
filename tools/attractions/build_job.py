"""
blender -b -P build_job.py -- <out dir> <id> [<id>...]: builds each model, writes its GLB and
distance copy to `<out dir>/raw/<group>/`, and its measurements to `<out dir>/meta/<id>.json`.
Vehicles are written in a tile's space; Buildings over their footprint.
"""
import json
import os
import sys
import traceback

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy  # noqa: E402

from lib import core, export  # noqa: E402
import catalogue  # noqa: E402


def job(out: str, name: str) -> None:
    core.reset()
    info = catalogue.info(name)
    extras = None
    if info["group"] == "buildings":
        from venues import build_venue

        built, extras, sprite, parts = build_venue(name)
        base = info["frame"].split("/")[-1]
        rp = {}
        built.model.name = "venue__model"  # so each part's node is `model`, unsuffixed
        for role, ob in parts.items():
            r = export.write_model({"model": ob}, os.path.join(out, "raw", "rides", f"{base}-{role}.glb"), lod_ratio=1)
            rp[role] = {"file": f"{base}-{role}", "triangles": r.triangles, "bounds": r.bounds}
            import bpy as _b
            _b.data.objects.remove(ob)
        built.model.name = "model"
        if sprite:
            dup = [built.model.copy(), *sprite]
            dup[0].data = built.model.data
            core.link(dup[0])
            export._write(dup, os.path.join(out, "raw", "sprite", base + ".glb"))
            import bpy as _b
            for o in sprite + [dup[0]]:
                _b.data.objects.remove(o)
    else:
        built = catalogue.build(name)
    if info["group"] == "vehicles":
        nodes = {"model": built.model, **built.wheels, **built.extra_nodes}
        export.place_vehicle(list(nodes.values()))
        file = f"{name}_l1_1x1_xp"
    else:
        nodes = {"model": built.model, **built.extra_nodes}
        file = info["frame"].split("/")[-1]
    path = os.path.join(out, "raw", info["group"], file + ".glb")
    res = export.write_model(nodes, path, lod_ratio=info.get("lod", 0.22))
    wheels = []
    for k, a in enumerate(built.axles):
        for n, ob in built.wheels.items():
            if abs(ob.location.x - (a.x + export.VEHICLE_CENTRE)) < 1e-3 or not wheels and False:
                pass
    for n, ob in built.wheels.items():
        axle = min(built.axles, key=lambda a: abs(a.x + export.VEHICLE_CENTRE - ob.location.x))
        wheels.append({"node": n, "centre": res.nodes[n], "radius": round(axle.radius, 3), "steers": axle.steers})
    wheels.sort(key=lambda w: (-w["centre"][0], w["node"]))
    meta = {
        "id": name,
        "file": file,
        "group": info["group"],
        "triangles": res.triangles,
        "lodTriangles": res.lod_triangles,
        "bounds": res.bounds,
        "wheels": wheels,
        "nodes": [{"node": n, "centre": res.nodes[n]} for n in built.extra_nodes],
        **{k: v for k, v in info.items() if k not in ("group",)},
    }
    if extras is not None:
        meta["extras"] = extras
        meta["parts"] = rp
    export.write_json(os.path.join(out, "meta", name + ".json"), meta)
    print("BUILT", name, res.triangles, res.lod_triangles)


def main():
    argv = sys.argv[sys.argv.index("--") + 1:]
    out, names = argv[0], argv[1:]
    failed = []
    for n in names:
        try:
            job(out, n)
        except Exception:  # keep going: report at the end
            traceback.print_exc()
            failed.append(n)
    if failed:
        print("FAILED", " ".join(failed))
        sys.exit(1)


main()
