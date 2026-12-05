"""
Blender helpers shared by every model in `tools/attractions`: an empty scene, the material
library (every material is named `custom_<name>`, as the art's are, so the game's finishing
rules apply to it), mesh builders (bevelled boxes, cylinders, lofts, tubes, sweeps) and joining.

Units are metres. Blender's axes: +x forward (a vehicle's nose), +y left, +z up. The exporter
turns them into glTF's (+x, +y up, +z right).
"""
from __future__ import annotations

import math
from typing import Callable, Iterable, Sequence

import bmesh
import bpy
from mathutils import Matrix, Vector

# --------------------------------------------------------------------------------------------
# Scene
# --------------------------------------------------------------------------------------------


def reset() -> None:
    _MATS.clear()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for block in (bpy.data.meshes, bpy.data.materials, bpy.data.objects):
        for item in list(block):
            block.remove(item)


def link(ob: bpy.types.Object) -> bpy.types.Object:
    bpy.context.scene.collection.objects.link(ob)
    return ob


# --------------------------------------------------------------------------------------------
# Materials
# --------------------------------------------------------------------------------------------


def srgb(c: float) -> float:
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hexcol(h: str) -> tuple[float, float, float]:
    h = h.lstrip("#")
    return tuple(srgb(int(h[i : i + 2], 16) / 255) for i in (0, 2, 4))  # type: ignore[return-value]


_MATS: dict[str, bpy.types.Material] = {}


def mat(
    name: str,
    colour: str | tuple[float, float, float],
    rough: float = 0.5,
    metal: float = 0.0,
    emit: float = 0.0,
    alpha: float = 1.0,
    coat: float = 0.0,
) -> bpy.types.Material:
    """A material `custom_<name>` (made once); `colour` is sRGB hex or linear RGB."""
    full = name if name.startswith("custom_") else f"custom_{name}"
    if full in _MATS:
        return _MATS[full]
    rgb = hexcol(colour) if isinstance(colour, str) else colour
    m = bpy.data.materials.new(full)
    m.use_nodes = True
    b = m.node_tree.nodes.get("Principled BSDF")
    b.inputs["Base Color"].default_value = (*rgb, 1.0)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if coat > 0:
        b.inputs["Coat Weight"].default_value = coat
        b.inputs["Coat Roughness"].default_value = 0.05
    if emit > 0:
        b.inputs["Emission Color"].default_value = (*rgb, 1.0)
        b.inputs["Emission Strength"].default_value = emit
    if alpha < 1:
        b.inputs["Alpha"].default_value = alpha
        m.blend_method = "BLEND" if hasattr(m, "blend_method") else None
    m.diffuse_color = (*rgb, alpha)
    _MATS[full] = m
    return m


def paint(name: str, colour: str, rough: float = 0.26) -> bpy.types.Material:
    """A car body paint: glossy, with a clear coat in the renders."""
    return mat(name, colour, rough=rough, coat=0.6)


