"""
Every model this tool makes, by its game id, and how to build it.
"""
from __future__ import annotations


PAINTS = {
    "red": "#b3221c", "blue": "#1f4e9c", "white": "#e9ebe8", "black": "#141518", "silver": "#a7adb3",
    "grey": "#5d6368", "green": "#2f6b3c", "yellow": "#e0b21c", "orange": "#d9661c", "teal": "#1d7f80",
    "navy": "#1b2a4a", "maroon": "#6a1a22", "cream": "#e8dcbc", "sand": "#c9b48a", "purple": "#5b2f7d",
    "lime": "#8fc12d", "sky": "#6fa8d6", "copper": "#a3592f", "bronze": "#8a6a3c", "pearl": "#efece2",
    "mint": "#9ad7bf", "pink": "#d97a9a", "olive": "#5f6a35", "gold": "#c4a04a", "graphite": "#33373c",
    "burgundy": "#5e1624", "turquoise": "#2fb0b0", "racing": "#1d4a2c", "magenta": "#a3236e",
}


BOAT_DRAFT = {"jetski": 0.28, "speedboat": 0.42}


def build(name: str):
    from lib import core, vans, motos  # Blender's Python only
    from lib.cars import CAR_STYLES, assemble

    L = core.lib()
    kind, rest = name.split("-", 1)
    if kind == "car":
        style, colour = rest.rsplit("-", 1)
        if style.startswith("hyper-"):
            from lib import hyper
            return hyper.build(style.split("-", 1)[1], PAINTS[colour], L)
        body = _CARS[style][0] if style in _CARS else style
        paint = core.paint(f"car_{colour}", PAINTS[colour])
        return assemble(CAR_STYLES[body](), paint, L)
    if name == "van-motorhome-racecourse":
        cab = core.paint("cab_cream", "#efe7d2")
        return assemble(vans.motorhome("aclass", livery=("#6a1a22", "#c9a44a"), body_colour="#efe7d2",
                                       length=8.4), cab, L)
    if name == "truck-horsebox-racecourse":
        cab = core.paint("cab_green", "#1f4a33")
        return assemble(vans.horsebox(), cab, L)
    if kind == "van":
        style, colour = rest.rsplit("-", 1)
        paint = core.paint(f"van_{colour}", PAINTS[colour])
        st = {"panelvan": lambda: vans.panel_van(), "hightop": lambda: vans.panel_van(5.9, 2.25, high=True),
              "compact": vans.small_van, "boxvan": vans.luton, "kombi": vans.camper_classic}[style]()
        return assemble(st, paint, L)
    if kind in ("rocket", "balloon", "boat", "dodgem", "quad", "aircraft", "monster"):
        from lib import fun
        if kind == "rocket":
            return fun.rocket(L)
        if kind == "balloon":
            return fun.balloon(rest.split("-")[-1], L)
        style, colour = rest.rsplit("-", 1)
        c = PAINTS[colour]
        if kind == "boat":
            b = {"jetski": fun.jetski, "speedboat": fun.speedboat}[style](c, L)
            b.model.location.z -= BOAT_DRAFT[style]  # afloat: the waterline is its ground
            return b
        return {"jetski": fun.jetski, "speedboat": fun.speedboat, "dodgem": fun.dodgem, "quad": fun.quad,
                "biplane": fun.biplane, "truck": fun.monster_truck}[style if kind not in ("dodgem", "quad") else kind](c, L)
    if kind == "tank":
        from lib import tanks
        return tanks.build(rest, L)
    if kind == "moto":
        parked = rest.endswith("-parked")
        rest = rest.removesuffix("-parked")
        style, colour = rest.rsplit("-", 1)
        return motos.build({"moped": "scooter"}.get(style, style), PAINTS[colour], L, ridden=not parked, jacket=_jacket(name),
                           helmet=PAINTS[colour] if colour not in ("white", "silver", "cream") else "#2b2f36")
    if kind == "motorhome":
        style, colour = rest.rsplit("-", 1)
        cab = core.paint("cab_white", "#f1f2ef")
        return assemble(vans.motorhome(style, livery=MOTORHOME_LIVERIES[colour]), cab, L)
    if kind == "horsebox":
        cab = core.paint("cab_green", "#1f4a33")
        return assemble(vans.horsebox(), cab, L)
    raise KeyError(name)

MOTORHOME_LIVERIES = {
    "blue": ("#2b5d8a", "#9bb8cf"), "red": ("#9e2a2b", "#e3a07a"), "grey": ("#4a4f55", "#a9aeb3"),
    "green": ("#2f6b3c", "#a8c99a"), "gold": ("#8a6a2c", "#d8c08a"), "teal": ("#1d6f74", "#86c5c4"),
}


