"""Blender helpers: meshes from arrays, a studio scene and renders (for previews and sprites)."""
from __future__ import annotations

import math

import bpy
import numpy as np
from mathutils import Vector


def clear_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def mesh_object(name: str, coords: np.ndarray, polys: list[tuple[int, ...]], colours: np.ndarray | None = None,
                materials: list[bpy.types.Material] | None = None, poly_material: list[int] | None = None,
                smooth: bool = True, normals: np.ndarray | None = None) -> bpy.types.Object:
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(map(float, c)) for c in coords], [], [tuple(p) for p in polys])
    me.update()
    if smooth:
        me.shade_smooth()
    if normals is not None:
        me.normals_split_custom_set_from_vertices([tuple(map(float, n)) for n in normals])
    if colours is not None:
        attr = me.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
        c = np.ones((len(coords), 4), dtype=np.float32)
        c[:, :3] = colours[:, :3]
        attr.data.foreach_set("color", c.ravel())
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    if materials:
        for m in materials:
            me.materials.append(m)
        if poly_material is not None:
            me.polygons.foreach_set("material_index", np.array(poly_material, dtype=np.int32))
    return ob


def vc_material(name: str, rough: float = 0.5, sss: float = 0.0, metal: float = 0.0, alpha: float = 1.0,
                emission: float = 0.0, coat: float = 0.0, sheen: float = 0.0) -> bpy.types.Material:
    """A principled material coloured by the vertex colours."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    p = nt.nodes["Principled BSDF"]
    attr = nt.nodes.new("ShaderNodeVertexColor")
    attr.layer_name = "Col"
    nt.links.new(attr.outputs["Color"], p.inputs["Base Color"])
    p.inputs["Roughness"].default_value = rough
    p.inputs["Metallic"].default_value = metal
    if sss:
        p.inputs["Subsurface Weight"].default_value = sss
        p.inputs["Subsurface Radius"].default_value = (1.0, 0.35, 0.2)
        p.inputs["Subsurface Scale"].default_value = 0.01
    if coat:
        p.inputs["Coat Weight"].default_value = coat
    if sheen:
        p.inputs["Sheen Weight"].default_value = sheen
    if alpha < 1:
        p.inputs["Alpha"].default_value = alpha
    if emission:
        nt.links.new(attr.outputs["Color"], p.inputs["Emission Color"])
        p.inputs["Emission Strength"].default_value = emission
    return m


def studio(target: Vector, distance: float, height: float, yaw_deg: float = 20, lens: float = 50,
           res: tuple[int, int] = (900, 1200), engine: str = "CYCLES", samples: int = 64,
           film_transparent: bool = False, ortho: float | None = None, elevation: float | None = None) -> bpy.types.Object:
    scene = bpy.context.scene
    scene.render.engine = "CYCLES" if engine == "CYCLES" else "BLENDER_EEVEE"
    if engine == "CYCLES":
        scene.cycles.samples = samples
        scene.cycles.use_denoising = True
        try:
            scene.cycles.device = "GPU"
            prefs = bpy.context.preferences.addons["cycles"].preferences
            prefs.compute_device_type = "METAL"
            prefs.get_devices()
            for d in prefs.devices:
                d.use = True
        except Exception:
            pass
    scene.render.resolution_x, scene.render.resolution_y = res
    scene.render.film_transparent = film_transparent
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Base Contrast"
    world = bpy.data.worlds.new("w")
    scene.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.62, 0.65, 0.7, 1)
    world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.55
    cam_data = bpy.data.cameras.new("cam")
    cam_data.lens = lens
    if ortho:
        cam_data.type = "ORTHO"
        cam_data.ortho_scale = ortho
    cam = bpy.data.objects.new("cam", cam_data)
    scene.collection.objects.link(cam)
    yaw = math.radians(yaw_deg)
    # Blender is z-up: the figure's +z (forward) is Blender's -y after the GLB-style axis swap.
    cam.location = Vector((target.x + distance * math.sin(yaw), target.y - distance * math.cos(yaw), height))
    direction = target - cam.location
    cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    scene.camera = cam
    key = bpy.data.lights.new("key", "AREA")
    key.energy = 900
    key.size = 2.5
    k = bpy.data.objects.new("key", key)
    k.location = Vector((target.x - 2.5, target.y - 3.0, target.z + 2.6))
    k.rotation_euler = (target - k.location).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(k)
    rim = bpy.data.lights.new("rim", "AREA")
    rim.energy = 500
    rim.size = 2
    r = bpy.data.objects.new("rim", rim)
    r.location = Vector((target.x + 2.5, target.y + 3, target.z + 2))
    r.rotation_euler = (target - r.location).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(r)
    floor = bpy.data.meshes.new("floor")
    floor.from_pydata([(-20, -20, 0), (20, -20, 0), (20, 20, 0), (-20, 20, 0)], [], [(0, 1, 2, 3)])
    fo = bpy.data.objects.new("floor", floor)
    fm = bpy.data.materials.new("floor")
    fm.use_nodes = True
    fm.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.6, 0.62, 0.65, 1)
    floor.materials.append(fm)
    scene.collection.objects.link(fo)
    return cam


def to_blender(c: np.ndarray) -> np.ndarray:
    """Game axes (+y up, +z forward) to Blender's (+z up, -y forward)."""
    return np.c_[c[:, 0], -c[:, 2], c[:, 1]]


def render(path: str) -> None:
    bpy.context.scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
