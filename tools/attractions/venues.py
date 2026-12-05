"""
The ten new venues, each a Building with drivable or flyable vehicles standing at it (`props`),
people and riders moving round it (`actors`) and, for some, a ride (`rides`):

    tank museum, rocket pad, balloon field, watersports lake, dodgems, motocross track,
    miniature railway, zip wire, aerodrome and monster truck arena.

Each is modelled in city metres (x along the city's x, y along its y, z up; a footprint of w x h
tiles spans 0..13w by 0..13h) and mirrored into the export frame. Positions given to the game are
in the Building's model space: (x, height, y).
"""
from __future__ import annotations

import math
import random

try:  # Blender's Python: the builders. Plain Python only needs the lists.
    from lib import core
    from lib import scenery as S
except ImportError:  # pragma: no cover
    core = S = None

M = 13.0
Z0 = 0.2  # the lots' ground
WATER = 0.32  # a lake's water, as `LAKE_WATER` in the game


def at(x, y, z=Z0):
    return [round(x, 3), round(z, 3), round(y, 3)]


VEHICLE_GROUND = 0.083  # a fleet model's tyres (or waterline) above its origin


def prop(model, x, y, heading, z=Z0):
    """A vehicle standing on ground (or afloat on water) at height `z` at (x, y), facing `heading`
    (radians from +x towards +y)."""
    return {"model": model, "at": at(x, y, z - VEHICLE_GROUND), "yaw": round(math.pi / 2 - heading, 4)}


def walk(points, n=4, speed=1.3, loop=True, z=Z0, kind="walk"):
    return {"kind": kind, "path": [at(x, y, z) for x, y in points], "loop": loop, "n": n, "speed": speed}


def ride(model, points3, n=2, speed=6.0, loop=True):
    return {"kind": "ride", "model": model, "path": [at(x, y, z) for x, y, z in points3], "loop": loop, "n": n,
            "speed": speed}


def ellipse(cx, cy, rx, ry, n=32, a0=0.0):
    return [(cx + rx * math.cos(a0 + math.tau * i / n), cy + ry * math.sin(a0 + math.tau * i / n)) for i in range(n)]


def people(points, pal, seed=0):
    """Little people for the map sprite only."""
    parts = []
    for k, (x, y) in enumerate(points):
        parts += S.figure(x, y, Z0, seed + k, pal)
    return parts


def lattice(x, y, z0, z1, w, m, step=2.0, r=0.06):
    """A square lattice tower: four legs and zig-zag bracing."""
    parts = []
    c = [(x - w / 2, y - w / 2), (x + w / 2, y - w / 2), (x + w / 2, y + w / 2), (x - w / 2, y + w / 2)]
    for cx, cy in c:
        parts.append(core.tube([(cx, cy, z0), (cx, cy, z1)], r, m, n=8))
    n = max(1, int((z1 - z0) / step))
    for k in range(n):
        za, zb = z0 + (z1 - z0) * k / n, z0 + (z1 - z0) * (k + 1) / n
        for i in range(4):
            (ax, ay), (bx, by) = c[i], c[(i + 1) % 4]
            parts.append(core.tube([(ax, ay, za), (bx, by, zb)], r * 0.5, m, n=6))
            parts.append(core.tube([(ax, ay, zb), (bx, by, zb)], r * 0.5, m, n=6))
    return parts


def stand(x0, y0, x1, y1, pal, rows=5, rise=0.55, depth=0.9, facing="-y", roof=True, seat=None):
    """A stand of stepped seating rows facing `facing`, with a roof on posts."""
    parts = []
    seat = seat or core.mat("seat_blue", "#2a5d9c", 0.5)
    W = x1 - x0
    for k in range(rows):
        yy = (y0 + k * depth) if facing == "-y" else (y1 - k * depth)
        zz = Z0 + rise * (k + 1)
        parts.append(core.box((W, depth, rise * (k + 1)), at=((x0 + x1) / 2, yy + depth / 2 * (1 if facing == "-y" else -1),
                                                               Z0 + rise * (k + 1) / 2), m=pal["concrete"], bevel=0.02))
        n = int(W / 0.6)
        for i in range(n):
            parts.append(core.box((0.45, 0.4, 0.12), at=(x0 + 0.3 + i * 0.6, yy + (0.5 if facing == "-y" else -0.5),
                                                         zz + 0.08), m=seat, bevel=0.02))
    if roof:
        top = Z0 + rise * rows + 3.2
        yb = y0 + rows * depth if facing == "-y" else y1 - rows * depth
        for x in (x0 + 0.3, (x0 + x1) / 2, x1 - 0.3):
            parts.append(core.cyl(0.12, top - Z0, at=(x, yb + (0.3 if facing == "-y" else -0.3), (top + Z0) / 2),
                                  m=pal["steel"], n=10))
        parts.append(core.box((W + 0.6, rows * depth + 1.0, 0.18), at=((x0 + x1) / 2, (y0 + y1) / 2, top), m=pal["roof_metal"],
                              bevel=0.03))
    return parts


# --------------------------------------------------------------------------------------------
# 1. Tank museum (5 x 4): a brick hall, a workshop and the yard with eight tanks to drive.
# --------------------------------------------------------------------------------------------

TANKS = ["tank-mark4", "tank-renault", "tank-sherman", "tank-tiger", "tank-t34", "tank-centurion", "tank-challenger",
         "tank-abrams"]


def tank_museum(pal, L):
    W, H = 5 * M, 4 * M
    p = [S.ground(5, 4, pal)]
    p.append(S.slab(2, 2, W - 2, 31, Z0 + 0.03, pal["tarmac"]))
    # Parking bays painted for the tanks.
    for row, y in enumerate((9.5, 23.5)):
        for k in range(4):
            x = 9 + k * 15.5
            for dx in (-5.5, 5.5):
                p.append(S.slab(x + dx - 0.08, y - 5.0, x + dx + 0.08, y + 5.0, Z0 + 0.04, pal["line"], t=0.01, bevel=0))
            p += S.sign_board(x + 5.2, y + (5.3 if row else -5.3), Z0, 1.3, 0.8, pal["frame_dark"], pal, post_h=0.6)
    p += S.building(5, 35, 45, 50, Z0, 9.5, pal, wall=pal["brick"], roof="gable", roof_m=pal["roof_slate"],
                    door_side="-y", storey=4.7, win_h=2.2)
    # The entrance portico and its sign.
    p.append(core.box((10, 3, 0.3), at=(25, 33.5, Z0 + 4.2), m=pal["concrete"], bevel=0.05))
    for x in (20.5, 29.5):
        p.append(core.cyl(0.28, 4.0, at=(x, 32.4, Z0 + 2.0), m=pal["concrete"], n=16))
    p.append(core.box((9, 0.25, 1.4), at=(25, 32.1, Z0 + 5.2), m=core.mat("museum_sign", "#3b4a2c", 0.5), bevel=0.03))
    for k in range(3):
        p.append(core.box((6.5 - k * 1.5, 0.27, 0.16), at=(25, 32.0, Z0 + 5.6 - k * 0.38), m=pal["yellow"]))
    p += S.hangar(48, 34, 62, 51, Z0, pal, wall=pal["cladding_green"], door_side="-y", height=4.0)
    for x in (3.5, 61.5):
        p += S.flag(x, 33, Z0, pal, colour="#3b4a2c", h=8)
    p += S.flag(46.8, 33, Z0, pal, colour="#c8202f", h=8)
    for x in range(4, 64, 12):
        p += S.lamp_post(x, 1.2, Z0, pal, ang=math.pi / 2)
    for x in (12, 38):
        p += S.bench(x, 33.2, Z0, pal, ang=0)
    p += S.bin_(15, 33.0, Z0, pal)
    # Tank traps and a stack of shells by the workshop.
    for k in range(4):
        x, y = 50 + k * 3, 32.5
        for a in range(3):
            b = core.box((1.6, 0.18, 0.18), at=(x, y, Z0 + 0.6), m=pal["steel_dark"])
            b.rotation_euler = (a * math.pi / 3, math.pi / 4, a * math.pi / 3)
            p.append(b)
    for k in range(5):
        p += S.tree(1.5 + k * 0.1, 36 + k * 3.3, Z0, pal, s=0.85, kind="conifer", seed=k)
    props = []
    for i, model in enumerate(TANKS):
        row, k = divmod(i, 4)
        props.append(prop(model, 9 + k * 15.5, 9.5 + row * 14, -math.pi / 2))
    actors = [walk([(3.5, 16.5), (61, 16.5), (61, 30), (3.5, 30)], n=6),
              walk([(25, 31.5), (25, 17), (54, 17)], n=3, loop=False),
              walk([(4, 3.2), (60, 3.2)], n=3, loop=False, speed=1.4)]
    extra = people([(10, 16), (22, 17), (31, 29), (44, 16.5), (57, 30), (25, 31)], pal)
    return p, extra, props, actors, []


