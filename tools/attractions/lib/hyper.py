"""
Five super sports cars, each its own design: a wedge with scissor-door lines and a periscope
scoop, a long-bonnet front-engined grand tourer, an electric hypercar with a full-width light bar,
a track car with a swan-neck wing and a shark fin, and a 1960s-style endurance racer with a
roundel and a Perspex-covered headlamp nose.
"""
from __future__ import annotations

import math

from mathutils import Vector

from . import core
from .cars import Style, assemble
from .vehicle import Axle, Body, decal, strip


def _intakes(body, L, x, z, w=0.6, h=0.2):
    out = []
    for s in (1, -1):
        d = decal(body, (x, s * 3, z), (0, -s, 0), (w, h), L["gloss_black"], depth=0.03, bevel=0.04, name="intake")
        if d:
            out.append(d)
            for k in range(3):
                f = decal(body, (x - w * 0.3 + k * w * 0.3, s * 3, z), (0, -s, 0), (0.015, h * 0.8), L["trim"],
                          depth=0.045, name="fin")
                if f:
                    out.append(f)
    return out


def wedge() -> Style:
    b = Body(length=4.6, width=2.04,
             top=[(-2.3, 0.86), (-2.22, 1.0), (-1.7, 1.04), (-0.9, 1.1), (-0.5, 1.14), (-0.1, 1.14), (0.3, 0.98),
                  (1.0, 0.78), (1.8, 0.62), (2.3, 0.42)],
             clearance=0.12, belt=[(-2.3, 0.95), (-0.5, 0.92), (0.5, 0.8), (2.3, 0.6)], roof_taper=0.64,
             square=6.0, end_round=0.25, end_width=0.84, side_glass=(-0.75, 0.3), windscreen=(0.2, 1.2),
             rear_screen=(-1.4, -0.6), black_pillars=True)
    axles = [Axle(1.4, 0.34, width=0.27, steers=True, track=1.72, style="alloy_multi"),
             Axle(-1.38, 0.36, width=0.34, track=1.72, style="alloy_multi")]

    def kit(body, paint, L):
        p = _intakes(body, L, -0.9, 0.7, 0.75, 0.24)
        p.append(core.box((0.9, 0.55, 0.12), at=(-0.3, 0, 1.18), m=paint, bevel=0.05, segs=3))  # periscope scoop
        p.append(core.box((0.04, 0.5, 0.08), at=(0.13, 0, 1.18), m=L["gloss_black"], bevel=0.02))
        p.append(core.box((0.25, 1.9, 0.04), at=(-2.12, 0, 1.12), m=paint, bevel=0.015))
        for s in (1, -1):
            p.append(core.box((0.1, 0.04, 0.12), at=(-2.12, s * 0.7, 1.05), m=L["gloss_black"]))
        for k in range(4):
            p.append(core.box((0.5, 0.02, 0.02), at=(-1.75, -0.6 + k * 0.4, 1.06), m=L["gloss_black"]))
        p.append(core.box((0.3, 1.9, 0.03), at=(2.15, 0, 0.14), m=L["gloss_black"], bevel=0.01))
        for s in (1, -1):
            p.append(core.cyl(0.05, 0.12, at=(-2.33, s * 0.2, 0.42), m=L["chrome"], axis="x", n=12))
        return p

    return Style(b, axles, lamp_z=0.56, tail_z=0.78, lamp_w=0.36, lamp_h=0.06, lamp_y=0.62, tail_w=0.42, tail_h=0.06,
                 tail_y=0.55, grille_z=0.3, grille_w=1.2, grille_h=0.1, plate_z=0.26, plate_rear_z=0.5,
                 mirror_x=0.2, mirror_z=0.86, handles=[], wiper_x=0.7, wiper_z=0.8, extras=kit, seams=[0.35])


def gt() -> Style:
    b = Body(length=4.85, width=1.98,
             top=[(-2.425, 0.84), (-2.35, 0.98), (-1.8, 1.04), (-1.2, 1.1), (-0.7, 1.26), (-0.25, 1.3), (0.1, 1.22),
                  (0.45, 0.96), (1.4, 0.84), (2.2, 0.72), (2.425, 0.5)],
             clearance=0.16, belt=[(-2.425, 0.95), (-1.0, 0.98), (0.4, 0.9), (2.425, 0.74)], roof_taper=0.68,
             square=4.2, end_round=0.55, end_width=0.7, side_glass=(-1.05, 0.4), windscreen=(0.1, 1.0),
             rear_screen=(-1.6, -0.6), black_pillars=False)
    axles = [Axle(1.55, 0.34, width=0.26, steers=True, track=1.66, style="alloy5"),
             Axle(-1.3, 0.35, width=0.31, track=1.66, style="alloy5")]

    def kit(body, paint, L):
        p = []
        for s in (1, -1):
            g = decal(body, (1.0, s * 3, 0.68), (0, -s, 0), (0.42, 0.1), L["chrome"], depth=0.02, bevel=0.02)
            if g:
                p.append(g)
            for k in range(3):
                v = decal(body, (1.3 + k * 0.18, s * 0.45, 2.5), (0, 0, -1), (0.12, 0.02), L["gloss_black"], depth=0.015)
                if v:
                    p.append(v)
        for s in (1, -1):
            for dx in (0, 0.14):
                p.append(core.cyl(0.045, 0.1, at=(-2.44, s * (0.45 + dx), 0.36), m=L["chrome"], axis="x", n=14))
        return p

    return Style(b, axles, lamp_z=0.66, tail_z=0.84, lamp_w=0.4, lamp_h=0.09, lamp_y=0.62, tail_w=0.18, tail_h=0.12,
                 tail_y=0.64, lamp_style="round", grille_z=0.42, grille_w=0.8, grille_h=0.2, grille_style="mesh",
                 plate_z=0.3, plate_rear_z=0.5, mirror_x=0.35, mirror_z=0.95, handles=[-0.25], handle_z=0.88,
                 wiper_x=0.6, wiper_z=0.92, extras=kit, seams=[0.42, -0.95])


