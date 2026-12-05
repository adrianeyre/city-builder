"""
Road vehicles modelled from a few numbers: a body lofted from rounded sections along its length
(the side silhouette, the plan's width and a greenhouse that narrows towards the roof), wheel arches
carved out of its underside, faces sorted into paint, glass, pillars and trim by where they are and
which way they face, then lamps, grille, plates, mirrors, handles and wipers stuck to its surface
by casting rays at it. Wheels are lathed tyres round alloy or steel rims with brake discs.

Everything is about the origin: +x forward, +y left, +z up, tyres on z = 0.
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field
from typing import Callable, Sequence

import bmesh
import bpy
from mathutils import Matrix, Vector

from . import core
from .core import lerp, smoothstep


def catmull(points: Sequence[tuple[float, float]], x: float) -> float:
    """y at x through points sorted by x (Catmull-Rom, clamped at the ends)."""
    pts = points
    if x <= pts[0][0]:
        return pts[0][1]
    if x >= pts[-1][0]:
        return pts[-1][1]
    i = 0
    while i < len(pts) - 2 and pts[i + 1][0] < x:
        i += 1
    p0 = pts[max(0, i - 1)]
    p1 = pts[i]
    p2 = pts[i + 1]
    p3 = pts[min(len(pts) - 1, i + 2)]
    t = (x - p1[0]) / (p2[0] - p1[0]) if p2[0] != p1[0] else 0
    # Monotone-ish: tangents scaled by the segment, so it never overshoots wildly.
    m1 = (p2[1] - p0[1]) / (p2[0] - p0[0]) * (p2[0] - p1[0]) if p2[0] != p0[0] else 0
    m2 = (p3[1] - p1[1]) / (p3[0] - p1[0]) * (p2[0] - p1[0]) if p3[0] != p1[0] else 0
    lo, hi = min(p1[1], p2[1]), max(p1[1], p2[1])
    t2, t3 = t * t, t * t * t
    y = (2 * t3 - 3 * t2 + 1) * p1[1] + (t3 - 2 * t2 + t) * m1 + (-2 * t3 + 3 * t2) * p2[1] + (t3 - t2) * m2
    pad = (hi - lo) * 0.08 + 1e-4
    return min(max(y, lo - pad), hi + pad)


@dataclass
class Body:
    """A body's shape. Lengths in metres; `top` is the side silhouette's upper edge (x, z)."""

    length: float
    width: float
    top: list[tuple[float, float]]
    clearance: float = 0.28
    belt: list[tuple[float, float]] = field(default_factory=list)  # beltline (x, z)
    roof_taper: float = 0.78  # roof width / body width
    end_round: float = 0.32  # plan rounding at the ends (metres)
    front_round: float | None = None
    rear_round: float | None = None
    end_width: float = 0.84  # the ends' width / body width
    square: float = 4.6  # section squareness (2 is an ellipse)
    bottom_lift: list[tuple[float, float]] = field(default_factory=list)  # (x, extra z) at the ends
    # Glass: the side windows' x range and pillar bands (x0, x1) left in paint.
    side_glass: tuple[float, float] = (0, 0)
    pillars: list[tuple[float, float]] = field(default_factory=list)
    glass_top_gap: float = 0.06
    glass_belt_gap: float = 0.03
    windscreen: tuple[float, float] = (0, 0)  # x range of the windscreen faces
    rear_screen: tuple[float, float] = (0, 0)
    black_pillars: bool = False
    roof_colour: bool = False  # roof faces in their own material (index 4)
    sections: int = 80
    around: int = 56


@dataclass
class Axle:
    x: float
    radius: float = 0.31
    width: float = 0.21
    track: float = 1.52  # wheel centres apart
    steers: bool = False
    style: str = "alloy5"  # alloy5, alloy_multi, steel, steel_hubcap, offroad
    arch_gap: float = 0.05
    twin: bool = False


MAT_PAINT, MAT_GLASS, MAT_PILLAR, MAT_TRIM, MAT_ROOF, MAT_INSIDE = range(6)


def build_body(b: Body, axles: Sequence[Axle], paint: bpy.types.Material, L: dict,
               roof: bpy.types.Material | None = None, name: str = "body") -> bpy.types.Object:
    x0, x1 = -b.length / 2, b.length / 2
    fr = b.front_round if b.front_round is not None else b.end_round
    rr = b.rear_round if b.rear_round is not None else b.end_round

    def half_w(x: float) -> float:
        d_front = max(0.0, x1 - x)
        d_rear = max(0.0, x - x0)
        f = 1.0
        if d_front < fr:
            t = 1 - d_front / fr
            f = min(f, b.end_width + (1 - b.end_width) * (1 - t ** 2.2) ** 0.6)
        if d_rear < rr:
            t = 1 - d_rear / rr
            f = min(f, b.end_width + (1 - b.end_width) * (1 - t ** 2.2) ** 0.6)
        return b.width / 2 * f

    def bottom(x: float) -> float:
        z = b.clearance
        if b.bottom_lift:
            z += catmull(b.bottom_lift, x)
        for a in axles:
            R = a.radius + a.arch_gap
            dx = x - a.x
            if abs(dx) < R:
                z = max(z, a.radius + math.sqrt(R * R - dx * dx) * 0.98)
        return z

    def belt(x: float) -> float:
        return catmull(b.belt, x) if b.belt else 10.0

    xs = []
    for i in range(b.sections + 1):
        t = i / b.sections
        u = 0.5 - 0.5 * math.cos(math.pi * t)
        xs.append(lerp(x0, x1, lerp(t, u, 0.55)))

    def ring(n: int, e: float) -> list[tuple[float, float]]:
        out = []
        for j in range(n):
            a = 2 * math.pi * j / n
            c, s_ = math.cos(a), math.sin(a)
            out.append((math.copysign(abs(c) ** (2 / e), c), math.copysign(abs(s_) ** (2 / e), s_)))
        return out

    # The lower body: from the sills to the beltline (or the bonnet and boot lid where lower), its
    # sides gently curved, a crisp shoulder along the top.
    lower_ring = ring(b.around, b.square)
    tub_sections = []
    for x in xs:
        zt = min(catmull(b.top, x), belt(x))
        zb = min(bottom(x), zt - 0.04)
        w = half_w(x)
        pts = []
        for cy, cz in lower_ring:
            z = zb + (cz + 1) / 2 * (zt - zb)
            # Fuller at the waist, tucked in at the sill: a little tumble under.
            k = (z - zb) / max(1e-6, zt - zb)
            bulge = 1 - 0.05 * (1 - k) ** 3 - 0.025 * k ** 4
            pts.append((cy * w * bulge, z))
        tub_sections.append((x, pts))

    mats = [paint, L["glass"], L["gloss_black"] if b.black_pillars else paint, L["trim"], roof or paint,
            L["interior"]]

    def tub_mat(c: Vector, nrm: Vector) -> int:
        x, y, z = c
        if z < bottom(x) + 0.07 and abs(nrm.z) < 0.7:
            return MAT_TRIM
        # The floor of the cabin, seen through the glass.
        if nrm.z > 0.6 and catmull(b.top, x) > belt(x) + 0.12 and abs(y) < half_w(x) * 0.9 and \
                z > belt(x) - 0.08:
            return MAT_INSIDE
        return MAT_PAINT

    tub = core.loft(tub_sections, mats, cap=True, name=name, face_mat=tub_mat)
    core.smooth(tub, 50)

    # The greenhouse: glass and pillars on the beltline, under a roof panel.
    gx = [x for x in xs if catmull(b.top, x) > belt(x) + 0.05]
    if not gx:
        return tub
    gx0, gx1 = gx[0], gx[-1]
    gxs = [lerp(gx0 - 0.01, gx1 + 0.01, i / 60) for i in range(61)]
    g_ring = ring(b.around, 7.0)
    g_sections = []
    for x in gxs:
        bl = belt(x) - 0.03
        zt = max(catmull(b.top, x), bl + 0.035)
        w = half_w(x) * 0.965
        pts = []
        for cy, cz in g_ring:
            z = bl + (cz + 1) / 2 * (zt - bl)
            k = (z - bl) / max(1e-6, zt - bl)
            taper = lerp(1.0, b.roof_taper, k ** 1.1)
            pts.append((cy * w * taper, z))
        g_sections.append((x, pts))

    def glass_mat(c: Vector, nrm: Vector) -> int:
        x, y, z = c
        bl = belt(x) - 0.03
        zt = max(catmull(b.top, x), bl + 0.035)
        k = min(1.0, max(0.0, (z - bl) / max(1e-6, zt - bl)))
        w = half_w(x) * 0.965 * lerp(1.0, b.roof_taper, k ** 1.1)
        u = max(-1.0, min(1.0, y / max(1e-6, w)))
        v = 2 * k - 1
        e = 7.0
        cc = math.copysign(abs(u) ** (e / 2), u)
        ss = math.copysign(abs(v) ** (e / 2), v)
        ang = math.degrees(math.atan2(ss, abs(cc)))  # 0 at the side, 90 on top
        zone = [r for r in (b.side_glass, b.windscreen, b.rear_screen) if r[1] - r[0] < 5]
        near = any(r[0] - 0.12 <= x <= r[1] + 0.12 for r in zone)
        if not near:
            return MAT_ROOF if (b.roof_colour and ang > 64 and nrm.z > 0.3) else MAT_PAINT
        if z < belt(x) + b.glass_belt_gap - 0.03 and ang < 20:
            return MAT_TRIM
        if ang < 24:
            if not (b.side_glass[0] <= x <= b.side_glass[1]):
                return MAT_PILLAR
            if any(p0 <= x <= p1 for p0, p1 in b.pillars):
                return MAT_PILLAR
            return MAT_GLASS
        if ang > 64:
            if nrm.x > 0.12 and b.windscreen[0] <= x <= b.windscreen[1]:
                return MAT_GLASS
            if nrm.x < -0.12 and b.rear_screen[0] <= x <= b.rear_screen[1]:
                return MAT_GLASS
            if nrm.z > 0.3:
                return MAT_ROOF if b.roof_colour else MAT_PAINT
        return MAT_PILLAR

    gh = core.loft(g_sections, mats, cap=True, name=name + "_glass", face_mat=glass_mat)
    core.smooth(gh, 40)
    cabin = [x for x in gx if catmull(b.top, x) > belt(x) + 0.35]
    inside = cabin_interior(b, cabin[0], cabin[-1], belt, half_w, L) if len(cabin) > 3 else []
    return core.join([tub, gh, *inside], name)


def cabin_interior(b: Body, c0: float, c1: float, belt, half_w, L) -> list:
    """Seats, a dashboard and a right-hand-drive steering wheel above the cabin's floor."""
    parts = []
    length = c1 - c0
    front = c1 - min(0.95, length * 0.45)
    rows = [front]
    if length > 1.9:
        rows.append(front - 0.85)
    if length > 2.8:
        rows.append(front - 1.7)
    for k, x in enumerate(rows):
        z = belt(x) - 0.05
        w = half_w(x) * 0.62
        ys = (-w * 0.55, w * 0.55) if k == 0 else (-w * 0.55, 0.0, w * 0.55)
        for y in ys:
            if k > 0 and y == 0.0:
                continue
            cushion = core.box((0.42, 0.46 if k == 0 else w * 0.9, 0.12), at=(x + 0.05, y if k == 0 else 0, z + 0.04),
                               m=L["seat"], bevel=0.04)
            back = core.box((0.12, 0.46 if k == 0 else w * 1.9, 0.5), at=(x - 0.18, y if k == 0 else 0, z + 0.3),
                            m=L["seat"], bevel=0.05, rot=(0, -0.18, 0))
            parts += [cushion, back]
            if k == 0:
                parts.append(core.box((0.1, 0.24, 0.16), at=(x - 0.24, y, z + 0.62), m=L["seat"], bevel=0.04,
                                      rot=(0, -0.18, 0)))
            if k > 0:
                break
    xd = c1 - 0.3
    zd = belt(xd)
    parts.append(core.box((0.3, half_w(xd) * 1.7, 0.18), at=(xd, 0, zd + 0.04), m=L["dash"], bevel=0.06))
    wheel_y = -half_w(front) * 0.62 * 0.55
    sw = core.torus(0.17, 0.02, at=(xd - 0.25, wheel_y, zd + 0.2), m=L["trim"], axis="x", n=24, n2=6)
    sw.rotation_euler = (0, math.radians(65), 0)
    parts.append(sw)
    parts.append(core.tube([(xd - 0.25, wheel_y, zd + 0.2), (xd - 0.05, wheel_y, zd + 0.05)], 0.025, L["trim"]))
    return parts


