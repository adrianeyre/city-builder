"""blender -b -P export_test.py -- <figure> <out.glb>: the bare body of a Figure as a GLB."""
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import body  # noqa: E402
import figure  # noqa: E402
import glb  # noqa: E402

args = sys.argv[sys.argv.index("--") + 1:]
t = time.time()
nodes, bd, _ = figure.figure_nodes(args[0])
info = glb.write(args[1], nodes, {"joints": body.JOINTS})
print("WROTE", info, round(time.time() - t, 1), "s")
print("JOINTS", {k: [round(float(x), 4) for x in v] for k, v in bd.joints.items()})
