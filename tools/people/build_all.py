"""
python3 build_all.py [--jobs N] [--only kind,kind] [--no-compress]

Builds every person's art: each Figure, every hair style on every Figure and every Outfit style
for every build, as parallel Blender jobs (build_job.py), then compresses the GLBs into
public/explore/models/explorer and rewrites the manifest's `explorer` section to match.
Run `npx prettier --write public/explore/manifest.json` afterwards.
"""
from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
OUT = os.path.join(HERE, "out", "build")
RAW = os.path.join(OUT, "models")
RESULTS = os.path.join(OUT, "results")
DEST = os.path.join(ROOT, "public", "explore", "models", "explorer")
MANIFEST = os.path.join(ROOT, "public", "explore", "manifest.json")
NPM = os.path.join(HERE, "out", "npm")

FIGURES = ["ana", "mei", "sam", "priya", "kofi", "jonah", "yuki", "rosa", "amara", "tomas", "malik", "arthur"]
BUILDS = ["slim", "average", "sturdy", "petite", "tall", "broad"]
PHASE1 = ["top", "bottom", "shoes", "headwear", "wrist", "gloves"]
PHASE2 = ["neckwear", "bag"]  # these lie over the tops, so they need the tops' surfaces first
SLOTS = ["top", "bottom", "shoes", "headwear", "neckwear", "bag", "wrist", "gloves"]

# Names for the styles (the manifest's own names are kept for those it already lists).
NAMES = {
    "top": {
        "longsleeve": "Long-sleeve tee", "henley": "Henley", "breton": "Breton stripe", "rugby": "Rugby shirt",
        "flannel": "Flannel shirt", "sweatshirt": "Sweatshirt", "ziphoodie": "Zip hoodie", "tracktop": "Track top",
        "windbreaker": "Windbreaker", "raincoat": "Raincoat", "trench": "Trench coat", "parka": "Parka",
        "peacoat": "Peacoat", "gilet": "Quilted gilet", "waistcoat": "Shirt and waistcoat", "labcoat": "Lab coat",
        "halter": "Halter top", "boatneck": "Boat-neck top", "sundress": "Sundress", "maxidress": "Maxi dress",
    },
    "bottom": {
        "widelegs": "Wide-leg trousers", "flares": "Flares", "skinny": "Skinny jeans", "bootcut": "Bootcut jeans",
        "trackpants": "Track pants", "bermuda": "Bermuda shorts", "running": "Running shorts",
        "boardshorts": "Board shorts", "mini": "Mini skirt", "midi": "Midi skirt", "maxi": "Maxi skirt",
        "wrapskirt": "Wrap skirt", "kilt": "Kilt", "dungarees": "Dungarees",
    },
    "shoes": {
        "canvas": "Canvas pumps", "platforms": "Platform trainers", "brogues": "Brogues", "heels": "Heels",
        "flats": "Ballet flats", "ankleboots": "Ankle boots", "hikers": "Hiking boots", "cowboy": "Cowboy boots",
        "flipflops": "Flip-flops", "mules": "Mules", "clogs": "Clogs", "skate": "Skate shoes",
    },
}
FACE_NAMES = {
    "glasses": {"hexagon": "Hexagonal", "wayfarer": "Wayfarers", "halfmoon": "Half-moon readers", "shield": "Shield shades"},
    "earrings": {"drops": "Teardrops", "chandelier": "Chandeliers", "climbers": "Ear climbers", "tassels": "Tassels"},
}