# A shared library, as the art's palette: these names match the fleet's, so the game treats them
# the same (glass is tinted, glow_ lamps light up at night, tyres are rubber...).
def lib() -> dict[str, bpy.types.Material]:
    return {
        "glass": mat("glass_tint", (0.01, 0.018, 0.026), rough=0.03),
        "glass_light": mat("glass_tint_light", (0.347, 0.468, 0.552), rough=0.02),
        "gloss_black": mat("gloss_black", (0.004, 0.004, 0.005), rough=0.12),
        "trim": mat("trim_black", (0.009, 0.009, 0.011), rough=0.55),
        "arch": mat("arch_liner", (0.006, 0.007, 0.007), rough=0.95),
        "reflector": mat("lamp_reflector", (0.687, 0.723, 0.761), rough=0.08, metal=1),
        "drl": mat("glow_drl", (0.905, 0.939, 1.0), rough=0.25, emit=1.5),
        "indicator": mat("glow_indicator", (1.0, 0.323, 0.014), rough=0.25, emit=1.0),
        "tail": mat("glow_tail", (0.745, 0.007, 0.012), rough=0.25, emit=1.0),
        "tail_lens": mat("tail_lens", (0.27, 0.004, 0.007), rough=0.15),
        "reverse": mat("reverse_lens", (0.807, 0.839, 0.863), rough=0.1),
        "alloy": mat("alloy", (0.485, 0.521, 0.558), rough=0.28, metal=0.85),
        "alloy_dark": mat("alloy_dark", (0.068, 0.076, 0.089), rough=0.3, metal=0.8),
        "chrome": mat("chrome", (0.761, 0.791, 0.823), rough=0.1, metal=1),
        "plate": mat("plate_white", (0.896, 0.896, 0.855), rough=0.35),
        "plate_yellow": mat("plate_yellow", (0.888, 0.565, 0.027), rough=0.35),
        "plate_text": mat("plate_text", (0.006, 0.007, 0.008), rough=0.6),
        "mirror": mat("mirror_glass", (0.402, 0.468, 0.527), rough=0.04, metal=1),
        "interior": mat("interior_dark", (0.023, 0.024, 0.027), rough=0.85),
        "seat": mat("seat_fabric", (0.037, 0.04, 0.045), rough=0.9),
        "dash": mat("dash_black", (0.012, 0.013, 0.015), rough=0.7),
        "tyre": mat("tyre", (0.012, 0.012, 0.014), rough=0.88),
        "tyre_wall": mat("tyre_wall", (0.017, 0.018, 0.019), rough=0.8),
        "disc": mat("brake_disc", (0.153, 0.165, 0.181), rough=0.45, metal=0.9),
        "rubber": mat("rubber_seal", (0.02, 0.02, 0.022), rough=0.8),
        "steel": mat("steel", "#8a9097", rough=0.4, metal=0.9),
        "steel_dark": mat("steel_dark", "#3b4046", rough=0.5, metal=0.8),
        "white": mat("white_body", "#eef0ee", rough=0.3),
        "skin": mat("skin_neck", "#c99a7a", rough=0.6),
        "jeans": mat("rider_jeans", "#2c3e5c", rough=0.85),
        "boots": mat("boots", (0.011, 0.012, 0.014), rough=0.6),
        "gloves": mat("gloves", "#1b1b1d", rough=0.7),
    }


def is_glow(m: bpy.types.Material) -> bool:
    return m.name.startswith("custom_glow")


# --------------------------------------------------------------------------------------------
# Mesh building
# --------------------------------------------------------------------------------------------


def obj_from_bmesh(name: str, bm: bmesh.types.BMesh, mats: Sequence[bpy.types.Material]) -> bpy.types.Object:
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for m in mats:
        me.materials.append(m)
    ob = bpy.data.objects.new(name, me)
    return link(ob)