# --------------------------------------------------------------------------------------------
# Surface details
# --------------------------------------------------------------------------------------------


def hit(body: bpy.types.Object, origin, direction, dist: float = 10) -> tuple[Vector, Vector] | None:
    ok, loc, nrm, _ = body.ray_cast(Vector(origin), Vector(direction).normalized(), distance=dist)
    if not ok:
        return None
    return body.matrix_world @ loc, (body.matrix_world.to_3x3() @ nrm).normalized()


def orient(nrm: Vector, up_hint=Vector((0, 0, 1))) -> Matrix:
    """A rotation whose z is `nrm` and whose y is as near `up_hint` as it can be."""
    z = nrm.normalized()
    up = Vector(up_hint)
    if abs(z.dot(up)) > 0.95:
        up = Vector((1, 0, 0))
    x = up.cross(z).normalized()
    y = z.cross(x).normalized()
    return Matrix((x, y, z)).transposed()


def decal(body, origin, direction, size, m, depth=0.02, bevel=0.006, out=0.0, up=(0, 0, 1), name="decal",
          shape: str = "box"):
    """A thin piece stuck on the body where a ray from `origin` meets it, facing out."""
    h = hit(body, origin, direction)
    if not h:
        return None
    loc, nrm = h
    if shape == "box":
        ob = core.box((size[0], size[1], depth), m=m, bevel=bevel, name=name)
    else:  # round lamp
        ob = core.cyl(size[0] / 2, depth, m=m, n=20, bevel=bevel, name=name)
        ob.scale = (1, size[1] / size[0], 1)
    rot = orient(nrm, Vector(up))
    ob.matrix_world = Matrix.Translation(loc + nrm * (depth / 2 - 0.004 + out)) @ rot.to_4x4() @ \
        Matrix.Diagonal((*ob.scale, 1))
    return ob


