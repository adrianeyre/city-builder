"""
The venues' vehicles: a rocket, hot-air balloons, jet skis, speedboats, dodgems, quad bikes, biplanes
and monster trucks. Each faces +x about the origin with its bottom (tyres, keel, basket, legs) on z = 0,
as the road fleet's do.
"""
from __future__ import annotations

import math

from mathutils import Vector

from . import core
from .vehicle import Axle, Built, wheel


# --------------------------------------------------------------------------------------------
# Rocket
# --------------------------------------------------------------------------------------------


def rocket(L) -> Built:
    """A two-stage launcher standing on four legs: white with black roll marks, a crew capsule on top."""
    white = core.mat("rocket_white", "#eef0f2", 0.35)
    black = core.mat("rocket_black", "#16181b", 0.5)
    red = core.mat("rocket_red", "#b52a22", 0.4)
    metal = core.mat("rocket_metal", "#8d9298", 0.35, 0.8)
    soot = core.mat("rocket_soot", "#2a2724", 0.8, 0.3)
    parts = []
    R = 1.1
    z0 = 2.2  # the engines' skirt above the pad
    # First stage, interstage, second stage, capsule and escape tower: one lathed profile, with
    # the roll pattern's black quarters cut in by face.
    prof = [(R * 0.92, z0), (R, z0 + 0.25), (R, z0 + 10.5), (R * 0.98, z0 + 10.8), (R * 0.9, z0 + 11.2),
            (R * 0.9, z0 + 15.5), (R * 0.96, z0 + 15.7), (R * 0.96, z0 + 16.0), (R * 0.72, z0 + 17.4),
            (R * 0.42, z0 + 18.2), (R * 0.2, z0 + 18.4), (0.0, z0 + 18.45)]
    body = core.lathe(prof, white, n=48, name="rocket")
    body.data.materials.append(black)
    body.data.materials.append(red)
    for p in body.data.polygons:
        c = p.center
        ang = math.atan2(c.y, c.x)
        q = int(((ang + math.tau) % math.tau) / (math.pi / 2))
        band = int((c.z - z0) / 1.6)
        if z0 + 7.5 < c.z < z0 + 10.6 and (q + band) % 2 == 0:
            p.material_index = 1
        elif z0 + 10.6 < c.z < z0 + 11.25:
            p.material_index = 1
        elif z0 + 13.2 < c.z < z0 + 13.6:
            p.material_index = 2
        elif c.z > z0 + 16.0 and c.z < z0 + 16.5:
            p.material_index = 1
    parts.append(body)
    # Capsule windows and hatch.
    for k, a in enumerate((0.0, 0.5, -0.5)):
        x, y = math.cos(a), math.sin(a)
        w = core.box((0.06, 0.32, 0.26), at=(x * R * 0.83, y * R * 0.83, z0 + 16.6), m=L["glass"], bevel=0.04)
        w.rotation_euler = (0, -0.42, a)
        parts.append(w)
    hatch = core.box((0.05, 0.5, 0.6), at=(R * 0.9, 0, z0 + 16.25), m=metal, bevel=0.05)
    hatch.rotation_euler = (0, -0.25, 0)
    parts.append(hatch)
    # Escape tower: a lattice of struts and a small motor.
    tz = z0 + 18.3
    for k in range(4):
        a = k * math.pi / 2 + math.pi / 4
        parts.append(core.tube([(math.cos(a) * 0.32, math.sin(a) * 0.32, tz - 0.1), (math.cos(a) * 0.12,
                                math.sin(a) * 0.12, tz + 1.4)], 0.025, red, n=6))
    parts.append(core.lathe([(0.16, tz + 1.35), (0.16, tz + 2.6), (0.1, tz + 3.0), (0.0, tz + 3.1)], red, n=20,
                            cap_ends=True))
    # Lettering band and a flag: decals round the first stage.
    parts.append(core.box((0.02, 0.5, 2.4), at=(R + 0.005, 0, z0 + 4.6), m=red))
    for k in range(4):
        parts.append(core.box((0.02, 0.3, 0.06), at=(R + 0.008, 0, z0 + 3.6 + k * 0.08), m=white))
    # Fins and landing legs.
    for k in range(4):
        a = k * math.pi / 2
        c, s = math.cos(a), math.sin(a)
        fin = core.extrude_poly([(0, 0), (1.6, -0.2), (1.6, 0.4), (0, 2.6)], 0.09, black, plane="xz", bevel=0.02)
        fin.rotation_euler = (0, 0, a)
        fin.location = (c * R * 0.95, s * R * 0.95, z0 + 0.1)
        parts.append(fin)
        leg = core.tube([(c * R * 0.9, s * R * 0.9, z0 + 2.4), (c * (R + 1.9), s * (R + 1.9), 0.25)], 0.09, metal,
                        n=10)
        parts.append(leg)
        parts.append(core.tube([(c * R * 0.9, s * R * 0.9, z0 + 0.6), (c * (R + 1.4), s * (R + 1.4), 0.9)], 0.06,
                               metal, n=8))
        parts.append(core.cyl(0.42, 0.12, at=(c * (R + 1.95), s * (R + 1.95), 0.06), m=metal, n=20, bevel=0.03))
    # Engines: a cluster of bells under the skirt.
    for (dx, dy) in [(0, 0), (0.55, 0), (-0.55, 0), (0, 0.55), (0, -0.55)]:
        bell = core.lathe([(0.12, z0), (0.16, z0 - 0.3), (0.3, z0 - 1.1), (0.34, z0 - 1.5)], soot, n=24)
        bell.location = (dx, dy, 0)
        parts.append(bell)
        parts.append(core.cyl(0.34, 0.04, at=(dx, dy, z0 - 1.5), m=metal, n=24))
    parts.append(core.cyl(R * 0.92, 0.1, at=(0, 0, z0), m=soot, n=40))
    model = core.join(parts, "model")
    return Built(model, {}, [], {})


