"""
Map sprites rendered from a model's GLB, by the art bible's rules: an orthographic camera at the
2:1 dimetric angle (Blender rotation X 60, Y 0, Z 45), one Blender unit a tile, lit by a warm key
light from the screen's top-left with a cool sky fill and ambient occlusion, rendered with Cycles
at 4x and written as a transparent PNG master (`render.mjs` downscales it to 2x and 1x).

The canvas is the footprint's full width ((w + h) * 64 px at 1x) and as tall as the model, so the
footprint's bottom corner sits on the canvas's bottom edge, w * 64 px from its left at 1x.
"""
from __future__ import annotations

import math

import bpy
from mathutils import Matrix, Vector

METRES_PER_TILE = 13.0
SCALE = 4  # master scale
PX_PER_BU = 128 / math.sqrt(2) * SCALE

RIGHT = Vector((math.sqrt(0.5), math.sqrt(0.5), 0))
TURN_SIGN = -1
UP = Vector((-0.5 * math.sqrt(0.5), 0.5 * math.sqrt(0.5), math.sqrt(3) / 2))


def _import(path: str) -> list[bpy.types.Object]:
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    return [o for o in bpy.data.objects if o not in before]


def setup_scene(samples: int = 96) -> bpy.types.Scene:
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    try:
        sc.cycles.denoiser = "OPENIMAGEDENOISE"
    except TypeError:
        pass
    sc.cycles.max_bounces = 6
    sc.render.film_transparent = True
    sc.view_settings.view_transform = "Standard"
    sc.view_settings.look = "None"
    sc.view_settings.exposure = 0
    sc.render.image_settings.file_format = "PNG"
    sc.render.image_settings.color_mode = "RGBA"
    sc.render.image_settings.color_depth = "8"
    w = bpy.data.worlds.new("sky")
    sc.world = w
    w.use_nodes = True
    bg = w.node_tree.nodes["Background"]
    bg.inputs[0].default_value = (0.62, 0.72, 0.86, 1)
    bg.inputs[1].default_value = 0.42
    sun = bpy.data.objects.new("key", bpy.data.lights.new("key", "SUN"))
    sun.data.energy = 4.2
    sun.data.color = (1.0, 0.94, 0.85)
    sun.data.angle = math.radians(6)
    # From the screen's top-left (world -x), high: shadows fall to the bottom-right.
    sun.rotation_euler = (0, math.radians(-50), 0)
    sun.rotation_euler = Vector((0, 0, 1)).rotation_difference(Vector((-0.70, 0.30, 0.62)).normalized()).to_euler()
    sc.collection.objects.link(sun)
    return sc


def render(glb: str, footprint: tuple[int, int], out: str, turns: int = 0, samples: int = 96,
           ground_metres: float = METRES_PER_TILE, catcher: bool = False) -> tuple[int, int]:
    """Renders `glb` (footprint w x h tiles) turned `turns` quarter turns clockwise, to `out`."""
    from . import core

    core.reset()
    sc = setup_scene(samples)
    objs = _import(glb)
    root = bpy.data.objects.new("root", None)
    sc.collection.objects.link(root)
    for o in objs:
        if o.parent is None:
            o.parent = root
    w, h = footprint
    s = 1 / ground_metres
    # glTF import puts city x on +X and city y on -Y; the footprint spans X 0..w, Y -h..0 tiles.
    # A quarter turn clockwise on the map (seen from above, x right-down, y left-down).
    W, H = (h, w) if turns % 2 else (w, h)
    m = (Matrix.Translation((W / 2, -H / 2, 0))
         @ Matrix.Rotation(TURN_SIGN * math.pi / 2 * (turns % 4), 4, "Z")
         @ Matrix.Translation((-w / 2, h / 2, 0))
         @ Matrix.Diagonal((s, s, s, 1)))
    root.matrix_world = m
    bpy.context.view_layer.update()
    pts = []
    dg = bpy.context.evaluated_depsgraph_get()
    for o in objs:
        if o.type != "MESH":
            continue
        ev = o.evaluated_get(dg)
        me = ev.to_mesh()
        for v in me.vertices:
            pts.append(o.matrix_world @ v.co)
        ev.to_mesh_clear()
    top = max(max(UP.dot(p) for p in pts), 0.0)
    if catcher:
        import bmesh as _bm
        from . import core as _c
        bm = _bm.new()
        _bm.ops.create_grid(bm, x_segments=1, y_segments=1, size=0.5)
        plane = _c.obj_from_bmesh('catcher', bm, [])
        plane.scale = (W, H, 1)
        plane.location = (W / 2, -H / 2, 0.0005)
        plane.is_shadow_catcher = True
    bottom = UP.dot(Vector((W, -H, 0)))
    left = RIGHT.dot(Vector((0, -H, 0)))
    width_px = (W + H) * 64 * SCALE
    height_px = int(math.ceil((top - bottom) * PX_PER_BU)) + 2 * SCALE
    height_px += (-height_px) % SCALE  # whole pixels at 1x
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    sc.collection.objects.link(cam)
    cam.data.type = "ORTHO"
    cam.data.sensor_fit = "HORIZONTAL"
    cam.data.ortho_scale = width_px / PX_PER_BU
    cam.rotation_euler = (math.radians(60), 0, math.radians(45))
    cam.data.clip_start = 0.01
    cam.data.clip_end = 500
    cx = left + (W + H) * math.sqrt(0.5) / 2
    cy = bottom + height_px / PX_PER_BU / 2
    look = cam.rotation_euler.to_matrix() @ Vector((0, 0, -1))
    centre = RIGHT * cx + UP * cy
    cam.location = centre - look * 200
    sc.camera = cam
    sc.render.resolution_x = width_px
    sc.render.resolution_y = height_px
    sc.render.resolution_percentage = 100
    sc.render.filepath = out
    bpy.ops.render.render(write_still=True)
    return width_px, height_px
