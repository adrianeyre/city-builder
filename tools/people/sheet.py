"""
Pictures of the people for the docs, rendered with Cycles from the same pieces as the game.

  blender -b -P sheet.py -- lineup <out.png> <width> <height> <look> ...   whole Figures side by side
  blender -b -P sheet.py -- heads <out.png> <width> <height> <look> ...    heads side by side
  blender -b -P sheet.py -- faces <out dir> <figure>                       one head per face choice

A look is `figure;slot=style/colour/trim;...`: slots top, bottom, shoes, headwear, neckwear, bag,
wrist and gloves; `hair=style`; and face features as `eyes=almond`, `glasses=round` and so on.
Colours are hex without the `#`.
"""
from __future__ import annotations

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Vector  # noqa: E402

import accessories as acc  # noqa: E402
import bl  # noqa: E402
import body  # noqa: E402
import cloth  # noqa: E402
import face  # noqa: E402
import figure  # noqa: E402
import garments  # noqa: E402
import glb  # noqa: E402
import hair  # noqa: E402
import hats  # noqa: E402
import preview  # noqa: E402
import shoes  # noqa: E402
import skin  # noqa: E402

SLOTS = ("top", "bottom", "shoes", "headwear", "neckwear", "bag", "wrist", "gloves")
FEATURES = ("eyes", "brows", "nose", "mouth", "beard", "glasses", "details", "earrings")


def parse(look: str) -> tuple[str, dict, dict, str | None]:
    parts = look.split(";")
    fig = parts[0]
    slots, faces, style = {}, {}, None
    for p in parts[1:]:
        k, v = p.split("=")
        if k in SLOTS:
            bits = v.split("/")
            slots[k] = (bits[0], bits[1] if len(bits) > 1 else "2f4f7f", bits[2] if len(bits) > 2 else "d8d2c4")
        elif k in FEATURES:
            faces[k] = v
        elif k == "hair":
            style = v
    return fig, slots, faces, style


def tinted(nodes: list[glb.Node], a: str, b: str) -> list[glb.Node]:
    ta, tb = skin.hex_linear("#" + a), skin.hex_linear("#" + b)
    out = []
    for nd in nodes:
        prims = []
        for p in nd.primitives:
            col = p.colours
            if p.material.name.startswith("tint_a"):
                col = col * ta
            elif p.material.name.startswith("tint_b"):
                col = col * tb
            prims.append(glb.Primitive(p.material, p.positions, p.normals, col, p.indices, p.joints, p.weights))
        out.append(glb.Node(nd.name, nd.origin, prims))
    return out


def dressed(look: str) -> tuple[list[glb.Node], body.Body]:
    """Every node of a look, as the game shows it."""
    fig, slots, faces, style = parse(look)
    f = body.FIGURE[fig]
    nodes, bd, _ = figure.figure_nodes(fig)
    choice = {**{k: v for k, v in f.face.items() if v}, **faces}
    chosen = {f"face-{k}-{v}" for k, v in choice.items() if v and v != "none"}
    B = cloth.base(f.build)
    hide: set[str] = {"hand_grip_r", "hand_hold_r"}
    worn: list[glb.Node] = []
    top = slots.get("top")
    if top:
        items, g = garments.top_items(B, top[0])
        worn += tinted(cloth.nodes_for(B, items), top[1], top[2])
        if top[0] in ("dress", "sundress", "maxidress"):
            slots.pop("bottom", None)
    if "bottom" in slots:
        s = slots["bottom"]
        worn += tinted(cloth.nodes_for(B, garments.bottom_items(B, s[0])), s[1], s[2])
    if "shoes" in slots:
        s = slots["shoes"]
        FB = cloth.base(f.build, part="feet")
        worn += tinted(cloth.nodes_for(FB, shoes.shoe_items(FB, s[0])), s[1], s[2])
        if shoes.SHOE_SPECS[s[0]].shaft:
            hide |= {"foot_l", "foot_r"}
    hat = slots.get("headwear")
    hair_mode = None
    if hat:
        worn += tinted(hats.hat_nodes(f.build, hat[0]), hat[1], hat[2])
        hair_mode = hats.HATS[hat[0]][2]
        if hat[0] in ("headscarf", "trapper"):
            chosen = {c for c in chosen if not c.startswith("face-earrings")}
    if hair_mode != "none":
        hn = hair.hair_nodes(fig, style or f.hair_style, bd)
        want = "hair_hat" if hat and hair_mode == "hat" else "hair"
        worn += [n for n in hn if n.name == want]
    for kind, table in (("neckwear", acc.NECKWEAR), ("bag", acc.BAGS)):
        if kind in slots:
            s = slots[kind]
            tops = next((t for t in acc.TOP_CLASS.values() if top and top[0] in t), None)
            support = acc.support_for(B, [top[0]]) if tops else B.coords + B.normals * 0.0015
            worn += tinted(acc.piece_nodes(B, table[s[0]][1], support), s[1], s[2])
    if "wrist" in slots and not (top and garments.TOP_SPECS[top[0]].sleeve is not None and garments.TOP_SPECS[top[0]].sleeve >= 0.95):
        s = slots["wrist"]
        worn += tinted(acc.wrist_nodes(f.build, s[0]), s[1], s[2])
    if "gloves" in slots:
        s = slots["gloves"]
        worn += tinted([n for n in acc.glove_nodes(f.build, s[0]) if n.name not in ("hand_grip_r", "hand_hold_r")], s[1], s[2])
        if s[0] != "driving":
            hide |= {"hand_l", "hand_r"}
    keep = [n for n in nodes if (n.name in chosen if n.name.startswith("face-") else n.name not in hide)]
    return keep + worn, bd


