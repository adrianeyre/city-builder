"""
The pieces every venue is built from, in city metres (x along the city's x, y along its y, z up;
a footprint of w x h tiles spans 0..13w by 0..13h): a ground slab with kerbed edges, paths and
tarmac, trees, hedges, fences with gaps, lamp posts, benches, bins, flags, signs and buildings with
windows, doors, canopies and roofs. Everything is `custom_` material, in the art's palette.
"""
from __future__ import annotations

import math
import random
from typing import Sequence

import bmesh
from mathutils import Vector

from . import core

M = 13.0


def P() -> dict:
    """The venue palette (sRGB hex, as the art bible's swatches)."""
    return {
        "grass": core.mat("grass_lawn", "#5f9a3c", 0.95),
        "grass_dark": core.mat("grass_dark", "#4d8431", 0.95),
        "paving": core.mat("paving_light", "#cfc8b8", 0.9),
        "kerb": core.mat("kerb_stone", "#b9b4a8", 0.85),
        "tarmac": core.mat("tarmac_dark", "#3d4146", 0.92),
        "line": core.mat("line_white", "#eeeeea", 0.7),
        "dirt": core.mat("dirt_track", "#9a7650", 0.98),
        "dirt_dark": core.mat("dirt_dark", "#7a5a3a", 0.98),
        "gravel": core.mat("gravel_path", "#b8ad98", 0.95),
        "concrete": core.mat("concrete_slab", "#a9aaa5", 0.9),
        "concrete_dark": core.mat("concrete_dark", "#7d7f7c", 0.9),
        "brick": core.mat("brick_red", "#9c4a36", 0.85),
        "render": core.mat("render_cream", "#e9e2d0", 0.8),
        "white": core.mat("wall_white", "#f0f0ec", 0.7),
        "roof_slate": core.mat("roof_slate", "#4a5058", 0.7),
        "roof_metal": core.mat("roof_metal", "#7a8590", 0.45, 0.5),
        "roof_green": core.mat("roof_green", "#3d6b4a", 0.6),
        "cladding": core.mat("corrugated_grey", "#8b949c", 0.5, 0.4),
        "cladding_green": core.mat("corrugated_green", "#4f6b55", 0.55, 0.3),
        "glass": core.mat("glass_window", "#2f4a5e", 0.08),
        "frame": core.mat("window_frame_white", "#eceae4", 0.5),
        "frame_dark": core.mat("window_frame_dark", "#2b2e33", 0.5),
        "door": core.mat("door_dark", "#3a3f46", 0.5),
        "steel": core.mat("steel_frame", "#6d757d", 0.45, 0.8),
        "steel_dark": core.mat("steel_dark", "#3b4046", 0.5, 0.8),
        "yellow": core.mat("safety_yellow", "#e6b81e", 0.5),
        "red": core.mat("signal_red", "#c0392b", 0.45),
        "blue": core.mat("brand_blue", "#2a5d9c", 0.45),
        "wood": core.mat("timber_light", "#b0834f", 0.8),
        "wood_dark": core.mat("timber_dark", "#6e4a2c", 0.8),
        "leaf": core.mat("foliage_tree", "#3f7d34", 0.9),
        "leaf_light": core.mat("foliage_light", "#5f9a3c", 0.9),
        "conifer": core.mat("foliage_conifer", "#2e5e35", 0.9),
        "trunk": core.mat("bark_trunk", "#5a4330", 0.9),
        "hedge": core.mat("foliage_hedge", "#3c6e32", 0.95),
        "water": core.mat("lp_lake_water", "#3f86b3", 0.08),
        "sand": core.mat("sand_beach", "#d9c48f", 0.95),
        "rubber": core.mat("rubber_black", "#1c1d1f", 0.8),
        "chrome": core.mat("chrome", (0.761, 0.791, 0.823), 0.1, 1.0),
        "lamp": core.mat("glow_lamp", "#fff4d6", 0.3, emit=1.2),
        "canvas_red": core.mat("canvas_red", "#c0392b", 0.7),
        "canvas_white": core.mat("canvas_white", "#f2efe6", 0.7),
    }


