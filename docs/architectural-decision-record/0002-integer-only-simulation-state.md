---
status: accepted
---

# Simulation state is integers only

All simulation state uses integers: layers are `Uint8Array`/`Int16Array`/`Int32Array` (not `Float32Array`), money is whole currency units, rates are whole percentages or fixed-point. Inside `/src/sim`, lint rules ban `Math.random` and transcendental `Math.*` functions (`sin`, `cos`, `pow`, `exp`, `log`, ...). We do this because determinism (same seed + same commands = same city) is a core requirement for replays, golden-seed tests and reproducible bugs, and transcendental `Math` results are not guaranteed to match across JavaScript engines.

## Considered Options

- **Floats with discipline.** Basic IEEE arithmetic is deterministic, but a single `Math.pow` in a balance formula silently breaks cross-browser determinism. Rejected because it is too easy to get wrong.
- **Integers only, enforced by lint (chosen).** Diffusion, smoothing and demand curves are written with integer or fixed-point maths and lookup tables.

## Consequences

- Layer values are bounded (for example 0-255), which also keeps saves and worker diffs small.
- Code outside `/src/sim` (rendering, UI) may use floats freely.