def run(job: tuple[str, str], only: str = "") -> dict:
    kind, arg = job
    res = os.path.join(RESULTS, f"{kind}_{arg}.json")
    log = os.path.join(OUT, "logs", f"{kind}_{arg}.log")
    cmd = ["blender", "-b", "--factory-startup", "-P", os.path.join(HERE, "build_job.py"), "--", kind, arg, RAW, res]
    if only:
        cmd.append(only)
    t = time.time()
    with open(log, "w") as fh:
        p = subprocess.run(cmd, stdout=fh, stderr=subprocess.STDOUT, env={**os.environ, "OMP_NUM_THREADS": "1"})
    ok = p.returncode == 0 and os.path.exists(res)
    print(f"{'ok ' if ok else 'FAILED'} {kind:9s} {arg:8s} {time.time() - t:6.1f}s", flush=True)
    if not ok:
        raise RuntimeError(f"{kind} {arg} failed: see {log}")
    with open(res) as fh:
        return json.load(fh)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--jobs", type=int, default=max(1, (os.cpu_count() or 4) - 2))
    ap.add_argument("--only", default="", help="kinds to build (figure,hair,top,...); the rest are read from earlier results")
    ap.add_argument("--no-compress", action="store_true")
    a = ap.parse_args()
    for d in (RAW, RESULTS, os.path.join(OUT, "logs")):
        os.makedirs(d, exist_ok=True)
    kinds = set(a.only.split(",")) if a.only else {"figure", "hair", *PHASE1, *PHASE2}
    phase1 = [("figure", f) for f in FIGURES if "figure" in kinds] + [("hair", f) for f in FIGURES if "hair" in kinds]
    phase1 += [(k, b) for k in PHASE1 for b in BUILDS if k in kinds]
    phase2 = [(k, b) for k in PHASE2 for b in BUILDS if k in kinds]
    t0 = time.time()
    with ThreadPoolExecutor(a.jobs) as ex:
        # The slowest first, so the pool stays busy to the end.
        order = sorted(phase1, key=lambda j: {"hair": 0, "top": 1, "figure": 2}.get(j[0], 3))
        list(ex.map(run, order))
        list(ex.map(run, phase2))
    print(f"built in {time.time() - t0:.0f}s")
    results = {}
    for kind in ["figure", "hair", *SLOTS]:
        for arg in FIGURES if kind in ("figure", "hair") else BUILDS:
            path = os.path.join(RESULTS, f"{kind}_{arg}.json")
            with open(path) as fh:
                results[(kind, arg)] = json.load(fh)
    if not a.no_compress:
        compress()
    write_manifest(results)


def compress() -> None:
    if not os.path.exists(os.path.join(NPM, "node_modules", "@gltf-transform", "functions")):
        os.makedirs(NPM, exist_ok=True)
        subprocess.run(["npm", "init", "-y"], cwd=NPM, check=True, stdout=subprocess.DEVNULL)
        subprocess.run(["npm", "install", "--no-audit", "--no-fund", "@gltf-transform/core@4.5.1",
                        "@gltf-transform/extensions@4.5.1", "@gltf-transform/functions@4.5.1", "meshoptimizer@0.22.0"],
                       cwd=NPM, check=True)
    shutil.copy(os.path.join(HERE, "compress.mjs"), NPM)
    # Several node processes, one per slice of the files.
    files = sorted(f for f in os.listdir(RAW) if f.endswith(".glb"))
    n = 8
    slices = [os.path.join(OUT, f"slice{i}") for i in range(n)]
    for i, d in enumerate(slices):
        shutil.rmtree(d, ignore_errors=True)
        os.makedirs(d)
        for f in files[i::n]:
            os.link(os.path.join(RAW, f), os.path.join(d, f))
    procs = [subprocess.Popen(["node", os.path.join(NPM, "compress.mjs"), d, DEST], stdout=subprocess.DEVNULL)
             for d in slices]
    for p in procs:
        if p.wait() != 0:
            raise RuntimeError("compress failed")
    for d in slices:
        shutil.rmtree(d)
    print(f"compressed {len(files)} files into {DEST}")


