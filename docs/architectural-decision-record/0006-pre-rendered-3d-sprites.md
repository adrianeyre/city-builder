---
status: accepted
---

# Art is pre-rendered from 3D models, not rendered in 3D in real time

The game must look high-resolution and professional. We get that by modelling everything in 3D and rendering it offline in Blender into 2D isometric sprites, which PixiJS then draws. We do not switch to a real-time 3D renderer. Offline rendering gives soft shadows, ambient occlusion, anti-aliasing and high-quality materials for free, at no runtime cost, and the isometric, depth-sorting and PixiJS decisions stay valid.

## Considered Options

- **Real-time 3D (Three.js).** Free camera rotation and dynamic lighting, but it means a new renderer, shadow and lighting work, a much heavier performance budget for 65k tiles in the browser, and lower visual quality for the same effort. It stays in Later as an optional mode.
- **Hand-drawn or pixel-art 2D sprites.** They can look excellent, but it is hard to keep hundreds of sprites from different sources consistent.
- **Pre-rendered 3D sprites (chosen).**

## Consequences

- Lighting is baked in, so v1 has fixed daytime lighting only. A day/night cycle would need tints plus extra rendered sprites (Later).
- Effects (smoke, fire, water) are real-time particles and shaders, because pre-rendered frame sequences would multiply the sprite count.
- Camera rotation (Later) means re-rendering each model from four sides through the same template, which is cheap.