def volt() -> Style:
    b = Body(length=4.7, width=2.0,
             top=[(-2.35, 0.84), (-2.3, 0.94), (-1.6, 1.02), (-0.8, 1.16), (-0.2, 1.2), (0.25, 1.12), (0.8, 0.88),
                  (1.6, 0.74), (2.25, 0.6), (2.35, 0.42)],
             clearance=0.13, belt=[(-2.35, 0.9), (-0.8, 0.9), (0.6, 0.8), (2.35, 0.62)], roof_taper=0.66,
             square=3.4, end_round=0.7, end_width=0.62, side_glass=(-1.1, 0.75), windscreen=(0.2, 1.3),
             rear_screen=(-2.0, -0.8), black_pillars=True, roof_colour=True)
    axles = [Axle(1.45, 0.35, width=0.26, steers=True, track=1.7, style="alloy_multi"),
             Axle(-1.42, 0.35, width=0.3, track=1.7, style="alloy_multi")]

    def kit(body, paint, L):
        p = []
        bar = decal(body, (5, 0, 0.6), (-1, 0, 0), (1.6, 0.025), L["drl"], depth=0.03, bevel=0.008, out=0.005)
        rear = decal(body, (-5, 0, 0.8), (1, 0, 0), (1.7, 0.03), L["tail"], depth=0.03, bevel=0.008, out=0.005)
        p += [x for x in (bar, rear) if x]
        for s in (1, -1):
            st = strip(body, -1.8, 1.8, 0.32, s, 0.05, L["gloss_black"])
            if st:
                p.append(st)
        p.append(core.box((0.3, 1.8, 0.03), at=(-2.15, 0, 0.98), m=L["gloss_black"], bevel=0.01))
        return p

    return Style(b, axles, lamp_z=0.54, tail_z=0.8, lamp_w=0.3, lamp_h=0.05, lamp_y=0.66, tail_w=0.3, tail_h=0.04,
                 tail_y=0.66, grille_z=0.3, grille_w=1.0, grille_h=0.08, plate_z=0.28, plate_rear_z=0.5,
                 mirror_x=0.45, mirror_z=0.84, mirror_size=(0.12, 0.06), handles=[], wiper_x=0.8, wiper_z=0.85,
                 extras=kit, seams=[0.55])


def track() -> Style:
    b = Body(length=4.75, width=2.06,
             top=[(-2.375, 0.82), (-2.3, 0.94), (-1.7, 1.0), (-1.0, 1.08), (-0.5, 1.16), (-0.1, 1.18), (0.3, 1.02),
                  (0.9, 0.8), (1.7, 0.6), (2.375, 0.36)],
             clearance=0.1, belt=[(-2.375, 0.9), (-0.6, 0.9), (0.5, 0.78), (2.375, 0.56)], roof_taper=0.6,
             square=5.0, end_round=0.35, end_width=0.78, side_glass=(-0.8, 0.45), windscreen=(0.25, 1.1),
             rear_screen=(-1.2, -0.5), black_pillars=True, roof_colour=True)
    axles = [Axle(1.42, 0.34, width=0.28, steers=True, track=1.74, style="alloy_multi"),
             Axle(-1.38, 0.36, width=0.34, track=1.74, style="alloy_multi")]

    def kit(body, paint, L):
        carbon = core.mat("carbon", "#16181b", 0.3, 0.2)
        p = _intakes(body, L, -0.95, 0.66, 0.7, 0.26)
        p.append(core.box((0.42, 2.1, 0.05), at=(-2.35, 0, 1.55), m=carbon, bevel=0.02))
        for s in (1, -1):
            p.append(core.box((0.5, 0.03, 0.3), at=(-2.35, s * 1.05, 1.5), m=carbon, bevel=0.01))
            p.append(core.tube([(-1.95, s * 0.45, 1.05), (-2.25, s * 0.45, 1.35), (-2.3, s * 0.45, 1.53)], 0.025,
                               carbon))
        fin = core.extrude_poly([(-0.2, 1.14), (-2.0, 1.02), (-2.0, 1.45), (-1.6, 1.35)], 0.025, carbon, plane="xz")
        p.append(fin)
        p.append(core.box((0.5, 2.1, 0.03), at=(2.2, 0, 0.11), m=carbon, bevel=0.01))
        for s in (1, -1):
            p.append(core.box((0.25, 0.02, 0.12), at=(2.2, s * 0.98, 0.25), m=carbon))
            p.append(core.box((1.8, 0.06, 0.08), at=(0.0, s * 1.0, 0.16), m=carbon, bevel=0.02))
        p.append(core.box((0.5, 1.6, 0.25), at=(-2.35, 0, 0.3), m=carbon, bevel=0.04))
        for k in range(5):
            p.append(core.box((0.45, 0.02, 0.22), at=(-2.38, -0.6 + k * 0.3, 0.3), m=L["trim"]))
        num = decal(body, (0.1, 3, 0.55), (0, -1, 0), (0.5, 0.35), core.mat("roundel_white", "#f4f4f2", 0.4),
                    depth=0.01, out=0.004)
        if num:
            p.append(num)
        return p

    return Style(b, axles, lamp_z=0.5, tail_z=0.76, lamp_w=0.32, lamp_h=0.05, lamp_y=0.64, tail_w=0.36, tail_h=0.05,
                 tail_y=0.6, grille_z=0.26, grille_w=1.3, grille_h=0.12, plate_z=0.25, plate_rear_z=-5,
                 mirror_x=0.25, mirror_z=0.84, mirror_size=(0.12, 0.07), handles=[], wiper_x=0.75, wiper_z=0.82,
                 extras=kit, seams=[0.4])


