"""
python3 build_all.py [--only <prefix,...>] [--no-sprites] [--jobs N]

Builds every model in the catalogue (the road fleet, the super sports cars, the venues' vehicles
and the venues), in parallel Blender processes:

1. `build_job.py` writes each model's GLB and distance copy to `out/raw/` and its measurements
   to `out/meta/`;
2. `compress.mjs` quantizes and Meshopt-compresses them into `public/explore/models/`;
3. `render_job.py` renders the map sprites as 4x masters, which `downscale.mjs` writes at 2x and
   1x into `assets/sprites/` (and the venues' tool icons into `assets/icons/`);
4. `manifest.py` adds every model to `public/explore/manifest.json`.
"""
from __future__ import annotations

import argparse
import os
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
OUT = os.path.join(HERE, "out")
NPM = os.path.join(OUT, "npm")
sys.path.insert(0, HERE)


def names() -> list[str]:
    import catalogue  # noqa: E402  (plain Python: no Blender needed for the lists)

    return catalogue.everything()


def chunks(items: list[str], n: int) -> list[list[str]]:
    return [items[i::n] for i in range(n) if items[i::n]]


def blender(script: str, items: list[str]) -> None:
    cmd = ["blender", "-b", "--factory-startup", "-P", os.path.join(HERE, script), "--", OUT, *items]
    r = subprocess.run(cmd, capture_output=True, text=True)
    lines = [l for l in r.stdout.splitlines() if l.startswith(("BUILT", "RENDERED", "FAILED"))]
    print("\n".join(lines), flush=True)
    if r.returncode != 0:
        print(r.stdout[-4000:], r.stderr[-4000:], flush=True)
        raise SystemExit(f"{script} failed")


def ensure_npm() -> None:
    import shutil

    os.makedirs(NPM, exist_ok=True)
    shutil.copy(os.path.join(HERE, "compress.mjs"), os.path.join(NPM, "compress.mjs"))
    if os.path.isdir(os.path.join(NPM, "node_modules", "@gltf-transform")):
        return
    os.makedirs(NPM, exist_ok=True)
    subprocess.run(["npm", "init", "-y"], cwd=NPM, check=True, capture_output=True)
    subprocess.run(["npm", "i", "@gltf-transform/core@4", "@gltf-transform/extensions@4",
                    "@gltf-transform/functions@4", "meshoptimizer"], cwd=NPM, check=True)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", default="")
    ap.add_argument("--jobs", type=int, default=max(1, (os.cpu_count() or 4) - 2))
    ap.add_argument("--no-sprites", action="store_true")
    ap.add_argument("--stage", default="build,compress,sprites,manifest")
    args = ap.parse_args()
    items = names()
    if args.only:
        pre = tuple(args.only.split(","))
        items = [n for n in items if n.startswith(pre)]
    stages = set(args.stage.split(","))
    print(f"{len(items)} models", flush=True)
    if "build" in stages:
        with ThreadPoolExecutor(args.jobs) as ex:
            list(ex.map(lambda c: blender("build_job.py", c), chunks(items, args.jobs * 2)))
    if "compress" in stages:
        ensure_npm()
        for group in ("vehicles", "buildings", "rides"):
            src = os.path.join(OUT, "raw", group)
            if os.path.isdir(src):
                subprocess.run(["node", os.path.join(NPM, "compress.mjs"), src,
                                os.path.join(ROOT, "public", "explore", "models", group)], check=True, cwd=NPM)
    if "sprites" in stages and not args.no_sprites:
        import catalogue

        drawn = [n for n in items if catalogue.has_sprite(n)]
        with ThreadPoolExecutor(max(1, args.jobs // 2)) as ex:
            list(ex.map(lambda c: blender("render_job.py", c), chunks(drawn, max(1, args.jobs // 2) * 2)))
        import json

        with open(os.path.join(OUT, "icons.json"), "w") as f:
            json.dump(catalogue.icons(), f)
        subprocess.run(["node", os.path.join(HERE, "downscale.mjs"), os.path.join(OUT, "sprites4x"), ROOT],
                       check=True, cwd=ROOT)
    if "manifest" in stages:
        subprocess.run([sys.executable, os.path.join(HERE, "manifest.py"), OUT, ROOT, *items], check=True)


if __name__ == "__main__":
    main()