def lamp_cluster(body, x_end: float, y: float, z: float, w: float, h: float, front: bool, L: dict, style: str):
    """A headlamp or tail lamp: a housing, a lens and its lit strip, facing out of the end."""
    sgn = 1 if front else -1
    origin = (x_end + sgn * 1.0, y, z)
    d = (-sgn, -0.18 * math.copysign(1, y) * 0, 0)
    parts = []
    if front:
        hs = decal(body, origin, d, (w, h), L["gloss_black"], depth=0.035, bevel=0.012, name="lamp")
        parts.append(hs)
        if style == "round":
            for k in (-1, 1):
                o = (origin[0], y + k * w * 0.22, z)
                parts.append(decal(body, o, d, (h * 0.75, h * 0.75), L["reflector"], depth=0.045, shape="round",
                                   bevel=0.004, name="lens"))
        else:
            parts.append(decal(body, (origin[0], y, z + h * 0.08), d, (w * 0.86, h * 0.55), L["reflector"],
                               depth=0.045, bevel=0.008, name="lens"))
        parts.append(decal(body, (origin[0], y, z - h * 0.36), d, (w * 0.9, h * 0.13), L["drl"], depth=0.05,
                           bevel=0.004, name="drl"))
        ind = decal(body, (origin[0], y + math.copysign(w * 0.5, y), z), d, (w * 0.14, h * 0.6), L["indicator"],
                    depth=0.05, bevel=0.003, name="ind")
        parts.append(ind)
    else:
        parts.append(decal(body, origin, d, (w, h), L["tail_lens"], depth=0.035, bevel=0.01, name="tail"))
        parts.append(decal(body, (origin[0], y, z + h * 0.18), d, (w * 0.85, h * 0.22), L["tail"], depth=0.045,
                           bevel=0.004, name="tailglow"))
        parts.append(decal(body, (origin[0], y - math.copysign(w * 0.22, y), z - h * 0.22), d,
                           (w * 0.3, h * 0.25), L["reverse"], depth=0.045, bevel=0.004, name="rev"))
    return [p for p in parts if p]