def box(
    size: Sequence[float],
    at: Sequence[float] = (0, 0, 0),
    m: bpy.types.Material | None = None,
    bevel: float = 0.0,
    segs: int = 2,
    name: str = "box",
    rot: Sequence[float] = (0, 0, 0),
) -> bpy.types.Object:
    """A box `size` centred at `at` (rotated by `rot`, radians XYZ), its edges bevelled."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=Vector(size), verts=bm.verts)
    if bevel > 0:
        b = min(bevel, min(size) * 0.49)
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=b, segments=segs, profile=0.5, affect="EDGES",
                        clamp_overlap=True)
    ob = obj_from_bmesh(name, bm, [m] if m else [])
    ob.rotation_euler = rot
    ob.location = at
    smooth(ob, 40)
    return ob


def cyl(
    r: float,
    depth: float,
    at: Sequence[float] = (0, 0, 0),
    m: bpy.types.Material | None = None,
    axis: str = "z",
    n: int = 24,
    bevel: float = 0.0,
    r2: float | None = None,
    name: str = "cyl",
    cap: bool = True,
) -> bpy.types.Object:
    """A cylinder (or a cone to radius `r2`) along `axis`, centred at `at`."""
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=cap, cap_tris=False, segments=n, radius1=r,
                          radius2=r if r2 is None else r2, depth=depth)
    if bevel > 0:
        rims = [e for e in bm.edges if len(e.link_faces) == 2 and
                abs(e.link_faces[0].normal.dot(e.link_faces[1].normal)) < 0.5]
        bmesh.ops.bevel(bm, geom=rims, offset=bevel, segments=2, profile=0.5, affect="EDGES", clamp_overlap=True)
    ob = obj_from_bmesh(name, bm, [m] if m else [])
    if axis == "x":
        ob.rotation_euler = (0, math.pi / 2, 0)
    elif axis == "y":
        ob.rotation_euler = (math.pi / 2, 0, 0)
    ob.location = at
    smooth(ob, 35)
    return ob


def sphere(r: float, at: Sequence[float] = (0, 0, 0), m=None, scale=(1, 1, 1), n: int = 16, name="sphere"):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=n * 2, v_segments=n, radius=r)
    ob = obj_from_bmesh(name, bm, [m] if m else [])
    ob.location = at
    ob.scale = scale
    smooth(ob, 80)
    return ob


def torus(R: float, r: float, at=(0, 0, 0), m=None, axis="z", n=32, n2=12, name="torus"):
    bm = bmesh.new()
    verts = []
    for i in range(n):
        a = 2 * math.pi * i / n
        ring = []
        for j in range(n2):
            b = 2 * math.pi * j / n2
            x = (R + r * math.cos(b)) * math.cos(a)
            y = (R + r * math.cos(b)) * math.sin(a)
            z = r * math.sin(b)
            ring.append(bm.verts.new((x, y, z)))
        verts.append(ring)
    for i in range(n):
        for j in range(n2):
            a, b = verts[i][j], verts[(i + 1) % n][j]
            c, d = verts[(i + 1) % n][(j + 1) % n2], verts[i][(j + 1) % n2]
            bm.faces.new((a, b, c, d))
    ob = obj_from_bmesh(name, bm, [m] if m else [])
    if axis == "x":
        ob.rotation_euler = (0, math.pi / 2, 0)
    elif axis == "y":
        ob.rotation_euler = (math.pi / 2, 0, 0)
    ob.location = at
    smooth(ob, 80)
    return ob


def smooth(ob: bpy.types.Object, angle_deg: float = 35) -> None:
    """Smooth shading, with edges sharper than `angle_deg` kept crisp."""
    me = ob.data
    if not me.polygons:
        return
    me.shade_smooth()
    try:
        me.set_sharp_from_angle(angle=math.radians(angle_deg))
    except AttributeError:  # pragma: no cover - older Blender
        pass


def superellipse(w: float, h: float, n: int, e: float = 2.6, bottom_flat: float = 0.0) -> list[tuple[float, float]]:
    """A closed section (y, z) `w` wide and `h` tall about its centre: a rounded rectangle."""
    pts = []
    for i in range(n):
        t = 2 * math.pi * i / n
        c, s = math.cos(t), math.sin(t)
        y = (w / 2) * math.copysign(abs(c) ** (2 / e), c)
        z = (h / 2) * math.copysign(abs(s) ** (2 / e), s)
        if bottom_flat and z < 0:
            z = max(z, -(h / 2) * (1 - bottom_flat) - (h / 2) * bottom_flat)
        pts.append((y, z))
    return pts


def loft(
    sections: Sequence[tuple[float, Sequence[tuple[float, float]]]],
    m: bpy.types.Material | Sequence[bpy.types.Material] | None = None,
    cap: bool = True,
    name: str = "loft",
    face_mat: Callable[[Vector, Vector], int] | None = None,
) -> bpy.types.Object:
    """
    Joins closed sections (x, [(y, z)...]) along x (same point count each) into a skin. With
    `face_mat`, each face takes the material index it gives for its centre and normal.
    """
    bm = bmesh.new()
    rings = []
    for x, pts in sections:
        rings.append([bm.verts.new((x, y, z)) for y, z in pts])
    n = len(rings[0])
    for a, b in zip(rings, rings[1:]):
        for j in range(n):
            bm.faces.new((a[j], a[(j + 1) % n], b[(j + 1) % n], b[j]))
    if cap:
        f0 = bm.faces.new(list(reversed(rings[0])))
        f1 = bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mats = list(m) if isinstance(m, (list, tuple)) else ([m] if m else [])
    if face_mat:
        bm.faces.ensure_lookup_table()
        for f in bm.faces:
            f.material_index = face_mat(f.calc_center_median(), f.normal)
    ob = obj_from_bmesh(name, bm, mats)
    smooth(ob, 50)
    return ob


def lathe(profile: Sequence[tuple[float, float]], m=None, n: int = 32, at=(0, 0, 0), axis="z", name="lathe",
          cap_ends: bool = False):
    """Spins a profile [(radius, height)...] about the z axis."""
    bm = bmesh.new()
    rings = []
    for r, h in profile:
        ring = []
        for i in range(n):
            a = 2 * math.pi * i / n
            ring.append(bm.verts.new((r * math.cos(a), r * math.sin(a), h)))
        rings.append(ring)
    for a, b in zip(rings, rings[1:]):
        for j in range(n):
            bm.faces.new((a[j], a[(j + 1) % n], b[(j + 1) % n], b[j]))
    if cap_ends:
        if profile[0][0] > 1e-6:
            bm.faces.new(list(reversed(rings[0])))
        if profile[-1][0] > 1e-6:
            bm.faces.new(rings[-1])
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = obj_from_bmesh(name, bm, [m] if m else [])
    if axis == "x":
        ob.rotation_euler = (0, math.pi / 2, 0)
    elif axis == "y":
        ob.rotation_euler = (-math.pi / 2, 0, 0)
    ob.location = at
    smooth(ob, 50)
    return ob


def tube(points: Sequence[Sequence[float]], r: float, m=None, n: int = 10, name="tube", cap=True,
         radii: Sequence[float] | None = None, closed: bool = False):
    """A round tube through `points` (rotation-minimising frames)."""
    pts = [Vector(p) for p in points]
    if len(pts) < 2:
        raise ValueError("tube needs two points")
    bm = bmesh.new()
    tangents = []
    for i in range(len(pts)):
        if closed:
            a, b = pts[i - 1], pts[(i + 1) % len(pts)]
        else:
            a, b = pts[max(0, i - 1)], pts[min(len(pts) - 1, i + 1)]
        t = b - a
        tangents.append(t.normalized() if t.length > 1e-9 else Vector((1, 0, 0)))
    up = Vector((0, 0, 1)) if abs(tangents[0].z) < 0.9 else Vector((1, 0, 0))
    nrm = tangents[0].cross(up).normalized()
    rings = []
    for i, p in enumerate(pts):
        t = tangents[i]
        nrm = (nrm - t * nrm.dot(t))
        if nrm.length < 1e-6:
            nrm = t.orthogonal()
        nrm.normalize()
        bin_ = t.cross(nrm)
        rr = radii[i] if radii else r
        ring = []
        for j in range(n):
            a = 2 * math.pi * j / n
            ring.append(bm.verts.new(p + (nrm * math.cos(a) + bin_ * math.sin(a)) * rr))
        rings.append(ring)
    pairs = list(zip(rings, rings[1:]))
    if closed:
        pairs.append((rings[-1], rings[0]))
    for a, b in pairs:
        for j in range(n):
            bm.faces.new((a[j], a[(j + 1) % n], b[(j + 1) % n], b[j]))
    if cap and not closed:
        bm.faces.new(list(reversed(rings[0])))
        bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = obj_from_bmesh(name, bm, [m] if m else [])
    smooth(ob, 60)
    return ob


def sweep(points: Sequence[Sequence[float]], section: Sequence[tuple[float, float]], m=None, name="sweep",
          closed=False, cap=True, up=(0, 0, 1)):
    """Sweeps a closed 2D section (side, up) along a path, the section's up kept to `up`."""
    pts = [Vector(p) for p in points]
    bm = bmesh.new()
    rings = []
    U = Vector(up)
    for i, p in enumerate(pts):
        if closed:
            a, b = pts[i - 1], pts[(i + 1) % len(pts)]
        else:
            a, b = pts[max(0, i - 1)], pts[min(len(pts) - 1, i + 1)]
        t = (b - a).normalized()
        side = t.cross(U)
        if side.length < 1e-6:
            side = t.orthogonal()
        side.normalize()
        u = side.cross(t).normalized()
        rings.append([bm.verts.new(p + side * sx + u * sz) for sx, sz in section])
    n = len(section)
    pairs = list(zip(rings, rings[1:]))
    if closed:
        pairs.append((rings[-1], rings[0]))
    for a, b in pairs:
        for j in range(n):
            bm.faces.new((a[j], a[(j + 1) % n], b[(j + 1) % n], b[j]))
    if cap and not closed:
        bm.faces.new(list(reversed(rings[0])))
        bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = obj_from_bmesh(name, bm, [m] if m else [])
    smooth(ob, 40)
    return ob


