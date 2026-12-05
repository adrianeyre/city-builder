"""
Vans, motorhomes and the horsebox. A van is a `Body` with a tall load area; a coachbuilt motorhome
or horsebox is a van or truck cab with a coachbuilt box behind (and over) it: rounded GRP panels,
framed windows, a habitation door, livery stripes, an awning, roof lights and an air conditioner,
a ladder and a bike rack.
"""
from __future__ import annotations

import math

import bpy
from mathutils import Vector

from . import core
from .cars import Style, assemble
from .vehicle import Axle, Body, decal, hit, strip


def panel_van(length=5.3, height=2.25, high=False) -> Style:
    h = height + (0.3 if high else 0)
    x1 = length / 2
    b = Body(
        length=length, width=2.0,
        top=[(-x1, h - 0.05), (-x1 + 0.08, h), (x1 - 1.7, h), (x1 - 1.35, h - 0.12), (x1 - 0.95, 1.45),
             (x1 - 0.45, 1.2), (x1 - 0.1, 1.08), (x1, 0.8)],
        clearance=0.32,
        belt=[(-x1, 1.2), (x1 - 1.3, 1.2), (x1, 1.1)],
        roof_taper=0.94,
        side_glass=(x1 - 1.95, x1 - 0.95), pillars=[],
        windscreen=(x1 - 1.4, x1 - 0.4), rear_screen=(-x1 - 1, -x1 + 0.1),
        black_pillars=True, square=6.0,
    )
    axles = [Axle(x1 - 0.85, 0.36, width=0.23, steers=True, track=1.72, style="steel_hubcap"),
             Axle(-x1 + 1.3, 0.36, width=0.23, track=1.72, style="steel_hubcap")]

    def kit(body, paint, L):
        parts = []
        # Sliding side door rail and the rear doors' split.
        for s in (1, -1):
            st = strip(body, -x1 + 0.9, x1 - 1.95, h - 0.45, s, 0.03, L["trim"])
            if st:
                parts.append(st)
            rub = strip(body, -x1 + 0.2, x1 - 0.4, 0.62, s, 0.08, L["trim"])
            if rub:
                parts.append(rub)
        sp = decal(body, (-x1 - 1, 0, 1.3), (1, 0, 0), (0.012, 1.6), L["gloss_black"], depth=0.01, up=(0, 0, 1))
        if sp:
            sp.rotation_euler.z += 0  # vertical split line
            parts.append(sp)
        for s in (1, -1):
            g = decal(body, (-x1 - 1, s * 0.45, h - 0.55), (1, 0, 0), (0.7, 0.45), L["glass"], depth=0.015,
                      bevel=0.03)
            if g:
                parts.append(g)
        parts.append(core.box((0.15, 1.9, 0.12), at=(-x1 - 0.02, 0, 0.45), m=L["trim"], bevel=0.03))
        parts.append(core.box((0.2, 1.95, 0.16), at=(x1 - 0.03, 0, 0.42), m=L["trim"], bevel=0.04))
        return parts

    return Style(b, axles, lamp_z=1.0, tail_z=1.0, lamp_w=0.36, lamp_h=0.2, lamp_y=0.62, tail_w=0.12,
                 tail_h=0.38, tail_y=0.86, grille_z=0.78, grille_w=0.85, grille_h=0.26, plate_z=0.48,
                 plate_rear_z=0.52, mirror_x=x1 - 1.3, mirror_z=1.42, mirror_size=(0.2, 0.28),
                 handles=[x1 - 1.6, -x1 + 1.6], handle_z=1.15, wiper_x=x1 - 0.6, wiper_z=1.3,
                 extras=kit, seams=[x1 - 0.95, x1 - 1.95, -x1 + 0.9])