# --------------------------------------------------------------------------------------------
# 2. Rocket pad (4 x 4): the launch pad and its service tower, fuel tanks, a control bunker and
# a viewing stand. The rocket on the pad is flown.
# --------------------------------------------------------------------------------------------


def rocket_pad(pal, L):
    W, H = 4 * M, 4 * M
    p = [S.ground(4, 4, pal, mat=pal["grass_dark"])]
    cx, cy = 26, 22
    p.append(S.disc(cx, cy, 12.5, Z0 + 0.35, pal["concrete"], t=0.4))
    p.append(S.disc(cx, cy, 4.2, Z0 + 0.37, pal["concrete_dark"], t=0.02))
    # The flame trench: a dark slot across the pad, under a steel grating.
    p.append(core.box((26, 3.4, 0.05), at=(cx, cy, Z0 + 0.36), m=core.mat("trench_soot", "#26231f", 0.9)))
    for k in range(13):
        p.append(core.box((0.08, 3.4, 0.08), at=(cx - 12 + k * 2, cy, Z0 + 0.4), m=pal["steel_dark"]))
    # Yellow hazard ring.
    p.append(core.torus(12.3, 0.08, at=(cx, cy, Z0 + 0.36), m=pal["yellow"], n=96, n2=6))
    # The service tower and its swing arms.
    red = core.mat("tower_red", "#b8352a", 0.5)
    tx = cx + 6.5
    p += lattice(tx, cy, Z0 + 0.35, Z0 + 27, 3.0, red, step=2.2, r=0.13)
    for z in (6, 12, 18.5, 23):
        p.append(core.box((3.4, 3.4, 0.15), at=(tx, cy, Z0 + z), m=pal["steel_dark"], bevel=0.02))
    p.append(core.box((4.6, 1.2, 0.18), at=(tx - 3.1, cy, Z0 + 18.6), m=pal["steel_dark"], bevel=0.02))
    p.append(core.box((2.0, 1.4, 2.1), at=(tx - 2.2, cy, Z0 + 19.7), m=pal["white"], bevel=0.05))
    p.append(core.box((4.6, 0.8, 0.15), at=(tx - 3.1, cy, Z0 + 12.1), m=pal["steel_dark"], bevel=0.02))
    p.append(core.cyl(0.25, 4.0, at=(tx, cy, Z0 + 29.0), m=pal["steel"], n=10))
    p.append(core.sphere(0.25, at=(tx, cy, Z0 + 31.1), m=core.mat("beacon_red", "#ff3b2f", 0.3, emit=2.0), n=10))
    # Lightning masts.
    for dx, dy in ((-11, -9), (11, 9), (-11, 9)):
        p += lattice(cx + dx, cy + dy, Z0 + 0.35, Z0 + 18, 0.8, pal["steel"], step=2.5, r=0.06)
    # Fuel spheres and pipe runs to the pad.
    for (fx, fy, r) in ((7, 7, 2.6), (13.5, 5.5, 2.0)):
        p.append(core.sphere(r, at=(fx, fy, Z0 + r + 1.2), m=pal["white"], n=24))
        for k in range(4):
            a = k * math.pi / 2 + 0.4
            p.append(core.tube([(fx + math.cos(a) * r * 0.8, fy + math.sin(a) * r * 0.8, Z0 + r + 1.2),
                                (fx + math.cos(a) * r * 0.9, fy + math.sin(a) * r * 0.9, Z0)], 0.12, pal["steel"], n=8))
        p.append(core.tube([(fx, fy, Z0 + 0.5), (fx, cy - 6, Z0 + 0.5), (cx - 4, cy - 6, Z0 + 0.5), (cx - 2, cy - 2,
                                                                                                    Z0 + 0.6)],
                           0.15, pal["steel"], n=10))
    # The access road.
    p.append(S.slab(cx - 3, 34.5, cx + 3, H - 0.5, Z0 + 0.03, pal["tarmac"]))
    # Control bunker with a dish, and the viewing stand.
    p += S.building(2, 39, 17, 50, Z0, 4.2, pal, wall=pal["concrete"], door_side="+x", windows=True, win_h=0.9)
    p.append(core.cyl(0.15, 2.5, at=(6, 44, Z0 + 5.4), m=pal["steel"], n=10))
    dish = core.lathe([(0.0, 0.0), (0.8, 0.12), (1.6, 0.5), (1.7, 0.56)], pal["white"], n=32)
    dish.location = (6, 44, Z0 + 6.6)
    dish.rotation_euler = (0.7, 0.0, 0.6)
    p.append(dish)
    p += stand(33, 43, 50, 51, pal, rows=5, facing="-y")
    p += S.mesh_fence([(1, 33), (20, 33)], Z0, pal, h=2.2)
    p += S.mesh_fence([(32, 33), (51, 33)], Z0, pal, h=2.2)
    p += S.sign_board(24, 36, Z0, 3.2, 1.2, pal["blue"], pal, post_h=1.2)
    for k in range(4):
        p += S.lamp_post(21.5, 36 + k * 4, Z0, pal, ang=0)
    props = [prop("rocket-pad-white", cx, cy, 0, z=Z0 + 0.35)]
    actors = [walk([(34, 41.5), (50, 41.5)], n=5, loop=False, speed=1.0),
              walk([(18, 45), (25, 45), (25, 38), (33, 38)], n=3, loop=False),
              walk([(8, 37), (8, 30), (18, 30)], n=2, loop=False, speed=1.5)]
    extra = people([(36, 41), (40, 41.5), (45, 41), (48, 41.6), (24, 40), (9, 31)], pal, seed=3)
    return p, extra, props, actors, []


# --------------------------------------------------------------------------------------------
# 3. Balloon field (4 x 4): mown launch field, three balloons ready to fly, a kiosk and a chase car.
# --------------------------------------------------------------------------------------------


def balloon_field(pal, L):
    p = [S.ground(4, 4, pal)]
    for k in range(8):
        p.append(S.slab(1 + k * 6.25, 1, 4.1 + k * 6.25, 44, Z0 + 0.005, pal["grass_dark"], t=0.01, bevel=0))
    p.append(S.path_strip([(1, 47.5), (51, 47.5)], 3.0, Z0 + 0.03, pal["gravel"]))
    # Launch circles mown round each balloon.
    for (x, y) in ((12, 12), (38, 14), (25, 33)):
        p.append(core.torus(5.5, 0.06, at=(x, y, Z0 + 0.02), m=pal["line"], n=64, n2=4))
    # A balloon laid out on the grass being inflated: its envelope flat, a fan at the mouth.
    cols = ["#2f7cc2", "#f1c82a", "#2f7cc2", "#f1c82a", "#2f7cc2", "#f1c82a"]
    for k, c in enumerate(cols):
        m = core.mat(f"flat_env_{k}", c, 0.6)
        b = core.box((14, 1.5, 0.25 + 0.2 * math.sin(k / 5 * math.pi)), at=(40, 30 + k * 1.5, Z0 + 0.15), m=m, bevel=0.1)
        p.append(b)
    p.append(core.box((1.6, 1.0, 1.0), at=(31.5, 33.7, Z0 + 0.5), m=core.mat("wicker", "#8a6338", 0.85), bevel=0.05))
    p.append(core.cyl(0.8, 0.5, at=(30, 33.7, Z0 + 0.9), m=pal["steel_dark"], axis="x", n=20))
    p += S.building(2, 39, 12, 45, Z0, 3.2, pal, wall=pal["wood"], roof="gable", roof_m=pal["roof_green"],
                    door_side="+x")
    # Striped awning, picnic tables, windsock.
    p.append(core.box((10.5, 2.0, 0.08), at=(7, 46.2, Z0 + 2.6), m=pal["canvas_red"], bevel=0.02))
    for x in (16, 21, 26):
        p.append(core.box((1.8, 0.8, 0.06), at=(x, 43, Z0 + 0.75), m=pal["wood"], bevel=0.01))
        for dy in (-0.7, 0.7):
            p.append(core.box((1.8, 0.3, 0.05), at=(x, 43 + dy, Z0 + 0.45), m=pal["wood"], bevel=0.01))
    p.append(core.cyl(0.06, 6, at=(49, 44, Z0 + 3), m=pal["white"], n=8))
    sock = core.lathe([(0.35, 0), (0.15, 2.2)], core.mat("windsock", "#ef7d22", 0.6), n=16, axis="x")
    sock.location = (49, 44, Z0 + 5.6)
    p.append(sock)
    for k in range(6):
        p += S.tree(51, 3 + k * 6.5, Z0, pal, s=0.95, seed=k + 10)
    props = [prop("balloon-hot-rainbow", 12, 12, 0), prop("balloon-hot-union", 38, 14, 0.4),
             prop("balloon-hot-sunrise", 25, 33, -0.3), prop("car-explorer-white", 18, 47.5, 0)]
    actors = [walk([(2, 47.5), (50, 47.5)], n=4, loop=False),
              walk(ellipse(12, 12, 6.5, 6.5, 10), n=2, speed=1.0),
              walk([(13, 41), (25, 41), (32, 36), (40, 36)], n=3, loop=False)]
    extra = people([(11, 19), (14, 18.5), (37, 21), (26, 40), (33, 35), (20, 45)], pal, seed=7)
    return p, extra, props, actors, []