def extrude_poly(poly: Sequence[tuple[float, float]], depth: float, m=None, at=(0, 0, 0), plane="xz",
                 bevel: float = 0.0, name="poly"):
    """A flat polygon (2D points) extruded `depth`, centred on its plane: `xz` faces along y."""
    bm = bmesh.new()
    vs = []
    for a, b in poly:
        if plane == "xz":
            vs.append(bm.verts.new((a, -depth / 2, b)))
        elif plane == "xy":
            vs.append(bm.verts.new((a, b, -depth / 2)))
        else:  # yz
            vs.append(bm.verts.new((-depth / 2, a, b)))
    f = bm.faces.new(vs)
    d = {"xz": (0, depth, 0), "xy": (0, 0, depth), "yz": (depth, 0, 0)}[plane]
    ext = bmesh.ops.extrude_face_region(bm, geom=[f])
    moved = [e for e in ext["geom"] if isinstance(e, bmesh.types.BMVert)]
    bmesh.ops.translate(bm, vec=Vector(d), verts=moved)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if bevel > 0:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=2, profile=0.5, affect="EDGES",
                        clamp_overlap=True)
    ob = obj_from_bmesh(name, bm, [m] if m else [])
    ob.location = at
    smooth(ob, 40)
    return ob


def add_bevel(ob: bpy.types.Object, width: float = 0.02, segs: int = 2, angle: float = 40) -> None:
    mod = ob.modifiers.new("bevel", "BEVEL")
    mod.width = width
    mod.segments = segs
    mod.limit_method = "ANGLE"
    mod.angle_limit = math.radians(angle)
    mod.harden_normals = False