def small_van() -> Style:
    b = Body(
        length=4.4, width=1.82,
        top=[(-2.2, 1.78), (-2.15, 1.85), (0.2, 1.86), (0.55, 1.72), (1.15, 1.2), (1.7, 1.02), (2.15, 0.9),
             (2.2, 0.65)],
        clearance=0.3,
        belt=[(-2.2, 1.08), (1.1, 1.05), (2.2, 0.95)],
        roof_taper=0.9, square=5.0,
        side_glass=(-0.1, 1.15), pillars=[],
        windscreen=(0.5, 1.3), rear_screen=(-2.4, -2.1),
        black_pillars=True,
    )
    axles = [Axle(1.4, 0.32, width=0.21, steers=True, track=1.56, style="steel_hubcap"),
             Axle(-1.4, 0.32, width=0.21, track=1.56, style="steel_hubcap")]
    return Style(b, axles, lamp_z=0.85, tail_z=1.0, lamp_w=0.36, lamp_h=0.16, lamp_y=0.6, tail_w=0.14,
                 tail_h=0.34, tail_y=0.84, grille_z=0.65, plate_z=0.42, plate_rear_z=0.6, mirror_x=0.95,
                 mirror_z=1.2, handles=[0.4, -1.0], handle_z=1.0, wiper_x=1.3, wiper_z=1.15,
                 seams=[1.1, -0.1, -1.6])


def luton(box_colour: str = "#eef0ee") -> Style:
    """A van cab with a tall box body over it."""
    s = panel_van(6.4, 2.2)
    x1 = 3.2
    b = s.body
    b.top = [(-x1, 1.2), (x1 - 1.8, 1.2), (x1 - 1.6, 2.1), (x1 - 1.35, 2.15), (x1 - 0.95, 1.5), (x1 - 0.45, 1.22),
             (x1 - 0.1, 1.08), (x1, 0.8)]
    b.side_glass = (x1 - 1.55, x1 - 0.95)
    b.rear_screen = (10, 10)
    base = s.extras

    def box_body(body, paint, L):
        mat = core.mat("box_white", box_colour, rough=0.4)
        parts = [core.box((4.75, 2.2, 2.75), at=(-x1 + 2.33, 0, 0.95 + 1.375), m=mat, bevel=0.06, segs=3)]
        parts.append(core.box((0.9, 2.2, 0.75), at=(x1 - 1.4, 0, 3.0), m=mat, bevel=0.2, segs=4))
        parts.append(core.box((4.8, 2.0, 0.1), at=(-x1 + 2.33, 0, 0.9), m=L["trim"], bevel=0.02))
        parts.append(core.box((0.05, 2.1, 2.5), at=(-x1 - 0.06, 0, 2.3), m=L["steel"], bevel=0.01))
        for y in (-0.5, 0.5):
            parts.append(core.box((0.07, 0.04, 2.4), at=(-x1 - 0.09, y, 2.3), m=L["steel_dark"]))
        for k in range(4):
            parts.append(core.box((0.06, 0.05, 0.05), at=(-x1 - 0.1, 0.02, 1.3 + k * 0.5), m=L["chrome"]))
        return parts + [p for p in base(body, paint, L) if p and p.location.x > -x1 + 4.7]

    s.extras = box_body
    s.seams = [x1 - 0.95, x1 - 1.6]
    s.mirror_x = x1 - 1.3
    return s


