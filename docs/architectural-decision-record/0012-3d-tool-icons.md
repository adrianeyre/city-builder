---
status: accepted
---

# The tool menu shows 3D renders, made in the art repo and served as plain images

Every tool in the tool menu, every group on its rail and every Bridge type in the Bridge picker
shows a picture of what it builds: a square render made with the same Blender camera, light and
models as the map's sprites ([ADR-0006](0006-pre-rendered-3d-sprites.md),
[ADR-0009](0009-sprites-modelled-in-code.md)). Building tools show the Building itself. Tools
without a single model show a small scene composed from the map's own sprites and a few props: a
road with a car, a cut-away of a buried pipe, a bulldozer, a Bridge type spanning water.

## Considered Options

- **Crop the map's atlas frames in the UI.** No extra files, but sprites are sized to their
  footprint (a stadium is 1152 px wide, a road tile has nothing on it), so small ones are empty
  and large ones unreadable at 48 px, and network tools have no frame that says "road" on its own.
- **Draw the menu's Pixi sprites into canvases.** Couples the Svelte menu to the renderer and the
  atlas load: the menu would be blank until the atlas arrives.
- **Separate square renders (chosen).** The art repo's `blender/icons.py` holds the scenes and
  `render_icons.py` frames each one's projected bounds in a square 4x master; `export-icons.mjs`
  writes `assets/icons/<name>@1x.webp` (64 px) and `@2x.webp` (128 px).

## Consequences

- Icons are named after tool ids, plus `bridge-<kebab id>` and `underground`. `src/ui/icons.ts`
  finds them with `import.meta.glob`, so Vite fingerprints them and serves them like any asset;
  they never enter the map's atlas. `tests/ui/tool-icons.test.ts` checks every tool, group and
  Bridge type has one and that none is unused.
- If an icon is missing, the menu falls back to the tool's emoji, so a new tool works before its
  art does (the test still fails until the render is added).
- The images add to the total size of the site, not to the map's first-load atlas. Only the rail's
  icons load at start; the menus' load lazily when opened, and they are never inlined into the JS.
- The 50 Buildings added at the same time did push the load budgets up: the first load from 5 MB
  to 6.5 MB and the total from 110 MB to 170 MB, to keep their renders at full quality. See the
  [performance budget](../performance-budget.md).