def subsurf(ob: bpy.types.Object, levels: int = 1) -> None:
    mod = ob.modifiers.new("sub", "SUBSURF")
    mod.levels = levels
    mod.render_levels = levels


def mirror_y(ob: bpy.types.Object) -> bpy.types.Object:
    """A copy of `ob` mirrored across y = 0 (modifiers applied first)."""
    apply_all(ob)
    dup = ob.copy()
    dup.data = ob.data.copy()
    link(dup)
    dup.location.y = -ob.location.y
    dup.rotation_euler = (-ob.rotation_euler.x, ob.rotation_euler.y, -ob.rotation_euler.z)
    dup.scale = (ob.scale.x, -ob.scale.y, ob.scale.z)
    apply_all(dup)
    me = dup.data
    me.flip_normals()
    return dup


def copy(ob: bpy.types.Object, at=None, rot=None, scale=None) -> bpy.types.Object:
    dup = ob.copy()
    dup.data = ob.data.copy()
    link(dup)
    if at is not None:
        dup.location = at
    if rot is not None:
        dup.rotation_euler = rot
    if scale is not None:
        dup.scale = scale
    return dup


def apply_all(ob: bpy.types.Object) -> None:
    """Applies its modifiers and transform into its mesh."""
    dg = bpy.context.evaluated_depsgraph_get()
    if ob.modifiers:
        ev = ob.evaluated_get(dg)
        me = bpy.data.meshes.new_from_object(ev, preserve_all_data_layers=True, depsgraph=dg)
        old = ob.data
        ob.modifiers.clear()
        ob.data = me
        if old.users == 0:
            bpy.data.meshes.remove(old)
    mw = ob.matrix_world.copy()
    if ob.parent:
        ob.parent = None
    ob.data.transform(mw)
    if mw.determinant() < 0:
        ob.data.flip_normals()
    ob.matrix_world = Matrix.Identity(4)
    ob.data.update()