# --------------------------------------------------------------------------------------------
# 4. Watersports lake (4 x 4): jet skis and speedboats on the water, a jetty, a beach and the
# boathouse. Riders lap the lake.
# --------------------------------------------------------------------------------------------

LAKE = [(3, 6), (8, 3), (20, 2.5), (33, 3), (44, 4), (49, 9), (49.5, 20), (47, 30), (40, 35.5), (28, 36.5),
        (16, 36), (6, 33), (2.5, 24), (2.5, 14)]


def watersports(pal, L):
    p = [S.ground(4, 4, pal)]
    water = core.extrude_poly(LAKE, WATER - 0.05, pal["water"], plane="xy", at=(0, 0, (WATER + 0.05) / 2))
    p.append(water)
    bed = core.extrude_poly(LAKE, 0.02, core.mat("lake_bed", "#2c5a6e", 0.9), plane="xy", at=(0, 0, 0.06))
    p.append(bed)
    # The bank: a sandy lip round the water, a beach on the near shore.
    p.append(core.tube([(x, y, WATER + 0.02) for x, y in LAKE], 0.45, core.mat("gravel", "#b8ad98", 0.95), n=8,
                       closed=True))
    beach = core.extrude_poly([(6, 33), (16, 36), (28, 36.5), (28, 41), (16, 41), (5, 38)], 0.12, pal["sand"],
                              plane="xy", at=(0, 0, Z0 + 0.04))
    p.append(beach)
    # Jetty out over the water, with mooring posts.
    jx = 20
    p.append(core.box((3.2, 12, 0.18), at=(jx, 30.5, WATER + 0.5), m=pal["wood"], bevel=0.02))
    for k in range(13):
        p.append(core.box((3.2, 0.04, 0.02), at=(jx, 24.7 + k * 0.95, WATER + 0.6), m=pal["wood_dark"]))
    for y in (25, 28.5, 32, 35.5):
        for dx in (-1.7, 1.7):
            p.append(core.cyl(0.14, 1.6, at=(jx + dx, y, WATER + 0.2), m=pal["wood_dark"], n=10))
    # Boathouse on the far side, with a slipway.
    p += S.building(30, 40, 46, 50, Z0, 5, pal, wall=pal["cladding"], roof="gable", roof_m=pal["roof_metal"],
                    door_side="-y")
    p.append(core.box((6, 5, 0.15), at=(38, 37.5, Z0 + 0.05), m=pal["concrete"], bevel=0.02))
    # Buoys marking the course.
    buoy = core.mat("buoy_orange", "#f06a1d", 0.4)
    for x, y in ellipse(26, 18, 15, 9, 8):
        p.append(core.sphere(0.45, at=(x, y, WATER + 0.15), m=buoy, n=12))
    # Beach umbrellas, loungers, a lifeguard chair.
    for k, x in enumerate((8, 12, 24)):
        p.append(core.cyl(0.04, 2.4, at=(x, 38.5, Z0 + 1.2), m=pal["white"], n=6))
        p.append(core.lathe([(1.4, 2.1), (0.0, 2.6)], pal["canvas_red"] if k % 2 else pal["blue"], n=16,
                            at=(x, 38.5, Z0)))
        p.append(core.box((0.7, 1.8, 0.25), at=(x + 1.2, 39, Z0 + 0.3), m=pal["white"], bevel=0.05))
    p += lattice(26.5, 39.5, Z0, Z0 + 2.2, 1.0, pal["white"], step=1.1, r=0.05)
    p.append(core.box((1.2, 1.2, 0.1), at=(26.5, 39.5, Z0 + 2.25), m=pal["white"]))
    p += S.flag(30, 37, Z0, pal, colour="#d23a2c", h=5)
    for k in range(5):
        p += S.tree(1.5, 38 + k * 2.8, Z0, pal, s=0.9, seed=30 + k)
    for x in range(4, 50, 11):
        p += S.lamp_post(x, 44, Z0, pal)
    # Moored nose out to the open water, so they ride straight off.
    props = [prop("boat-jetski-red", jx - 2.8, 29.5, -math.pi / 2, z=WATER),
             prop("boat-jetski-yellow", jx + 2.8, 29.5, -math.pi / 2, z=WATER),
             prop("boat-jetski-blue", jx + 5.2, 30.5, -math.pi / 2, z=WATER),
             prop("boat-speedboat-navy", 32, 30, -math.pi * 0.6, z=WATER),
             prop("boat-speedboat-white", 10, 29.5, -math.pi * 0.2, z=WATER)]
    loop = [(x, y, WATER) for x, y in ellipse(26, 17, 17, 9.5, 24)]
    loop2 = [(x, y, WATER) for x, y in ellipse(27, 16, 11, 6, 18, 1.0)][::-1]
    actors = [ride("boat-jetski-lime", loop, n=2, speed=8), ride("boat-speedboat-red", loop2, n=1, speed=6),
              walk([(6, 40), (28, 40), (28, 44), (46, 44)], n=4, loop=False),
              walk([(jx, 26), (jx, 37)], n=2, loop=False, z=WATER + 0.59)]
    extra = people([(9, 39), (13, 40), (20, 34), (27, 41), (35, 38)], pal, seed=11)
    return p, extra, props, actors, []


# --------------------------------------------------------------------------------------------
# 5. Dodgems (3 x 2): the track under a lit canopy, cars to drive and others bumping round.
# --------------------------------------------------------------------------------------------

DODGEM_FLOOR = Z0 + 0.15