def camper_classic() -> Style:
    """A split-screen-era camper: rounded nose, two-tone, pop-top."""
    b = Body(
        length=4.3, width=1.75,
        top=[(-2.15, 1.7), (-2.1, 1.88), (-1.8, 1.97), (1.6, 1.97), (1.95, 1.8), (2.12, 1.4), (2.15, 1.0),
             (2.1, 0.6)],
        clearance=0.3,
        belt=[(-2.15, 1.22), (2.15, 1.25)],
        roof_taper=0.9, square=4.0, end_width=0.9, end_round=0.4,
        side_glass=(-1.9, 1.75), pillars=[(0.95, 1.05), (-0.1, 0.0), (-1.05, -0.95)],
        windscreen=(1.8, 2.2), rear_screen=(-2.2, -2.0),
        black_pillars=False, roof_colour=True,
    )
    axles = [Axle(1.2, 0.33, width=0.19, steers=True, track=1.4, style="steel_hubcap"),
             Axle(-1.2, 0.33, width=0.19, track=1.4, style="steel_hubcap")]

    def deco(body, paint, L):
        cream = core.mat("cream_body", "#efe6cf", rough=0.35)
        parts = []
        # The V of the nose in cream.
        parts.append(decal(body, (3.5, 0, 0.95), (-1, 0, 0), (1.1, 0.5), cream, depth=0.015, bevel=0.2))
        parts.append(core.cyl(0.11, 0.04, at=(2.16, 0, 1.05), m=L["chrome"], axis="x", n=24, bevel=0.01))
        parts.append(core.box((0.12, 1.8, 0.12), at=(2.16, 0, 0.45), m=cream, bevel=0.04))
        parts.append(core.box((0.12, 1.8, 0.12), at=(-2.16, 0, 0.45), m=cream, bevel=0.04))
        # Pop-top roof.
        parts.append(core.box((2.4, 1.5, 0.16), at=(-0.4, 0, 2.06), m=cream, bevel=0.06, segs=3))
        for s in (1, -1):
            st = strip(body, -1.95, 1.9, 1.26, s, 0.05, L["chrome"])
            if st:
                parts.append(st)
        return parts

    return Style(b, axles, lamp_z=0.85, tail_z=1.0, lamp_w=0.2, lamp_h=0.2, lamp_y=0.7, tail_w=0.1,
                 tail_h=0.2, tail_y=0.82, lamp_style="round", grille_z=0.62, grille_w=0.5, grille_h=0.08,
                 grille_style="bars", plate_z=0.5, plate_rear_z=0.7, mirror_x=1.6, mirror_z=1.35,
                 handles=[1.3, -0.4], handle_z=1.15, wiper_x=1.95, wiper_z=1.45, extras=deco,
                 seams=[1.75, 1.0, -0.2])


# --------------------------------------------------------------------------------------------
# Motorhomes
# --------------------------------------------------------------------------------------------


def _window(at, size, side, L, frame):
    """A habitation window: a dark acrylic pane in a frame, set out from the wall on `side`."""
    x, y, z = at
    out = []
    out.append(core.box((size[0] + 0.08, 0.04, size[1] + 0.08), at=(x, y + side * 0.012, z), m=frame, bevel=0.035))
    out.append(core.box((size[0], 0.05, size[1]), at=(x, y + side * 0.02, z), m=L["glass"], bevel=0.03))
    return out