def join(objs: Iterable[bpy.types.Object], name: str) -> bpy.types.Object:
    """Joins objects into one mesh object (modifiers and transforms applied) called `name`."""
    objs = [o for o in objs if o is not None and o.type == "MESH"]
    for o in objs:
        apply_all(o)
    bm = bmesh.new()
    mats: list[bpy.types.Material] = []
    for o in objs:
        me = o.data
        index = []
        for m in me.materials:
            if m is None:
                index.append(0)
                continue
            if m not in mats:
                mats.append(m)
            index.append(mats.index(m))
        tmp = bmesh.new()
        tmp.from_mesh(me)
        for f in tmp.faces:
            f.material_index = index[f.material_index] if index else 0
        # Keep sharp edges as split normals: split the mesh along them.
        sharp = [e for e in tmp.edges if not e.smooth]
        if sharp:
            bmesh.ops.split_edges(tmp, edges=sharp)
        smooth_flags = {f.index: f.smooth for f in tmp.faces}
        me2 = bpy.data.meshes.new("tmp")
        tmp.to_mesh(me2)
        tmp.free()
        bm.from_mesh(me2)
        bpy.data.meshes.remove(me2)
    for o in objs:
        me = o.data
        bpy.data.objects.remove(o)
        if me.users == 0:
            bpy.data.meshes.remove(me)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for m in mats:
        me.materials.append(m)
    ob = bpy.data.objects.new(name, me)
    return link(ob)


def recolour(ob: bpy.types.Object, frm: bpy.types.Material, to: bpy.types.Material) -> None:
    mats = ob.data.materials
    for i, m in enumerate(mats):
        if m == frm:
            mats[i] = to


def bounds(objs: Iterable[bpy.types.Object]) -> tuple[Vector, Vector]:
    mn = Vector((1e9, 1e9, 1e9))
    mx = Vector((-1e9, -1e9, -1e9))
    dg = bpy.context.evaluated_depsgraph_get()
    for o in objs:
        if o.type != "MESH":
            continue
        ev = o.evaluated_get(dg)
        me = ev.to_mesh()
        for v in me.vertices:
            w = o.matrix_world @ v.co
            mn = Vector(map(min, mn, w))
            mx = Vector(map(max, mx, w))
        ev.to_mesh_clear()
    return mn, mx


def triangles(objs: Iterable[bpy.types.Object]) -> int:
    n = 0
    dg = bpy.context.evaluated_depsgraph_get()
    for o in objs:
        if o.type != "MESH":
            continue
        ev = o.evaluated_get(dg)
        me = ev.to_mesh()
        me.calc_loop_triangles()
        n += len(me.loop_triangles)
        ev.to_mesh_clear()
    return n


def arc(cx: float, cz: float, r: float, a0: float, a1: float, n: int) -> list[tuple[float, float]]:
    return [(cx + r * math.cos(a0 + (a1 - a0) * i / (n - 1)), cz + r * math.sin(a0 + (a1 - a0) * i / (n - 1)))
            for i in range(n)]


def smoothstep(e0: float, e1: float, x: float) -> float:
    t = min(1.0, max(0.0, (x - e0) / (e1 - e0)))
    return t * t * (3 - 2 * t)


def lerp(a: float, b: float, t: float) -> float:
    return a + (b - a) * t