def dodgems(pal, L):
    p = [S.ground(3, 2, pal, mat=pal["paving"])]
    x0, y0, x1, y1 = 3, 3, 33, 21
    floor = core.mat("dodgem_floor", "#5b6168", 0.35, 0.8)
    p.append(core.box((x1 - x0, y1 - y0, 0.15), at=((x0 + x1) / 2, (y0 + y1) / 2, Z0 + 0.075), m=floor, bevel=0.02))
    for k in range(int((x1 - x0) / 1.5)):
        p.append(core.box((0.02, y1 - y0, 0.005), at=(x0 + 0.75 + k * 1.5, (y0 + y1) / 2, DODGEM_FLOOR + 0.002),
                          m=pal["steel_dark"]))
    # A padded barrier all round with a gap on the near side.
    pad = core.mat("dodgem_barrier", "#e8b21c", 0.5)
    ring = [(x0 + 0.3, y0 + 0.3), (x1 - 0.3, y0 + 0.3), (x1 - 0.3, y1 - 0.3), (x0 + 0.3, y1 - 0.3)]
    for (ax, ay), (bx, by) in zip(ring, ring[1:] + ring[:1]):
        if ay == by == y1 - 0.3:
            for (sx, ex) in ((ax, 20.5), (16.5, bx)):
                p.append(core.box((abs(ex - sx), 0.5, 0.7), at=((sx + ex) / 2, ay, DODGEM_FLOOR + 0.35), m=pad,
                                  bevel=0.18, segs=3))
            continue
        L_ = math.hypot(bx - ax, by - ay)
        b = core.box((L_ + 0.5, 0.5, 0.7), at=((ax + bx) / 2, (ay + by) / 2, DODGEM_FLOOR + 0.35), m=pad, bevel=0.18,
                     segs=3)
        b.rotation_euler.z = math.atan2(by - ay, bx - ax)
        p.append(b)
    # The canopy: posts round the edge, a deep fascia with bulbs, and the ceiling's power grid.
    top = Z0 + 5.2
    for x in (x0, (x0 + x1) / 2, x1):
        for y in (y0, y1):
            p.append(core.cyl(0.2, top - Z0, at=(x, y, (top + Z0) / 2), m=pal["chrome"], n=14))
    fascia = core.mat("fascia_red", "#c0392b", 0.4)
    for y in (y0, y1):
        p.append(core.box((x1 - x0 + 1, 0.3, 1.4), at=((x0 + x1) / 2, y, top + 0.7), m=fascia, bevel=0.05))
        for k in range(int(x1 - x0) * 2):
            x = x0 + 0.25 + k * 0.5
            p.append(core.sphere(0.07, at=(x, y + (0.17 if y == y1 else -0.17), top + 0.35 + 0.7 * (k % 2)),
                                 m=pal["lamp"], n=6))
    for x in (x0, x1):
        p.append(core.box((0.3, y1 - y0 + 1, 1.4), at=(x, (y0 + y1) / 2, top + 0.7), m=fascia, bevel=0.05))
    p.append(core.box((x1 - x0 + 1, y1 - y0 + 1, 0.25), at=((x0 + x1) / 2, (y0 + y1) / 2, top + 1.5), m=pal["roof_metal"]))
    grid = core.mat("power_grid", "#2c3036", 0.5, 0.7)
    for k in range(int(x1 - x0) + 1):
        p.append(core.box((0.03, y1 - y0, 0.03), at=(x0 + k, (y0 + y1) / 2, top), m=grid))
    for k in range(int(y1 - y0) + 1):
        p.append(core.box((x1 - x0, 0.03, 0.03), at=((x0 + x1) / 2, y0 + k, top), m=grid))
    # Lettering on the fascia (a white band) and a pay booth by the gap.
    p.append(core.box((10, 0.32, 0.5), at=(18, y1, top + 0.75), m=pal["white"]))
    p.append(core.box((2.4, 2.0, 2.6), at=(35.5, 23.5, Z0 + 1.3), m=pal["canvas_red"], bevel=0.05))
    p.append(core.box((2.6, 2.2, 0.15), at=(35.5, 23.5, Z0 + 2.7), m=pal["white"], bevel=0.03))
    p.append(core.box((0.05, 1.2, 0.8), at=(34.28, 23.5, Z0 + 1.5), m=pal["glass"]))
    for x in (6, 30):
        p += S.bin_(x, 24, Z0, pal)
    p += S.bench(10, 24.5, Z0, pal)
    p += S.bench(26, 24.5, Z0, pal)
    colours = ["red", "blue", "yellow", "green", "purple", "orange"]
    props = []
    for k, c in enumerate(colours):
        props.append(prop(f"dodgem-car-{c}", 7 + k * 4.4, 6.5 if k % 2 else 9.5, math.pi / 2 + (0.3 if k % 2 else -0.2),
                          z=DODGEM_FLOOR))
    loop = [(x, y, DODGEM_FLOOR) for x, y in ellipse(18, 13.5, 11, 4.8, 20)]
    loop2 = [(x, y, DODGEM_FLOOR) for x, y in ellipse(18, 12, 7, 3.3, 14, 2.0)][::-1]
    actors = [ride("dodgem-car-pink", loop, n=3, speed=3.2), ride("dodgem-car-teal", loop2, n=2, speed=2.8),
              walk([(2, 24.5), (34, 24.5)], n=4, loop=False)]
    extra = people([(8, 24), (15, 25), (22, 24.2), (33.5, 22)], pal, seed=17)
    return p, extra, props, actors, []


# --------------------------------------------------------------------------------------------
# 6. Motocross (5 x 4): a dirt circuit over jumps, riders lapping it, quads and bikes in the pits.
# --------------------------------------------------------------------------------------------

MX_TRACK = [(8, 8), (30, 6.5), (52, 8), (58, 14), (56, 22), (44, 25), (30, 22), (18, 25), (12, 31), (18, 38),
            (36, 37), (52, 34), (58, 40), (52, 46), (30, 46), (10, 45), (5, 38), (4, 20)]
MX_JUMPS = [(0.12, 1.4, 5.0), (0.26, 1.2, 4.0), (0.47, 1.6, 5.0), (0.68, 1.3, 4.5), (0.84, 1.5, 5.0)]


def _resample(pts, step, closed=True):
    ring = pts + ([pts[0]] if closed else [])
    out = []
    for a, b in zip(ring, ring[1:]):
        L_ = math.hypot(b[0] - a[0], b[1] - a[1])
        n = max(1, int(L_ / step))
        for i in range(n):
            t = i / n
            out.append((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t))
    return out


def _smooth(pts, k=3):
    out = pts
    for _ in range(k):
        n = len(out)
        out = [((out[i - 1][0] + 2 * out[i][0] + out[(i + 1) % n][0]) / 4,
                (out[i - 1][1] + 2 * out[i][1] + out[(i + 1) % n][1]) / 4) for i in range(n)]
    return out


def mx_track():
    pts = _smooth(_resample(MX_TRACK, 1.0), 12)
    n = len(pts)
    total = 0
    acc = [0.0]
    for i in range(1, n):
        total += math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])
        acc.append(total)
    total += math.hypot(pts[0][0] - pts[-1][0], pts[0][1] - pts[-1][1])
    out = []
    for (x, y), s in zip(pts, acc):
        h = 0.0
        for (f, hh, half) in MX_JUMPS:
            d = abs(s - f * total)
            if d < half:
                h = max(h, hh * (0.5 + 0.5 * math.cos(math.pi * d / half)))
        out.append((x, y, Z0 + 0.05 + h))
    return out


