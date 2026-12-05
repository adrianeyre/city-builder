"""
The tank museum's eight tanks, from the first to the latest: a Mark IV rhomboid, a Renault FT, an
M4 Sherman, a Tiger I, a T-34, a Centurion, a Challenger 2 and an M1 Abrams. Each is modelled from a
few numbers: a hull extruded from its side profile with a sloped glacis, track runs of linked
shoes over road wheels, a drive sprocket and an idler, fenders and stowage, and a turret (its own
node, `turret`, which turns about its ring) carrying the gun, a mantlet, hatches and a cupola.
Road wheels are `wheel_*` nodes so they turn as the tank drives.
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field

from mathutils import Vector

from . import core
from .vehicle import Axle, Built


@dataclass
class Tank:
    length: float
    width: float  # over the tracks
    hull_w: float
    hull_z0: float  # hull belly
    hull_top: float
    glacis: float  # glacis length along x
    rear_slope: float
    wheel_r: float
    wheels: int
    track_w: float
    turret: str  # round, box, cast, wedge, flat, none
    turret_at: float  # x of the ring
    turret_r: float
    turret_h: float
    gun_len: float
    gun_r: float
    colour: str
    camo: list[str] = field(default_factory=list)
    interleaved: bool = False
    skirts: bool = False
    muzzle_brake: bool = False
    fume: bool = False
    star: bool = False
    rivets: bool = False
    return_rollers: int = 0


TANKS: dict[str, Tank] = {
    "mark4": Tank(8.0, 4.1, 2.0, 0.3, 2.45, 0, 0, 0.3, 0, 0.52, "none", 0, 0, 0, 0, 0, "#6a6a4a", rivets=True),
    "renault": Tank(5.0, 1.74, 1.3, 0.42, 1.55, 1.1, 0.7, 0.2, 7, 0.32, "round", 0.25, 0.48, 0.75, 1.0, 0.04,
                    "#7a7a52", ["#5a5a3a", "#8b7a55"], rivets=True),
    "sherman": Tank(5.9, 2.62, 1.95, 0.5, 2.0, 1.6, 0.8, 0.31, 6, 0.42, "cast", 0.25, 0.95, 0.85, 3.0, 0.06,
                    "#4b5320", star=True, return_rollers=3),
    "tiger": Tank(6.3, 3.56, 2.6, 0.48, 1.95, 0.75, 0.4, 0.4, 8, 0.72, "box", -0.05, 1.05, 0.95, 4.9, 0.075,
                  "#c8a85e", ["#5a6b3a", "#7a4a2c"], interleaved=True, muzzle_brake=True),
    "t34": Tank(6.7, 3.0, 2.3, 0.45, 1.85, 1.7, 1.1, 0.42, 5, 0.5, "round", 0.55, 1.0, 0.8, 4.2, 0.065, "#4a5a32"),
    "centurion": Tank(7.8, 3.39, 2.6, 0.45, 1.95, 1.4, 0.8, 0.3, 6, 0.55, "cast", -0.3, 1.25, 0.95, 5.4, 0.07,
                      "#5a6040", ["#2b2d22"], skirts=True, fume=True, return_rollers=3),
    "challenger": Tank(8.3, 3.5, 2.7, 0.5, 2.0, 1.5, 0.7, 0.36, 6, 0.62, "wedge", -0.6, 1.35, 0.85, 6.3, 0.07,
                       "#c2a878", skirts=True, fume=True, return_rollers=4),
    "abrams": Tank(7.9, 3.66, 2.8, 0.48, 1.95, 1.3, 0.6, 0.36, 7, 0.64, "flat", -0.45, 1.4, 0.82, 5.6, 0.065,
                   "#b59d72", skirts=True, return_rollers=0),
}

NAMES = {
    "mark4": "Mark IV", "renault": "Renault FT", "sherman": "M4 Sherman", "tiger": "Tiger I", "t34": "T-34",
    "centurion": "Centurion", "challenger": "Challenger 2", "abrams": "M1 Abrams",
}


def _track_loop(t: Tank, x0: float, x1: float, r_front: float, r_rear: float, z_low: float, z_top: float,
                ):
    """Points round a track run's outline, seen from the side (x, z), clockwise."""
    pts = []
    zf = z_top - r_front
    zr = z_top - r_rear
    n = 10
    # Along the ground.
    for i in range(n + 1):
        pts.append((x0 + (x1 - x0) * i / n, z_low))
    # Up round the front idler/sprocket.
    for a in range(-80, 91, 15):
        aa = math.radians(a)
        pts.append((x1 + r_front * math.cos(aa) * 0.95, zf + r_front * math.sin(aa)))
    for i in range(1, n):
        pts.append((x1 - (x1 - x0) * i / n, z_top))
    for a in range(90, 261, 15):
        aa = math.radians(a)
        pts.append((x0 + r_rear * math.cos(aa) * 0.95, zr + r_rear * math.sin(aa)))
    return pts