# --------------------------------------------------------------------------------------------
# Hot-air balloon
# --------------------------------------------------------------------------------------------

BALLOONS = {
    "rainbow": ["#d23a2c", "#ee8a22", "#f1c82a", "#4fa83d", "#2f7cc2", "#6a3d9a"],
    "union": ["#1d3d8f", "#f2f2f2", "#c8202f", "#f2f2f2"],
    "sunrise": ["#f3b52a", "#e86a1d", "#c42c2a", "#e86a1d"],
}


def balloon(scheme: str, L) -> Built:
    """A wicker basket under the burners, the envelope's gores in the scheme's colours."""
    cols = BALLOONS[scheme]
    mats = [core.mat(f"balloon_{scheme}_{k}", c, 0.6) for k, c in enumerate(cols)]
    wicker = core.mat("wicker", "#8a6338", 0.85)
    leather = core.mat("basket_leather", "#4a3020", 0.7)
    steel = L["steel"]
    parts = []
    # Basket.
    parts.append(core.box((1.5, 1.2, 1.1), at=(0, 0, 0.55), m=wicker, bevel=0.06))
    parts.append(core.box((1.36, 1.06, 0.05), at=(0, 0, 1.08), m=core.mat("basket_floor", "#3a2a1a", 0.9)))
    for y in (0.6, -0.6):
        parts.append(core.tube([(-0.75, y, 1.12), (0.75, y, 1.12)], 0.05, leather, n=8))
    for x in (0.75, -0.75):
        parts.append(core.tube([(x, -0.6, 1.12), (x, 0.6, 1.12)], 0.05, leather, n=8))
    for k in range(9):
        parts.append(core.box((0.02, 1.22, 0.03), at=(-0.6 + k * 0.15, 0, 0.3 + (k % 3) * 0.25), m=leather))
    # Burner frame and twin burners.
    for sx in (1, -1):
        for sy in (1, -1):
            parts.append(core.tube([(sx * 0.68, sy * 0.53, 1.1), (sx * 0.35, sy * 0.3, 2.6)], 0.025, steel, n=6))
    parts.append(core.box((0.9, 0.7, 0.08), at=(0, 0, 2.62), m=steel, bevel=0.02))
    for dx in (0.2, -0.2):
        parts.append(core.cyl(0.14, 0.45, at=(dx, 0, 2.9), m=L["chrome"], n=16, bevel=0.03))
        parts.append(core.torus(0.15, 0.03, at=(dx, 0, 2.78), m=L["chrome"], n=16, n2=6))
    # Fuel cylinders in the basket.
    for x in (0.5, -0.5):
        parts.append(core.cyl(0.16, 0.8, at=(x, 0.3, 0.9), m=L["steel"], n=16, bevel=0.05))
    # Envelope: lathed, each gore its own colour.
    base = 4.2
    prof = [(0.9, base), (1.4, base + 1.2), (3.2, base + 3.6), (5.6, base + 6.6), (7.2, base + 9.6),
            (7.8, base + 12.0), (7.6, base + 14.2), (6.6, base + 16.4), (4.8, base + 18.2), (2.4, base + 19.3),
            (0.0, base + 19.6)]
    gores = 24
    env = core.lathe(prof, mats[0], n=gores * 2, name="envelope")
    for m in mats[1:]:
        env.data.materials.append(m)
    for p in env.data.polygons:
        a = (math.atan2(p.center.y, p.center.x) + math.tau) % math.tau
        p.material_index = int(a / (math.tau / gores)) % len(mats)
    parts.append(env)
    # Load tapes down the gores and the skirt's cables to the burner frame.
    tape = core.mat("balloon_tape", "#3a3a3a", 0.7)
    for k in range(gores):
        a = k * math.tau / gores
        pts = [(r * 1.004 * math.cos(a), r * 1.004 * math.sin(a), z) for r, z in prof[1:-1]]
        parts.append(core.tube(pts, 0.025, tape, n=4))
    for k in range(8):
        a = k * math.tau / 8
        parts.append(core.tube([(math.cos(a) * 0.95, math.sin(a) * 0.95, base),
                                (math.copysign(0.4, math.cos(a)), math.copysign(0.32, math.sin(a)), 2.65)], 0.012,
                               tape, n=4))
    # The burner's flame: a glow, lit only when the game says so.
    model = core.join(parts, "model")
    return Built(model, {}, [], {})


# --------------------------------------------------------------------------------------------
# Jet ski and speedboat
# --------------------------------------------------------------------------------------------