def ground(w: int, h: int, pal, mat=None, inset: float = 0.0, height: float = 0.2):
    """The lot's ground: a slab over the footprint with a bevelled edge, its top at `height`."""
    W, H = w * M - 2 * inset, h * M - 2 * inset
    return core.box((W, H, height), at=(w * M / 2, h * M / 2, height / 2), m=mat or pal["grass"], bevel=0.06)


def slab(x0, y0, x1, y1, z, m, t=0.04, bevel=0.02):
    """A flat patch (path, tarmac, pad) from (x0, y0) to (x1, y1), its top at `z`."""
    return core.box((abs(x1 - x0), abs(y1 - y0), t), at=((x0 + x1) / 2, (y0 + y1) / 2, z - t / 2 + 0.001), m=m,
                    bevel=bevel)


def disc(cx, cy, r, z, m, t=0.04, n=48):
    return core.cyl(r, t, at=(cx, cy, z - t / 2 + 0.001), m=m, n=n)


def path_strip(points: Sequence[tuple[float, float]], width: float, z: float, m, t=0.04, closed=False):
    """A path of `width` along a polyline across the ground, its top at `z`."""
    pts = [(x, y, z - t / 2) for x, y in points]
    return core.sweep(pts, [(-width / 2, -t / 2), (width / 2, -t / 2), (width / 2, t / 2), (-width / 2, t / 2)],
                      m, closed=closed)


def tree(x, y, z, pal, s=1.0, kind="round", seed=0):
    r = random.Random(seed)
    parts = []
    if kind == "conifer":
        parts.append(core.cyl(0.18 * s, 1.2 * s, at=(x, y, z + 0.6 * s), m=pal["trunk"], n=8))
        for k in range(4):
            parts.append(core.cyl((1.9 - k * 0.4) * s, 1.6 * s, at=(x, y, z + (1.6 + k * 1.15) * s), m=pal["conifer"],
                                  r2=0.25 * s, n=12))
    else:
        parts.append(core.cyl(0.2 * s, 2.4 * s, at=(x, y, z + 1.2 * s), m=pal["trunk"], n=8, r2=0.14 * s))
        m = pal["leaf"] if r.random() < 0.6 else pal["leaf_light"]
        for k in range(5):
            a = r.random() * math.tau
            d = r.uniform(0.3, 0.9) * s
            parts.append(core.sphere(r.uniform(1.1, 1.6) * s, at=(x + math.cos(a) * d, y + math.sin(a) * d,
                                                                 z + (3.2 + r.uniform(-0.3, 0.7)) * s), m=m, n=8))
    return parts


def hedge(x0, y0, x1, y1, z, pal, h=1.1, w=0.8):
    L = math.hypot(x1 - x0, y1 - y0)
    ob = core.box((L, w, h), at=((x0 + x1) / 2, (y0 + y1) / 2, z + h / 2), m=pal["hedge"], bevel=0.25, segs=3)
    ob.rotation_euler.z = math.atan2(y1 - y0, x1 - x0)
    return [ob]


def fence(points: Sequence[tuple[float, float]], z: float, pal, h=1.1, spacing=2.0, m=None, rails=2, closed=False):
    """A post-and-rail fence along a polyline."""
    m = m or pal["white"]
    parts = []
    pts = list(points) + ([points[0]] if closed else [])
    for (ax, ay), (bx, by) in zip(pts, pts[1:]):
        L = math.hypot(bx - ax, by - ay)
        n = max(1, int(L / spacing))
        for i in range(n + 1):
            t = i / n
            parts.append(core.box((0.1, 0.1, h), at=(ax + (bx - ax) * t, ay + (by - ay) * t, z + h / 2), m=m, bevel=0.02))
        for k in range(rails):
            rz = z + h * (0.45 + 0.5 * k / max(1, rails - 1)) if rails > 1 else z + h * 0.9
            rail = core.box((L, 0.05, 0.08), at=((ax + bx) / 2, (ay + by) / 2, rz), m=m, bevel=0.015)
            rail.rotation_euler.z = math.atan2(by - ay, bx - ax)
            parts.append(rail)
    return parts