def plate(body, x_end: float, z: float, front: bool, L: dict, yellow: bool = False):
    sgn = 1 if front else -1
    origin = (x_end + sgn, 0, z)
    p = decal(body, origin, (-sgn, 0, 0), (0.52, 0.12), L["plate_yellow" if yellow else "plate"], depth=0.02,
              bevel=0.004, out=0.01, name="plate")
    parts = [p]
    if p:
        # Characters: seven little dark blocks.
        for k in range(7):
            if k == 3:
                continue
            o = (origin[0], -0.18 + k * 0.06, z)
            parts.append(decal(body, o, (-sgn, 0, 0), (0.035, 0.07), L["plate_text"], depth=0.022, bevel=0.002,
                               out=0.013, name="char"))
    return [q for q in parts if q]


def grille(body, x_end: float, z: float, w: float, h: float, L: dict, style: str = "mesh", badge=True):
    origin = (x_end + 1, 0, z)
    parts = [decal(body, origin, (-1, 0, 0), (w, h), L["gloss_black"], depth=0.03, bevel=0.015, name="grille")]
    if style == "bars":
        for k in range(4):
            parts.append(decal(body, (origin[0], 0, z - h * 0.35 + k * h * 0.233), (-1, 0, 0), (w * 0.92, 0.012),
                               L["chrome"], depth=0.04, bevel=0.003, name="bar"))
    elif style == "mesh":
        for k in range(5):
            parts.append(decal(body, (origin[0], 0, z - h * 0.38 + k * h * 0.19), (-1, 0, 0), (w * 0.9, 0.008),
                               L["trim"], depth=0.038, bevel=0.002, name="bar"))
    if badge:
        parts.append(decal(body, (origin[0], 0, z + h * 0.1), (-1, 0, 0), (0.075, 0.05), L["chrome"],
                           depth=0.05, shape="round", bevel=0.004, name="badge"))
    return [p for p in parts if p]