def write_manifest(results: dict) -> None:
    sys.path.insert(0, HERE)
    with open(MANIFEST) as fh:
        manifest = json.load(fh)
    ex = manifest["explorer"]
    # Builds: joints, leg length and grips from the new bodies.
    for f in FIGURES:
        b = results[("figure", f)]["build"]
        entry = ex["builds"][b["build"]]
        entry.update({"height": b["height"], "joints": b["joints"], "legLength": b["legLength"], "grips": b["grips"]})
    for fig in ex["figures"]:
        fig["triangles"] = results[("figure", fig["id"])]["figure"]["triangles"]
    # Hair: the styles in the generator's order, keeping the manifest's names.
    names = {h["id"]: h["name"] for h in ex["hair"]}
    styles = _styles()
    ex["hair"] = [{
        "id": sid,
        "name": names.get(sid, name),
        "files": {f: results[("hair", f)]["items"][sid]["file"] for f in FIGURES},
        "triangles": {f: results[("hair", f)]["items"][sid]["triangles"] for f in FIGURES},
    } for sid, name in styles]
    # Outfit styles.
    old = {slot: {s["id"]: s for s in ex["slots"].get(slot, [])} for slot in SLOTS}
    tables = _tables()
    for slot in SLOTS:
        ids = list(results[(slot, BUILDS[0])]["items"].keys())
        out = []
        for sid in ids:
            per = {b: results[(slot, b)]["items"][sid] for b in BUILDS}
            first = per[BUILDS[0]]
            name = old[slot].get(sid, {}).get("name") or NAMES.get(slot, {}).get(sid) or tables.get(slot, {}).get(sid) or sid
            entry = {
                "id": sid,
                "name": name,
                "files": {b: per[b]["file"] for b in BUILDS},
                "tints": first["tints"],
                "nodes": sorted({n for b in BUILDS for n in per[b]["nodes"]}),
                "hides": {b: per[b]["hides"] for b in BUILDS},
                "triangles": {b: per[b]["triangles"] for b in BUILDS},
            }
            if first.get("covers"):
                entry["covers"] = first["covers"]
            if slot == "headwear" and first.get("hair", "hat") != "hat":
                entry["hair"] = first["hair"]
            out.append(entry)
        ex["slots"][slot] = out
    # The face's new glasses and earrings.
    for feature, add in FACE_NAMES.items():
        have = {o["id"] for o in ex["face"][feature]}
        ex["face"][feature] += [{"id": k, "name": v} for k, v in add.items() if k not in have]
    with open(MANIFEST, "w") as fh:
        json.dump(manifest, fh, indent=2, ensure_ascii=False)
        fh.write("\n")
    print("wrote", MANIFEST)


def _styles() -> list[tuple[str, str]]:
    """hair.STYLES without importing hair.py (which needs Blender)."""
    import ast
    src = open(os.path.join(HERE, "hair.py")).read()
    tree = ast.parse(src)
    for node in tree.body:
        if isinstance(node, ast.Assign) and getattr(node.targets[0], "id", "") == "STYLES":
            return ast.literal_eval(node.value)
    raise RuntimeError("no STYLES in hair.py")


def _tables() -> dict[str, dict[str, str]]:
    """The names in hats.py's and accessories.py's tables (the first string of each entry)."""
    import ast
    out: dict[str, dict[str, str]] = {}
    for file, var, slot in (("hats.py", "HATS", "headwear"), ("accessories.py", "NECKWEAR", "neckwear"),
                            ("accessories.py", "BAGS", "bag"), ("accessories.py", "WRIST", "wrist"),
                            ("accessories.py", "GLOVES", "gloves")):
        tree = ast.parse(open(os.path.join(HERE, file)).read())
        for node in tree.body:
            target = node.targets[0] if isinstance(node, ast.Assign) else node.target if isinstance(node, ast.AnnAssign) else None
            if getattr(target, "id", "") == var and isinstance(node.value, ast.Dict):
                names = {}
                for k, v in zip(node.value.keys, node.value.values):
                    if isinstance(k, ast.Constant) and isinstance(v, ast.Tuple) and isinstance(v.elts[0], ast.Constant):
                        names[k.value] = v.elts[0].value
                out[slot] = names
    return out


if __name__ == "__main__":
    main()