def _hull(length, width, depth, deck, mats, vee=0.4, bow=0.7, transom=0.85, sheer_rise=0.15):
    """A planing hull: V-bottomed sections lofted from transom to a raked bow."""
    secs = []
    n = 28
    for i in range(n + 1):
        t = i / n
        x = -length / 2 + length * t
        bowf = core.smoothstep(1 - bow * 0.55, 1.0, t)
        w = width * (transom + (1 - transom) * math.sin(min(1, t * 1.6) * math.pi / 2)) * (1 - 0.92 * bowf)
        w = max(w, 0.04)
        keel = depth * (0.25 + 0.75 * bowf ** 1.4)
        top = deck + sheer_rise * bowf
        pts = []
        m = 20
        for j in range(m):
            a = j / m
            # Round the section: keel (bottom middle), chine, sheer.
            ang = a * math.tau
            y = math.sin(ang) * w / 2
            c = math.cos(ang)
            if c < 0:  # top half: flat deck with a rounded gunwale
                z = top - (top - deck * 0.9) * (abs(math.sin(ang)) ** 6) * 0.2
            else:
                z = keel + (deck * 0.55 - keel) * (abs(math.sin(ang)) ** (1.0 + vee))
            pts.append((y, z))
        # Re-order so it starts at the bottom middle, round by the left.
        secs.append((x, pts))
    return core.loft(secs, mats, name="hull")


def jetski(colour: str, L) -> Built:
    paint = core.paint(f"jetski_{colour}", colour, 0.25)
    white = core.mat("hull_white", "#eceeed", 0.3)
    black = L["trim"]
    hull = _hull(3.2, 1.2, 0.05, 0.55, [white], vee=0.2, bow=0.8, transom=0.9, sheer_rise=0.2)
    parts = [hull]
    # The coloured top deck and hood, lofted over the hull.
    secs = []
    for i in range(17):
        t = i / 16
        x = -1.45 + 2.9 * t
        w = 1.08 * (1 - 0.85 * core.smoothstep(0.65, 1, t))
        h = 0.18 + 0.38 * math.sin(min(1, max(0, (t - 0.45) / 0.35)) * math.pi / 2) * (1 - core.smoothstep(0.85, 1, t))
        secs.append((x, [(y, z + 0.55 + h / 2) for y, z in core.superellipse(w, max(h, 0.05), 24, 3.0)]))
    parts.append(core.loft(secs, paint, name="deck"))
    # Seat, footwells, handlebars, mirrors.
    sec = [(x, [(y, z + 0.92) for y, z in core.superellipse(0.42, 0.2, 20, 2.6)]) for x in (-1.15, -0.2)]
    parts.append(core.loft(sec, black, name="seat"))
    for s in (1, -1):
        parts.append(core.box((1.3, 0.22, 0.04), at=(-0.6, s * 0.45, 0.66), m=core.mat("mat_grip", "#2b3036", 0.9)))
    parts.append(core.tube([(0.35, -0.42, 1.1), (0.4, 0, 1.15), (0.35, 0.42, 1.1)], 0.025, black, n=8))
    for s in (1, -1):
        parts.append(core.cyl(0.035, 0.14, at=(0.35, s * 0.45, 1.1), m=black, axis="y", n=10))
    parts.append(core.box((0.2, 0.25, 0.25), at=(0.45, 0, 1.0), m=paint, bevel=0.05))
    parts.append(core.box((0.02, 0.36, 0.12), at=(0.58, 0, 1.14), m=L["glass"]))
    # Rub strip, intake grille and the jet nozzle.
    parts.append(core.tube([(-1.55, 0.6, 0.55), (1.0, 0.58, 0.6), (1.5, 0.2, 0.7)], 0.025, black, n=6))
    parts.append(core.tube([(-1.55, -0.6, 0.55), (1.0, -0.58, 0.6), (1.5, -0.2, 0.7)], 0.025, black, n=6))
    parts.append(core.cyl(0.11, 0.25, at=(-1.65, 0, 0.3), m=L["steel_dark"], axis="x", n=14, bevel=0.02))
    # Decal stripes.
    for s in (1, -1):
        parts.append(core.box((1.2, 0.01, 0.06), at=(0.2, s * 0.58, 0.48), m=paint))
    model = core.join(parts, "model")
    return Built(model, {}, [], {})


