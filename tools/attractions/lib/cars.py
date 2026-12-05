"""
The car, van and motorhome bodies: each style is a `Body` (silhouette, plan, glass) and its axles,
and `assemble` dresses it with lamps, grille, plates, mirrors, handles, wipers and arch liners.
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field
from typing import Callable

import bpy
from mathutils import Vector

from . import core
from .vehicle import Axle, Body, Built, arch_liner, build_body, grille, handle, lamp_cluster, mirror, plate, \
    standard_wheels, strip, wiper, decal, hit, seam, catmull


@dataclass
class Style:
    body: Body
    axles: list[Axle]
    lamp_z: float  # headlamp height
    tail_z: float
    lamp_w: float = 0.38
    lamp_h: float = 0.13
    lamp_y: float = 0.6
    tail_w: float = 0.3
    tail_h: float = 0.14
    tail_y: float = 0.66
    lamp_style: str = "modern"
    grille_z: float = 0.5
    grille_w: float = 0.7
    grille_h: float = 0.16
    grille_style: str = "mesh"
    plate_z: float = 0.38
    plate_rear_z: float = 0.55
    mirror_x: float = 0.65
    mirror_z: float = 1.02
    handles: list[float] = field(default_factory=lambda: [0.2, -0.75])
    handle_z: float = 0.92
    wiper_x: float = 0.75
    wiper_z: float = 1.0
    roof_rails: bool = False
    flare: float = 0.0
    extras: Callable | None = None
    seams: list[float] = field(default_factory=list)
    mirror_size: tuple[float, float] = (0.16, 0.1)
    no_front: bool = False


def hatch() -> Style:
    b = Body(
        length=4.1, width=1.79,
        top=[(-2.05, 0.82), (-2.0, 0.98), (-1.9, 1.18), (-1.68, 1.4), (-1.3, 1.46), (-0.4, 1.48), (0.1, 1.44),
             (0.62, 1.12), (0.9, 0.96), (1.5, 0.88), (1.92, 0.78), (2.05, 0.6)],
        clearance=0.3,
        belt=[(-2.05, 1.0), (-1.6, 1.0), (0.7, 0.93), (2.05, 0.88)],
        roof_taper=0.8,
        side_glass=(-1.66, 0.72), pillars=[(-0.3, -0.2)],
        windscreen=(0.05, 0.95), rear_screen=(-2.1, -1.55),
        black_pillars=True,
    )
    axles = [Axle(1.25, 0.31, steers=True), Axle(-1.3, 0.31)]
    return Style(b, axles, lamp_z=0.72, tail_z=0.92, lamp_y=0.58, tail_y=0.64, seams=[0.72, -0.28])


def saloon() -> Style:
    b = Body(
        length=4.75, width=1.84,
        top=[(-2.375, 0.84), (-2.3, 0.95), (-1.95, 1.0), (-1.55, 1.08), (-1.05, 1.4), (-0.6, 1.46), (0.2, 1.46),
             (0.65, 1.3), (1.05, 1.0), (1.7, 0.9), (2.25, 0.8), (2.375, 0.6)],
        clearance=0.28,
        belt=[(-2.375, 0.98), (-1.3, 1.0), (0.9, 0.95), (2.375, 0.88)],
        roof_taper=0.78,
        side_glass=(-1.25, 0.95), pillars=[(-0.2, -0.1)],
        windscreen=(0.4, 1.1), rear_screen=(-1.6, -0.9),
        black_pillars=False,
    )
    axles = [Axle(1.42, 0.32, steers=True, track=1.56), Axle(-1.43, 0.32, track=1.56)]
    return Style(b, axles, lamp_z=0.74, tail_z=0.86, lamp_y=0.62, tail_y=0.68, handles=[0.35, -0.65],
                 mirror_x=0.9, mirror_z=1.02, wiper_x=1.0, grille_style="bars", grille_w=0.62, seams=[0.95, -0.15, -1.2])


def estate() -> Style:
    s = saloon()
    b = s.body
    b.top = [(-2.375, 0.86), (-2.33, 1.05), (-2.25, 1.38), (-2.0, 1.47), (-0.6, 1.49), (0.2, 1.47), (0.65, 1.3),
             (1.05, 1.0), (1.7, 0.9), (2.25, 0.8), (2.375, 0.6)]
    b.side_glass = (-2.05, 0.95)
    b.pillars = [(-0.2, -0.1), (-1.25, -1.12)]
    b.rear_screen = (-2.5, -2.15)
    b.belt = [(-2.375, 1.0), (-1.3, 1.0), (0.9, 0.95), (2.375, 0.88)]
    s.roof_rails = True
    s.tail_z = 0.95
    s.grille_style = "mesh"
    return s


def suv() -> Style:
    b = Body(
        length=4.6, width=1.9,
        top=[(-2.3, 0.95), (-2.26, 1.2), (-2.15, 1.62), (-1.9, 1.72), (-0.4, 1.74), (0.35, 1.7), (0.8, 1.42),
             (1.15, 1.18), (1.8, 1.1), (2.2, 1.0), (2.3, 0.75)],
        clearance=0.38,
        belt=[(-2.3, 1.2), (-1.5, 1.2), (0.95, 1.14), (2.3, 1.08)],
        roof_taper=0.82,
        side_glass=(-1.95, 0.95), pillars=[(-0.15, -0.05), (-1.25, -1.1)],
        windscreen=(0.3, 1.1), rear_screen=(-2.45, -2.05),
        black_pillars=True,
    )
    axles = [Axle(1.38, 0.37, width=0.24, steers=True, track=1.62, style="alloy_multi"),
             Axle(-1.38, 0.37, width=0.24, track=1.62, style="alloy_multi")]
    return Style(b, axles, lamp_z=0.92, tail_z=1.12, lamp_w=0.42, lamp_y=0.62, tail_y=0.7, grille_z=0.7,
                 grille_w=0.8, grille_h=0.24, plate_z=0.5, plate_rear_z=0.7, mirror_x=0.85, mirror_z=1.25,
                 handles=[0.35, -0.75], handle_z=1.12, wiper_x=1.0, wiper_z=1.2, roof_rails=True, flare=0.06, seams=[0.95, -0.1, -1.25])


def coupe() -> Style:
    b = Body(
        length=4.45, width=1.86,
        top=[(-2.225, 0.8), (-2.18, 0.92), (-1.9, 0.98), (-1.35, 1.14), (-0.75, 1.3), (-0.2, 1.33), (0.25, 1.22),
             (0.8, 0.95), (1.6, 0.82), (2.15, 0.7), (2.225, 0.5)],
        clearance=0.22,
        belt=[(-2.225, 0.92), (-1.3, 0.95), (0.3, 0.94), (0.8, 0.96), (2.225, 0.8)],
        roof_taper=0.72,
        side_glass=(-1.2, 0.55), pillars=[],
        windscreen=(0.2, 1.0), rear_screen=(-1.7, -0.7),
        black_pillars=True,
    )
    axles = [Axle(1.35, 0.33, width=0.24, steers=True, track=1.6, style="alloy_multi"),
             Axle(-1.3, 0.34, width=0.26, track=1.6, style="alloy_multi")]
    return Style(b, axles, lamp_z=0.66, tail_z=0.82, lamp_w=0.44, lamp_h=0.1, lamp_y=0.6, tail_w=0.4,
                 tail_h=0.08, grille_z=0.38, grille_w=0.9, grille_h=0.14, plate_z=0.32, plate_rear_z=0.5,
                 mirror_x=0.5, mirror_z=0.95, handles=[-0.15], handle_z=0.86, wiper_x=0.85, wiper_z=0.95, seams=[0.55])


def city() -> Style:
    b = Body(
        length=3.55, width=1.68,
        top=[(-1.775, 0.85), (-1.75, 1.05), (-1.68, 1.4), (-1.4, 1.52), (-0.2, 1.54), (0.25, 1.48), (0.75, 1.08),
             (1.2, 0.95), (1.6, 0.88), (1.775, 0.62)],
        clearance=0.3,
        belt=[(-1.775, 1.02), (0.7, 0.96), (1.775, 0.9)],
        roof_taper=0.84,
        side_glass=(-1.42, 0.8), pillars=[(-0.42, -0.34)],
        windscreen=(0.15, 1.0), rear_screen=(-1.9, -1.55),
        black_pillars=True, roof_colour=True,
    )
    axles = [Axle(1.12, 0.29, width=0.19, steers=True, track=1.45), Axle(-1.18, 0.29, width=0.19, track=1.45)]
    return Style(b, axles, lamp_z=0.78, tail_z=1.0, lamp_w=0.3, lamp_h=0.16, lamp_y=0.55, tail_y=0.62,
                 lamp_style="round", grille_z=0.55, grille_w=0.5, grille_h=0.1, mirror_x=0.72, mirror_z=1.04,
                 handles=[0.05], handle_z=0.95, wiper_x=0.85, wiper_z=1.04, seams=[0.8, -0.4])


def mpv() -> Style:
    b = Body(
        length=4.6, width=1.86,
        top=[(-2.3, 0.88), (-2.27, 1.15), (-2.18, 1.62), (-1.9, 1.74), (0.0, 1.76), (0.55, 1.62), (1.25, 1.12),
             (1.8, 0.98), (2.3, 0.66)],
        clearance=0.3,
        belt=[(-2.3, 1.08), (-1.5, 1.06), (1.2, 0.98), (2.3, 0.9)],
        roof_taper=0.84,
        side_glass=(-2.0, 1.25), pillars=[(0.0, 0.1), (-1.15, -1.0)],
        windscreen=(0.55, 1.4), rear_screen=(-2.45, -2.1),
        black_pillars=True,
    )
    axles = [Axle(1.4, 0.33, steers=True, track=1.6), Axle(-1.45, 0.33, track=1.6)]
    return Style(b, axles, lamp_z=0.82, tail_z=1.15, lamp_w=0.42, lamp_y=0.6, tail_y=0.7, mirror_x=1.15,
                 mirror_z=1.14, handles=[0.35, -0.4], handle_z=1.0, wiper_x=1.3, wiper_z=1.1, grille_z=0.6, seams=[1.25, 0.05, -1.1])


def pickup() -> Style:
    b = Body(
        length=5.3, width=1.9,
        top=[(-2.65, 0.96), (-2.6, 0.98), (-0.82, 0.98), (-0.78, 1.82), (0.6, 1.84), (1.1, 1.5), (1.4, 1.22),
             (2.3, 1.15), (2.65, 0.9)],
        clearance=0.42,
        belt=[(-2.65, 1.25), (-0.7, 1.25), (1.4, 1.2), (2.65, 1.15)],
        roof_taper=0.85,
        side_glass=(-0.65, 1.15), pillars=[(0.15, 0.25)],
        windscreen=(0.65, 1.6), rear_screen=(-0.8, -0.6),
        black_pillars=False,
    )
    axles = [Axle(1.7, 0.38, width=0.26, steers=True, track=1.62, style="offroad"),
             Axle(-1.6, 0.38, width=0.26, track=1.62, style="offroad")]

    def bed(body, paint, L):
        # Hollow out the load bed: a dark floor and liner just under its rim.
        parts = [core.box((1.8, 1.66, 0.03), at=(-1.72, 0, 0.985), m=L["trim"], bevel=0.008)]
        for y in (-0.885, 0.885):
            parts.append(core.box((1.86, 0.09, 0.3), at=(-1.72, y, 1.12), m=paint, bevel=0.03, segs=3))
            parts.append(core.box((1.8, 0.012, 0.22), at=(-1.72, y * 0.945, 1.1), m=L["trim"]))
        parts.append(core.box((0.09, 1.86, 0.3), at=(-2.6, 0, 1.12), m=paint, bevel=0.03, segs=3))
        parts.append(core.box((0.02, 0.4, 0.06), at=(-2.65, 0, 1.18), m=L["trim"], bevel=0.008))
        for x in (-1.2, -1.8, -2.3):
            parts.append(core.box((0.05, 1.6, 0.012), at=(x, 0, 1.005), m=L["steel_dark"]))
        return parts

    return Style(b, axles, lamp_z=1.0, tail_z=0.95, lamp_w=0.4, lamp_h=0.16, lamp_y=0.62, tail_w=0.12,
                 tail_h=0.32, tail_y=0.85, grille_z=0.85, grille_w=0.95, grille_h=0.3, grille_style="bars",
                 plate_z=0.62, plate_rear_z=0.7, mirror_x=0.9, mirror_z=1.36, handles=[0.45, -0.3],
                 handle_z=1.28, wiper_x=1.45, wiper_z=1.25, flare=0.08, extras=bed, seams=[1.15, 0.2, -0.78])


def roadster() -> Style:
    b = Body(
        length=4.0, width=1.78,
        top=[(-2.0, 0.78), (-1.95, 0.9), (-1.4, 0.95), (-0.9, 1.0), (-0.75, 1.02), (-0.2, 1.03), (0.05, 1.22),
             (0.35, 0.95), (1.2, 0.82), (1.9, 0.68), (2.0, 0.5)],
        clearance=0.2,
        belt=[(-2.0, 0.9), (-0.5, 0.97), (0.1, 0.94), (2.0, 0.8)],
        roof_taper=0.6,
        side_glass=(10, 10), windscreen=(0.0, 0.4), rear_screen=(10, 10),
        black_pillars=True,
    )
    axles = [Axle(1.22, 0.31, width=0.23, steers=True, track=1.5, style="alloy_multi"),
             Axle(-1.18, 0.31, width=0.24, track=1.5, style="alloy_multi")]

    def cockpit(body, paint, L):
        tub = core.box((1.05, 1.3, 0.3), at=(-0.45, 0, 0.98), m=L["interior"], bevel=0.12, segs=3)
        seats = [core.box((0.45, 0.5, 0.6), at=(-0.6, s * 0.33, 1.02), m=L["seat"], bevel=0.12, segs=3,
                          rot=(0, -0.25, 0)) for s in (-1, 1)]
        hoops = [core.tube([(-0.85, s * 0.33, 0.95), (-0.85, s * 0.33, 1.28), (-0.85, s * 0.2, 1.32)], 0.025,
                           L["chrome"]) for s in (-1, 1)]
        wheel_ = core.torus(0.17, 0.018, at=(-0.05, 0.33, 1.08), m=L["trim"], axis="x")
        wheel_.rotation_euler = (0, math.radians(70), 0)
        return [tub, *seats, *hoops, wheel_]

    return Style(b, axles, lamp_z=0.64, tail_z=0.78, lamp_w=0.36, lamp_h=0.1, lamp_y=0.58, tail_y=0.6,
                 lamp_style="round", grille_z=0.4, grille_w=0.5, grille_h=0.14, grille_style="bars",
                 plate_z=0.3, plate_rear_z=0.45, mirror_x=0.15, mirror_z=0.96, handles=[-0.2], handle_z=0.85,
                 wiper_x=0.4, wiper_z=0.95, extras=cockpit)


def supercar() -> Style:
    b = Body(
        length=4.5, width=1.96,
        top=[(-2.25, 0.82), (-2.15, 0.98), (-1.6, 1.0), (-0.9, 1.08), (-0.45, 1.16), (-0.05, 1.18), (0.35, 1.05),
             (0.9, 0.82), (1.6, 0.7), (2.15, 0.55), (2.25, 0.36)],
        clearance=0.14,
        belt=[(-2.25, 0.9), (-0.5, 0.9), (0.6, 0.76), (2.25, 0.66)],
        roof_taper=0.66,
        side_glass=(-0.8, 0.5), windscreen=(0.3, 1.0), rear_screen=(-1.6, -0.6),
        black_pillars=True,
    )
    axles = [Axle(1.35, 0.33, width=0.25, steers=True, track=1.66, style="alloy_multi"),
             Axle(-1.3, 0.35, width=0.31, track=1.64, style="alloy_multi")]

    def aero(body, paint, L):
        wing = core.box((0.32, 1.7, 0.04), at=(-2.0, 0, 1.18), m=L["gloss_black"], bevel=0.015)
        posts = [core.box((0.08, 0.04, 0.2), at=(-2.0, s * 0.55, 1.07), m=L["gloss_black"], bevel=0.01)
                 for s in (-1, 1)]
        intakes = [decal(body, (-0.6, s * 3, 0.68), (0, -s, 0), (0.6, 0.18), L["gloss_black"], depth=0.03,
                         bevel=0.03, name="intake") for s in (-1, 1)]
        splitter = core.box((0.25, 1.75, 0.03), at=(2.1, 0, 0.17), m=L["gloss_black"], bevel=0.01)
        return [wing, *posts, *[i for i in intakes if i], splitter]

    return Style(b, axles, lamp_z=0.6, tail_z=0.82, lamp_w=0.42, lamp_h=0.07, lamp_y=0.66, tail_w=0.45,
                 tail_h=0.06, tail_y=0.6, grille_z=0.3, grille_w=1.1, grille_h=0.12, plate_z=0.28,
                 plate_rear_z=0.45, mirror_x=0.25, mirror_z=0.86, handles=[], wiper_x=0.6, wiper_z=0.82,
                 extras=aero)


def classic() -> Style:
    b = Body(
        length=4.2, width=1.66,
        top=[(-2.1, 0.78), (-2.05, 0.92), (-1.75, 0.98), (-1.25, 1.02), (-0.85, 1.4), (-0.4, 1.47), (0.25, 1.47),
             (0.55, 1.38), (0.8, 1.05), (1.6, 0.98), (2.05, 0.9), (2.1, 0.7)],
        clearance=0.3,
        belt=[(-2.1, 0.98), (0.8, 1.0), (2.1, 0.95)],
        roof_taper=0.82,
        side_glass=(-1.05, 0.68), pillars=[(-0.25, -0.18)],
        windscreen=(0.55, 1.0), rear_screen=(-1.3, -0.8),
        black_pillars=False,
    )
    axles = [Axle(1.25, 0.32, width=0.18, steers=True, track=1.4, style="steel_hubcap"),
             Axle(-1.25, 0.32, width=0.18, track=1.4, style="steel_hubcap")]

    def chrome_bits(body, paint, L):
        bumpers = [core.box((0.12, 1.66, 0.1), at=(x, 0, 0.45), m=L["chrome"], bevel=0.04, segs=3)
                   for x in (2.12, -2.12)]
        return bumpers

    return Style(b, axles, lamp_z=0.82, tail_z=0.85, lamp_w=0.22, lamp_h=0.22, lamp_y=0.6, tail_w=0.14,
                 tail_h=0.2, tail_y=0.68, lamp_style="round", grille_z=0.7, grille_w=0.6, grille_h=0.22,
                 grille_style="bars", plate_z=0.6, plate_rear_z=0.62, mirror_x=0.65, mirror_z=1.02,
                 handles=[0.2], handle_z=0.95, wiper_x=0.85, wiper_z=1.05, extras=chrome_bits, seams=[0.68, -0.2])


def offroad() -> Style:
    b = Body(
        length=4.4, width=1.88,
        top=[(-2.2, 1.0), (-2.18, 1.88), (-1.95, 1.94), (0.45, 1.96), (0.62, 1.82), (0.78, 1.32), (1.6, 1.28),
             (2.1, 1.22), (2.2, 0.95)],
        clearance=0.45,
        belt=[(-2.2, 1.34), (0.7, 1.32), (2.2, 1.28)],
        roof_taper=0.9,
        side_glass=(-2.0, 0.6), pillars=[(-0.25, -0.15), (-1.2, -1.1)],
        windscreen=(0.5, 1.0), rear_screen=(-2.4, -2.1),
        black_pillars=False, roof_colour=True,
    )
    axles = [Axle(1.4, 0.4, width=0.27, steers=True, track=1.6, style="offroad"),
             Axle(-1.35, 0.4, width=0.27, track=1.6, style="offroad")]

    def kit(body, paint, L):
        spare = core.cyl(0.4, 0.26, at=(-2.36, 0, 1.15), m=L["tyre"], axis="x", n=28, bevel=0.06)
        hub = core.cyl(0.22, 0.28, at=(-2.36, 0, 1.15), m=L["steel_dark"], axis="x", n=20)
        rack = [core.box((2.0, 0.05, 0.05), at=(-0.8, s * 0.82, 2.06), m=L["trim"], bevel=0.01) for s in (-1, 1)]
        rack += [core.box((0.05, 1.64, 0.04), at=(x, 0, 2.08), m=L["trim"]) for x in (-1.6, -0.8, 0.0)]
        bull = core.tube([(2.25, 0.55, 0.55), (2.32, 0.55, 0.95), (2.32, -0.55, 0.95), (2.25, -0.55, 0.55)],
                         0.035, L["trim"], n=10)
        snorkel = core.tube([(0.95, -0.95, 1.0), (0.95, -0.97, 1.6), (0.75, -0.93, 2.0)], 0.05, L["trim"])
        return [spare, hub, *rack, bull, snorkel]

    return Style(b, axles, lamp_z=1.05, tail_z=1.15, lamp_w=0.2, lamp_h=0.2, lamp_y=0.65, tail_w=0.12,
                 tail_h=0.3, tail_y=0.84, lamp_style="round", grille_z=1.0, grille_w=0.8, grille_h=0.25,
                 grille_style="bars", plate_z=0.7, plate_rear_z=0.8, mirror_x=0.65, mirror_z=1.45,
                 handles=[0.2, -0.75], handle_z=1.3, wiper_x=0.8, wiper_z=1.35, flare=0.09, extras=kit, seams=[0.62, -0.2, -1.15])


def estate_wagon_long() -> Style:
    return estate()


CAR_STYLES = {
    "hatch": hatch, "saloon": saloon, "estate": estate, "suv": suv, "coupe": coupe, "city": city, "mpv": mpv,
    "pickup": pickup, "roadster": roadster, "supercar": supercar, "classic": classic, "offroad": offroad,
}


def assemble(style: Style, paint: bpy.types.Material, L: dict, roof=None, plate_yellow_rear=True,
             extra: Callable | None = None, rim_mat=None) -> Built:
    b = style.body
    body = build_body(b, style.axles, paint, L, roof=roof)
    xf, xr = b.length / 2, -b.length / 2
    parts = [body]
    for s in (1, -1):
        if not style.no_front:
            parts += lamp_cluster(body, xf, s * style.lamp_y * b.width / 2 / 0.9, style.lamp_z, style.lamp_w,
                                  style.lamp_h, True, L, style.lamp_style)
        if style.tail_w > 0.05:
            parts += lamp_cluster(body, xr, s * style.tail_y * b.width / 2 / 0.9, style.tail_z, style.tail_w,
                              style.tail_h, False, L, style.lamp_style)
        parts += mirror(body, style.mirror_x, style.mirror_z, s, paint, L, style.mirror_size)
        for hx in style.handles:
            h = handle(body, hx, style.handle_z, s, L["chrome"] if style.lamp_style == "round" else paint)
            if h:
                parts.append(h)
        for a in style.axles:
            parts += arch_liner(a, s, L, b.width, paint=paint, flare=style.flare)
        if style.roof_rails:
            rx0, rx1 = b.side_glass[0] + 0.05, b.side_glass[1] - 0.25
            pts = []
            for i in range(9):
                x = core.lerp(rx0, rx1, i / 8)
                h_ = hit(body, (x, s * 0.62, 3), (0, 0, -1))
                if h_:
                    pts.append(h_[0] + Vector((0, 0, 0.05)))
            if len(pts) > 2:
                parts.append(core.tube(pts, 0.022, L["alloy"], n=8))
                for p in (pts[0], pts[-1]):
                    parts.append(core.box((0.08, 0.04, 0.06), at=p - Vector((0, 0, 0.03)), m=L["trim"], bevel=0.01))
    if not style.no_front:
        parts += grille(body, xf, style.grille_z, style.grille_w, style.grille_h, L, style.grille_style)
        parts += plate(body, xf, style.plate_z, True, L)
    if style.plate_rear_z > 0:
        parts += plate(body, xr, style.plate_rear_z, False, L, yellow=plate_yellow_rear)
    for s in (0.32, -0.28):
        w = wiper(body, style.wiper_x, s, style.wiper_z, L)
        if w:
            parts.append(w)
    # Exhaust.
    parts.append(core.cyl(0.035, 0.12, at=(xr + 0.04, -0.5, b.clearance + 0.04), m=L["chrome"], axis="x", n=12))
    # Shut lines: the doors' edges and the bonnet's.
    if style.seams:
        for s in (1, -1):
            for sx in style.seams:
                sm = seam(body, sx, s, b.clearance + 0.12, _belt_at(b, sx) - 0.02, L["gloss_black"])
                if sm:
                    parts.append(sm)
    if style.extras:
        parts += [p for p in style.extras(body, paint, L) if p]
    if extra:
        parts += [p for p in extra(body, paint, L) if p]
    model = core.join([p for p in parts if p], "model")
    wheels = standard_wheels(style.axles, L, rim_mat)
    return Built(model, wheels, style.axles)


def _belt_at(b, x):
    return catmull(b.belt, x) if b.belt else 1.0