JACKETS = ["#2b2f36", "#3b2a22", "#1f3355", "#4a4a4a", "#5b1f1f", "#24402c"]


def _jacket(name: str) -> str:
    return JACKETS[sum(map(ord, name)) % len(JACKETS)]


def info(name: str) -> dict:
    """Where a model goes: its group, and for Buildings their frame and footprint."""
    from venues import VENUES  # noqa: WPS433 (venues import the vehicle library)

    if name in VENUES:
        v = VENUES[name]
        return {"group": "buildings", "frame": v["frame"], "footprint": v["footprint"], "lod": 0.15}
    return {"group": "vehicles"}


# The hundred new road vehicles: (style, colours). Ids are `<kind>-<style>-<colour>`; none is an
# id the fleet already has.
_CARS = {
    "hatchback": ("hatch", ["blue", "white", "yellow", "lime", "purple", "graphite", "copper"]),
    "executive": ("saloon", ["black", "silver", "white", "maroon", "racing", "sky"]),
    "tourer": ("estate", ["blue", "black", "pearl", "olive"]),
    "crossover": ("suv", ["teal", "orange", "silver", "burgundy", "gold", "magenta"]),
    "fastback": ("coupe", ["red", "black", "silver", "turquoise"]),
    "citycar": ("city", ["red", "yellow", "sky", "pink", "white"]),
    "people": ("mpv", ["white", "navy", "bronze"]),
    "truckster": ("pickup", ["red", "black", "sand"]),
    "spyder": ("roadster", ["blue", "yellow", "cream"]),
    "gt": ("supercar", ["orange", "blue", "white"]),
    "heritage": ("classic", ["blue", "cream", "maroon"]),
    "explorer": ("offroad", ["green", "sand", "white"]),
}
_VANS = {
    "panelvan": ["red", "silver", "black", "navy"],
    "hightop": ["white", "grey", "yellow"],
    "compact": ["orange", "teal", "silver", "navy"],
    "boxvan": ["white", "blue", "red"],
    "kombi": ["red", "teal"],
}
_HOMES = {
    "coachbuilt": ["blue", "red", "grey", "green", "gold"],
    "aclass": ["grey", "blue", "gold"],
    "highroof": ["teal", "grey", "red", "blue"],
}
_MOTOS = {
    "superbike": ["red", "blue", "lime", "white"],
    "streetfighter": ["orange", "black", "yellow", "grey"],
    "chopper": ["black", "maroon", "purple"],
    "moped": ["lime", "pink", "cream", "sky"],
    "trail": ["orange", "white", "sand"],
    "classic": ["racing", "black"],
    "touring": ["navy", "silver"],
}
HYPERCARS = ["car-hyper-wedge-orange", "car-hyper-gt-silver", "car-hyper-volt-white", "car-hyper-track-lime",
             "car-hyper-retro-red"]


def fleet() -> list[str]:
    out = []
    for name, (_, colours) in _CARS.items():
        out += [f"car-{name}-{c}" for c in colours]
    for name, colours in _VANS.items():
        out += [f"van-{name}-{c}" for c in colours]
    for name, colours in _HOMES.items():
        out += [f"motorhome-{name}-{c}" for c in colours]
    for name, colours in _MOTOS.items():
        out += [f"moto-{name}-{c}" for c in colours]
    return out


def parked_motos() -> list[str]:
    return [f"{m}-parked" for m in fleet() if m.startswith("moto-")]


def everything() -> list[str]:
    from venues import VENUES, venue_vehicles

    return [*fleet(), *parked_motos(), *HYPERCARS, "van-motorhome-racecourse", "truck-horsebox-racecourse",
            *venue_vehicles(), *VENUES]


def has_sprite(name: str) -> bool:
    """The map draws the road fleet and the Buildings; the rest live only in Explore."""
    from venues import VENUES

    return name in VENUES or (name in fleet() or name in HYPERCARS)


def icons() -> dict:
    from venues import VENUES

    return {v["frame"].split("/")[-1]: v["id"] for v in VENUES.values()}


def ride_parts(name: str) -> dict:
    """A venue's ride parts by role: the frame each is drawn as."""
    from venues import VENUES

    if name not in VENUES:
        return {}
    v = VENUES[name]
    base = v["frame"].split("/")[-1]
    return {role: f"rides/{base}-{role}" for role in v.get("parts", {})}