def motocross(pal, L):
    p = [S.ground(5, 4, pal)]
    track = mx_track()
    berm = [(-4.2, -2.0), (4.2, -2.0), (3.2, 0.0), (-3.2, 0.0)]
    p.append(core.sweep([(x, y, z) for x, y, z in track], berm, pal["dirt"], closed=True))
    # Ruts down the racing line, tyre walls on the bends, marker flags.
    for off in (-0.8, 0.9):
        pts = []
        for i, (x, y, z) in enumerate(track[::2]):
            nx, ny, _ = track[(i * 2 + 2) % len(track)]
            dx, dy = nx - x, ny - y
            l = math.hypot(dx, dy) or 1
            pts.append((x - dy / l * off, y + dx / l * off, z + 0.01))
        p.append(core.sweep(pts, [(-0.18, -0.02), (0.18, -0.02), (0.18, 0.0), (-0.18, 0.0)], pal["dirt_dark"],
                            closed=True))
    tyre = core.mat("tyre_wall_stack", "#1c1d1f", 0.85)
    for (x, y) in ((58, 9.5), (60.5, 15), (59, 21), (60.5, 40.5), (56, 47.5), (2, 41), (1.6, 33), (8, 3.5), (12.5, 3.3)):
        for k in range(3):
            p.append(core.torus(0.45, 0.17, at=(x, y, Z0 + 0.17 + k * 0.34), m=tyre, n=16, n2=8))
    flag_cols = ["#e6b81e", "#c0392b", "#f0f0ec"]
    for i in range(0, len(track), 9):
        x, y, z = track[i]
        nx, ny, _ = track[(i + 1) % len(track)]
        dx, dy = nx - x, ny - y
        l = math.hypot(dx, dy) or 1
        fx, fy = x + dy / l * 4.6, y - dx / l * 4.6
        p.append(core.cyl(0.03, 1.4, at=(fx, fy, Z0 + 0.7), m=pal["white"], n=6))
        p.append(core.box((0.02, 0.45, 0.3), at=(fx, fy + 0.22, Z0 + 1.25), m=core.mat(f"mx_flag_{i % 3}",
                                                                                         flag_cols[i % 3], 0.6)))
    # Start gate, a small stand, the pits with a race van and a tower.
    for k in range(8):
        p.append(core.box((0.6, 0.08, 0.5), at=(9 + k * 0.75, 8 + (k - 4) * 0.02 + 2.5, Z0 + 0.5), m=pal["steel"],
                          bevel=0.01))
    p.append(core.box((7, 0.15, 0.15), at=(11.6, 10.6, Z0 + 0.2), m=pal["steel_dark"]))
    p += stand(20, 28.5, 40, 32.5, pal, rows=4, facing="-y")
    p.append(S.slab(40, 27, 56, 31, Z0 + 0.03, pal["concrete"]))
    p += lattice(45, 29, Z0, Z0 + 5, 2.0, pal["steel"], step=1.5, r=0.06)
    p.append(core.box((2.6, 2.6, 2.0), at=(45, 29, Z0 + 6.0), m=pal["white"], bevel=0.05))
    p.append(core.box((2.65, 2.65, 0.7), at=(45, 29, Z0 + 6.3), m=pal["glass"]))
    p.append(core.box((3.0, 3.0, 0.15), at=(45, 29, Z0 + 7.1), m=pal["roof_metal"]))
    for k in range(4):
        p.append(core.box((3.2, 3.2, 0.05), at=(50 + (k % 2) * 3.5, 28 + 0 * k, Z0 + 2.6 + 0.0), m=pal["canvas_white"]
                          if k % 2 else pal["canvas_red"], bevel=0.02))
        p.append(core.cyl(0.04, 2.6, at=(48.5 + (k % 2) * 3.5 + (k // 2) * 3, 26.5 + (k // 2) * 3, Z0 + 1.3),
                          m=pal["steel"], n=6))
    for k in range(6):
        p += S.tree(63.5, 4 + k * 8, Z0, pal, s=0.9, kind="conifer", seed=40 + k)
    # In the pits facing the track (north), so each rides straight off.
    # (Out from under the tents, and clear of the jump faces, which are too steep to ride up.)
    props = [prop("quad-bike-red", 40.75, 29.0, -math.pi / 2), prop("quad-bike-yellow", 42.15, 29.0, -math.pi / 2),
             prop("moto-dirtbike-orange-parked", 43.2, 29.0, -math.pi / 2),
             prop("moto-dirtbike-blue-parked", 47.2, 29.0, -math.pi / 2),
             prop("van-hightop-white", 51, 33.5, 0)]
    path = track[::2]
    actors = [ride("moto-dirtbike-lime-parked", path, n=3, speed=9), ride("quad-bike-blue", path, n=2, speed=7),
              walk([(21, 33.5), (39, 33.5)], n=4, loop=False), walk([(41, 32.5), (55, 32.5)], n=2, loop=False)]
    extra = people([(23, 31), (27, 31.6), (33, 31), (37, 32), (44, 31.5), (52, 31.5)], pal, seed=23)
    return p, extra, props, actors, []


# --------------------------------------------------------------------------------------------
# 7. Miniature railway (4 x 4): a loop of narrow-gauge line past a pond, through a tunnel and back
# to the station, where the train waits for passengers.
# --------------------------------------------------------------------------------------------

RAIL_Z = Z0 + 0.32  # the rails' top
GAUGE = 0.75
STATION = (12.0, 40.0)  # the platform's west end: the line runs east (+x) through it


def rail_path():
    """The line's centre, a closed loop starting at the station and running east along it."""
    ctrl = [(8, 42.5), (30, 42.5), (42, 41), (47, 33), (45, 20), (40, 9), (28, 6), (14, 8), (6, 16), (12, 24),
            (24, 25), (30, 31), (24, 36), (10, 37), (5, 40)]
    pts = _smooth(_resample(ctrl, 0.6), 30)
    # Rotate the list so it starts where the train stops (the station's east end) heading east.
    best = min(range(len(pts)), key=lambda i: (pts[i][0] - 24) ** 2 + (pts[i][1] - 42.5) ** 2)
    pts = pts[best:] + pts[:best]
    # Thin to about a metre a point.
    out = [pts[0]]
    for q in pts[1:]:
        if math.hypot(q[0] - out[-1][0], q[1] - out[-1][1]) >= 1.0:
            out.append(q)
    return out


def minirailway(pal, L):
    p = [S.ground(4, 4, pal)]
    path = rail_path()
    n = len(path)
    ballast = core.mat("ballast", "#8e8a80", 0.95)
    p.append(core.sweep([(x, y, Z0) for x, y in path], [(-1.0, -0.05), (1.0, -0.05), (0.7, 0.18), (-0.7, 0.18)],
                        ballast, closed=True))
    rail = core.mat("rail_steel", "#6f6a66", 0.35, 0.9)
    for s in (1, -1):
        pts = []
        for i, (x, y) in enumerate(path):
            nx, ny = path[(i + 1) % n]
            dx, dy = nx - x, ny - y
            l = math.hypot(dx, dy) or 1
            pts.append((x - dy / l * GAUGE / 2 * s, y + dx / l * GAUGE / 2 * s, RAIL_Z - 0.04))
        p.append(core.sweep(pts, [(-0.03, -0.06), (0.03, -0.06), (0.025, 0.04), (-0.025, 0.04)], rail, closed=True))
    for i in range(0, n):
        x, y = path[i]
        nx, ny = path[(i + 1) % n]
        sl = core.box((0.2, 1.2, 0.08), at=(x, y, Z0 + 0.22), m=pal["wood_dark"])
        sl.rotation_euler.z = math.atan2(ny - y, nx - x)
        p.append(sl)
    # Station: platform with a canopy, a booking office and a nameboard.
    p.append(core.box((16, 3.0, 0.55), at=(19, 45.0, Z0 + 0.275), m=pal["paving"], bevel=0.03))
    p.append(core.box((16, 0.2, 0.05), at=(19, 43.6, Z0 + 0.56), m=pal["yellow"]))
    for x in (12, 16, 20, 24):
        p.append(core.cyl(0.08, 2.6, at=(x, 45.8, Z0 + 1.85), m=core.mat("canopy_green", "#2f5e3a", 0.5), n=8))
    p.append(core.box((14, 2.8, 0.12), at=(18, 45.2, Z0 + 3.2), m=pal["roof_green"], bevel=0.02))
    for k in range(28):
        p.append(core.box((0.5, 0.05, 0.25), at=(11.25 + k * 0.5, 43.8, Z0 + 3.05), m=pal["white"]))
    p += S.building(26, 46, 34, 51, Z0, 3.2, pal, wall=pal["brick"], roof="gable", door_side="-y")
    p += S.sign_board(14, 46.6, Z0 + 0.55, 2.6, 0.6, pal["frame_dark"], pal, post_h=1.6)
    # A tunnel over the line on the east side, its portals in stone.
    stone = core.mat("portal_stone", "#8d8478", 0.9)
    tun = [q for q in path if q[0] > 42 and 15 < q[1] < 32]
    if tun:
        ys = [q[1] for q in tun]
        y0_, y1_ = min(ys), max(ys)
        xs = sum(q[0] for q in tun) / len(tun)
        hill = core.sphere(1.0, at=(xs + 0.5, (y0_ + y1_) / 2, Z0 - 1.0), m=pal["grass_dark"], scale=(5.5, (y1_ - y0_) / 2 + 1,
                                                                                                    4.2), n=24)
        p.append(hill)
        for yy in (y0_ - 0.4, y1_ + 0.4):
            p.append(core.box((3.4, 0.6, 2.8), at=(xs, yy, Z0 + 1.4), m=stone, bevel=0.05))
            p.append(core.box((1.7, 0.7, 1.9), at=(xs, yy, Z0 + 1.1), m=core.mat("tunnel_dark", "#141414", 0.9)))
    # A pond in the loop with a little bridge path, trees and benches.
    pond = core.extrude_poly([(18 + 6 * math.cos(a) + 1.2 * math.sin(3 * a), 16 + 4 * math.sin(a)) for a in
                              [i * math.tau / 24 for i in range(24)]], 0.06, pal["water"], plane="xy", at=(0, 0, Z0 + 0.03))
    p.append(pond)
    for k, (x, y) in enumerate(((33, 15), (36, 28), (9, 29), (40, 47), (3, 6), (48, 48))):
        p += S.tree(x, y, Z0, pal, s=1.0, seed=50 + k)
    for x in (16, 22):
        p += S.bench(x, 20.8, Z0, pal, ang=math.pi)
    p += S.lamp_post(10, 47, Z0, pal)
    p += S.lamp_post(28, 44.4, Z0, pal)
    # The train's parts and the ride.
    stop = path[0]
    up = [[0.0, 1.0, 0.0]] * n
    nose_x = stop[0]
    car_x = stop[0] - 3.0
    ride_spec = {
        "kind": "coaster",
        "parts": {"car": "rides/minirailway_l1_4x4_a-car", "nose": "rides/minirailway_l1_4x4_a-carnose"},
        "path": [at(x, y, RAIL_Z) for x, y in path],
        "up": up,
        "car": at(car_x, stop[1], RAIL_Z),
        "nose": at(nose_x, stop[1], RAIL_Z),
        "cars": 4,
        "spacing": 3.0,
        "station": [n - 12, n - 1],
        "lift": [n - 12, n - 1],
        "board": at(nose_x - 4.5, stop[1] + 2.4, Z0 + 0.55),
        "pace": 4.5,
    }
    actors = [walk([(12, 45.5), (25, 45.5)], n=4, loop=False, z=Z0 + 0.55),
              walk(ellipse(18, 16, 8.5, 6.2, 16), n=4, speed=1.1),
              walk([(26, 50.5), (50, 50.5)], n=2, loop=False)]
    extra = people([(14, 45), (19, 45.5), (23, 44.8), (11, 17), (25, 13), (17, 22)], pal, seed=29)
    return p, extra, [], actors, [ride_spec]


def train_part(kind: str, L):
    """The miniature railway's engine (`nose`) or an open carriage (`car`), each facing +x about its
    rail point at the origin (between the rails, on their top)."""
    parts = []
    red = core.mat("loco_red", "#9e2a2b", 0.3)
    green = core.mat("loco_green", "#1f4a33", 0.3)
    black = core.mat("loco_black", "#151618", 0.4)
    brass = core.mat("loco_brass", "#c7a24a", 0.25, 0.9)
    wood = core.mat("carriage_wood", "#8a5a34", 0.6)
    # Wheels (fixed: the ride turns no wheels) and the frame.
    for x in ((-0.7, 0.7) if kind == "car" else (-0.9, 0.0, 0.9)):
        for s in (1, -1):
            parts.append(core.cyl(0.22, 0.08, at=(x, s * GAUGE / 2, 0.22 - 0.04), m=black, axis="y", n=20))
            parts.append(core.cyl(0.08, 0.1, at=(x, s * GAUGE / 2, 0.18), m=L["chrome"], axis="y", n=10))
    parts.append(core.box((2.5 if kind == "car" else 2.9, 0.95, 0.15), at=(0, 0, 0.42), m=black, bevel=0.02))
    if kind == "car":
        # An open carriage: two bench rows (front at +0.3, back at -0.5 as the coaster's seats).
        parts.append(core.box((2.4, 1.0, 0.08), at=(0, 0, 0.52), m=wood))
        for s in (1, -1):
            parts.append(core.box((2.4, 0.06, 0.45), at=(0, s * 0.5, 0.75), m=green, bevel=0.02))
        for x in (1.2, -1.2):
            parts.append(core.box((0.06, 1.0, 0.45), at=(x, 0, 0.75), m=green, bevel=0.02))
        for x in (0.3, -0.5):
            parts.append(core.box((0.5, 0.9, 0.1), at=(x - 0.05, 0, 0.7), m=wood, bevel=0.02))
            parts.append(core.box((0.06, 0.9, 0.35), at=(x - 0.3, 0, 0.92), m=wood, bevel=0.02))
        for x in (1.0, -1.0):
            for s in (1, -1):
                parts.append(core.cyl(0.025, 1.0, at=(x, s * 0.47, 1.4), m=brass, n=6))
        parts.append(core.box((2.5, 1.1, 0.06), at=(0, 0, 1.92), m=red, bevel=0.02))
        parts.append(core.box((0.2, 0.2, 0.1), at=(1.35, 0, 0.45), m=black))
    else:
        # A little tank engine: boiler, smokebox and chimney, cab, side tanks, buffers and a lamp.
        boiler = core.cyl(0.4, 1.7, at=(0.35, 0, 0.95), m=green, axis="x", n=28, bevel=0.03)
        parts.append(boiler)
        parts.append(core.cyl(0.43, 0.4, at=(1.2, 0, 0.95), m=black, axis="x", n=28, bevel=0.03))
        parts.append(core.cyl(0.13, 0.55, at=(1.2, 0, 1.55), m=black, n=16, r2=0.16))
        parts.append(core.cyl(0.18, 0.06, at=(1.2, 0, 1.83), m=black, n=16))
        parts.append(core.sphere(0.16, at=(0.55, 0, 1.42), m=brass, n=12))
        for x in (0.0, 0.7):
            parts.append(core.torus(0.405, 0.015, at=(x, 0, 0.95), m=brass, axis="x", n=28, n2=4))
        for s in (1, -1):
            parts.append(core.box((1.0, 0.18, 0.55), at=(0.25, s * 0.47, 0.8), m=green, bevel=0.03))
        parts.append(core.box((0.9, 1.0, 1.0), at=(-0.85, 0, 1.0), m=green, bevel=0.03))
        parts.append(core.box((1.0, 1.1, 0.08), at=(-0.85, 0, 1.97), m=red, bevel=0.02))
        for s in (1, -1):
            parts.append(core.cyl(0.035, 0.45, at=(-0.4, s * 0.47, 1.73), m=brass, n=6))
            parts.append(core.cyl(0.035, 0.45, at=(-1.3, s * 0.47, 1.73), m=brass, n=6))
            parts.append(core.box((0.04, 0.3, 0.3), at=(-0.4, s * 0.25, 1.35), m=L["glass"]))
            parts.append(core.cyl(0.07, 0.15, at=(1.52, s * 0.3, 0.5), m=black, axis="x", n=10))
        parts.append(core.box((0.15, 0.95, 0.25), at=(1.45, 0, 0.45), m=red))
        parts.append(core.sphere(0.07, at=(1.42, 0, 1.0 + 0.45), m=L["drl"], n=8))
        parts.append(core.cyl(0.05, 0.1, at=(-0.2, 0, 1.92), m=brass, n=8))
    return core.join(parts, "model")


# --------------------------------------------------------------------------------------------
# 8. Zip wire (4 x 2): a timber launch tower, the wire across the field to a landing platform.
# --------------------------------------------------------------------------------------------

ZIP_TOP = Z0 + 15.5
ZIP_END = Z0 + 2.6
ZIP_HANG = 1.45  # from the wire down to the rider's hips


def zip_line(y):
    """The wire, from the tower's head to the landing tower, sagging in the middle."""
    pts = []
    x0, x1 = 6.0, 48.0
    for i in range(43):
        t = i / 42
        x = x0 + (x1 - x0) * t
        z = ZIP_TOP + (ZIP_END - ZIP_TOP) * t - 2.0 * math.sin(math.pi * t)
        pts.append((x, y, z))
    return pts


def zip_wire(pal, L):
    p = [S.ground(4, 2, pal)]
    p.append(S.path_strip([(1, 21.5), (51, 21.5)], 2.5, Z0 + 0.03, pal["gravel"]))
    timber = pal["wood_dark"]
    # Launch tower: four posts, cross bracing, a stair round it and the platform with a roof.
    x, y = 5, 13
    for dx in (-2, 2):
        for dy in (-2, 2):
            p.append(core.box((0.35, 0.35, ZIP_TOP + 2.5 - Z0), at=(x + dx, y + dy, (ZIP_TOP + 2.5 + Z0) / 2), m=timber,
                              bevel=0.03))
    for k in range(6):
        z = Z0 + 1 + k * 2.6
        for (ax, ay, bx, by) in ((-2, -2, 2, -2), (2, -2, 2, 2), (2, 2, -2, 2), (-2, 2, -2, -2)):
            p.append(core.tube([(x + ax, y + ay, z), (x + bx, y + by, z + 2.4)], 0.08, timber, n=6))
    for k in range(int((ZIP_TOP - Z0) / 0.35)):
        a = k * 0.42
        z = Z0 + 0.3 + k * 0.35
        st = core.box((1.3, 0.35, 0.06), at=(x + math.cos(a) * 2.9, y + math.sin(a) * 2.9, z), m=pal["wood"])
        st.rotation_euler.z = a + math.pi / 2
        p.append(st)
    p.append(core.box((5, 5, 0.25), at=(x, y, ZIP_TOP - 1.6), m=pal["wood"], bevel=0.03))
    p += S.fence([(x - 2.4, y - 2.4), (x + 2.4, y - 2.4), (x + 2.4, y + 2.4), (x - 2.4, y + 2.4)], ZIP_TOP - 1.5, pal,
                 h=1.1, spacing=1.2, m=pal["wood"], closed=True)
    roof = core.box((5.6, 5.6, 0.2), at=(x, y, ZIP_TOP + 2.6), m=pal["roof_green"], bevel=0.04)
    p.append(roof)
    p.append(core.lathe([(4.0, 0), (0.0, 1.5)], pal["roof_green"], n=4, at=(x, y, ZIP_TOP + 2.7)))
    # Two wires, with their head blocks and the landing tower.
    lines = [zip_line(y - 1.2), zip_line(y + 1.2)]
    steel = core.mat("zip_cable", "#2d3135", 0.4, 0.8)
    for pts in lines:
        p.append(core.tube(pts, 0.04, steel, n=6))
    lx = 48.5
    for dx in (-1.5, 1.5):
        for dy in (-2.5, 2.5):
            p.append(core.box((0.3, 0.3, ZIP_END + 1.8 - Z0), at=(lx + dx, y + dy, (ZIP_END + 1.8 + Z0) / 2), m=timber,
                              bevel=0.03))
    p.append(core.box((3.6, 5.6, 0.2), at=(lx, y, ZIP_END + 1.8), m=timber, bevel=0.03))
    # Landing mats and a ramp off the far platform.
    p.append(core.box((6, 6, 0.3), at=(43.5, y, Z0 + 0.15), m=core.mat("landing_mat", "#2a5d9c", 0.6), bevel=0.08))
    # A rider on the wire for the sprite: a harness and trolley.
    extra = []
    sx, sy, sz = lines[0][17]
    extra.append(core.box((0.3, 0.15, 0.2), at=(sx, sy, sz - 0.15), m=pal["yellow"], bevel=0.04))
    extra.append(core.tube([(sx, sy, sz - 0.2), (sx, sy, sz - ZIP_HANG + 0.3)], 0.015, pal["rubber"], n=4))
    extra += S.figure(sx, sy, sz - ZIP_HANG - 0.9, 3, pal)
    extra += people([(3, 21), (6, 20.8), (10, 21.4), (46, 20.5), (40, 22)], pal, seed=31)
    for k in range(4):
        p += S.tree(20 + k * 7, 2.5, Z0, pal, s=0.85, seed=60 + k)
    p += S.sign_board(9, 19.5, Z0, 2.4, 1.0, pal["blue"], pal, post_h=1.0)
    path = [at(px, py, pz - ZIP_HANG) for px, py, pz in lines[0]]
    # The run-out: down onto the landing mat.
    ex, ey, ez = lines[0][-1]
    spec = {"kind": "slide", "style": "zip", "parts": {}, "path": path, "tower": at(x + 2.2, y - 2.6, Z0),
            "top": at(x + 1.3, y - 1.2, ZIP_TOP - 1.45), "board": at(x + 3.4, y - 3.4, Z0)}
    spec2 = dict(spec, path=[at(px, py, pz - ZIP_HANG) for px, py, pz in lines[1]], top=at(x + 1.3, y + 1.2,
                                                                                         ZIP_TOP - 1.45),
                 tower=at(x + 2.2, y + 2.6, Z0), board=at(x + 3.4, y + 3.4, Z0))
    actors = [walk([(2, 21.5), (50, 21.5)], n=4, loop=False), walk([(44, 17), (44, 21), (12, 21), (8, 17)], n=2,
                                                                    loop=False)]
    return p, extra, [], actors, [spec, spec2]


# --------------------------------------------------------------------------------------------
# 9. Aerodrome (6 x 3): a grass strip, a hangar and a clubhouse; biplanes to fly.
# --------------------------------------------------------------------------------------------


def aerodrome(pal, L):
    W, H = 6 * M, 3 * M
    p = [S.ground(6, 3, pal)]
    p.append(S.slab(1.5, 3, W - 1.5, 16, Z0 + 0.01, pal["grass_dark"], t=0.02, bevel=0))
    for x in range(3, int(W) - 2, 6):
        for y in (3.2, 15.8):
            p.append(core.box((0.8, 0.3, 0.12), at=(x, y, Z0 + 0.08), m=pal["white"], bevel=0.02))
    for x in (5, W - 5):
        for k in range(4):
            p.append(core.box((2.2, 0.6, 0.02), at=(x, 6 + k * 2.3, Z0 + 0.03), m=pal["white"]))
    p.append(S.slab(4, 17, W - 4, 22.5, Z0 + 0.03, pal["tarmac"]))
    p += S.hangar(4, 23, 26, 38, Z0, pal, wall=pal["cladding_green"], door_side="-y", height=4.5)
    p += S.building(30, 26, 44, 36, Z0, 3.4, pal, wall=pal["white"], roof="gable", roof_m=pal["roof_slate"],
                    door_side="-y")
    # Control cab on the clubhouse.
    p.append(core.box((3.2, 3.2, 2.0), at=(41, 32, Z0 + 6.5), m=pal["glass"], bevel=0.04))
    p.append(core.box((3.6, 3.6, 0.2), at=(41, 32, Z0 + 7.6), m=pal["roof_slate"], bevel=0.03))
    p.append(core.box((3.2, 3.2, 1.3), at=(41, 32, Z0 + 5.0), m=pal["white"], bevel=0.03))
    # Windsock and signal square.
    p.append(core.cyl(0.06, 6, at=(48, 20, Z0 + 3), m=pal["white"], n=8))
    sock = core.lathe([(0.35, 0), (0.15, 2.2)], core.mat("windsock", "#ef7d22", 0.6), n=16, axis="x")
    sock.location = (48, 20, Z0 + 5.6)
    p.append(sock)
    p.append(S.slab(50, 18, 54, 22, Z0 + 0.04, core.mat("signal_square", "#b8352a", 0.7), t=0.02))
    # Fuel pump, bowser and picnic benches with people watching.
    p.append(core.box((0.8, 0.5, 1.7), at=(58, 23.5, Z0 + 0.85), m=pal["red"], bevel=0.05))
    p.append(core.cyl(1.0, 3.0, at=(62, 25, Z0 + 1.2), m=pal["white"], axis="x", n=20, bevel=0.1))
    for x in (47, 52, 57):
        p += S.bench(x, 31, Z0, pal, ang=math.pi)
    p += S.fence([(46, 28), (W - 2, 28)], Z0, pal, h=1.1)
    for k in range(5):
        p += S.tree(50 + k * 5.5, 36.5, Z0, pal, s=0.9, seed=70 + k)
    props = [prop("aircraft-biplane-red", 33, 20, 0), prop("aircraft-biplane-yellow", 53, 10.5, math.pi),
             prop("aircraft-biplane-green", 15, 20.2, 0), prop("car-heritage-cream", 62, 31, 0)]
    actors = [walk([(30, 24.5), (45, 24.5), (45, 26.5)], n=3, loop=False),
              walk([(46, 29.5), (75, 29.5)], n=4, loop=False), walk([(26, 21), (15, 21)], n=2, loop=False)]
    extra = people([(32, 23.5), (35, 24), (47, 30), (52, 30.4), (57, 29.8), (20, 22)], pal, seed=37)
    return p, extra, props, actors, []


# --------------------------------------------------------------------------------------------
# 10. Monster truck arena (5 x 4): a dirt bowl with a crush pile of old cars and ramps, stands on
# two sides, monster trucks to drive and one doing its laps over the cars.
# --------------------------------------------------------------------------------------------

CRUSH = (32.5, 22.0)
RAMP = 1.9


def arena_lap():
    """The show truck's lap: round the bowl and over the crush pile, heights following the ramps."""
    cx, cy = CRUSH
    out = []
    n = 48
    for i in range(n):
        a = i / n * math.tau
        x = cx + 22 * math.cos(a)
        y = cy + 12 * math.sin(a)
        out.append((x, y, Z0))
    # The straight over the pile: from the east end west across the middle, then round.
    jump = []
    for k in range(25):
        x = cx + 14 - k * (28 / 24)
        d = abs(x - cx)
        z = Z0 + (RAMP if d < 5 else max(0, RAMP * (1 - (d - 5) / 9)))
        jump.append((x, cy, z))
    # Join: lap from the west end (a = pi) round the bottom back east, then over the pile.
    half = [q for q in out if q[1] >= cy - 0.01]  # the top half, east to west
    lower = [q for q in out if q[1] < cy - 0.01]
    lower.sort(key=lambda q: q[0])
    path = [(cx + 20, cy + 0.5, Z0)] + jump + [(cx - 20, cy + 0.5, Z0)] + [(cx - 22, cy - 3, Z0)] + lower + \
           [(cx + 22, cy - 3, Z0)]
    return path


def monster_arena(pal, L):
    W, H = 5 * M, 4 * M
    p = [S.ground(5, 4, pal, mat=pal["concrete"])]
    cx, cy = CRUSH
    bowl = core.extrude_poly(ellipse(cx, cy, 27, 16.5, 64), 0.1, pal["dirt"], plane="xy", at=(0, 0, Z0 + 0.0))
    p.append(bowl)
    # The concrete wall round it, with a gap at the west end for the trucks.
    wall = []
    for (x, y) in ellipse(cx, cy, 28.2, 17.6, 80):
        if x < cx - 26 and abs(y - cy) < 4:
            if wall:
                p.append(core.sweep([(a, b, Z0) for a, b in wall], [(-0.3, 0), (0.3, 0), (0.25, 1.2), (-0.25, 1.2)],
                                    pal["white"]))
                wall = []
            continue
        wall.append((x, y))
    if len(wall) > 1:
        p.append(core.sweep([(a, b, Z0) for a, b in wall], [(-0.3, 0), (0.3, 0), (0.25, 1.2), (-0.25, 1.2)], pal["white"]))
    # Ramps up to the crush pile and the old cars on it.
    ramp = core.extrude_poly([(-9, 0), (-5, RAMP - 0.3), (5, RAMP - 0.3), (9, 0)], 6, pal["dirt_dark"], plane="xz",
                             at=(cx, cy, Z0))
    p.append(ramp)
    cols = ["#7a2f2a", "#2f4f6a", "#6a6a2f", "#4a4a4a", "#7a5a2a"]
    for k in range(5):
        c = core.mat(f"wreck_{k}", cols[k], 0.8)
        x = cx - 4 + k * 2.0
        b = core.box((1.85, 4.0, 0.55), at=(x, cy, Z0 + RAMP - 0.3 + 0.27), m=c, bevel=0.12)
        b.rotation_euler = (0.05 * (k - 2), 0.04 * (k % 2), 0.03 * k)
        p.append(b)
        p.append(core.box((1.5, 2.0, 0.25), at=(x, cy + 0.2, Z0 + RAMP + 0.47), m=c, bevel=0.1))
        p.append(core.box((1.5, 1.2, 0.05), at=(x + 0.02, cy - 0.2, Z0 + RAMP + 0.56), m=core.mat("glass_broken",
                                                                                                   "#3a4a52", 0.3)))
    # A mud pit and a stack of tyres.
    p.append(core.extrude_poly(ellipse(14, 22, 4, 2.5, 20), 0.04, core.mat("mud", "#4a3624", 0.4), plane="xy",
                               at=(0, 0, Z0 + 0.1)))
    tyre = core.mat("tyre_wall_stack", "#1c1d1f", 0.85)
    for (x, y) in ((50, 12), (52, 13.5), (50.5, 31)):
        for k in range(4):
            p.append(core.torus(0.6, 0.22, at=(x, y, Z0 + 0.2 + k * 0.44), m=tyre, n=16, n2=8))
    # Stands on the north and south sides, a scoreboard and floodlights.
    p += stand(10, 42, 55, 51, pal, rows=6, facing="-y", seat=core.mat("seat_red", "#b8352a", 0.5))
    p += stand(14, 0.6, 51, 3.8, pal, rows=3, facing="+y", roof=False)
    p.append(core.box((8, 0.4, 3.5), at=(60, 46, Z0 + 5.5), m=pal["frame_dark"], bevel=0.05))
    p.append(core.box((7, 0.42, 2.6), at=(60, 46, Z0 + 5.6), m=core.mat("scoreboard", "#1a3a5a", 0.3, emit=0.4)))
    for x in (60, 60):
        p.append(core.cyl(0.2, 4.0, at=(x, 46, Z0 + 2.0), m=pal["steel"], n=10))
    for (x, y) in ((3, 3), (62, 3), (3, 41), (62, 40)):
        p.append(core.cyl(0.18, 14, at=(x, y, Z0 + 7), m=pal["steel"], n=10))
        p.append(core.box((2.4, 0.4, 1.6), at=(x, y, Z0 + 14.5), m=pal["steel_dark"], bevel=0.04))
        p.append(core.box((2.2, 0.42, 1.4), at=(x, y, Z0 + 14.5), m=pal["lamp"]))
    # In the bowl, facing in towards the crush pile, so each drives straight off.
    props = [prop("monster-truck-blue", 14, 31, -0.3, z=Z0 + 0.1), prop("monster-truck-green", 14, 13, 0.3, z=Z0 + 0.1),
             prop("monster-truck-orange", 56, 22, math.pi, z=Z0 + 0.1)]
    actors = [ride("monster-truck-red", arena_lap(), n=1, speed=7),
              walk([(12, 40.5), (54, 40.5)], n=5, loop=False), walk([(15, 5.5), (50, 5.5)], n=3, loop=False)]
    extra = people([(14, 43), (20, 43.6), (27, 43), (33, 44), (40, 43.5), (48, 43), (22, 2.5), (35, 2.2)], pal, seed=41)
    return p, extra, props, actors, []


# --------------------------------------------------------------------------------------------

VENUES = {
    "tankmuseum": {"id": "tankMuseum", "frame": "buildings/tankmuseum_l1_5x4_a", "footprint": [5, 4], "build": tank_museum},
    "rocketpad": {"id": "rocketPad", "frame": "buildings/rocketpad_l1_4x4_a", "footprint": [4, 4], "build": rocket_pad},
    "balloonfield": {"id": "balloonField", "frame": "buildings/balloonfield_l1_4x4_a", "footprint": [4, 4],
                     "build": balloon_field},
    "watersports": {"id": "watersportsLake", "frame": "buildings/watersports_l1_4x4_a", "footprint": [4, 4],
                    "build": watersports},
    "dodgems": {"id": "dodgems", "frame": "buildings/dodgems_l1_3x2_a", "footprint": [3, 2], "build": dodgems},
    "motocross": {"id": "motocross", "frame": "buildings/motocross_l1_5x4_a", "footprint": [5, 4], "build": motocross},
    "minirailway": {"id": "miniatureRailway", "frame": "buildings/minirailway_l1_4x4_a", "footprint": [4, 4],
                    "build": minirailway, "parts": {"car": "car", "carnose": "nose"}},
    "zipwire": {"id": "zipWire", "frame": "buildings/zipwire_l1_4x2_a", "footprint": [4, 2], "build": zip_wire},
    "aerodrome": {"id": "aerodrome", "frame": "buildings/aerodrome_l1_6x3_a", "footprint": [6, 3], "build": aerodrome},
    "monsterarena": {"id": "monsterTruckArena", "frame": "buildings/monsterarena_l1_5x4_a", "footprint": [5, 4],
                     "build": monster_arena},
}



def build_venue(name: str):
    """
    Builds a venue in Blender: its model (in the export frame), the extras for the manifest, the
    map sprite's additions (its people, and its vehicles where they stand) and any ride parts.
    """
    import catalogue
    from lib import export
    from lib.vehicle import Built

    v = VENUES[name]
    pal = S.P()
    L = core.lib()
    parts, extra, props, actors, rides = v["build"](pal, L)
    parts = [o for o in parts if o]
    export.to_city(parts)
    model = core.join(parts, "model")
    export.to_city(extra)
    sprite = list(extra)
    for pr in props:
        b = catalogue.build(pr["model"])
        objs = [b.model, *b.wheels.values(), *b.extra_nodes.values()]
        x, z_, y = pr["at"]
        heading = math.pi / 2 - pr["yaw"]
        c, s_ = math.cos(-heading), math.sin(-heading)
        for o in objs:
            lx, ly, lz = o.location
            o.location = (x + lx * c - ly * s_, -y + lx * s_ + ly * c, z_ + VEHICLE_GROUND + lz)
            o.rotation_euler.z += -heading
        sprite += objs
    ride_parts = {}
    for role, kind in v.get("parts", {}).items():
        ob = train_part(kind, L)
        spec = rides[0]
        ref = spec["nose"] if kind == "nose" else spec["car"]
        ob.location = (ref[0], -ref[2], ref[1])
        ride_parts[role] = ob
        # The train in the station on the map: the engine and its carriages behind.
    if ride_parts:
        spec = rides[0]
        for i in range(spec["cars"]):
            kind = "nose" if i == 0 else "car"
            ob = train_part(kind, L)
            ob.location = (spec["nose"][0] - i * spec["spacing"], -spec["nose"][2], spec["nose"][1])
            sprite.append(ob)
    extras = {"props": props, "actors": actors, "rides": rides}
    return Built(model, {}, [], {}), extras, sprite, ride_parts


def venue_vehicles() -> list[str]:
    """Every vehicle the venues use that the road fleet does not already have."""
    return [*TANKS, "rocket-pad-white", "balloon-hot-rainbow", "balloon-hot-union", "balloon-hot-sunrise",
            "boat-jetski-red", "boat-jetski-yellow", "boat-jetski-blue", "boat-jetski-lime", "boat-speedboat-navy",
            "boat-speedboat-white", "boat-speedboat-red",
            *[f"dodgem-car-{c}" for c in ("red", "blue", "yellow", "green", "purple", "orange", "pink", "teal")],
            "quad-bike-red", "quad-bike-yellow", "quad-bike-blue", "moto-dirtbike-orange-parked",
            "moto-dirtbike-blue-parked", "moto-dirtbike-lime-parked", "aircraft-biplane-red",
            "aircraft-biplane-yellow", "aircraft-biplane-green", "monster-truck-blue", "monster-truck-green",
            "monster-truck-orange", "monster-truck-red"]
