"""blender -b -P montage.py -- out.png [crop=x0,y0,x1,y1 (fractions, top-left origin)] [cols=N] in1.png in2.png ..."""
import sys

import bpy
import numpy as np

args = sys.argv[sys.argv.index("--") + 1:]
out = args[0]
crop = (0.0, 0.0, 1.0, 1.0)
cols = 0
files = []
for a in args[1:]:
    if a.startswith("crop="):
        crop = tuple(float(x) for x in a[5:].split(","))
    elif a.startswith("cols="):
        cols = int(a[5:])
    else:
        files.append(a)
tiles = []
for f in files:
    im = bpy.data.images.load(f)
    w, h = im.size
    px = np.array(im.pixels[:], dtype=np.float32).reshape(h, w, 4)[::-1]  # top row first
    x0, y0, x1, y1 = int(crop[0] * w), int(crop[1] * h), int(crop[2] * w), int(crop[3] * h)
    tiles.append(px[y0:y1, x0:x1])
cols = cols or len(tiles)
rows = (len(tiles) + cols - 1) // cols
th, tw = tiles[0].shape[:2]
canvas = np.ones((rows * th, cols * tw, 4), dtype=np.float32)
for i, t in enumerate(tiles):
    r, c = divmod(i, cols)
    canvas[r * th:r * th + t.shape[0], c * tw:c * tw + t.shape[1]] = t
canvas = canvas[::-1]
img = bpy.data.images.new("montage", cols * tw, rows * th, alpha=True)
img.pixels = canvas.ravel()
img.filepath_raw = out
img.file_format = "PNG"
img.save()