def speedboat(colour: str, L) -> Built:
    paint = core.paint(f"boat_{colour}", colour, 0.2)
    white = core.mat("hull_white", "#eceeed", 0.3)
    teak = core.mat("teak", "#9a6b3e", 0.6)
    seat = core.mat("boat_seat", "#efe9dc", 0.6)
    parts = []
    hull = _hull(6.2, 2.3, 0.0, 1.05, [white], vee=0.5, bow=0.75, transom=0.9, sheer_rise=0.25)
    hull.data.materials.append(paint)
    for p in hull.data.polygons:
        if 0.55 < p.center.z < 0.85 and abs(p.normal.z) < 0.6:
            p.material_index = 1
    parts.append(hull)
    # Deck: teak cockpit sole, white foredeck.
    parts.append(core.box((3.2, 1.9, 0.05), at=(-1.2, 0, 0.75), m=teak))
    secs = []
    for i in range(13):
        t = i / 12
        x = 0.55 + 2.4 * t
        w = 2.15 * (1 - 0.95 * core.smoothstep(0.35, 1, t))
        secs.append((x, [(y, z + 1.08 + 0.22 * core.smoothstep(0.0, 1, t)) for y, z in
                         core.superellipse(max(w, 0.05), 0.1, 20, 3.0)]))
    parts.append(core.loft(secs, white, name="foredeck"))
    # Windscreen: a raked wraparound of glass in a chrome frame.
    pts = []
    for k in range(9):
        a = -1.2 + 2.4 * k / 8
        pts.append((0.55 - 0.25 * math.cos(a * 1.2) + 0.25, math.sin(a) * 1.0, 1.15))
    glass = []
    for a, b in zip(pts, pts[1:]):
        mid = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
        L_ = math.hypot(b[0] - a[0], b[1] - a[1])
        g = core.box((0.02, L_ + 0.01, 0.42), at=(mid[0] - 0.08, mid[1], 1.36), m=L["glass"])
        g.rotation_euler = (0, -0.4, math.atan2(b[1] - a[1], b[0] - a[0]) - math.pi / 2)
        glass.append(g)
    parts += glass
    parts.append(core.tube([(p[0] - 0.16, p[1], 1.56) for p in pts], 0.018, L["chrome"], n=6))
    # Seats: a helm pair and a rear bench.
    for y in (0.48, -0.48):
        parts.append(core.box((0.55, 0.55, 0.38), at=(-0.2, y, 0.97), m=seat, bevel=0.07))
        parts.append(core.box((0.15, 0.55, 0.5), at=(-0.45, y, 1.3), m=seat, bevel=0.06))
    parts.append(core.box((0.6, 2.0, 0.4), at=(-2.55, 0, 0.98), m=seat, bevel=0.08))
    parts.append(core.box((0.18, 2.0, 0.42), at=(-2.85, 0, 1.3), m=seat, bevel=0.07))
    # Helm: dash, wheel and throttle.
    parts.append(core.box((0.35, 1.8, 0.35), at=(0.35, 0, 1.0), m=white, bevel=0.05))
    parts.append(core.box((0.04, 0.6, 0.18), at=(0.17, 0.45, 1.18), m=L["dash"]))
    wheel_ = core.torus(0.18, 0.02, at=(0.12, 0.45, 1.3), m=L["chrome"], axis="x", n=24, n2=6)
    parts.append(wheel_)
    parts.append(core.tube([(0.12, 0.2, 1.22), (0.12, 0.2, 1.36)], 0.02, L["chrome"], n=6))
    # Rails, cleats, navigation lights.
    for s in (1, -1):
        parts.append(core.tube([(0.8, s * 0.85, 1.4), (2.2, s * 0.55, 1.45), (2.95, s * 0.08, 1.45)], 0.018,
                               L["chrome"], n=6))
        parts.append(core.cyl(0.04, 0.06, at=(1.3, s * 0.78, 1.37), m=core.mat("nav_red" if s < 0 else "nav_green",
                                                                               "#c62828" if s < 0 else "#2e9d40", 0.3,
                                                                               emit=1.0), n=10))
    for x in (-2.9, 2.6):
        parts.append(core.box((0.16, 0.05, 0.04), at=(x, 0, 1.12 if x < 0 else 1.32), m=L["chrome"], bevel=0.01))
    # Outboard: a cowled engine on the transom.
    parts.append(core.box((0.55, 0.45, 0.65), at=(-3.35, 0, 1.25), m=L["gloss_black"], bevel=0.12))
    parts.append(core.box((0.2, 0.15, 0.9), at=(-3.35, 0, 0.55), m=L["gloss_black"], bevel=0.04))
    parts.append(core.cyl(0.13, 0.04, at=(-3.42, 0, 0.12), m=L["steel_dark"], axis="x", n=3))
    # Name stripe and a flag at the stern.
    for s in (1, -1):
        parts.append(core.box((2.4, 0.01, 0.05), at=(0.3, s * 1.11, 0.95), m=L["chrome"]))
    model = core.join(parts, "model")
    return Built(model, {}, [], {})


# --------------------------------------------------------------------------------------------
# Dodgem
# --------------------------------------------------------------------------------------------


