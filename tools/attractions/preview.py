"""
blender -b -P preview.py -- <out.png> <kind:name> [more...]: studio shots of models as they are
built, before export (Eevee, two views each), to check them by eye.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy  # noqa: E402
from mathutils import Vector  # noqa: E402

from lib import core  # noqa: E402
import catalogue  # noqa: E402


def shoot(out: str, objs, views=((35, 28), (215, 22))):
    sc = bpy.context.scene
    sc.render.engine = "BLENDER_EEVEE"
    sc.view_settings.view_transform = "Standard"
    mn, mx = core.bounds(objs)
    ctr = (mn + mx) / 2
    size = (mx - mn).length
    w = bpy.data.worlds.new("w")
    sc.world = w
    w.use_nodes = True
    w.node_tree.nodes["Background"].inputs[0].default_value = (0.75, 0.8, 0.86, 1)
    w.node_tree.nodes["Background"].inputs[1].default_value = 0.9
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy = 3.5
    sun.rotation_euler = (math.radians(40), 0, math.radians(-30))
    sc.collection.objects.link(sun)
    ground = core.box((size * 4, size * 4, 0.01), at=(ctr.x, ctr.y, mn.z - 0.006), m=core.mat("ground_prev", "#9aa0a3", 0.9))
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    sc.collection.objects.link(cam)
    sc.camera = cam
    cam.data.lens = 50
    sc.render.resolution_x = 1000
    sc.render.resolution_y = 700
    base, ext = os.path.splitext(out)
    for k, (az, el) in enumerate(views):
        d = Vector((math.cos(math.radians(az)) * math.cos(math.radians(el)),
                    math.sin(math.radians(az)) * math.cos(math.radians(el)), math.sin(math.radians(el))))
        cam.location = ctr + d * size * 1.25
        cam.rotation_euler = (-d).to_track_quat("-Z", "Y").to_euler()
        sc.render.filepath = f"{base}_{k}{ext}"
        bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(ground)


def main():
    argv = sys.argv[sys.argv.index("--") + 1:]
    out, names = argv[0], argv[1:]
    for i, name in enumerate(names):
        core.reset()
        built = catalogue.build(name)
        objs = [built.model, *built.wheels.values(), *built.extra_nodes.values()]
        print("TRIANGLES", name, core.triangles(objs))
        b, e = os.path.splitext(out)
        shoot(f"{b}_{i}{e}", objs)


main()