def _resample(pts, step):
    out = []
    total = 0
    segs = []
    closed = pts + [pts[0]]
    for a, b in zip(closed, closed[1:]):
        L = math.hypot(b[0] - a[0], b[1] - a[1])
        segs.append((a, b, L))
        total += L
    n = max(8, int(total / step))
    d = 0.0
    k = 0
    acc = 0.0
    for i in range(n):
        target = total * i / n
        while acc + segs[k][2] < target and k < len(segs) - 1:
            acc += segs[k][2]
            k += 1
        a, b, L = segs[k]
        f = (target - acc) / L if L else 0
        x, z = a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f
        ang = math.atan2(b[1] - a[1], b[0] - a[0])
        out.append((x, z, ang))
    return out


def build(key: str, L) -> Built:
    t = TANKS[key]
    paint = core.mat(f"tank_{key}", t.colour, rough=0.72)
    steel = core.mat("track_steel", "#3a3833", 0.7, 0.6)
    rubber = L["tyre"]
    dark = core.mat("tank_dark", "#24261f", 0.8)
    parts = []
    hx = t.length / 2
    if key == "mark4":
        return _mark4(t, paint, steel, dark, L)
    track_x0, track_x1 = -hx + 0.35, hx - 0.35 - (0.2 if t.glacis > 1.2 else 0)
    yt = t.width / 2 - t.track_w / 2
    z_top = t.wheel_r * 2 + 0.25
    wheels = {}
    for s, lr in ((1, "l"), (-1, "r")):
        y = s * yt
        loop = _track_loop(t, track_x0 + t.wheel_r, track_x1 - t.wheel_r, t.wheel_r + 0.12, t.wheel_r + 0.12, 0.04,
                           z_top)
        shoes = _resample(loop, 0.17)
        for (x, z, ang) in shoes:
            sh = core.box((0.15, t.track_w, 0.07), at=(x, y, z), m=steel, bevel=0.015)
            sh.rotation_euler = (0, -ang, 0)
            parts.append(sh)
            g = core.box((0.04, t.track_w * 1.02, 0.09), at=(x, y, z), m=dark)
            g.rotation_euler = (0, -ang, 0)
            parts.append(g)
        # Sprocket (rear) and idler (front).
        for xx, toothed in ((track_x0 + t.wheel_r, True), (track_x1 - t.wheel_r, False)):
            sp = core.cyl(t.wheel_r + 0.05, t.track_w * 0.6, at=(xx, y, z_top - t.wheel_r - 0.12), m=dark, axis="y",
                          n=12 if toothed else 24, bevel=0.02)
            parts.append(sp)
            parts.append(core.cyl(t.wheel_r * 0.4, t.track_w * 0.7, at=(xx, y, z_top - t.wheel_r - 0.12), m=paint,
                                  axis="y", n=16, bevel=0.02))
        # Road wheels: nodes, turning as it drives.
        span = (track_x1 - t.wheel_r * 2.1) - (track_x0 + t.wheel_r * 2.1)
        for i in range(t.wheels):
            x = track_x0 + t.wheel_r * 2.1 + span * (i / max(1, t.wheels - 1))
            name = f"wheel_{i}{lr}"
            wp = []
            for k, dy in enumerate([0.0] if not t.interleaved else [-0.12, 0.12]):
                if t.interleaved and (i + k) % 2:
                    continue
                wp.append(core.cyl(t.wheel_r, t.track_w * 0.36, at=(0, dy, 0), m=rubber, axis="y", n=24, bevel=0.03))
                wp.append(core.cyl(t.wheel_r * 0.82, t.track_w * 0.4, at=(0, dy, 0), m=paint, axis="y", n=24,
                                   bevel=0.02))
                wp.append(core.cyl(t.wheel_r * 0.25, t.track_w * 0.5, at=(0, dy, 0), m=dark, axis="y", n=12,
                                   bevel=0.02))
                for b in range(6):
                    a = b * math.tau / 6
                    wp.append(core.cyl(0.02, t.track_w * 0.52, at=(math.cos(a) * t.wheel_r * 0.55, dy,
                                                                   math.sin(a) * t.wheel_r * 0.55), m=dark, axis="y",
                                       n=6))
            if not wp:
                continue
            w = core.join(wp, name)
            w.location = (x, y, t.wheel_r + 0.06)
            wheels[name] = (w, Axle(x, t.wheel_r + 0.06, steers=False, track=t.width - t.track_w))
        for i in range(t.return_rollers):
            x = track_x0 + 0.8 + (track_x1 - track_x0 - 1.6) * i / max(1, t.return_rollers - 1)
            parts.append(core.cyl(0.1, t.track_w * 0.4, at=(x, y, z_top - 0.12), m=dark, axis="y", n=12))
    # Hull: the side profile extruded across, sloped glacis and rear plate.
    hz0, htop = t.hull_z0, t.hull_top
    prof = [(-hx + t.rear_slope * 0.6, hz0), (hx - t.glacis * 0.55, hz0), (hx, hz0 + (htop - hz0) * 0.42),
            (hx - t.glacis, htop), (-hx + 0.05, htop), (-hx, htop - (htop - hz0) * 0.35)]
    hull = core.extrude_poly(prof, t.hull_w, paint, plane="xz", bevel=0.04)
    parts.append(hull)
    # The superstructure over the tracks (sponsons) and fenders.
    fender_z = z_top + 0.1
    for s in (1, -1):
        fx0, fx1 = -hx + 0.05, hx - 0.1
        parts.append(core.box((fx1 - fx0, t.track_w + 0.12, 0.05), at=((fx0 + fx1) / 2, s * yt, fender_z), m=paint,
                              bevel=0.01))
        if fender_z < htop:
            parts.append(core.box((fx1 - fx0 - t.glacis * 0.6, (t.width - t.hull_w) / 2 + 0.02, htop - fender_z),
                                  at=((fx0 + fx1 - t.glacis * 0.6) / 2, s * (t.hull_w / 2 + (t.width - t.hull_w) / 4),
                                      (fender_z + htop) / 2), m=paint, bevel=0.03))
        if t.skirts:
            parts.append(core.box((t.length - 0.6, 0.06, z_top - 0.1), at=(0.1, s * (t.width / 2 + 0.03),
                                                                         fender_z - (z_top - 0.1) / 2 + 0.05), m=paint,
                                  bevel=0.02))
            for k in range(6):
                parts.append(core.box((0.02, 0.07, z_top - 0.15), at=(-hx + 0.6 + k * (t.length - 1.2) / 5,
                                                                      s * (t.width / 2 + 0.04),
                                                                      fender_z - (z_top - 0.1) / 2 + 0.05), m=dark))
        # Stowage boxes, a tow cable and tools on the fenders.
        parts.append(core.box((1.0, 0.45, 0.42), at=(-hx + 1.2, s * (t.width / 2 - 0.3), fender_z + 0.23), m=paint,
                              bevel=0.04))
        parts.append(core.tube([(-hx + 2.0, s * (t.width / 2 - 0.25), fender_z + 0.06),
                                (hx - 1.8, s * (t.width / 2 - 0.25), fender_z + 0.06)], 0.03, steel, n=6))
        parts.append(core.box((1.2, 0.08, 0.06), at=(0.3, s * (t.width / 2 - 0.5), fender_z + 0.05), m=L["wood"]
                              if "wood" in L else core.mat("tool_handle", "#8a6a44", 0.8)))
    # Engine deck: grilles and exhausts.
    for k in range(5):
        parts.append(core.box((0.06, t.hull_w * 0.6, 0.03), at=(-hx + 0.6 + k * 0.22, 0, htop + 0.015), m=dark))
    for s in (1, -1):
        parts.append(core.cyl(0.08, 0.35, at=(-hx - 0.08, s * t.hull_w * 0.3, htop - 0.35), m=core.mat("exhaust_rust", "#5a3a28", 0.9),
                              axis="x", n=12))
    # Headlamps and the driver's hatch.
    for s in (1, -1):
        parts.append(core.cyl(0.09, 0.12, at=(hx - t.glacis * 0.5, s * t.hull_w * 0.38, htop - 0.05), m=dark, axis="x", n=12))
        parts.append(core.cyl(0.07, 0.02, at=(hx - t.glacis * 0.5 + 0.07, s * t.hull_w * 0.38, htop - 0.05), m=L["drl"],
                              axis="x", n=12))
    parts.append(core.box((0.6, 0.5, 0.06), at=(hx - t.glacis - 0.2, t.hull_w * 0.2, htop + 0.03), m=paint, bevel=0.02))
    if t.star:
        star = core.mat("star_white", "#f2f0e6", 0.6)
        for s in (1, -1):
            parts.append(_star(s, (0.2, s * (t.width / 2 + 0.005), fender_z + 0.45), 0.32, star))
    if t.rivets:
        for k in range(14):
            for zz in (hz0 + 0.15, htop - 0.12):
                for s in (1, -1):
                    parts.append(core.sphere(0.025, at=(-hx + 0.4 + k * (t.length - 0.8) / 13, s * (t.hull_w / 2 + 0.01), zz),
                                             m=paint, n=6))
    camo(parts, t, htop)
    model = core.join(parts, "model")
    nodes = {}
    if t.turret != "none":
        tur = turret(t, paint, steel, dark, L)
        nodes["turret"] = tur
    w_nodes = {n: w for n, (w, a) in wheels.items()}
    axles = [a for n, (w, a) in wheels.items()]
    return Built(model, w_nodes, axles, nodes)