def dodgem(colour: str, L) -> Built:
    paint = core.paint(f"dodgem_{colour}", colour, 0.15)
    rubber = core.mat("dodgem_bumper", "#1b1b1d", 0.8)
    chrome = L["chrome"]
    parts = []
    # A fat rubber bumper all round, the body moulded above it.
    plan = core.superellipse(2.1, 1.38, 48, 3.2)
    ring = [(x, y, 0.28) for x, y in plan]
    parts.append(core.tube(ring, 0.15, rubber, n=12, closed=True))
    secs = []
    for i in range(25):
        t = i / 24
        x = -1.0 + 2.0 * t
        w = 1.3 * math.sqrt(max(0.0, 1 - abs(2 * t - 1) ** 3.2)) + 0.02
        top = 0.62 + 0.26 * core.smoothstep(0.55, 0.85, t) - 0.26 * core.smoothstep(0.9, 1.0, t)
        if t < 0.18:
            top += 0.25 * (1 - t / 0.18)
        secs.append((x, [(y, 0.3 + (top - 0.3) * (z + 0.5)) for y, z in core.superellipse(w, 1, 28, 3.0)]))
    body = core.loft(secs, paint, name="body")
    parts.append(body)
    # The cockpit tub: a dark seat well.
    parts.append(core.box((0.75, 0.9, 0.05), at=(-0.25, 0, 0.62), m=L["interior"]))
    parts.append(core.box((0.42, 0.78, 0.2), at=(-0.35, 0, 0.72), m=core.mat("dodgem_seat", "#1c1c20", 0.6),
                          bevel=0.06))
    parts.append(core.box((0.16, 0.8, 0.55), at=(-0.62, 0, 0.98), m=core.mat("dodgem_seat", "#1c1c20", 0.6),
                          bevel=0.06))
    # Steering wheel on its column, the number board.
    parts.append(core.tube([(0.35, 0, 0.75), (0.12, 0, 1.05)], 0.025, L["trim"], n=8))
    sw = core.torus(0.15, 0.022, at=(0.12, 0, 1.07), m=L["trim"], axis="x", n=24, n2=6)
    sw.rotation_euler = (0, 0.6, 0)
    parts.append(sw)
    # Chrome trim, headlamps, a number.
    parts.append(core.tube([(x * 0.97, y * 0.97, 0.47) for x, y in plan], 0.02, chrome, n=6, closed=True))
    for s in (1, -1):
        parts.append(core.sphere(0.08, at=(0.98, s * 0.38, 0.58), m=L["drl"], n=12))
        parts.append(core.torus(0.08, 0.015, at=(0.99, s * 0.38, 0.58), m=chrome, axis="x", n=16, n2=4))
    parts.append(core.cyl(0.18, 0.02, at=(-0.95, 0, 0.9), m=core.mat("number_white", "#f4f4f0", 0.5), axis="x",
                          n=24))
    # Pole up to the ceiling's net with its spring contact and a flag.
    parts.append(core.tube([(-0.85, 0, 0.9), (-0.9, 0, 3.2)], 0.03, chrome, n=10))
    parts.append(core.tube([(-0.9 + 0.03 * math.cos(k), 0.03 * math.sin(k), 3.2 + k * 0.012) for k in
                            range(0, 60, 2)], 0.012, L["steel"], n=4, cap=False))
    parts.append(core.extrude_poly([(0, 0), (0.35, 0.1), (0, 0.22)], 0.01, paint, plane="xz", at=(-0.88, 0, 2.6)))
    model = core.join(parts, "model")
    wheels = {}
    axles = []
    for x, lr, st in ((0.6, "f", True), (-0.6, "r", False)):
        a = Axle(x, 0.11, width=0.08, track=0.9, steers=st, style="steel")
        axles.append(a)
        for s, side in ((1, "l"), (-1, "r")):
            w = wheel(a, L, f"wheel_{lr}{side}", s)
            w.location = (x, s * 0.45, 0.11)
            wheels[f"wheel_{lr}{side}"] = w
    return Built(model, wheels, axles, {})


# --------------------------------------------------------------------------------------------
# Quad bike
# --------------------------------------------------------------------------------------------