def mesh_fence(points, z, pal, h=2.0, spacing=2.5):
    """A security fence: posts and a see-through mesh panel (drawn as a dark grid)."""
    parts = []
    mesh = core.mat("fence_mesh", "#4a5a4c", 0.6, 0.3)
    for (ax, ay), (bx, by) in zip(points, points[1:]):
        L = math.hypot(bx - ax, by - ay)
        ang = math.atan2(by - ay, bx - ax)
        n = max(1, int(L / spacing))
        for i in range(n + 1):
            t = i / n
            parts.append(core.cyl(0.04, h, at=(ax + (bx - ax) * t, ay + (by - ay) * t, z + h / 2), m=pal["steel_dark"], n=8))
        for k in range(int(h / 0.25) + 1):
            r = core.box((L, 0.015, 0.015), at=((ax + bx) / 2, (ay + by) / 2, z + k * 0.25), m=mesh)
            r.rotation_euler.z = ang
            parts.append(r)
        for i in range(int(L / 0.3)):
            t = (i + 0.5) / int(L / 0.3)
            parts.append(core.box((0.015, 0.015, h), at=(ax + (bx - ax) * t, ay + (by - ay) * t, z + h / 2), m=mesh))
    return parts


def lamp_post(x, y, z, pal, h=4.5, arm=0.6, ang=0.0):
    parts = [core.cyl(0.07, h, at=(x, y, z + h / 2), m=pal["steel_dark"], n=10, r2=0.05),
             core.cyl(0.14, 0.3, at=(x, y, z + 0.15), m=pal["steel_dark"], n=10)]
    hx, hy = x + math.cos(ang) * arm, y + math.sin(ang) * arm
    parts.append(core.tube([(x, y, z + h), (hx, hy, z + h + 0.05)], 0.035, pal["steel_dark"], n=6))
    parts.append(core.box((0.42, 0.2, 0.08), at=(hx, hy, z + h), m=pal["steel_dark"], bevel=0.03))
    parts.append(core.box((0.36, 0.15, 0.02), at=(hx, hy, z + h - 0.05), m=pal["lamp"]))
    return parts


def bench(x, y, z, pal, ang=0.0):
    parts = []
    c, s = math.cos(ang), math.sin(ang)

    def at(dx, dy, dz):
        return (x + dx * c - dy * s, y + dx * s + dy * c, z + dz)

    for k in range(3):
        b = core.box((1.6, 0.12, 0.04), at=at(0, -0.15 + k * 0.14, 0.45), m=pal["wood"], bevel=0.01)
        b.rotation_euler.z = ang
        parts.append(b)
    for k in range(2):
        b = core.box((1.6, 0.04, 0.12), at=at(0, 0.24, 0.62 + k * 0.16), m=pal["wood"], bevel=0.01)
        b.rotation_euler.z = ang
        parts.append(b)
    for dx in (-0.65, 0.65):
        b = core.box((0.06, 0.5, 0.45), at=at(dx, 0.03, 0.225), m=pal["steel_dark"], bevel=0.01)
        b.rotation_euler.z = ang
        parts.append(b)
    return parts


def bin_(x, y, z, pal):
    return [core.cyl(0.25, 0.85, at=(x, y, z + 0.425), m=core.mat("bin_green", "#2d5a3a", 0.6), n=14, bevel=0.02),
            core.cyl(0.27, 0.06, at=(x, y, z + 0.87), m=pal["steel_dark"], n=14)]


def flag(x, y, z, pal, colour="#c0392b", h=7.0, ang=0.0):
    m = core.mat("flag_" + colour.strip("#"), colour, 0.7)
    parts = [core.cyl(0.06, h, at=(x, y, z + h / 2), m=pal["white"], n=8, r2=0.04),
             core.sphere(0.08, at=(x, y, z + h + 0.05), m=pal["chrome"], n=6)]
    pts = []
    for i in range(9):
        t = i / 8
        pts.append((x + math.cos(ang) * t * 1.6, y + math.sin(ang) * t * 1.6 + 0.0, z + h - 0.55 + 0.08 * math.sin(t * 6)))
    parts.append(core.sweep(pts, [(-0.015, -0.5), (0.015, -0.5), (0.015, 0.5), (-0.015, 0.5)], m, up=(0, 1, 0)))
    return parts


