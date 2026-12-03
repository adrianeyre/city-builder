"""
blender -b -P build_job.py -- <kind> <arg> <models dir> <result.json>

One job of the people's build (see build_all.py): a Figure's GLB, a Figure's hair styles, or one
slot's styles for one build. Writes the GLBs and a JSON of what the manifest needs to know.
"""
import json
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np  # noqa: E402

import body  # noqa: E402
import cloth  # noqa: E402
import glb  # noqa: E402
import lod  # noqa: E402

args = sys.argv[sys.argv.index("--") + 1:]
kind, arg, models, result_path = args[:4]
only = set(args[4].split(",")) if len(args) > 4 and args[4] else None
os.makedirs(models, exist_ok=True)
CACHE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out", "cache")
os.makedirs(CACHE, exist_ok=True)

# Triangle budgets for each piece (all of its nodes; variants share their meshes).
BUDGET = {"top": 10000, "bottom": 8000, "shoes": 7000, "headwear": 7000, "neckwear": 6000, "bag": 9000,
          "wrist": 3000, "gloves": 9000, "hair": 26000}
BODY_SEGMENTS = ["pelvis", "torso", "upperarm_l", "forearm_l", "upperarm_r", "forearm_r",
                 "thigh_l", "shin_l", "thigh_r", "shin_r", "foot_l", "foot_r", "hand_l", "hand_r"]
result: dict = {"kind": kind, "arg": arg, "items": {}}
t0 = time.time()


def write(name: str, nodes: list[glb.Node]) -> dict:
    path = os.path.join(models, name)
    info = glb.write(path, nodes, {"joints": body.JOINTS})
    return info


def base_segments(B) -> np.ndarray:
    j = np.argmax(B.W, axis=1)
    return np.array([body.JOINT_SEGMENT[body.JOINTS[k]] for k in j])


def hides_of(B, inside: np.ndarray, margin: float = 0.003) -> list[str]:
    seg = base_segments(B)
    out = []
    for s in BODY_SEGMENTS:
        on = seg == s
        if on.sum() > 20 and (inside[on] > margin).all():
            out.append(s)
    return out


def item(slot: str, iid: str, build: str, nodes: list[glb.Node], hides: list[str], extra: dict | None = None) -> None:
    name = f"{slot}-{iid}_{build}.glb"
    write(name, nodes)
    tints = []
    mats = {p.material.name for n in nodes for p in n.primitives}
    if any(m.startswith("tint_a") for m in mats):
        tints.append("tint_a")
    if any(m.startswith("tint_b") for m in mats):
        tints.append("tint_b")
    plain = sorted({n.name.split("~")[0] for n in nodes})
    tris = sum(n.triangles for n in nodes if "~" not in n.name)
    res = {"file": f"models/explorer/{name}", "tints": tints, "nodes": plain, "hides": hides, "triangles": tris}
    if extra:
        res.update(extra)
    result["items"][iid] = res
    print("ITEM", slot, iid, build, tris, round(time.time() - t0, 1), flush=True)


def want(iid: str) -> bool:
    return only is None or iid in only


if kind == "figure":
    import figure
    fig = arg
    nodes, bd, info = figure.figure_nodes(fig)
    # Each face choice is drawn alone, so each has its own budget.
    face_budget = {"face-eyes": 4500, "face-beard": 9000, "face-brows": 4000, "face-glasses": 2400, "face-earrings": 2400}
    capped = []
    for n in nodes:
        cap = next((b for k, b in face_budget.items() if n.name.startswith(k + "-")), None)
        capped += lod.to_budget([n], cap) if cap else [n]
    nodes = capped
    write(f"figure_{fig}.glb", nodes)
    f = body.FIGURE[fig]
    chosen = {f"face-{k}-{v}" for k, v in f.face.items() if v}
    tris = sum(n.triangles for n in nodes if (n.name in chosen if n.name.startswith("face-") else
                                              n.name not in ("hand_grip_r", "hand_hold_r") and not n.name.startswith("hair")))
    result["figure"] = {"triangles": tris}
    # The build's joints and grips (from its own body, the same for every Figure of the build).
    J = {k: [round(float(x), 4) for x in v] for k, v in bd.joints.items()}
    grips = {}
    verts = np.unique(figure.body_tris()[0])
    for hand in ("grip", "hold"):
        b2 = body.make_body(f.build, hand=hand)
        wr = b2.joints["wrist_r"]
        on = verts[np.argmax(b2.weights[verts], axis=1) == body.JOINT_INDEX["wrist_r"]]
        p = b2.coords[on]
        fingers = p[np.linalg.norm(p - wr, axis=1) > 0.06]
        grips[hand] = [round(float(x), 4) for x in fingers.mean(axis=0)]
    result["build"] = {"build": f.build, "height": round(float(bd.height), 3), "joints": J,
                       "legLength": round(float(bd.joints["hip_l"][1]), 4), "grips": grips}

elif kind == "hair":
    import hair
    import figure
    fig = arg
    nodes, bd, info = figure.figure_nodes(fig)
    head = hair.make_head(fig, bd)
    for sid, _name in hair.STYLES:
        if not want(sid):
            continue
        hn = hair.hair_nodes(fig, sid, bd, head)
        hn = lod.to_budget(hn, BUDGET["hair"])
        write(f"hair-{sid}_{fig}.glb", hn)
        result["items"][sid] = {"file": f"models/explorer/hair-{sid}_{fig}.glb",
                                "triangles": max(n.triangles for n in hn)}
        print("HAIR", fig, sid, round(time.time() - t0, 1), flush=True)