def camo(parts, t: Tank, htop):
    """Disruptive patches of the camouflage colours over the hull's top and sides."""
    if not t.camo:
        return
    import random

    r = random.Random(len(t.colour))
    for k in range(10):
        m = core.mat(f"camo_{t.camo[k % len(t.camo)].strip('#')}", t.camo[k % len(t.camo)], 0.75)
        x = r.uniform(-t.length / 2 + 0.6, t.length / 2 - t.glacis - 0.3)
        y = r.choice((-1, 1)) * (t.width / 2 + 0.003) if k % 2 else 0
        if y:
            ob = core.box((r.uniform(0.6, 1.3), 0.01, r.uniform(0.25, 0.45)), at=(x, y, htop - 0.3), m=m, bevel=0.003)
        else:
            ob = core.box((r.uniform(0.6, 1.2), r.uniform(0.4, 0.9), 0.01), at=(x, r.uniform(-0.5, 0.5), htop + 0.006), m=m,
                          bevel=0.003)
        ob.rotation_euler.z = r.uniform(-0.4, 0.4) if not y else 0
        parts.append(ob)


def _star(side, at, r, m):
    pts = []
    for i in range(10):
        a = math.pi / 2 + i * math.pi / 5
        rr = r if i % 2 == 0 else r * 0.4
        pts.append((math.cos(a) * rr, math.sin(a) * rr))
    ob = core.extrude_poly(pts, 0.012, m, plane="xz", at=at)
    return ob