def sign_board(x, y, z, w, h, m_face, pal, ang=0.0, posts=True, post_h=1.6, stripe=None):
    """A sign on two posts: a coloured board with a white panel and stripes of 'lettering'."""
    parts = []
    c, s = math.cos(ang), math.sin(ang)
    board = core.box((w, 0.12, h), at=(x, y, z + post_h + h / 2), m=m_face, bevel=0.03)
    board.rotation_euler.z = ang
    parts.append(board)
    for k in range(3):
        lw = w * (0.7 - k * 0.15)
        b = core.box((lw, 0.14, h * 0.1), at=(x, y, z + post_h + h * (0.72 - k * 0.22)), m=stripe or pal["white"])
        b.rotation_euler.z = ang
        parts.append(b)
    if posts:
        for d in (-w * 0.38, w * 0.38):
            parts.append(core.cyl(0.07, post_h + h * 0.5, at=(x + c * d, y + s * d, z + (post_h + h * 0.5) / 2),
                                  m=pal["steel_dark"], n=8))
    return parts


def building(x0, y0, x1, y1, z, height, pal, wall=None, roof="flat", roof_m=None, windows=True, door_side="+y",
             win_h=1.4, storey=3.2, overhang=0.3, pitch=0.35, parapet=True, win_m=None):
    """
    A building over (x0, y0)-(x1, y1): walls with rows of framed windows on every side, a door
    on `door_side`, and a flat roof with a parapet, a pitched (`gable`, along x) or a hipped roof.
    """
    wall = wall or pal["render"]
    roof_m = roof_m or (pal["roof_slate"] if roof != "flat" else pal["concrete_dark"])
    win_m = win_m or pal["glass"]
    W, D = x1 - x0, y1 - y0
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    parts = [core.box((W, D, height), at=(cx, cy, z + height / 2), m=wall, bevel=0.05)]
    # Plinth.
    parts.append(core.box((W + 0.1, D + 0.1, 0.35), at=(cx, cy, z + 0.175), m=pal["concrete_dark"], bevel=0.03))
    storeys = max(1, int(height / storey))
    if windows:
        for side in ("+x", "-x", "+y", "-y"):
            along = W if side in ("+y", "-y") else D
            n = max(1, int(along / 2.6))
            for k in range(storeys):
                zz = z + storey * k + storey * 0.55
                for i in range(n):
                    t = (i + 0.5) / n
                    if side == door_side and k == 0 and abs(t - 0.5) < 0.5 / n + 1e-6:
                        continue
                    if side in ("+y", "-y"):
                        px, py = x0 + W * t, (y1 if side == "+y" else y0)
                        sz = (1.1, 0.12, win_h)
                    else:
                        px, py = (x1 if side == "+x" else x0), y0 + D * t
                        sz = (0.12, 1.1, win_h)
                    parts.append(core.box((sz[0] + (0.14 if sz[0] > 0.5 else 0), sz[1] + (0.14 if sz[1] > 0.5 else 0),
                                           win_h + 0.14), at=(px, py, zz), m=pal["frame"], bevel=0.02))
                    out = 0.04
                    gx = px + (out if side == "+x" else -out if side == "-x" else 0)
                    gy = py + (out if side == "+y" else -out if side == "-y" else 0)
                    parts.append(core.box(sz, at=(gx, gy, zz), m=win_m, bevel=0.01))
                    parts.append(core.box((sz[0] + 0.2 if sz[0] > 0.5 else 0.2, sz[1] + 0.2 if sz[1] > 0.5 else 0.2, 0.06),
                                          at=(px, py, zz - win_h / 2 - 0.08), m=pal["kerb"]))
    # Door.
    if door_side:
        if door_side in ("+y", "-y"):
            dx, dy = cx, (y1 if door_side == "+y" else y0)
            parts.append(core.box((1.6, 0.16, 2.3), at=(dx, dy, z + 1.15), m=pal["door"], bevel=0.02))
            parts.append(core.box((1.9, 0.12, 2.5), at=(dx, dy, z + 1.25), m=pal["frame_dark"], bevel=0.02))
            parts.append(core.box((2.4, 1.2, 0.12), at=(dx, dy + (0.6 if door_side == "+y" else -0.6), z + 2.75),
                                  m=pal["steel_dark"], bevel=0.03))
        else:
            dx, dy = (x1 if door_side == "+x" else x0), cy
            parts.append(core.box((0.16, 1.6, 2.3), at=(dx, dy, z + 1.15), m=pal["door"], bevel=0.02))
            parts.append(core.box((0.12, 1.9, 2.5), at=(dx, dy, z + 1.25), m=pal["frame_dark"], bevel=0.02))
            parts.append(core.box((1.2, 2.4, 0.12), at=(dx + (0.6 if door_side == "+x" else -0.6), dy, z + 2.75),
                                  m=pal["steel_dark"], bevel=0.03))
    top = z + height
    if roof == "flat":
        parts.append(core.box((W + 0.1, D + 0.1, 0.25), at=(cx, cy, top + 0.05), m=pal["kerb"], bevel=0.03))
        parts.append(core.box((W - 0.4, D - 0.4, 0.06), at=(cx, cy, top + 0.15), m=roof_m))
    elif roof == "gable":
        rise = D / 2 * pitch * 2
        r = _gable(W + 2 * overhang, D + 2 * overhang, rise, roof_m)
        r.location = (cx, cy, top)
        parts.append(r)
        gab = _gable_end(W, D, rise, wall)
        gab.location = (cx, cy, top)
        parts.append(gab)
    return parts