elif kind == "top":
    import accessories as acc
    import garments
    build = arg
    B = cloth.base(build)
    for tid, spec in garments.TOP_SPECS.items():
        if not want(tid):
            continue
        items, g = garments.top_items(B, tid)
        nodes = lod.to_budget(cloth.nodes_for(B, items), BUDGET["top"])
        covers = []
        if spec.skirt and tid in ("dress", "sundress", "maxidress"):
            covers.append("bottom")
        if spec.sleeve is not None and spec.sleeve >= 0.95:
            covers.append("wrist")
        item("top", tid, build, nodes, hides_of(B, g.inside), {"covers": covers})
        np.save(os.path.join(CACHE, f"off_{build}_{tid}.npy"), acc.top_offset(B, tid, items, g))

elif kind == "bottom":
    import garments
    build = arg
    B = cloth.base(build)
    for bid, spec in garments.BOTTOM_SPECS.items():
        if not want(bid):
            continue
        items = garments.bottom_items(B, bid)
        nodes = lod.to_budget(cloth.nodes_for(B, items), BUDGET["bottom"])
        if spec.length is None:
            hides = []
        else:
            g = garments.make_bottom(B, spec)
            hides = hides_of(B, g.inside)
        item("bottom", bid, build, nodes, hides)

elif kind == "shoes":
    import shoes
    build = arg
    FB = cloth.base(build, part="feet")
    for sid, spec in shoes.SHOE_SPECS.items():
        if not want(sid):
            continue
        items = shoes.shoe_items(FB, sid)
        nodes = lod.to_budget(cloth.nodes_for(FB, items), BUDGET["shoes"])
        F = shoes.feet(FB)
        along, across = shoes.foot_fields(FB, F)
        inside = shoes.upper_inside(FB, spec, along, across, F) if not (spec.straps or spec.toe_post) else -np.ones(len(FB.coords))
        hides = [h for h in hides_of(FB, inside) if h.startswith("foot")]
        item("shoes", sid, build, nodes, hides)

elif kind == "headwear":
    import hats
    build = arg
    for hid, (name, fn, hair_mode) in hats.HATS.items():
        if not want(hid):
            continue
        nodes = lod.to_budget(hats.hat_nodes(build, hid), BUDGET["headwear"])
        covers = ["earrings"] if hid in ("headscarf", "trapper") else []
        item("headwear", hid, build, nodes, [], {"hair": hair_mode, "covers": covers})

elif kind in ("neckwear", "bag"):
    import accessories as acc
    import garments
    build = arg
    B = cloth.base(build)
    table = acc.NECKWEAR if kind == "neckwear" else acc.BAGS
    supports = {}
    for cls, tops in acc.TOP_CLASS.items():
        offs = []
        for t in tops:
            path = os.path.join(CACHE, f"off_{build}_{t}.npy")
            if os.path.exists(path):
                offs.append(np.load(path))
            else:
                items, g = garments.top_items(B, t)
                o = acc.top_offset(B, t, items, g)
                np.save(path, o)
                offs.append(o)
        supports[cls] = acc.support_from(B, offs)
    bare = B.coords + B.normals * 0.0015
    for iid, entry in table.items():
        if not want(iid):
            continue
        fn = entry[1]
        plain = lod.to_budget(acc.piece_nodes(B, fn, bare), BUDGET[kind])
        nodes = list(plain)
        if not (kind == "neckwear" and iid == "choker"):
            for cls, tops in acc.TOP_CLASS.items():
                var = lod.to_budget(acc.piece_nodes(B, fn, supports[cls]), BUDGET[kind])
                for t in tops:
                    nodes += [glb.Node(f"{n.name}~{t}", n.origin, n.primitives) for n in var]
        item(kind, iid, build, nodes, [])

elif kind == "wrist":
    import accessories as acc
    build = arg
    for wid in acc.WRIST:
        if not want(wid):
            continue
        nodes = lod.to_budget(acc.wrist_nodes(build, wid), BUDGET["wrist"])
        item("wrist", wid, build, nodes, [])

elif kind == "gloves":
    import accessories as acc
    build = arg
    for gid in acc.GLOVES:
        if not want(gid):
            continue
        nodes = lod.to_budget(acc.glove_nodes(build, gid), BUDGET["gloves"])
        hides = []
        for hand, names in (("relaxed", ("hand_l", "hand_r")), ("grip", ("hand_grip_r",)), ("hold", ("hand_hold_r",))):
            HB = cloth.base(build, hand=hand, part="hands")
            ins = acc.glove_inside(HB, gid)
            hs = hides_of(HB, ins, 0.002)
            for nm in names:
                seg = "hand_r" if nm != "hand_l" else "hand_l"
                if seg in hs:
                    hides.append(nm)
        covers = ["wrist"] if acc.GLOVES[gid][2] >= 0.05 else []
        item("gloves", gid, build, nodes, hides, {"covers": covers})

result["seconds"] = round(time.time() - t0, 1)
with open(result_path, "w") as fh:
    json.dump(result, fh)
print("DONE", kind, arg, result["seconds"])