def quad(colour: str, L) -> Built:
    paint = core.paint(f"quad_{colour}", colour, 0.25)
    black = L["trim"]
    steel = L["steel_dark"]
    parts = []
    # Frame, swingarm and A-arms.
    parts.append(core.tube([(-0.6, 0.18, 0.4), (0.6, 0.18, 0.42), (0.75, 0.15, 0.75)], 0.03, steel, n=8))
    parts.append(core.tube([(-0.6, -0.18, 0.4), (0.6, -0.18, 0.42), (0.75, -0.15, 0.75)], 0.03, steel, n=8))
    for s in (1, -1):
        parts.append(core.tube([(0.6, s * 0.15, 0.38), (0.62, s * 0.52, 0.32)], 0.025, steel, n=6))
        parts.append(core.tube([(0.5, s * 0.15, 0.5), (0.62, s * 0.52, 0.4)], 0.025, steel, n=6))
        parts.append(core.tube([(0.62, s * 0.35, 0.35), (0.55, s * 0.2, 0.8)], 0.035, core.mat("shock_red", "#c0392b",
                                                                                                 0.4), n=8))
    parts.append(core.box((0.9, 0.12, 0.08), at=(-0.6, 0, 0.32), m=steel, bevel=0.02))
    parts.append(core.cyl(0.04, 1.0, at=(-0.62, 0, 0.32), m=steel, axis="y", n=10))
    # Engine block and exhaust.
    parts.append(core.box((0.45, 0.32, 0.38), at=(0.0, 0, 0.45), m=core.mat("engine_alu", "#9da2a6", 0.35, 0.8),
                          bevel=0.04))
    parts.append(core.tube([(0.1, -0.16, 0.55), (-0.3, -0.25, 0.6), (-0.85, -0.25, 0.72)], 0.035, L["chrome"], n=8))
    parts.append(core.cyl(0.07, 0.3, at=(-0.95, -0.25, 0.73), m=L["steel_dark"], axis="x", n=14, bevel=0.02))
    # Bodywork: front fenders with headlamps, the tank cover, rear fenders; racks fore and aft.
    for x0, x1, zf in ((0.35, 1.05, 0.78), (-1.0, -0.3, 0.78)):
        secs = []
        for i in range(9):
            t = i / 8
            x = x0 + (x1 - x0) * t
            z = zf + 0.08 * math.sin(t * math.pi)
            secs.append((x, [(y, z + zz * 0.1) for y, zz in core.superellipse(1.18, 1, 24, 4.0)]))
        parts.append(core.loft(secs, paint, name="fender"))
    for s in (1, -1):
        parts.append(core.box((0.12, 0.14, 0.07), at=(1.04, s * 0.2, 0.74), m=L["glass_light"], bevel=0.02))
    parts.append(core.box((0.1, 0.34, 0.05), at=(-1.01, 0, 0.78), m=L["tail"], bevel=0.015))
    secs = []
    for i in range(11):
        t = i / 10
        x = -0.55 + 1.0 * t
        w = 0.36 + 0.12 * math.sin(t * math.pi)
        h = 0.22 + 0.06 * math.sin(t * math.pi)
        secs.append((x, [(y, z + 0.85) for y, z in core.superellipse(w, h, 20, 2.6)]))
    parts.append(core.loft(secs, paint, name="tank"))
    parts.append(core.loft([(x, [(y, z + 0.98) for y, z in core.superellipse(0.34, 0.1, 20, 2.4)]) for x in
                            (-0.75, -0.0)], black, name="seat"))
    for x0, x1, z in ((0.55, 1.0, 0.92), (-0.95, -0.55, 0.92)):
        for y in (0.3, -0.3):
            parts.append(core.tube([(x0, y, z), (x1, y, z)], 0.015, black, n=6))
        for x in (x0, (x0 + x1) / 2, x1):
            parts.append(core.tube([(x, 0.3, z), (x, -0.3, z)], 0.012, black, n=6))
    # Handlebars and grips.
    parts.append(core.tube([(0.5, 0, 0.92), (0.45, 0, 1.08)], 0.025, steel, n=8))
    parts.append(core.tube([(0.4, -0.38, 1.12), (0.45, 0, 1.08), (0.4, 0.38, 1.12)], 0.02, L["chrome"], n=8))
    for s in (1, -1):
        parts.append(core.cyl(0.03, 0.12, at=(0.4, s * 0.4, 1.12), m=black, axis="y", n=10))
    parts.append(core.box((0.12, 0.3, 0.1), at=(0.48, 0, 1.08), m=paint, bevel=0.03))
    # Footrests.
    for s in (1, -1):
        parts.append(core.box((0.4, 0.16, 0.03), at=(0.0, s * 0.34, 0.32), m=black))
    model = core.join(parts, "model")
    wheels = {}
    axles = []
    for x, lr, st, r in ((0.68, "f", True, 0.28), (-0.62, "r", False, 0.3)):
        a = Axle(x, r, width=0.24, track=0.98, steers=st, style="offroad")
        axles.append(a)
        for s, side in ((1, "l"), (-1, "r")):
            w = wheel(a, L, f"wheel_{lr}{side}", s)
            w.location = (x, s * 0.49, r)
            wheels[f"wheel_{lr}{side}"] = w
    return Built(model, wheels, axles, {})


# --------------------------------------------------------------------------------------------
# Biplane
# --------------------------------------------------------------------------------------------