def turret(t: Tank, paint, steel, dark, L):
    """The turret about its ring (the node's origin), with the gun pointing +x."""
    parts = []
    R, H = t.turret_r, t.turret_h
    base_z = t.hull_top
    if t.turret == "round":
        parts.append(core.lathe([(R * 1.02, 0), (R, H * 0.6), (R * 0.82, H), (0, H * 1.02)], paint, n=32, cap_ends=True))
    elif t.turret == "cast":
        sec = []
        for x, w, h in [(-R * 1.3, R * 1.2, H * 0.75), (-R * 0.8, R * 1.9, H), (0, R * 2.0, H), (R * 0.7, R * 1.8, H * 0.9),
                        (R * 1.05, R * 1.2, H * 0.6)]:
            sec.append((x, [(y, z + h / 2) for y, z in core.superellipse(w, h, 32, 2.6)]))
        parts.append(core.loft(sec, paint, name="turret"))
    elif t.turret == "box":
        parts.append(core.box((R * 2.2, R * 1.9, H), at=(0, 0, H / 2), m=paint, bevel=0.06))
        parts.append(core.box((0.35, R * 1.0, H * 0.85), at=(R * 1.15, 0, H * 0.48), m=paint, bevel=0.05))
    elif t.turret == "wedge":
        prof = [(-R * 1.4, 0.05), (R * 1.1, 0.05), (R * 1.45, H * 0.45), (R * 1.15, H), (-R * 1.3, H), (-R * 1.5, H * 0.5)]
        parts.append(core.extrude_poly(prof, R * 2.0, paint, plane="xz", bevel=0.04))
    elif t.turret == "flat":
        prof = [(-R * 1.6, 0.05), (R * 0.9, 0.05), (R * 1.5, H * 0.35), (R * 1.25, H), (-R * 1.5, H), (-R * 1.7, H * 0.5)]
        tur = core.extrude_poly(prof, R * 2.1, paint, plane="xz", bevel=0.05)
        parts.append(tur)
        # Bustle rack.
        parts.append(core.box((0.7, R * 2.0, 0.35), at=(-R * 1.9, 0, H * 0.55), m=dark, bevel=0.02))
    # Mantlet and gun.
    gx = R * 1.15 if t.turret not in ("round",) else R * 0.95
    parts.append(core.box((0.3, R * 0.7, H * 0.55), at=(gx, 0, H * 0.48), m=paint, bevel=0.06))
    barrel = core.lathe([(t.gun_r * 1.25, 0), (t.gun_r * 1.1, 0.3), (t.gun_r, t.gun_len * 0.6), (t.gun_r * 0.9, t.gun_len),
                         (0, t.gun_len)], paint, n=20, cap_ends=True)
    barrel.rotation_euler = (0, math.pi / 2, 0)
    barrel.location = (gx + 0.12, 0, H * 0.48)
    parts.append(barrel)
    if t.fume:
        parts.append(core.cyl(t.gun_r * 1.7, 0.6, at=(gx + 0.12 + t.gun_len * 0.55, 0, H * 0.48), m=paint, axis="x", n=20,
                              bevel=0.04))
    if t.muzzle_brake:
        parts.append(core.cyl(t.gun_r * 1.9, 0.35, at=(gx + 0.12 + t.gun_len - 0.15, 0, H * 0.48), m=paint, axis="x",
                              n=20, bevel=0.05))
        parts.append(core.box((0.1, t.gun_r * 4, t.gun_r * 1.2), at=(gx + 0.12 + t.gun_len - 0.15, 0, H * 0.48), m=dark))
    parts.append(core.cyl(0.04, 0.05, at=(gx + 0.12 + t.gun_len + 0.01, 0, H * 0.48), m=dark, axis="x", n=12))
    # Cupola, hatches, sights, a machine gun and an aerial.
    cz = H
    parts.append(core.cyl(0.32, 0.22, at=(-R * 0.25, R * 0.4, cz + 0.11), m=paint, n=20, bevel=0.03))
    parts.append(core.cyl(0.26, 0.05, at=(-R * 0.25, R * 0.4, cz + 0.24), m=paint, n=20, bevel=0.015))
    for k in range(5):
        a = k * math.tau / 6
        parts.append(core.box((0.08, 0.04, 0.05), at=(-R * 0.25 + math.cos(a) * 0.3, R * 0.4 + math.sin(a) * 0.3, cz + 0.17),
                              m=L["glass_light"]))
    parts.append(core.box((0.5, 0.45, 0.05), at=(-R * 0.2, -R * 0.4, cz + 0.03), m=paint, bevel=0.02))
    parts.append(core.box((0.25, 0.2, 0.22), at=(R * 0.5, -R * 0.55, cz + 0.11), m=paint, bevel=0.03))
    parts.append(core.box((0.02, 0.18, 0.08), at=(R * 0.5 + 0.13, -R * 0.55, cz + 0.14), m=L["glass_light"]))
    if t.turret in ("wedge", "flat", "cast"):
        parts.append(core.tube([(-R * 0.25, R * 0.4, cz + 0.3), (0.3 - R * 0.25, R * 0.4, cz + 0.42)], 0.025, dark, n=6))
        parts.append(core.tube([(-R * 0.25 + 0.3, R * 0.4, cz + 0.42), (0.95 - R * 0.25, R * 0.4, cz + 0.42)], 0.018, dark, n=6))
    parts.append(core.tube([(-R * 1.0, -R * 0.7, cz), (-R * 1.0, -R * 0.7, cz + 2.0)], 0.008, dark, n=4))
    if t.turret in ("wedge", "flat", "cast") and t.length > 7:
        for s in (1, -1):
            for k in range(3):
                parts.append(core.cyl(0.05, 0.25, at=(R * 0.7, s * (R * 0.95), H * 0.6 + k * 0.1), m=dark, axis="x", n=8))
    # Stowage on the turret sides.
    for s in (1, -1):
        parts.append(core.box((R * 0.9, 0.2, H * 0.4), at=(-R * 0.6, s * (R * 1.02), H * 0.45), m=paint, bevel=0.03))
    tur = core.join(parts, "turret")
    tur.location = (t.turret_at, 0, base_z)
    return tur


