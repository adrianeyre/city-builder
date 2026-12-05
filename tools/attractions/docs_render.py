"""
blender -b -P docs_render.py -- <out dir> <kind>:<glb>:<name> [...]: the docs' Explore pictures
(`docs/images/explore-models/<name>.png`, made WebP by `docs_images.mjs`): each model as Explore
draws it, 900 x 600, seen from the front three-quarters and above on a plain floor (grey for a
vehicle, green for a Building or venue), lit by the sprites' warm sun and sky.

`kind` is `vehicle` or `building`.
"""
import math
import os
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import core, sprite  # noqa: E402

FLOORS = {"vehicle": (0.62, 0.62, 0.62), "building": (0.36, 0.52, 0.32)}


def floor(colour, size):
    me = bpy.data.meshes.new("floor")
    s = size
    me.from_pydata([(-s, -s, 0), (s, -s, 0), (s, s, 0), (-s, s, 0)], [], [(0, 1, 2, 3)])
    o = bpy.data.objects.new("floor", me)
    bpy.context.scene.collection.objects.link(o)
    m = bpy.data.materials.new("floor")
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*colour, 1)
    b.inputs["Roughness"].default_value = 0.95
    me.materials.append(m)
    return o


def render(kind, glb, out, samples):
    core.reset()
    sc = sprite.setup_scene(samples)
    sc.render.film_transparent = False
    sc.render.image_settings.color_mode = "RGB"
    objs = sprite._import(glb)
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    lo = Vector((1e9, 1e9, 1e9))
    hi = Vector((-1e9, -1e9, -1e9))
    for o in objs:
        if o.type != "MESH":
            continue
        ev = o.evaluated_get(dg)
        me = ev.to_mesh()
        for v in me.vertices:
            p = o.matrix_world @ v.co
            lo = Vector(map(min, lo, p))
            hi = Vector(map(max, hi, p))
        ev.to_mesh_clear()
    centre = (lo + hi) / 2
    size = hi - lo
    radius = max(size.length / 2, 0.5)
    if kind == "building":
        # A venue is framed on its ground (its tall parts may leave the top of the picture), aimed
        # a little above the ground.
        radius = math.hypot(size.x, size.y) / 2
        centre.z = lo.z + min(size.z, radius) * 0.2
    floor(FLOORS[kind], radius * 30).location = (centre.x, centre.y, lo.z - 0.002)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    sc.collection.objects.link(cam)
    cam.data.lens = 50
    cam.data.sensor_fit = "HORIZONTAL"
    cam.data.clip_start = 0.05
    cam.data.clip_end = radius * 80
    # From the front-left three-quarters (glTF +x is the vehicle's front), 30 degrees up; a
    # Building from its map corner.
    az = math.radians(-35 if kind == "vehicle" else -135 + 90)
    el = math.radians(30 if kind == "vehicle" else 35)
    look = Vector((math.cos(el) * math.cos(az), math.cos(el) * math.sin(az), math.sin(el)))
    # Far enough for the bounding sphere to fill about three-quarters of the 36 mm sensor's width.
    fov = 2 * math.atan(36 / 2 / cam.data.lens)
    dist = radius / math.sin(fov / 2) * (1.3 if kind == "vehicle" else 1.05)
    cam.location = centre + look * dist
    cam.rotation_euler = (-look).to_track_quat("-Z", "Y").to_euler()
    sc.camera = cam
    sc.render.resolution_x = 900
    sc.render.resolution_y = 600
    sc.render.resolution_percentage = 100
    sc.render.filepath = out
    bpy.ops.render.render(write_still=True)


def main():
    argv = sys.argv[sys.argv.index("--") + 1:]
    out, jobs = argv[0], argv[1:]
    samples = int(os.environ.get("SAMPLES", "40"))
    os.makedirs(out, exist_ok=True)
    for job in jobs:
        kind, glb, name = job.split("|")
        render(kind, glb, os.path.join(out, name + ".png"), samples)
        print("DOCS", name, flush=True)


if __name__ == "__main__":
    main()