def retro() -> Style:
    b = Body(length=4.4, width=1.88,
             top=[(-2.2, 0.74), (-2.1, 0.88), (-1.5, 0.98), (-1.0, 1.02), (-0.55, 1.12), (-0.2, 1.16), (0.1, 1.1),
                  (0.35, 0.86), (1.2, 0.78), (1.9, 0.7), (2.2, 0.5)],
             clearance=0.14, belt=[(-2.2, 0.9), (-0.6, 0.92), (0.3, 0.82), (2.2, 0.72)], roof_taper=0.62,
             square=2.8, end_round=0.75, end_width=0.55, side_glass=(-0.75, 0.25), windscreen=(0.05, 1.0),
             rear_screen=(-1.3, -0.4), black_pillars=False)
    axles = [Axle(1.3, 0.33, width=0.24, steers=True, track=1.5, style="steel_hubcap"),
             Axle(-1.25, 0.34, width=0.28, track=1.5, style="steel_hubcap")]

    def kit(body, paint, L):
        white = core.mat("roundel_white", "#f4f4f2", 0.4)
        stripe = core.mat("race_stripe", "#f4f4f2", 0.3)
        p = []
        for s in (1, -1):
            r = decal(body, (-0.15, s * 3, 0.66), (0, -s, 0), (0.42, 0.42), white, depth=0.01, out=0.004,
                      shape="round", name="roundel")
            n = decal(body, (-0.15, s * 3, 0.66), (0, -s, 0), (0.06, 0.24), L["gloss_black"], depth=0.012, out=0.006)
            p += [x for x in (r, n) if x]
        # Twin stripes over the top, front to back.
        for y in (-0.16, 0.16):
            pts = []
            for i in range(26):
                x = -2.15 + 4.3 * i / 25
                h = body.ray_cast(Vector((x, y, 3)), Vector((0, 0, -1)))
                if h[0] and not (-1.35 < x < 1.0 and h[1].z > 0.86):
                    pts.append(h[1] + Vector((0, 0, 0.004)))
                elif len(pts) > 2:
                    p.append(core.sweep(pts, [(-0.06, 0), (0.06, 0), (0.06, 0.006), (-0.06, 0.006)], stripe))
                    pts = []
                else:
                    pts = []
            if len(pts) > 2:
                p.append(core.sweep(pts, [(-0.06, 0), (0.06, 0), (0.06, 0.006), (-0.06, 0.006)], stripe))
        for s in (1, -1):
            p.append(core.sphere(0.13, at=(1.75, s * 0.58, 0.7), m=L["glass_light"], scale=(1.2, 0.9, 0.7)))
        for s in (1, -1):
            p.append(core.cyl(0.06, 0.08, at=(0.9, s * 0.5, 0.84), m=L["chrome"], n=12))
        return p

    return Style(b, axles, lamp_z=0.68, tail_z=0.76, lamp_w=0.2, lamp_h=0.16, lamp_y=0.6, tail_w=0.12, tail_h=0.12,
                 tail_y=0.6, lamp_style="round", grille_z=0.38, grille_w=0.5, grille_h=0.2, grille_style="mesh",
                 plate_z=0.28, plate_rear_z=0.48, mirror_x=0.5, mirror_z=0.9, handles=[-0.3], handle_z=0.82,
                 wiper_x=0.5, wiper_z=0.88, extras=kit, seams=[0.3, -0.75])


STYLES = {"wedge": wedge, "gt": gt, "volt": volt, "track": track, "retro": retro}


def build(style: str, colour: str, L):
    paint = core.paint(f"hyper_{colour.strip('#')}", colour, rough=0.18)
    return assemble(STYLES[style](), paint, L)
