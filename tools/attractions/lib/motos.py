"""
Motorbikes and scooters: a frame of tubes, an engine with finned barrels, a lofted tank and seat,
forks and bars, a lamp, fairings for the sports and touring bikes, panniers, and spoked or cast
wheels with discs. Each comes with a rider in leathers and a helmet for the traffic (`ridden`), or
standing on its side stand without one (the parked model the Explorer rides).
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field

import bpy
from mathutils import Vector

from . import core
from .vehicle import Built, Axle


@dataclass
class Moto:
    style: str
    wheelbase: float = 1.42
    rf: float = 0.32  # front wheel radius
    rr: float = 0.32
    tyre_f: float = 0.12
    tyre_r: float = 0.17
    seat_z: float = 0.82
    seat_x: float = -0.22
    bar: tuple[float, float, float] = (0.42, 0.33, 1.05)  # x, half width, z of the grips
    head: tuple[float, float] = (0.5, 0.92)  # steering head (x, z)
    rake: float = 0.45
    wire: bool = False
    fairing: str = "none"  # none, sport, tour, scooter
    tank: bool = True
    panniers: bool = False
    engine: str = "inline"  # inline, vtwin, single, scooter
    bars_high: bool = False
    pegs: tuple[float, float] = (-0.05, 0.36)


STYLES = {
    "superbike": Moto("superbike", wheelbase=1.4, seat_z=0.84, bar=(0.38, 0.3, 0.9), head=(0.55, 0.88),
                      fairing="sport", engine="inline", pegs=(-0.12, 0.42)),
    "streetfighter": Moto("streetfighter", seat_z=0.82, bar=(0.38, 0.38, 1.05), head=(0.52, 0.92),
                          engine="inline"),
    "chopper": Moto("chopper", wheelbase=1.62, rf=0.34, rr=0.33, tyre_r=0.2, seat_z=0.66, seat_x=-0.3,
                    bar=(0.5, 0.42, 1.12), head=(0.62, 0.92), rake=0.55, wire=True, engine="vtwin",
                    bars_high=True, pegs=(0.38, 0.32)),
    "scooter": Moto("scooter", wheelbase=1.3, rf=0.24, rr=0.24, tyre_f=0.11, tyre_r=0.12, seat_z=0.78,
                    seat_x=-0.3, bar=(0.36, 0.34, 1.05), head=(0.48, 0.85), rake=0.35, fairing="scooter",
                    tank=False, engine="scooter", pegs=(0.05, 0.3)),
    "trail": Moto("trail", wheelbase=1.5, rf=0.38, rr=0.34, tyre_f=0.11, tyre_r=0.15, seat_z=0.9,
                  bar=(0.4, 0.4, 1.18), head=(0.56, 1.02), wire=True, engine="single", panniers=True,
                  pegs=(-0.02, 0.42)),
    "classic": Moto("classic", wheelbase=1.4, seat_z=0.8, bar=(0.4, 0.3, 0.98), head=(0.52, 0.9), wire=True,
                    engine="vtwin", pegs=(-0.05, 0.36)),
    "touring": Moto("touring", wheelbase=1.55, rf=0.33, rr=0.33, tyre_r=0.18, seat_z=0.8, bar=(0.42, 0.36, 1.08),
                    head=(0.55, 0.95), fairing="tour", engine="inline", panniers=True, pegs=(-0.05, 0.38)),
    "dirtbike": Moto("dirtbike", wheelbase=1.48, rf=0.4, rr=0.37, tyre_f=0.1, tyre_r=0.13, seat_z=0.95,
                     bar=(0.42, 0.42, 1.2), head=(0.56, 1.05), wire=True, engine="single", pegs=(-0.05, 0.45)),
}


def wheel_node(name: str, r: float, w: float, L, wire: bool, rim, disc_r: float, n_disc: int = 1):
    parts = []
    rim_r = r * 0.7 if not wire else r * 0.8
    prof = []
    k = 12
    for i in range(k + 1):
        t = math.pi * i / k - math.pi / 2
        rr = rim_r + (r - rim_r) * (0.45 + 0.55 * math.cos(t) ** 0.5)
        prof.append((rr, w / 2 * math.sin(t)))
    prof = [(rim_r, -w / 2 * 0.8)] + prof + [(rim_r, w / 2 * 0.8)]
    t_ = core.lathe(prof, L["tyre"], n=40, name="tyre")
    t_.rotation_euler = (math.pi / 2, 0, 0)
    parts.append(t_)
    rim_ob = core.torus(rim_r, 0.016, m=rim, axis="y", n=40, n2=8)
    parts.append(rim_ob)
    hub = core.cyl(0.05, w * 0.9, m=L["alloy"], axis="y", n=16, bevel=0.01)
    parts.append(hub)
    if wire:
        for i in range(28):
            a = 2 * math.pi * i / 28
            side = 1 if i % 2 else -1
            p0 = (0.04 * math.cos(a + 0.3), side * w * 0.3, 0.04 * math.sin(a + 0.3))
            p1 = (rim_r * math.cos(a), side * 0.008, rim_r * math.sin(a))
            parts.append(core.tube([p0, p1], 0.0035, L["chrome"], n=4, cap=False))
    else:
        for i in range(5):
            a = 2 * math.pi * i / 5
            sp = core.box((rim_r * 0.9, 0.025, 0.035), m=rim, bevel=0.008)
            sp.location = (math.cos(a) * rim_r * 0.5, 0, math.sin(a) * rim_r * 0.5)
            sp.rotation_euler = (0, -a, 0)
            parts.append(sp)
    for k in range(n_disc):
        side = (k * 2 - 1) if n_disc == 2 else 1
        parts.append(core.cyl(disc_r, 0.006, at=(0, side * w * 0.42, 0), m=L["disc"], axis="y", n=28))
    return core.join(parts, name)


def rider(L, sit: tuple[float, float], grips: tuple[float, float, float], feet: tuple[float, float],
          jacket: str = "#2b2f36", helmet: str = "#c0392b"):
    """A rider in jacket, jeans, boots, gloves and a helmet with a visor, sat at `sit` (x, z)."""
    jm = core.mat("rider_jacket_" + jacket.strip("#"), jacket, 0.6)
    hm = core.mat("rider_helmet_" + helmet.strip("#"), helmet, 0.2)
    visor = core.mat("rider_visor", "#101418", 0.05)
    sx, sz = sit
    parts = []
    hip = Vector((sx, 0, sz + 0.08))
    lean = math.atan2(grips[0] - sx, 0.6) * 0.7
    shoulder = hip + Vector((math.sin(lean) * 0.55, 0, math.cos(lean) * 0.55))
    torso = core.loft([(0, core.superellipse(0.34, 0.24, 20, 2.6)), (0.25, core.superellipse(0.38, 0.25, 20, 2.6)),
                       (0.52, core.superellipse(0.42, 0.22, 20, 2.4)), (0.58, core.superellipse(0.2, 0.14, 20, 2))],
                      jm, name="torso")
    torso.rotation_euler = (0, math.pi / 2 - lean, 0)
    # The loft runs along x; turned upright then leaning forward.
    torso.rotation_euler = (math.pi / 2, 0, 0)
    torso.rotation_euler = (0, -math.pi / 2 + lean, 0)
    torso.location = hip
    parts.append(torso)
    neck = shoulder + Vector((math.sin(lean) * 0.08, 0, math.cos(lean) * 0.08))
    head = neck + Vector((0.04, 0, 0.14))
    parts.append(core.sphere(0.155, at=head, m=hm, scale=(1.08, 0.95, 1.0), n=16))
    v = core.sphere(0.12, at=head + Vector((0.07, 0, 0.0)), m=visor, scale=(0.9, 1.05, 0.55), n=12)
    parts.append(v)
    for s in (1, -1):
        sh = shoulder + Vector((0, s * 0.2, -0.03))
        gx, gy, gz = grips
        g = Vector((gx, s * gy, gz))
        el = (sh + g) / 2 + Vector((-0.06, s * 0.08, -0.08))
        parts.append(core.tube([sh, el, g], 0.055, jm, n=10, radii=[0.065, 0.055, 0.045]))
        parts.append(core.sphere(0.05, at=g, m=L["gloves"], n=8))
        hp = hip + Vector((0, s * 0.12, 0))
        fx, fz = feet
        ft = Vector((fx, s * 0.2, fz))
        kn = Vector((max(hp.x, fx) + 0.18, s * 0.2, max(hp.z, fz) + 0.05))
        parts.append(core.tube([hp, kn, ft + Vector((0, 0, 0.1))], 0.075, L["jeans"], n=10, radii=[0.085, 0.07, 0.055]))
        parts.append(core.box((0.24, 0.1, 0.12), at=ft + Vector((0.04, 0, 0.03)), m=L["boots"], bevel=0.04))
    return parts


def build(style: str, colour: str, L, ridden: bool = False, jacket: str = "#2b2f36",
          helmet: str = "#c0392b") -> Built:
    m = STYLES[style]
    paint = core.paint(f"moto_{colour.strip('#')}", colour, rough=0.22)
    black = L["gloss_black"]
    frame_m = L["alloy_dark"] if style not in ("classic", "chopper") else L["gloss_black"]
    xf = m.wheelbase / 2
    xr = -m.wheelbase / 2
    zf, zr = m.rf, m.rr
    parts = []
    hx, hz = m.head
    # Forks: from the front axle up to the steering head, with triple clamps.
    for s in (1, -1):
        parts.append(core.tube([(xf, s * 0.09, zf), (hx, s * 0.09, hz)], 0.028 if style != "dirtbike" else 0.034,
                               L["chrome"] if m.wire else L["alloy"], n=12))
        parts.append(core.tube([(xf + (hx - xf) * 0.05, s * 0.09, zf + 0.02), (xf + (hx - xf) * 0.45, s * 0.09,
                                                                               zf + (hz - zf) * 0.45)],
                               0.04, L["alloy_dark"], n=12))
    for t in (0.82, 0.95):
        parts.append(core.box((0.07, 0.24, 0.03), at=(xf + (hx - xf) * t, 0, zf + (hz - zf) * t), m=L["alloy"],
                              bevel=0.01, rot=(0, -m.rake, 0)))
    # Front mudguard.
    guard = core.loft([(a, [(y, z) for y, z in core.superellipse(m.tyre_f + 0.05, 0.03, 10, 3)])
                       for a in [0, 1]], paint)
    core.apply_all(guard)
    arc = [(xf + (m.rf + 0.05) * math.cos(a), 0, zf + (m.rf + 0.05) * math.sin(a))
           for a in [math.radians(d) for d in range(20, 150, 10)]]
    parts.append(core.sweep(arc, [(-m.tyre_f * 0.6, 0), (m.tyre_f * 0.6, 0), (m.tyre_f * 0.6, 0.012),
                                  (-m.tyre_f * 0.6, 0.012)], paint if style != "dirtbike" else core.mat("mx_white", "#f0f0ee", 0.4)))
    bpy.data.objects.remove(guard)
    # Frame: backbone, down tubes, rear subframe.
    pivot = (-0.12, 0, 0.45)
    if style != "scooter":
        parts.append(core.tube([(hx - 0.03, 0, hz - 0.02), (0.15, 0, m.seat_z - 0.05), pivot], 0.03, frame_m, n=10))
        for s in (1, -1):
            parts.append(core.tube([(hx - 0.02, s * 0.03, hz - 0.1), (0.32, s * 0.12, 0.38), (0.0, s * 0.12, 0.28),
                                    pivot[:1] + (s * 0.12, pivot[2])], 0.024, frame_m, n=10))
            parts.append(core.tube([(0.1, s * 0.1, m.seat_z - 0.08), (m.seat_x - 0.35, s * 0.08, m.seat_z - 0.02)],
                                   0.017, frame_m, n=8))
    # Swingarm, shock, chain.
    for s in (1, -1):
        parts.append(core.tube([pivot[:1] + (s * 0.1, pivot[2]), (xr, s * 0.09, zr)], 0.03, L["alloy_dark"], n=10))
    parts.append(core.tube([(-0.25, 0.0, 0.42), (-0.12, 0, m.seat_z - 0.12)], 0.035, core.mat("spring", "#c8a23a", 0.4, 0.5), n=10))
    parts.append(core.tube([(xr, -0.1, zr + 0.03), (pivot[0] + 0.1, -0.1, 0.43), (pivot[0] + 0.1, -0.1, 0.37),
                            (xr, -0.1, zr - 0.04)], 0.01, L["steel_dark"], n=6, closed=True))
    # Engine.
    if m.engine == "scooter":
        parts.append(core.box((0.5, 0.22, 0.24), at=(xr + 0.32, -0.05, zr + 0.05), m=L["alloy_dark"], bevel=0.06))
    else:
        parts.append(core.box((0.42, 0.3, 0.28), at=(0.05, 0, 0.42), m=L["alloy_dark"], bevel=0.06, segs=3))
        parts.append(core.cyl(0.11, 0.04, at=(0.05, 0.16, 0.42), m=L["alloy"], axis="y", n=24, bevel=0.01))
        parts.append(core.cyl(0.08, 0.04, at=(-0.1, -0.16, 0.38), m=L["alloy"], axis="y", n=24, bevel=0.01))
        if m.engine == "vtwin":
            for a in (-0.45, 0.45):
                for k in range(6):
                    c = core.cyl(0.075 - (0.01 if k % 2 else 0), 0.022, m=L["alloy"], n=20)
                    c.rotation_euler = (0, a, 0)
                    c.location = (0.05 + math.sin(a) * (0.18 + k * 0.03), 0, 0.5 + math.cos(a) * (0.18 + k * 0.03))
                    parts.append(c)
        elif m.engine == "single":
            for k in range(6):
                c = core.cyl(0.07 - (0.012 if k % 2 else 0), 0.024, at=(0.12, 0, 0.6 + k * 0.03), m=L["alloy"], n=20)
                c.rotation_euler = (0, -0.25, 0)
                parts.append(c)
        else:
            parts.append(core.box((0.2, 0.36, 0.2), at=(0.16, 0, 0.62), m=L["alloy_dark"], bevel=0.04,
                                  rot=(0, -0.35, 0)))
            for k in range(4):
                parts.append(core.box((0.012, 0.37, 0.15), at=(0.07 + k * 0.05, 0, 0.62), m=L["alloy"],
                                      rot=(0, -0.35, 0)))
    # Exhaust.
    if m.engine != "scooter":
        ex = [(0.22, -0.1, 0.55), (0.25, -0.14, 0.32), (0.0, -0.18, 0.25), (-0.4, -0.2, 0.32)]
        parts.append(core.tube(ex, 0.025, L["chrome"], n=10))
        can = core.cyl(0.06, 0.42, at=(-0.62, -0.2, 0.4), m=L["chrome"] if style in ("classic", "chopper") else L["alloy"],
                       axis="x", n=20, bevel=0.01)
        can.rotation_euler = (0, math.pi / 2 - 0.2, 0)
        parts.append(can)
        if style == "chopper":
            c2 = core.copy(can, at=(-0.62, -0.2, 0.55))
            parts.append(c2)
    # Tank and seat.
    if m.tank:
        tank = core.loft([(x, [(y, z + zc) for y, z in core.superellipse(w, h, 28, 2.6)])
                          for x, w, h, zc in [(-0.12, 0.2, 0.08, m.seat_z + 0.04), (-0.05, 0.3, 0.2, m.seat_z + 0.08),
                                              (0.12, 0.36, 0.24, m.seat_z + 0.13), (0.3, 0.32, 0.2, m.seat_z + 0.14),
                                              (0.42, 0.18, 0.1, m.seat_z + 0.12)]], paint, name="tank")
        parts.append(tank)
        parts.append(core.cyl(0.035, 0.02, at=(0.2, 0, m.seat_z + 0.25), m=L["chrome"], n=16))
    seat_len = 0.62 if style not in ("chopper",) else 0.42
    seat = core.loft([(x, [(y, z + m.seat_z + 0.02) for y, z in core.superellipse(w, h, 24, 3)])
                      for x, w, h in [(m.seat_x - seat_len / 2, 0.14, 0.05), (m.seat_x - seat_len / 2 + 0.06, 0.26, 0.1),
                                      (m.seat_x + seat_len / 2 - 0.06, 0.3, 0.1), (m.seat_x + seat_len / 2, 0.2, 0.06)]],
                     core.mat("seat_leather", "#1d1e20" if style != "classic" else "#5a3a24", 0.6), name="seat")
    parts.append(seat)
    # Rear: tail, light and plate.
    tail_x = m.seat_x - seat_len / 2 - 0.05
    parts.append(core.box((0.24, 0.16, 0.1), at=(tail_x, 0, m.seat_z), m=paint, bevel=0.04))
    parts.append(core.box((0.04, 0.12, 0.05), at=(tail_x - 0.13, 0, m.seat_z), m=L["tail"], bevel=0.01))
    parts.append(core.box((0.03, 0.2, 0.14), at=(tail_x - 0.12, 0, m.seat_z - 0.18), m=L["plate_yellow"], bevel=0.008,
                          rot=(0, 0.3, 0)))
    for s in (1, -1):
        parts.append(core.box((0.05, 0.03, 0.03), at=(tail_x - 0.1, s * 0.12, m.seat_z - 0.08), m=L["indicator"], bevel=0.008))
    rear_guard = [(xr + (m.rr + 0.05) * math.cos(a), 0, zr + (m.rr + 0.05) * math.sin(a))
                  for a in [math.radians(d) for d in range(60, 160, 10)]]
    parts.append(core.sweep(rear_guard, [(-m.tyre_r * 0.6, 0), (m.tyre_r * 0.6, 0), (m.tyre_r * 0.6, 0.01),
                                         (-m.tyre_r * 0.6, 0.01)], L["trim"]))
    # Bars, grips, levers, mirrors and clocks.
    bx, by, bz = m.bar
    if m.bars_high:
        for s in (1, -1):
            parts.append(core.tube([(hx + 0.02, s * 0.06, hz + 0.08), (hx + 0.0, s * 0.14, bz + 0.22),
                                    (bx - 0.05, s * (by - 0.04), bz + 0.05), (bx, s * by, bz)], 0.014, L["chrome"], n=8))
    else:
        parts.append(core.tube([(bx, by, bz), (hx + 0.02, 0.1, hz + 0.08), (hx + 0.02, -0.1, hz + 0.08),
                                (bx, -by, bz)], 0.012, L["chrome"] if m.wire else L["alloy_dark"], n=8))
    for s in (1, -1):
        parts.append(core.cyl(0.02, 0.12, at=(bx, s * (by - 0.04), bz), m=L["rubber"], axis="y", n=10))
        parts.append(core.tube([(bx + 0.01, s * (by - 0.12), bz + 0.01), (bx + 0.1, s * (by - 0.04), bz + 0.0)],
                               0.006, L["alloy"], n=5))
        if style not in ("superbike", "dirtbike"):
            parts.append(core.tube([(bx - 0.02, s * (by - 0.1), bz + 0.02), (bx - 0.06, s * (by + 0.0), bz + 0.15)],
                                   0.006, L["chrome"], n=5))
            parts.append(core.sphere(0.04, at=(bx - 0.06, s * (by + 0.02), bz + 0.17), m=L["trim"],
                                     scale=(0.4, 1.2, 0.8), n=8))
    parts.append(core.cyl(0.06, 0.04, at=(hx + 0.02, 0, hz + 0.14), m=L["trim"], n=20, bevel=0.01))
    # Lamp and fairings.
    lamp_at = Vector((hx + 0.1, 0, hz - 0.03))
    if m.fairing == "sport":
        fair = core.loft([(x, [(y, z + zc) for y, z in core.superellipse(w, h, 28, 2.4)])
                          for x, w, h, zc in [(0.1, 0.5, 0.42, 0.62), (0.4, 0.5, 0.46, 0.72), (0.62, 0.42, 0.36, 0.84),
                                              (0.76, 0.26, 0.22, 0.86), (0.82, 0.08, 0.08, 0.84)]], paint, name="fairing")
        parts.append(fair)
        parts.append(core.box((0.2, 0.24, 0.02), at=(0.55, 0, 1.03), m=L["glass_light"], bevel=0.008,
                              rot=(0, -0.55, 0)))
        for s in (1, -1):
            parts.append(core.box((0.04, 0.1, 0.05), at=(0.8, s * 0.07, 0.86), m=L["drl"], bevel=0.015, rot=(0, -0.5, 0)))
        belly = core.loft([(x, [(y, z + 0.3) for y, z in core.superellipse(w, 0.14, 20, 2.4)])
                           for x, w in [(-0.15, 0.2), (0.0, 0.36), (0.3, 0.38), (0.45, 0.2)]], black, name="belly")
        parts.append(belly)
    elif m.fairing == "tour":
        fair = core.loft([(x, [(y, z + zc) for y, z in core.superellipse(w, h, 28, 2.6)])
                          for x, w, h, zc in [(0.3, 0.74, 0.5, 0.82), (0.55, 0.7, 0.44, 0.88), (0.72, 0.5, 0.32, 0.88),
                                              (0.8, 0.2, 0.14, 0.86)]], paint, name="fairing")
        parts.append(fair)
        parts.append(core.box((0.26, 0.5, 0.02), at=(0.62, 0, 1.2), m=L["glass_light"], bevel=0.01, rot=(0, -0.9, 0)))
        parts.append(core.box((0.04, 0.3, 0.08), at=(0.8, 0, 0.86), m=L["drl"], bevel=0.02, rot=(0, -0.3, 0)))
        parts.append(core.box((0.42, 0.4, 0.3), at=(tail_x - 0.12, 0, m.seat_z + 0.25), m=paint, bevel=0.08, segs=3))
    elif m.fairing == "scooter":
        apron = core.loft([(x, [(y, z + zc) for y, z in core.superellipse(w, h, 28, 2.6)])
                           for x, w, h, zc in [(0.25, 0.34, 0.6, 0.65), (0.42, 0.4, 0.66, 0.68), (0.52, 0.36, 0.6, 0.72),
                                               (0.56, 0.2, 0.42, 0.74)]], paint, name="apron")
        parts.append(apron)
        parts.append(core.box((0.6, 0.32, 0.05), at=(-0.05, 0, 0.36), m=L["trim"], bevel=0.02))
        body = core.loft([(x, [(y, z + zc) for y, z in core.superellipse(w, h, 28, 2.4)])
                          for x, w, h, zc in [(-0.72, 0.2, 0.2, 0.6), (-0.6, 0.36, 0.38, 0.55), (-0.3, 0.42, 0.42, 0.55),
                                              (-0.05, 0.36, 0.34, 0.5), (0.05, 0.2, 0.2, 0.48)]], paint, name="cowl")
        parts.append(body)
        parts.append(core.sphere(0.07, at=(0.53, 0, 0.98), m=L["drl"], scale=(0.5, 1, 1)))
        parts.append(core.box((0.12, 0.14, 0.12), at=(xr + 0.05, 0, zr + 0.18), m=L["chrome"], bevel=0.05))
    if m.fairing in ("none",) or m.fairing == "scooter" and False:
        bowl = core.sphere(0.085, at=lamp_at, m=L["chrome"] if m.wire else L["gloss_black"], scale=(0.8, 1, 1), n=14)
        parts.append(bowl)
        parts.append(core.cyl(0.072, 0.02, at=lamp_at + Vector((0.065, 0, 0)), m=L["drl"], axis="x", n=20))
        for s in (1, -1):
            parts.append(core.sphere(0.025, at=lamp_at + Vector((0.0, s * 0.16, 0)), m=L["indicator"], n=8))
    if style == "dirtbike":
        num = core.box((0.03, 0.24, 0.2), at=(hx + 0.08, 0, hz + 0.0), m=core.mat("mx_white", "#f0f0ee", 0.4), bevel=0.03,
                       rot=(0, -0.3, 0))
        parts.append(num)
        for s in (1, -1):
            parts.append(core.box((0.5, 0.02, 0.18), at=(m.seat_x - 0.1, s * 0.14, m.seat_z - 0.08), m=paint, bevel=0.02,
                                  rot=(0, 0.25, 0)))
    if m.panniers:
        for s in (1, -1):
            parts.append(core.box((0.42, 0.18, 0.32), at=(tail_x + 0.05, s * 0.3, m.seat_z - 0.15),
                                  m=L["alloy"] if style == "trail" else paint, bevel=0.04, segs=3))
            parts.append(core.box((0.44, 0.02, 0.02), at=(tail_x + 0.05, s * 0.395, m.seat_z - 0.02), m=L["trim"]))
    # Pegs and side stand.
    px, pz = m.pegs
    for s in (1, -1):
        parts.append(core.cyl(0.015, 0.1, at=(px, s * 0.2, pz), m=L["rubber"], axis="y", n=8))
    if ridden:
        jx = m.seat_x + 0.02
        parts += rider(L, (jx, m.seat_z + 0.06), (bx, by - 0.02, bz), (px + 0.04, pz), jacket, helmet)
    else:
        parts.append(core.tube([(-0.05, 0.13, 0.35), (-0.12, 0.3, 0.0 + 0.01)], 0.012, L["steel_dark"], n=6))
    model = core.join(parts, "model")
    rim = L["chrome"] if m.wire else core.mat("moto_rim", "#2b2e33", 0.3, 0.7)
    wf = wheel_node("wheel_f", m.rf, m.tyre_f, L, m.wire, rim, m.rf * 0.75, 2 if style in ("superbike", "touring", "streetfighter") else 1)
    wr = wheel_node("wheel_r", m.rr, m.tyre_r, L, m.wire, rim, m.rr * 0.55)
    wf.location = (xf, 0, zf)
    wr.location = (xr, 0, zr)
    axles = [Axle(xf, m.rf, steers=True, track=0), Axle(xr, m.rr, track=0)]
    return Built(model, {"wheel_f": wf, "wheel_r": wr}, axles)
