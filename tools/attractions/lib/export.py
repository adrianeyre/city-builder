"""
Writing models as the game reads them: GLB files of named nodes (glTF's +y up), a full-detail
model and a distance copy (`.lod.glb`, decimated), both compressed afterwards by `compress.mjs`.

Vehicles are modelled about the origin, facing +x, wheels on z = 0; they are written in a tile's
space as the fleet's are: centred on (6.5, 6.5) across the ground with their tyres on y = 0.083.
Buildings are modelled in city metres (x along the city's x, y along its y, z up) over their
footprint, and written with the city's y as glTF's z.
"""
from __future__ import annotations

import json
import math
import os
from dataclasses import dataclass, field

import bpy
from mathutils import Matrix, Vector

from . import core

VEHICLE_CENTRE = 6.5
VEHICLE_GROUND = 0.083


@dataclass
class Exported:
    file: str
    triangles: int
    bounds: tuple[list[float], list[float]]  # glTF space
    nodes: dict[str, list[float]] = field(default_factory=dict)  # node -> glTF centre
    lod_triangles: int = 0


def _select(objs) -> None:
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]


def _write(objs, path: str) -> None:
    _select(objs)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_yup=True,
        export_texcoords=False,
        export_normals=True,
        export_tangents=False,
        export_materials="EXPORT",
        export_cameras=False,
        export_lights=False,
        export_extras=False,
        export_animations=False,
        export_skins=False,
        export_morph=False,
    )


def _decimated(objs, ratio: float):
    out = []
    for o in objs:
        d = core.copy(o)
        d.name = o.name + "__lod"
        d.data.name = o.data.name + "__lod"
        if ratio < 0.98 and len(d.data.polygons) > 60:
            mod = d.modifiers.new("dec", "DECIMATE")
            mod.decimate_type = "COLLAPSE"
            mod.ratio = ratio
            mod.use_collapse_triangulate = True
            core.apply_all(d)
        out.append(d)
    return out


def _glb_space(p: Vector) -> list[float]:
    return [round(p.x, 4), round(p.z, 4), round(-p.y, 4)]


def write_model(nodes: dict[str, bpy.types.Object], path: str, lod_ratio: float = 0.2,
                lod_budget: int | None = None) -> Exported:
    """
    Writes `nodes` (already in their final Blender placement, each object's origin its pivot) to
    `path` and its distance copy beside it, and returns the measurements for the manifest.
    """
    objs = []
    for name, ob in nodes.items():
        ob.name = name
        ob.data.name = name
        objs.append(ob)
    tris = core.triangles(objs)
    mn, mx = core.bounds(objs)
    gmn = [round(mn.x, 3), round(mn.z, 3), round(-mx.y, 3)]
    gmx = [round(mx.x, 3), round(mx.z, 3), round(-mn.y, 3)]
    _write(objs, path)
    ratio = lod_ratio if lod_budget is None else min(1.0, lod_budget / max(1, tris))
    lod = _decimated(objs, ratio)
    # The same node names in the distance copy: the full-detail objects step aside meanwhile, or
    # Blender would suffix the copies' names (`model.001`).
    for o in objs:
        o.name = o.name + "__full"
    for o, name in zip(lod, nodes):
        o.name = name
    _write(lod, path.replace(".glb", ".lod.glb"))
    lod_tris = core.triangles(lod)
    for o in lod:
        bpy.data.objects.remove(o)
    for o, name in zip(objs, nodes):
        o.name = name
    centres = {n: _glb_space(o.location) for n, o in nodes.items() if n != "model"}
    return Exported(path, tris, (gmn, gmx), centres, lod_tris)


def place_vehicle(objs) -> None:
    """Moves vehicle parts modelled about the origin into the fleet's tile space (Blender axes)."""
    off = Vector((VEHICLE_CENTRE, -VEHICLE_CENTRE, VEHICLE_GROUND))
    for o in objs:
        o.location = o.location + off


def write_json(path: str, data) -> None:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w") as f:
        json.dump(data, f, indent=1)


def to_city(objs) -> None:
    """Mirrors objects modelled in city metres (y along the city's y) into Blender's export frame."""
    m = Matrix.Diagonal((1, -1, 1, 1))
    for o in objs:
        core.apply_all(o)
        o.data.transform(m)
        o.data.flip_normals()
        o.data.update()