def mirror(body, x: float, z: float, side: int, paint, L: dict, size=(0.16, 0.1)):
    """A door mirror on a short arm, on the left (side 1) or right (-1)."""
    h = hit(body, (x, side * 3, z), (0, -side, 0))
    if not h:
        return []
    loc, nrm = h
    arm = core.box((0.06, 0.07, 0.03), at=loc + Vector((0, side * 0.04, 0)), m=L["trim"], bevel=0.008)
    housing = core.box((0.1, size[0], size[1]), at=loc + Vector((-0.01, side * (0.07 + size[0] / 2), 0.02)),
                       m=paint, bevel=0.03, segs=3)
    glass = core.box((0.01, size[0] * 0.86, size[1] * 0.8),
                     at=loc + Vector((-0.062, side * (0.07 + size[0] / 2), 0.02)), m=L["mirror"], bevel=0.003)
    return [arm, housing, glass]


def handle(body, x: float, z: float, side: int, m):
    return decal(body, (x, side * 3, z), (0, -side, 0), (0.16, 0.035), m, depth=0.025, bevel=0.01, out=0.006,
                 up=(0, 0, 1), name="handle")


def seam(body, x: float, side: int, z0: float, z1: float, m, n: int = 14, width: float = 0.006):
    """A door's shut line: a thin dark groove down the side at `x`."""
    pts = []
    for i in range(n + 1):
        z = lerp(z0, z1, i / n)
        h = hit(body, (x, side * 3, z), (0, -side, 0))
        if h:
            pts.append(h)
    if len(pts) < 2:
        return None
    bm = bmesh.new()
    a = [bm.verts.new(p + nr * 0.002 + Vector((width, 0, 0))) for p, nr in pts]
    c = [bm.verts.new(p + nr * 0.002 - Vector((width, 0, 0))) for p, nr in pts]
    for i in range(len(a) - 1):
        bm.faces.new((a[i], a[i + 1], c[i + 1], c[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        if f.normal.y * side < 0:
            f.normal_flip()
    return core.obj_from_bmesh("seam", bm, [m])


def wiper(body, x: float, y: float, z: float, L: dict, length=0.5):
    h = hit(body, (x + 1, y, z + 0.5), (-1, 0, -0.5))
    if not h:
        return None
    loc, nrm = h
    ob = core.box((0.02, length, 0.015), m=L["trim"], bevel=0.004, name="wiper")
    rot = orient(nrm, Vector((1, 0, 0)))
    ob.matrix_world = Matrix.Translation(loc + nrm * 0.012) @ rot.to_4x4() @ Matrix.Rotation(0.25, 4, "Z")
    return ob


def strip(body, x0: float, x1: float, z: float, side: int, h: float, m, n: int = 24, out: float = 0.003):
    """A thin band along the side (a rubbing strip, a livery stripe) following the surface."""
    pts_top, pts_bot = [], []
    for i in range(n + 1):
        x = lerp(x0, x1, i / n)
        a = hit(body, (x, side * 3, z + h / 2), (0, -side, 0))
        c = hit(body, (x, side * 3, z - h / 2), (0, -side, 0))
        if not a or not c:
            continue
        pts_top.append((a[0] + a[1] * out, a[1]))
        pts_bot.append((c[0] + c[1] * out, c[1]))
    if len(pts_top) < 2:
        return None
    bm = bmesh.new()
    t0 = [bm.verts.new(p) for p, _ in pts_top]
    b0 = [bm.verts.new(p) for p, _ in pts_bot]
    t1 = [bm.verts.new(p + nr * 0.008) for p, nr in pts_top]
    b1 = [bm.verts.new(p + nr * 0.008) for p, nr in pts_bot]
    for i in range(len(t0) - 1):
        bm.faces.new((b1[i], b1[i + 1], t1[i + 1], t1[i]))
        bm.faces.new((t1[i], t1[i + 1], t0[i + 1], t0[i]))
        bm.faces.new((b0[i], b0[i + 1], b1[i + 1], b1[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = core.obj_from_bmesh("strip", bm, [m])
    core.smooth(ob, 30)
    return ob


# --------------------------------------------------------------------------------------------
# Wheels
# --------------------------------------------------------------------------------------------


def wheel(a: Axle, L: dict, name: str, side: int, rim_mat=None) -> bpy.types.Object:
    """A wheel about its own centre, its axle along y, the outer face towards `side`."""
    r = a.radius
    w = a.width
    rim_r = r * (0.66 if a.style != "offroad" else 0.58)
    parts = []
    # Tyre: a rounded profile spun about the axle.
    prof = []
    k = 14
    for i in range(k + 1):
        t = math.pi * i / k - math.pi / 2  # -90..90 across the tread
        rr = rim_r + (r - rim_r) * (0.55 + 0.45 * math.cos(t) ** 0.35)
        prof.append((rr, w / 2 * math.sin(t) * 1.0))
    prof = [(rim_r * 0.98, -w / 2)] + prof + [(rim_r * 0.98, w / 2)]
    tyre = core.lathe(prof, L["tyre"], n=32, name="tyre")
    # Sidewalls in their own rubber.
    tyre.data.materials.append(L["tyre_wall"])
    for p in tyre.data.polygons:
        c = p.center
        if abs(c.z) > w * 0.36:
            p.material_index = 1
    tyre.rotation_euler = (math.pi / 2, 0, 0)
    parts.append(tyre)
    if a.style == "offroad":
        # Tread blocks round the tyre.
        for i in range(24):
            ang = 2 * math.pi * i / 24
            for s in (-1, 1):
                blk = core.box((0.09, w * 0.36, 0.035), m=L["tyre"], bevel=0.008)
                blk.location = (math.cos(ang) * (r - 0.01), s * w * 0.22 + (0.02 if i % 2 else -0.02) * s,
                                math.sin(ang) * (r - 0.01))
                blk.rotation_euler = (0, -ang + math.pi / 2, 0)
                parts.append(blk)
    rm = rim_mat or (L["alloy"] if a.style.startswith("alloy") else L["steel"] if "steel" in a.style else L["alloy_dark"])
    face = side * w * 0.36
    # Rim: a dish with a lip.
    rim = core.lathe([(rim_r * 0.99, -w * 0.42), (rim_r, w * 0.36), (rim_r * 1.04, w * 0.42), (rim_r * 0.92, w * 0.44),
                      (rim_r * 0.85, w * 0.30)], rm, n=36, name="rim")
    rim.rotation_euler = (-math.pi / 2 if side > 0 else math.pi / 2, 0, 0)
    parts.append(rim)
    disc = core.cyl(rim_r * 0.78, 0.02, at=(0, -side * w * 0.05, 0), m=L["disc"], axis="y", n=28)
    parts.append(disc)
    back = core.cyl(rim_r * 0.9, 0.01, at=(0, -side * w * 0.2, 0), m=L["alloy_dark"], axis="y", n=28)
    parts.append(back)
    hub = core.cyl(rim_r * 0.2, 0.05, at=(0, face * 0.85, 0), m=rm, axis="y", n=18, bevel=0.01)
    parts.append(hub)
    if a.style in ("alloy5", "alloy_multi", "offroad"):
        spokes = 5 if a.style != "alloy_multi" else 10
        for i in range(spokes):
            ang = 2 * math.pi * i / spokes
            sp = core.box((rim_r * 0.72, 0.035, rim_r * (0.2 if spokes == 5 else 0.09)), m=rm, bevel=0.012)
            sp.location = (math.cos(ang) * rim_r * 0.5, face * 0.6, math.sin(ang) * rim_r * 0.5)
            sp.rotation_euler = (0, -ang, 0)
            parts.append(sp)
        cap = core.cyl(rim_r * 0.12, 0.03, at=(0, face * 0.98, 0), m=L["chrome"], axis="y", n=16, bevel=0.006)
        parts.append(cap)
    elif a.style == "steel_hubcap":
        cap = core.lathe([(0.0, 0), (rim_r * 0.92, 0), (rim_r * 0.88, 0.015), (rim_r * 0.4, 0.035), (0, 0.04)],
                         L["chrome"] if rim_mat is None else rim_mat, n=32)
        cap.rotation_euler = (-math.pi / 2 if side > 0 else math.pi / 2, 0, 0)
        cap.location = (0, face * 0.9, 0)
        parts.append(cap)
    else:  # plain steel: holes as dark dots
        for i in range(6):
            ang = 2 * math.pi * i / 6
            d = core.cyl(rim_r * 0.1, 0.02, at=(math.cos(ang) * rim_r * 0.55, face * 0.9, math.sin(ang) * rim_r * 0.55),
                         m=L["alloy_dark"], axis="y", n=10)
            parts.append(d)
    # Wheel nuts.
    for i in range(5):
        ang = 2 * math.pi * i / 5 + 0.3
        nut = core.cyl(0.013, 0.03, at=(math.cos(ang) * rim_r * 0.28, face * 0.92, math.sin(ang) * rim_r * 0.28),
                       m=L["chrome"], axis="y", n=6)
        parts.append(nut)
    ob = core.join(parts, name)
    return ob


def arch_liner(a: Axle, side: int, L: dict, body_w: float, depth: float = 0.32, paint=None, flare: float = 0.0):
    """The dark wheel-well behind a wheel, and (with `flare`) a lip round the arch."""
    R = a.radius + a.arch_gap
    pts = core.arc(a.x, a.radius, R + 0.005, 0, math.pi, 18)
    y_out = side * (body_w / 2 - 0.02)
    y_in = side * (body_w / 2 - depth)
    bm = bmesh.new()
    outer = [bm.verts.new((x, y_out, z)) for x, z in pts]
    inner = [bm.verts.new((x, y_in, z)) for x, z in pts]
    for i in range(len(pts) - 1):
        bm.faces.new((outer[i], outer[i + 1], inner[i + 1], inner[i]))
    # A back wall to hide the body's inside.
    back = [bm.verts.new((x, y_in, z)) for x, z in pts]
    c = bm.verts.new((a.x, y_in, a.radius))
    for i in range(len(pts) - 1):
        bm.faces.new((c, back[i], back[i + 1]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = core.obj_from_bmesh("arch", bm, [L["arch"]])
    parts = [ob]
    if flare > 0 and paint is not None:
        lip = []
        for x, z in core.arc(a.x, a.radius, R + flare * 0.5, -0.05, math.pi + 0.05, 22):
            lip.append((x, side * (body_w / 2 - 0.01), z))
        parts.append(core.tube(lip, flare * 0.55, paint, n=8))
    return parts


# --------------------------------------------------------------------------------------------
# Finishing
# --------------------------------------------------------------------------------------------


@dataclass
class Built:
    model: bpy.types.Object
    wheels: dict[str, bpy.types.Object]
    axles: list[Axle]
    extra_nodes: dict[str, bpy.types.Object] = field(default_factory=dict)


def standard_wheels(axles: Sequence[Axle], L: dict, rim_mat=None) -> dict[str, bpy.types.Object]:
    out = {}
    names = ["f", "r", "m", "m2"]
    for k, a in enumerate(axles):
        tag = names[k] if k < 2 else f"m{k}"
        for side, lr in ((1, "l"), (-1, "r")):
            nm = f"wheel_{tag}{lr}"
            if k == 0:
                nm = f"wheel_f{lr}"
            elif k == len(axles) - 1:
                nm = f"wheel_r{lr}"
            else:
                nm = f"wheel_m{k}{lr}"
            w = wheel(a, L, nm, side, rim_mat)
            if a.twin:
                w2 = wheel(a, L, nm + "_b", side, rim_mat)
                w2.location = (0, -side * (a.width + 0.02), 0)
                w = core.join([w, w2], nm)
            w.location = (a.x, side * a.track / 2, a.radius)
            out[nm] = w
    return out