def motorhome(kind: str = "coachbuilt", livery: tuple[str, str] = ("#2b5d8a", "#9bb8cf"),
              body_colour: str = "#f1f2ef", cab_colour: str = "#f1f2ef", length: float = 7.2,
              overcab: bool = True) -> Style:
    """
    A motorhome: `coachbuilt` (a van cab, a GRP box behind it, over the cab with `overcab`),
    `aclass` (one integrated body with a big panoramic windscreen) or `highroof` (a panel van
    conversion with windows and a raised roof).
    """
    x1 = length / 2
    cab_len = 2.1
    box_h = 3.05
    if kind == "highroof":
        s = panel_van(length, 2.2, high=True)
        x1 = length / 2
        base = s.extras

        def conv(body, paint, L):
            frame = core.mat("window_frame", "#2a2c30", rough=0.6)
            parts = []
            for side in (1, -1):
                for x, w in ((-x1 + 1.4, 0.9), (-x1 + 2.6, 0.7)):
                    h_ = hit(body, (x, side * 3, 1.75), (0, -side, 0))
                    if h_:
                        parts += _window((x, h_[0].y, 1.75), (w, 0.48), side, L, frame)
                st = strip(body, -x1 + 0.3, x1 - 0.6, 1.0, side, 0.12, core.mat("livery_a", livery[0], 0.35))
                if st:
                    parts.append(st)
            parts.append(core.box((0.6, 0.55, 0.18), at=(-0.4, 0, 2.62), m=core.mat("ac_unit", "#d9dbd8", 0.5),
                                  bevel=0.05))
            parts.append(core.box((0.45, 0.45, 0.08), at=(0.6, 0.3, 2.55), m=L["glass_light"], bevel=0.03))
            return parts + [p for p in base(body, paint, L) if p]

        s.extras = conv
        return s

    # The base: a van cab ahead of a low chassis.
    if kind == "aclass":
        top = [(-x1, 0.9), (x1 - 0.6, 0.9), (x1 - 0.1, 0.88), (x1, 0.75)]
        belt = [(-x1, 1.1), (x1, 1.0)]
        side_glass = (10, 10)
        windscreen = (10, 10)
    else:
        top = [(-x1, 0.9), (x1 - cab_len - 0.05, 0.9), (x1 - cab_len + 0.05, 2.15), (x1 - 1.35, 2.18),
               (x1 - 0.95, 1.52), (x1 - 0.45, 1.22), (x1 - 0.1, 1.08), (x1, 0.8)]
        belt = [(-x1, 1.18), (x1 - 1.3, 1.18), (x1, 1.08)]
        side_glass = (x1 - 1.9, x1 - 0.95)
        windscreen = (x1 - 1.4, x1 - 0.4)
    b = Body(length=length, width=2.18 if kind == "aclass" else 2.02, top=top, clearance=0.34, belt=belt,
             roof_taper=0.93, square=6.0, side_glass=side_glass, pillars=[], windscreen=windscreen,
             rear_screen=(10, 10), black_pillars=True)
    rear_x = -x1 + 1.55
    axles = [Axle(x1 - 0.85, 0.37, width=0.23, steers=True, track=1.78, style="alloy5"),
             Axle(rear_x, 0.37, width=0.23, track=1.88, style="alloy5")]

    def coach(body, paint, L):
        wall = core.mat("grp_body", body_colour, rough=0.32)
        stripe_a = core.mat("livery_a", livery[0], rough=0.35)
        stripe_b = core.mat("livery_b", livery[1], rough=0.35)
        frame = core.mat("window_frame", "#2a2c30", rough=0.6)
        parts = []
        box_x0 = -x1 - 0.08
        box_x1 = x1 - cab_len + (0.25 if kind != "aclass" else cab_len - 0.05)
        box_len = box_x1 - box_x0
        cx = (box_x0 + box_x1) / 2
        W = 2.3
        z0 = 0.62
        parts.append(core.box((box_len, W, box_h - z0), at=(cx, 0, (box_h + z0) / 2), m=wall, bevel=0.12, segs=4))
        if kind == "aclass":
            # The integrated nose: a sloping front with a panoramic windscreen.
            nose = core.loft(
                [(x, [(y, z + z0 + hgt / 2) for y, z in core.superellipse(W - 0.02, hgt, 40, 5.0)]) for x, hgt in
                 [(box_x1 - 0.05, box_h - z0 - 0.02), (box_x1 + 0.35, box_h - z0 - 0.25), (box_x1 + 0.75, 1.95),
                  (box_x1 + 0.95, 1.4)]], wall, name="nose")
            parts.append(nose)
            ws = decal(nose, (box_x1 + 4, 0, 2.15), (-1, 0, 0), (W - 0.3, 0.95), L["glass"], depth=0.03,
                       bevel=0.08, out=0.005, name="screen")
            if ws:
                parts.append(ws)
            for s_ in (0.35, -0.35):
                wp = decal(nose, (box_x1 + 4, s_, 1.72), (-1, 0, 0), (0.6, 0.018), L["trim"], depth=0.02,
                           out=0.03, name="wiper")
                if wp:
                    parts.append(wp)
            parts.append(core.box((0.5, W - 0.1, 0.62), at=(box_x1 + 0.78, 0, 0.82), m=wall, bevel=0.15, segs=3))
            for s in (1, -1):
                parts += _window((box_x1 + 0.2, s * W / 2, 1.85), (0.55, 0.62), s, L, frame)
            for s in (1, -1):
                parts.append(core.box((0.04, 0.3, 0.14), at=(box_x1 + 1.02, s * 0.75, 1.0), m=L["drl"], bevel=0.02))
                parts.append(core.box((0.05, 0.36, 0.18), at=(box_x1 + 1.0, s * 0.75, 1.0), m=L["gloss_black"],
                                      bevel=0.03))
            parts.append(core.box((0.04, 0.8, 0.22), at=(box_x1 + 1.03, 0, 0.75), m=L["gloss_black"], bevel=0.03))
            parts.append(core.box((0.03, 0.52, 0.12), at=(box_x1 + 1.05, 0, 0.52), m=L["plate"], bevel=0.01))
        elif overcab:
            # The luton over the cab, with a little window in its front.
            lut = core.loft(
                [(x, [(y, z + 2.6) for y, z in core.superellipse(W, hgt, 40, 4.5)]) for x, hgt in
                 [(box_x1 - 0.2, 0.86), (box_x1 + 0.4, 0.86), (box_x1 + 0.95, 0.72), (box_x1 + 1.25, 0.5)]],
                wall, name="luton")
            parts.append(lut)
            parts.append(core.box((0.06, 0.9, 0.25), at=(box_x1 + 1.08, 0, 2.62), m=L["glass"], bevel=0.04,
                                  rot=(0, math.radians(-20), 0)))
        else:
            parts.append(core.box((0.7, W - 0.1, 0.55), at=(box_x1 + 0.05, 0, 2.55), m=wall, bevel=0.2, segs=3,
                                  rot=(0, math.radians(-25), 0)))
        # Livery: sweeping stripes down each side.
        for s in (1, -1):
            y = s * (W / 2 + 0.006)
            parts.append(core.box((box_len * 0.92, 0.012, 0.16), at=(cx - box_len * 0.02, y, 1.15), m=stripe_a))
            parts.append(core.box((box_len * 0.7, 0.012, 0.07), at=(cx - box_len * 0.1, y, 1.3), m=stripe_b))
            parts.append(core.box((box_len * 0.95, 0.03, 0.22), at=(cx, s * (W / 2 + 0.01), 0.7), m=L["trim"],
                                  bevel=0.02))
            # Windows: two big ones and a small one, framed.
            for wx, ww, wh in ((cx + box_len * 0.28, 1.0, 0.62), (cx - box_len * 0.12, 0.75, 0.55),
                               (cx - box_len * 0.38, 0.9, 0.62)):
                parts += _window((wx, s * W / 2, 1.95), (ww, wh), s, L, frame)
            # The habitation door (nearside, on the left in Britain... the left of the vehicle).
            if s == 1:
                dx = cx + box_len * 0.06
                parts.append(core.box((0.62, 0.03, 1.85), at=(dx, W / 2 + 0.008, 1.6), m=wall, bevel=0.03))
                parts.append(core.box((0.66, 0.02, 1.9), at=(dx, W / 2 + 0.002, 1.6), m=L["gloss_black"]))
                parts += _window((dx, W / 2 + 0.02, 2.05), (0.36, 0.42), 1, L, frame)
                parts.append(core.box((0.06, 0.05, 0.18), at=(dx - 0.22, W / 2 + 0.04, 1.55), m=L["chrome"],
                                      bevel=0.015))
                parts.append(core.box((0.55, 0.32, 0.06), at=(dx, W / 2 + 0.17, 0.42), m=L["steel"], bevel=0.01))
                # Awning cassette along the roof edge.
                parts.append(core.box((box_len * 0.7, 0.16, 0.13), at=(cx - box_len * 0.05, W / 2 + 0.08,
                                                                      box_h - 0.12), m=core.mat("awning", "#d8dad6", 0.45), bevel=0.05))
            # Locker hatch.
            parts.append(core.box((0.7, 0.02, 0.45), at=(cx - box_len * 0.3, s * (W / 2 + 0.006), 0.98),
                                  m=L["gloss_black"], bevel=0.02))
        # Roof: an air conditioner, roof lights and a solar panel.
        parts.append(core.box((0.75, 0.6, 0.24), at=(cx - box_len * 0.25, 0, box_h + 0.1), m=core.mat("ac_unit", "#d9dbd8", 0.5),
                              bevel=0.06, segs=3))
        for rx in (cx + box_len * 0.25, cx - box_len * 0.02):
            parts.append(core.box((0.5, 0.5, 0.12), at=(rx, 0.35, box_h + 0.05), m=L["glass_light"], bevel=0.05))
        parts.append(core.box((1.2, 0.68, 0.04), at=(cx + box_len * 0.05, -0.45, box_h + 0.03), m=core.mat("solar", "#1c2a44", 0.2, 0.3),
                              bevel=0.01))
        # Rear: lamps, ladder and a bike rack with two bikes.
        rx = box_x0 - 0.01
        for s in (1, -1):
            parts.append(core.box((0.04, 0.18, 0.55), at=(rx, s * (W / 2 - 0.14), 0.95), m=L["tail_lens"], bevel=0.02))
            parts.append(core.box((0.05, 0.12, 0.12), at=(rx - 0.005, s * (W / 2 - 0.14), 1.1), m=L["tail"], bevel=0.01))
            parts.append(core.box((0.05, 0.12, 0.1), at=(rx - 0.005, s * (W / 2 - 0.14), 0.8), m=L["reverse"], bevel=0.01))
        parts.append(core.box((0.03, 0.52, 0.12), at=(rx - 0.01, 0, 0.62), m=L["plate_yellow"], bevel=0.01))
        for y in (0.7, 1.05):
            parts.append(core.tube([(rx - 0.06, y, 1.2), (rx - 0.06, y, box_h + 0.05)], 0.018, L["steel"]))
        for k in range(7):
            parts.append(core.tube([(rx - 0.06, 0.7, 1.35 + k * 0.25), (rx - 0.06, 1.05, 1.35 + k * 0.25)], 0.014,
                                   L["steel"]))
        parts.append(core.box((0.04, 1.3, 0.05), at=(rx - 0.15, -0.3, 1.4), m=L["steel_dark"]))
        for k, col in enumerate(("#c0392b", "#2d6fb0")):
            parts += bicycle((rx - 0.22 - k * 0.14, -0.3, 1.0), core.mat(f"bike_{k}", col, 0.35), L)
        parts.append(core.box((box_len, 2.0, 0.12), at=(cx, 0, 0.56), m=L["trim"], bevel=0.02))
        return parts

    return Style(b, axles, lamp_z=1.0, tail_z=0.9, lamp_w=0.36, lamp_h=0.2, lamp_y=0.62, tail_w=0.01,
                 tail_h=0.01, tail_y=0.0, grille_z=0.78, grille_w=0.85, grille_h=0.26, plate_z=0.48,
                 plate_rear_z=-5, mirror_x=x1 - 1.3, mirror_z=1.55, mirror_size=(0.22, 0.32),
                 handles=[x1 - 1.6] if kind != "aclass" else [], handle_z=1.15, wiper_x=x1 - 0.6, wiper_z=1.3,
                 extras=coach, seams=[x1 - 0.95, x1 - 1.95] if kind != "aclass" else [],
                 no_front=kind == "aclass")