def place(nodes: list[glb.Node], offset) -> None:
    preview.build(nodes, lambda n: True, offset=offset)


def lineup(out: str, w: int, h: int, looks: list[str]) -> None:
    gap = 0.72
    for i, look in enumerate(looks):
        nodes, bd = dressed(look)
        place(nodes, ((i - (len(looks) - 1) / 2) * gap, 0.0, 0.0))
        print("LOOK", i, look.split(";")[0], flush=True)
    span = gap * (len(looks) - 1) + 0.8
    bl.studio(Vector((0, 0, 0.95)), 9.0, 1.05, yaw_deg=0, lens=50, res=(w, h), samples=96, ortho=span * 1.02)
    bl.render(out)


def heads(out: str, w: int, h: int, looks: list[str]) -> None:
    gap = 0.36
    top = 0.0
    for i, look in enumerate(looks):
        nodes, bd = dressed(look)
        # Every head at the same height on the picture, whatever the build.
        dy = 1.7 - bd.joints["neck"][1]
        top = max(top, 1.7)
        place(nodes, ((i - (len(looks) - 1) / 2) * gap, dy, 0.0))
        print("HEAD", i, look.split(";")[0], flush=True)
    span = gap * len(looks)
    bl.studio(Vector((0, 0, 1.82)), 6.0, 1.84, yaw_deg=0, lens=50, res=(w, h), samples=96, ortho=span)
    bl.render(out)


def faces(outdir: str, fig: str) -> None:
    """One render per face choice (and None for the optional ones), the rest as the Figure's own."""
    os.makedirs(outdir, exist_ok=True)
    f = body.FIGURE[fig]
    nodes, bd, _ = figure.figure_nodes(fig)
    hn = [n for n in hair.hair_nodes(fig, f.hair_style, bd) if n.name == "hair"]
    preview.build(nodes + hn, lambda n: n not in ("hand_grip_r", "hand_hold_r", "hair_hat"))
    own = {k: v for k, v in f.face.items()}
    head = bd.joints["neck"] + np.array([0.0, 0.11, 0.035])
    target = Vector((float(head[0]), float(-head[2]), float(head[1])))
    choices = {
        "eyes": list(face.EYES), "brows": list(face.BROWS), "nose": list(face.NOSES), "mouth": list(face.MOUTHS),
        "beard": ["none", *face.BEARD_LEN], "glasses": ["none", *face.GLASSES],
        "details": ["none", "freckles", "blush", "beautyspot", "eyeliner", "scar", "laughlines"],
        "earrings": ["none", *face.EARRINGS],
    }
    for feature, opts in choices.items():
        # Earrings from further round, so the ear shows.
        for ob in [o for o in bpy.data.objects if o.type in ("CAMERA", "LIGHT") or o.name.startswith("floor")]:
            bpy.data.objects.remove(ob)
        bl.studio(target, 0.78, target.z + 0.02, yaw_deg=45 if feature == "earrings" else 15, lens=85,
                  res=(300, 330), samples=48, film_transparent=True)
        for ob in [o for o in bpy.data.objects if o.name.startswith("floor")]:
            ob.hide_render = True
        for c in opts:
            pick = {**own, feature: None if c == "none" else c}
            shown = {f"face-{k}-{v}" for k, v in pick.items() if v}
            for ob in bpy.data.objects:
                if ob.type != "MESH" or ob.name.startswith("floor"):
                    continue
                name = ob.name.rsplit(".", 1)[0]
                ob.hide_render = name.startswith("face-") and name not in shown
            bl.render(os.path.join(outdir, f"{feature}-{c}.png"))
            print("FACE", feature, c, flush=True)


args = sys.argv[sys.argv.index("--") + 1:]
bl.clear_scene()
if args[0] == "lineup":
    lineup(args[1], int(args[2]), int(args[3]), args[4:])
elif args[0] == "heads":
    heads(args[1], int(args[2]), int(args[3]), args[4:])
elif args[0] == "faces":
    faces(args[1], args[2])