def biplane(colour: str, L) -> Built:
    paint = core.paint(f"biplane_{colour}", colour, 0.35)
    cream = core.mat("biplane_wing", "#ece3c8", 0.55)
    wood = core.mat("prop_wood", "#7a4a24", 0.45)
    steel = L["steel"]
    black = L["trim"]
    parts = []
    # Fuselage: a lofted box section, round at the cowl, tapering to the tail post.
    secs = []
    n = 26
    for i in range(n + 1):
        t = i / n
        x = 2.6 - 7.0 * t
        w = 0.95 * (1 - 0.88 * t ** 1.4) if t > 0.15 else 0.95 * (0.92 + 0.08 * t / 0.15)
        h = 1.05 * (1 - 0.75 * t ** 1.2) if t > 0.15 else 1.05 * (0.9 + 0.1 * t / 0.15)
        zc = 1.6 + 0.25 * t
        e = 2.4 if t < 0.08 else 3.2
        secs.append((x, [(y, z + zc) for y, z in core.superellipse(max(w, 0.08), max(h, 0.1), 28, e)]))
    fus = core.loft(secs, paint, name="fuselage")
    parts.append(fus)
    # Cowl ring, radial engine cylinders, exhaust stubs.
    parts.append(core.lathe([(0.48, 0), (0.52, 0.12), (0.5, 0.35), (0.42, 0.42)], L["chrome"], n=32, axis="x",
                            at=(2.55, 0, 1.6)))
    for k in range(7):
        a = k * math.tau / 7
        c = core.cyl(0.09, 0.32, at=(2.75, math.cos(a) * 0.32, 1.6 + math.sin(a) * 0.32), m=L["steel_dark"],
                     n=10, bevel=0.02)
        c.rotation_euler = (a + math.pi / 2, 0, 0)
        parts.append(c)
    parts.append(core.cyl(0.16, 0.2, at=(2.88, 0, 1.6), m=L["steel_dark"], axis="x", n=16))
    for s in (1, -1):
        parts.append(core.tube([(2.3, s * 0.48, 1.35), (1.4, s * 0.52, 1.3)], 0.035, core.mat("exhaust_rust", "#5a3a28",
                                                                                              0.9), n=8))
    # Cockpits: two, with leather coamings and small screens.
    for x in (0.55, -0.6):
        parts.append(core.torus(0.36, 0.05, at=(x, 0, 2.14), m=core.mat("coaming", "#3a2416", 0.6), n=24, n2=8))
        parts.append(core.cyl(0.33, 0.25, at=(x, 0, 2.02), m=L["interior"], n=24))
        g = core.box((0.02, 0.36, 0.2), at=(x + 0.4, 0, 2.27), m=L["glass"])
        g.rotation_euler = (0, -0.4, 0)
        parts.append(g)
    # Wings: upper and lower, with a slight dihedral, ribs, ailerons and roundels.
    for z, span, x, d in ((2.75, 9.0, 0.7, 0.0), (1.25, 8.2, 0.4, 0.18)):
        secs_ = []
        for i in range(17):
            t = i / 16 * 2 - 1
            y = t * span / 2
            zz = z + abs(t) * d
            chord = 1.45 * (1 - 0.15 * core.smoothstep(0.85, 1, abs(t)))
            pts = []
            for j in range(16):
                a = j / 16 * math.tau
                px = math.cos(a) * chord / 2
                pz = max(math.sin(a), -0.25) * 0.09 * (1 + 0.5 * math.cos(a))
                pts.append((px + x, pz + zz))
            secs_.append((y, pts))
        w = core.loft([(y, [(-px, pz) for px, pz in pts]) for y, pts in secs_], cream, name="wing")
        # The loft runs along x; turn it so the span is along y and the chord along x.
        w.rotation_euler = (0, 0, math.pi / 2)
        parts.append(w)
        # Roundels near the tips, top and bottom.
        for s in (1, -1):
            for zz, dz in ((z + d + 0.1, 1), (z + d - 0.08, -1)):
                for r, col in ((0.42, "#1d3d8f"), (0.28, "#f2f2f2"), (0.14, "#c8202f")):
                    parts.append(core.cyl(r, 0.006, at=(x, s * (span / 2 - 0.9), zz + dz * (0.43 - r) * 0.01),
                                          m=core.mat(f"roundel_{col.strip('#')}", col, 0.5), n=28))
    # Interplane struts, cabane struts and bracing wires.
    for s in (1, -1):
        for dx in (0.35, -0.35):
            parts.append(core.tube([(0.4 + dx, s * 3.3, 1.25 + 0.18 * 3.3 / 4.1), (0.7 + dx, s * 3.3, 2.75)], 0.035,
                                   core.mat("strut", "#5a3a22", 0.6), n=8))
            parts.append(core.tube([(0.5 + dx, s * 0.35, 2.0), (0.7 + dx, s * 0.5, 2.75)], 0.025, steel, n=6))
        parts.append(core.tube([(0.1, s * 3.3, 1.42), (0.9, s * 0.4, 2.72)], 0.006, steel, n=4))
        parts.append(core.tube([(0.1, s * 0.4, 1.3), (0.9, s * 3.3, 2.72)], 0.006, steel, n=4))
    # Tail: tailplane, fin with a rudder in the scheme's stripes.
    parts.append(core.extrude_poly([(-3.9, -1.5), (-3.4, -1.5), (-3.0, -0.2), (-3.0, 0.2), (-3.4, 1.5), (-3.9, 1.5)],
                                   0.05, cream, plane="xy", at=(0, 0, 1.95), bevel=0.01))
    parts.append(core.extrude_poly([(-4.3, 1.9), (-3.4, 1.95), (-2.9, 2.3), (-3.6, 3.0), (-4.3, 3.0)], 0.05, paint,
                                   plane="xz", bevel=0.01))
    for k, col in enumerate(("#c8202f", "#f2f2f2", "#1d3d8f")):
        parts.append(core.box((0.15, 0.06, 1.0), at=(-4.2 + k * 0.15, 0, 2.45),
                              m=core.mat(f"roundel_{col.strip('#')}", col, 0.5)))
    # Undercarriage: a V strut to each wheel and an axle; a tail skid wheel.
    for s in (1, -1):
        parts.append(core.tube([(1.3, s * 0.4, 1.2), (1.1, s * 0.85, 0.42), (0.6, s * 0.4, 1.2)], 0.035, steel, n=8))
    parts.append(core.tube([(1.1, 0.85, 0.42), (1.1, -0.85, 0.42)], 0.03, steel, n=8))
    parts.append(core.tube([(-3.6, 0, 1.85), (-3.7, 0, 0.2)], 0.03, steel, n=6))
    model = core.join(parts, "model")
    # Propeller: a two-blade wooden prop, its own node.
    blades = []
    for s in (1, -1):
        b = core.box((0.06, 0.16, 1.15), at=(0, 0, s * 0.6), m=wood, bevel=0.03)
        b.rotation_euler = (s * 0.2, 0, 0)
        blades.append(b)
    blades.append(core.cyl(0.11, 0.18, at=(0, 0, 0), m=L["chrome"], axis="x", n=16, bevel=0.03))
    prop = core.join(blades, "prop")
    prop.location = (3.05, 0, 1.6)
    wheels = {}
    axles = []
    for lr, s in (("l", 1), ("r", -1)):
        a = Axle(1.1, 0.42, width=0.14, track=1.9, steers=False, style="steel_hubcap")
        w = wheel(a, L, f"wheel_r{lr}", s)
        w.location = (1.1, s * 0.95, 0.42)
        wheels[f"wheel_r{lr}"] = w
        axles.append(a)
    ta = Axle(-3.7, 0.12, width=0.06, track=0, steers=True, style="steel")
    tw = wheel(ta, L, "wheel_f", 1)
    tw.location = (-3.7, 0, 0.12)
    wheels["wheel_f"] = tw
    axles.append(ta)
    return Built(model, wheels, axles, {"prop": prop})