def bicycle(at, frame_mat, L):
    """A bicycle standing upright along y, its middle at `at` (for racks and props)."""
    x, y, z = at
    parts = []
    for dy in (-0.52, 0.52):
        parts.append(core.torus(0.32, 0.022, at=(x, y + dy, z + 0.34), m=L["tyre"], axis="x", n=28, n2=6))
    pts = [(x, y - 0.52, z + 0.34), (x, y - 0.05, z + 0.32), (x, y + 0.35, z + 0.75), (x, y - 0.2, z + 0.78),
           (x, y - 0.05, z + 0.32)]
    parts.append(core.tube(pts, 0.018, frame_mat, n=6))
    parts.append(core.tube([(x, y + 0.52, z + 0.34), (x, y + 0.4, z + 0.85), (x - 0.22, y + 0.38, z + 0.9),
                            (x + 0.22, y + 0.38, z + 0.9)], 0.014, L["trim"], n=6))
    parts.append(core.box((0.1, 0.22, 0.05), at=(x, y - 0.22, z + 0.85), m=L["trim"], bevel=0.02))
    return parts


def horsebox(livery: str = "#1f4a33", trim: str = "#c9a44a") -> Style:
    """A 7.5-tonne horsebox: a truck cab and a coachbuilt horse box with a side ramp and living area."""
    x1 = 4.1
    b = Body(
        length=8.2, width=2.3,
        top=[(-x1, 1.05), (x1 - 2.25, 1.05), (x1 - 2.2, 2.55), (x1 - 0.35, 2.58), (x1 - 0.12, 2.3),
             (x1 - 0.02, 1.4), (x1, 0.65)],
        clearance=0.42,
        belt=[(-x1, 1.55), (x1 - 0.4, 1.52), (x1, 1.45)],
        roof_taper=0.92, square=7.0,
        side_glass=(x1 - 1.4, x1 - 0.25), pillars=[],
        windscreen=(x1 - 0.3, x1 + 0.1), rear_screen=(10, 10),
        black_pillars=True,
    )
    rear = -x1 + 1.7
    axles = [Axle(x1 - 0.95, 0.42, width=0.25, steers=True, track=1.88, style="steel"),
             Axle(rear, 0.42, width=0.22, track=1.7, style="steel", twin=True)]

    def box(body, paint, L):
        wall = core.mat("horsebox_body", livery, rough=0.3)
        gold = core.mat("horsebox_gold", trim, rough=0.3, metal=0.6)
        cream = core.mat("horsebox_cream", "#efe7d2", rough=0.4)
        frame = core.mat("window_frame", "#2a2c30", rough=0.6)
        parts = []
        bx0, bx1 = -x1 - 0.05, x1 - 2.3
        L_ = bx1 - bx0
        cx = (bx0 + bx1) / 2
        W, H0, H1 = 2.45, 0.95, 3.55
        parts.append(core.box((L_, W, H1 - H0), at=(cx, 0, (H0 + H1) / 2), m=wall, bevel=0.1, segs=4))
        # Over the cab: the luton, rounded to the front.
        lut = core.box((1.4, W, 0.95), at=(bx1 + 0.55, 0, H1 - 0.48), m=wall, bevel=0.32, segs=5)
        parts.append(lut)
        parts.append(core.box((0.06, 1.2, 0.3), at=(bx1 + 1.22, 0, H1 - 0.5), m=L["glass"], bevel=0.04,
                              rot=(0, math.radians(-25), 0)))
        for s in (1, -1):
            y = s * (W / 2 + 0.006)
            parts.append(core.box((L_ * 0.96, 0.012, 0.09), at=(cx, y, 1.55), m=gold))
            parts.append(core.box((L_ * 0.96, 0.012, 0.035), at=(cx, y, 1.7), m=cream))
            parts.append(core.box((L_ * 0.96, 0.012, 0.035), at=(cx, y, H1 - 0.25), m=gold))
            # Horse windows with bars and drop-down shutters, behind the ramp.
            for wx in (cx - 1.4, cx - 0.4):
                parts += _window((wx, s * W / 2, 2.7), (0.62, 0.42), s, L, frame)
                for k in range(4):
                    parts.append(core.box((0.02, 0.03, 0.42), at=(wx - 0.21 + k * 0.14, s * (W / 2 + 0.05), 2.7),
                                          m=L["steel"]))
                parts.append(core.box((0.66, 0.04, 0.32), at=(wx, s * (W / 2 + 0.03), 2.3), m=cream, bevel=0.02))
            # Living area window near the front.
            parts += _window((bx1 - 0.7, s * W / 2, 2.55), (0.8, 0.55), s, L, frame)
            # Lockers along the bottom.
            for lx in (cx - 1.2, cx + 0.2):
                parts.append(core.box((0.9, 0.02, 0.4), at=(lx, s * (W / 2 + 0.005), 1.2), m=L["gloss_black"],
                                      bevel=0.02))
            parts.append(core.box((L_ * 0.98, 0.05, 0.16), at=(cx, s * (W / 2 - 0.02), 0.86), m=L["trim"], bevel=0.02))
        # The side ramp (nearside): its outline, hinges and the groom's door.
        rx = cx - 0.6
        parts.append(core.box((2.0, 0.02, 2.0), at=(rx, W / 2 + 0.014, 1.95), m=L["gloss_black"]))
        parts.append(core.box((1.96, 0.03, 1.96), at=(rx, W / 2 + 0.018, 1.95), m=wall, bevel=0.02))
        for k in range(2):
            parts.append(core.box((0.05, 0.05, 0.3), at=(rx - 0.7 + k * 1.4, W / 2 + 0.04, 2.85), m=L["steel"],
                                  rot=(0, 0, 0)))
            parts.append(core.box((0.2, 0.05, 0.06), at=(rx - 0.7 + k * 1.4, W / 2 + 0.05, 1.05), m=L["chrome"],
                                  bevel=0.01))
        parts.append(core.box((0.7, 0.03, 1.9), at=(bx1 - 0.6, W / 2 + 0.014, 1.95), m=cream, bevel=0.02))
        parts += _window((bx1 - 0.6, W / 2 + 0.02, 2.45), (0.4, 0.45), 1, L, frame)
        # Rear: lamps, the rear ramp's outline, a ladder.
        rx0 = bx0 - 0.01
        parts.append(core.box((0.02, W - 0.3, 2.2), at=(rx0, 0, 2.15), m=L["gloss_black"]))
        parts.append(core.box((0.03, W - 0.34, 2.16), at=(rx0 - 0.005, 0, 2.15), m=wall, bevel=0.02))
        for s in (1, -1):
            parts.append(core.box((0.05, 0.16, 0.5), at=(rx0 - 0.02, s * (W / 2 - 0.1), 1.25), m=L["tail_lens"],
                                  bevel=0.02))
            parts.append(core.box((0.06, 0.12, 0.1), at=(rx0 - 0.03, s * (W / 2 - 0.1), 1.4), m=L["tail"], bevel=0.01))
        parts.append(core.box((0.03, 0.52, 0.12), at=(rx0 - 0.03, 0, 0.8), m=L["plate_yellow"], bevel=0.01))
        parts.append(core.box((0.05, 0.6, 0.05), at=(rx0 - 0.1, 0, 0.62), m=L["trim"]))
        # Roof: vents and a roof light.
        for vx in (cx - 1.2, cx + 0.3):
            parts.append(core.box((0.5, 0.5, 0.14), at=(vx, 0, H1 + 0.06), m=core.mat("ac_unit", "#d9dbd8", 0.5),
                                  bevel=0.05))
        # The chassis and fuel tank under the box.
        parts.append(core.box((L_, 1.0, 0.18), at=(cx, 0, 0.72), m=L["trim"]))
        parts.append(core.cyl(0.25, 0.8, at=(cx + 1.4, -0.95, 0.7), m=L["steel"], axis="x", n=20))
        return parts

    return Style(b, axles, lamp_z=0.9, tail_z=0.9, lamp_w=0.42, lamp_h=0.18, lamp_y=0.62, tail_w=0.01,
                 tail_h=0.01, tail_y=0.0, grille_z=1.15, grille_w=1.3, grille_h=0.45, grille_style="bars",
                 plate_z=0.6, plate_rear_z=-5, mirror_x=x1 - 0.5, mirror_z=1.9, mirror_size=(0.24, 0.42),
                 handles=[x1 - 1.4], handle_z=1.75, wiper_x=x1 - 0.1, wiper_z=1.75, extras=box,
                 seams=[x1 - 0.25, x1 - 1.45])