def _mark4(t: Tank, paint, steel, dark, L) -> Built:
    """The Mark IV: tracks running right round its rhomboid sides, guns in the side sponsons."""
    parts = []
    hx = t.length / 2
    H = t.hull_top
    rhombus = [(-hx + 0.4, 0.05), (hx - 1.6, 0.05), (hx, 1.2), (hx - 0.3, H), (-hx + 1.0, H), (-hx, 1.6),
               (-hx + 0.1, 0.8)]
    for s in (1, -1):
        y = s * (t.width / 2 - t.track_w / 2)
        side = core.extrude_poly(rhombus, t.track_w - 0.06, paint, plane="xz", bevel=0.04, at=(0, y, 0))
        parts.append(side)
        loop = rhombus[::-1]
        for (x, z, ang) in _resample(loop, 0.22):
            sh = core.box((0.2, t.track_w, 0.08), at=(x, y, z), m=steel, bevel=0.015)
            sh.rotation_euler = (0, -ang, 0)
            parts.append(sh)
        # Rivet rows.
        for k in range(18):
            for z in (0.6, 1.4, 2.1):
                x = -hx + 0.6 + k * (t.length - 1.4) / 17
                parts.append(core.sphere(0.03, at=(x, s * (t.width / 2 + 0.005), z), m=paint, n=6))
        # Sponson with its gun.
        sp = core.extrude_poly([(-1.0, 0.7), (1.0, 0.7), (0.7, 1.9), (-0.9, 1.9)], 0.6, paint, plane="xz", bevel=0.04,
                               at=(0.3, s * (t.width / 2 + 0.25), 0))
        parts.append(sp)
        gun = core.cyl(0.07, 1.3, at=(1.1, s * (t.width / 2 + 0.45), 1.3), m=dark, axis="x", n=12)
        parts.append(gun)
    parts.append(core.box((t.length - 2.0, t.hull_w, 1.6), at=(-0.3, 0, 1.4), m=paint, bevel=0.05))
    parts.append(core.box((1.4, 1.2, 0.6), at=(hx - 1.6, 0, H + 0.1), m=paint, bevel=0.05))
    for k in range(3):
        parts.append(core.box((0.04, 0.5, 0.08), at=(hx - 1.0, -0.3 + k * 0.3, H + 0.25), m=dark))
    parts.append(core.cyl(0.1, 0.5, at=(-1.5, 0, H + 0.2), m=core.mat("exhaust_rust", "#5a3a28", 0.9), n=12))
    # The unditching beam on rails over the top.
    parts.append(core.box((0.3, t.width + 0.2, 0.3), at=(-hx + 0.9, 0, H + 0.3), m=L["wood"] if "wood" in L else
                          core.mat("tool_handle", "#8a6a44", 0.8), bevel=0.04))
    for s in (1, -1):
        parts.append(core.box((t.length - 2, 0.08, 0.08), at=(-0.6, s * (t.hull_w / 2 - 0.1), H + 0.08), m=dark))
    # The tail wheels.
    for s in (1, -1):
        parts.append(core.cyl(0.55, 0.15, at=(-hx - 0.9, s * 0.45, 0.6), m=dark, axis="y", n=20, bevel=0.03))
    parts.append(core.box((1.4, 0.15, 0.15), at=(-hx - 0.3, 0, 0.9), m=dark))
    model = core.join(parts, "model")
    return Built(model, {}, [Axle(hx - 1, 0.5, steers=False, track=t.width - t.track_w),
                             Axle(-hx + 1, 0.5, track=t.width - t.track_w)], {})