def _gable(L, D, rise, m):
    """A pitched roof along x: two sloping slabs meeting at a ridge."""
    t = 0.15
    bm = bmesh.new()
    pts = [(-D / 2, 0), (0, rise), (D / 2, 0), (D / 2, -t), (0, rise - t * 1.4), (-D / 2, -t)]
    front = [bm.verts.new((-L / 2, y, z)) for y, z in pts]
    back = [bm.verts.new((L / 2, y, z)) for y, z in pts]
    bm.faces.new(front[::-1])
    bm.faces.new(back)
    n = len(pts)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((front[i], front[j], back[j], back[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = core.obj_from_bmesh("roof", bm, [m])
    core.smooth(ob, 20)
    return ob


def _gable_end(W, D, rise, m):
    bm = bmesh.new()
    pts = [(-D / 2, 0), (0, rise - 0.1), (D / 2, 0)]
    for x in (-W / 2, W / 2):
        vs = [bm.verts.new((x, y, z)) for y, z in pts]
        bm.faces.new(vs)
    a = [v for v in bm.verts][:3]
    b = [v for v in bm.verts][3:]
    for i in range(3):
        j = (i + 1) % 3
        bm.faces.new((a[i], a[j], b[j], b[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return core.obj_from_bmesh("gable", bm, [m])


def hangar(x0, y0, x1, y1, z, pal, wall=None, door_side="+y", door_w=None, open_door=True, height=None):
    """A barrel-vaulted hangar along y with a big door at `door_side` end (open: a dark inside)."""
    wall = wall or pal["cladding"]
    W, D = x1 - x0, y1 - y0
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    R = W / 2
    eave = height or 3.0
    parts = []
    # The vault: half a tube along y.
    pts = core.arc(0, 0, R, 0, math.pi, 24)
    sec = [(x, zz) for x, zz in pts]
    bm = bmesh.new()
    rings = []
    for y in (y0, y1):
        rings.append([bm.verts.new((cx + x, y, z + eave + zz * 0.55)) for x, zz in sec])
    for i in range(len(sec) - 1):
        bm.faces.new((rings[0][i], rings[0][i + 1], rings[1][i + 1], rings[1][i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    vault = core.obj_from_bmesh("vault", bm, [wall])
    sol = vault.modifiers.new("t", "SOLIDIFY")
    sol.thickness = 0.12
    core.smooth(vault, 30)
    parts.append(vault)
    # Ribs over the vault.
    for k in range(int(D / 3) + 1):
        y = y0 + D * k / int(D / 3)
        rib = [(cx + x * 1.01, y, z + eave + zz * 0.555) for x, zz in core.arc(0, 0, R, 0, math.pi, 24)]
        parts.append(core.tube(rib, 0.06, pal["steel"], n=6))
    # Side walls.
    for x in (x0, x1):
        parts.append(core.box((0.2, D, eave), at=(x, cy, z + eave / 2), m=wall))
    # End walls: the back closed, the front with a door opening.
    def end_wall(y, door):
        out = []
        bm = bmesh.new()
        poly = [(cx + x, zz * 0.55 + z + eave) for x, zz in core.arc(0, 0, R, 0, math.pi, 24)]
        poly = [(x1, z)] + [(x1, z + eave)] + poly[1:-1] + [(x0, z + eave), (x0, z)]
        vs = [bm.verts.new((px, y, pz)) for px, pz in poly]
        bm.faces.new(vs)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        ob = core.obj_from_bmesh("end", bm, [wall])
        sol = ob.modifiers.new("t", "SOLIDIFY")
        sol.thickness = 0.15
        out.append(ob)
        return out

    back_y = y0 if door_side == "+y" else y1
    front_y = y1 if door_side == "+y" else y0
    parts += end_wall(back_y, False)
    dw = door_w or W * 0.75
    dh = eave + R * 0.4
    # The front: wall panels each side of the door, a header over it.
    side_w = (W - dw) / 2
    for x in (x0 + side_w / 2, x1 - side_w / 2):
        parts.append(core.box((side_w, 0.15, eave + R * 0.3), at=(x, front_y, z + (eave + R * 0.3) / 2), m=wall))
    hdr = end_wall(front_y, True)
    # Cut the door out of the front gable by covering only above the door.
    for o in hdr:
        o.location.z += 0
    header = core.box((W, 0.16, 0.6), at=(cx, front_y, z + dh + 0.3), m=pal["steel_dark"], bevel=0.03)
    parts.append(header)
    gable_top = [(cx + x, zz * 0.55 + z + eave) for x, zz in core.arc(0, 0, R, 0, math.pi, 24)]
    bm = bmesh.new()
    top_pts = [(px, pz) for px, pz in gable_top if pz >= z + dh + 0.55]
    vs = [bm.verts.new((px, front_y, pz)) for px, pz in [(x1, z + dh + 0.6)] + top_pts + [(x0, z + dh + 0.6)]]
    if len(vs) >= 3:
        bm.faces.new(vs)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        g = core.obj_from_bmesh("gtop", bm, [wall])
        g.modifiers.new("t", "SOLIDIFY").thickness = 0.15
        parts.append(g)
    for o in hdr:
        import bpy

        bpy.data.objects.remove(o)
    # Sliding doors, slid open to the sides.
    for x in (x0 + side_w * 0.5, x1 - side_w * 0.5):
        parts.append(core.box((side_w * 1.05, 0.12, dh), at=(x, front_y + (0.2 if door_side == "+y" else -0.2), z + dh / 2),
                              m=pal["cladding_green"] if wall is not pal["cladding_green"] else pal["cladding"]))
    parts.append(slab(x0 + 0.1, y0 + 0.1, x1 - 0.1, y1 - 0.1, z + 0.02, pal["concrete"]))
    return parts


def figure(x, y, z, seed, pal, ang=0.0):
    """A little person for the map sprite only (Explore animates its own)."""
    r = random.Random(seed)
    cols = ["#c0392b", "#2a5d9c", "#e6b81e", "#3d6b4a", "#f0f0ec", "#7d3c98", "#e67e22"]
    shirt = core.mat("pp_sprite_top_" + str(seed % 7), cols[seed % 7], 0.7)
    legs = core.mat("pp_sprite_legs", "#2c3e5c", 0.8)
    skin = core.mat("pp_sprite_skin", ["#e0b896", "#c99a7a", "#8d5a3b"][seed % 3], 0.6)
    h = r.uniform(1.6, 1.85)
    return [core.cyl(0.13, h * 0.47, at=(x, y, z + h * 0.235), m=legs, n=8),
            core.cyl(0.18, h * 0.33, at=(x, y, z + h * 0.62), m=shirt, n=8, r2=0.15),
            core.sphere(0.12, at=(x, y, z + h * 0.88), m=skin, n=8)]