# --------------------------------------------------------------------------------------------
# Monster truck
# --------------------------------------------------------------------------------------------


def monster_truck(colour: str, L) -> Built:
    from .cars import assemble, pickup

    paint = core.paint(f"monster_{colour}", colour, 0.15)
    st = pickup()
    built = assemble(st, paint, L)
    for w in built.wheels.values():
        core.bpy.data.objects.remove(w, do_unlink=True)
    lift = 1.35
    body = built.model
    body.location.z += lift
    parts = [body]
    steel = core.mat("chassis_chrome", "#c8ccd0", 0.2, 1.0)
    dark = L["steel_dark"]
    # The tube chassis under the body, axle tubes, four-link bars and twin shocks at each corner.
    for s in (1, -1):
        parts.append(core.tube([(-2.4, s * 0.55, 1.35), (2.4, s * 0.55, 1.35)], 0.07, dark, n=10))
        parts.append(core.tube([(-2.4, s * 0.55, 1.75), (-1.0, s * 0.55, 1.75), (1.0, s * 0.55, 1.75),
                                (2.4, s * 0.55, 1.75)], 0.05, dark, n=8))
    R = 0.9
    for x in (1.75, -1.65):
        parts.append(core.cyl(0.13, 2.4, at=(x, 0, R), m=dark, axis="y", n=14, bevel=0.03))
        parts.append(core.box((0.5, 0.5, 0.45), at=(x, 0, R), m=core.mat("diff_alu", "#9da2a6", 0.35, 0.8),
                              bevel=0.08))
        for s in (1, -1):
            for dx in (0.25, -0.25):
                parts.append(core.tube([(x + dx, s * 0.95, R + 0.1), (x + dx * 1.4, s * 0.62, 2.25)], 0.07,
                                       core.mat("shock_yellow", "#f0c419", 0.3), n=10))
                parts.append(core.tube([(x + dx, s * 0.95, R + 0.1), (x + dx * 1.4, s * 0.62, 2.25)], 0.045,
                                       L["chrome"], n=8, radii=None))
            parts.append(core.tube([(x, s * 0.7, R + 0.05), (0.0, s * 0.45, 1.4)], 0.05, steel, n=8))
    # A roll cage over the bed, light bar on the cab, flame decals down the sides.
    for x in (-0.95, -2.4):
        parts.append(core.tube([(x, 0.8, 2.45), (x, 0.8, 3.25), (x, -0.8, 3.25), (x, -0.8, 2.45)], 0.05, steel,
                               n=8))
    for s in (1, -1):
        parts.append(core.tube([(-0.95, s * 0.8, 3.25), (-2.4, s * 0.8, 2.75)], 0.045, steel, n=8))
    parts.append(core.box((0.15, 1.3, 0.12), at=(0.0, 0, 3.27), m=L["trim"], bevel=0.02))
    for k in range(5):
        parts.append(core.cyl(0.07, 0.04, at=(0.08, -0.5 + k * 0.25, 3.27), m=L["drl"], axis="x", n=12))
    flame_y = core.mat("flame_yellow", "#f2b705", 0.3)
    flame_r = core.mat("flame_red", "#d9361b", 0.3)
    for s in (1, -1):
        for k in range(5):
            x0 = 1.9 - k * 0.55
            parts.append(core.extrude_poly([(x0, 2.05), (x0 - 0.9, 2.2 + 0.06 * k), (x0 - 0.3, 2.12), (x0 - 1.2,
                                            2.0), (x0 - 0.3, 1.95)], 0.01, flame_y if k % 2 else flame_r, plane="xz",
                                           at=(0, s * 0.965, 0)))
    model = core.join(parts, "model")
    wheels = {}
    axles = []
    for x, lr, st_ in ((1.75, "f", True), (-1.65, "r", True)):
        a = Axle(x, R, width=0.75, track=2.75, steers=st_, style="offroad")
        axles.append(a)
        for s, side in ((1, "l"), (-1, "r")):
            w = wheel(a, L, f"wheel_{lr}{side}", s)
            # Deeper tread: bigger blocks round the giant tyre.
            blocks = []
            for i in range(20):
                ang = 2 * math.pi * i / 20
                for k in (-1, 1):
                    b = core.box((0.2, 0.26, 0.09), m=L["tyre"])
                    b.location = (math.cos(ang) * (R - 0.01), k * 0.2 + (0.05 if i % 2 else -0.05), math.sin(ang) *
                                  (R - 0.01))
                    b.rotation_euler = (0, -ang + math.pi / 2, 0)
                    blocks.append(b)
            w = core.join([w, *blocks], f"wheel_{lr}{side}")
            w.location = (x, s * 2.75 / 2, R)
            wheels[f"wheel_{lr}{side}"] = w
    return Built(model, wheels, axles, {})
