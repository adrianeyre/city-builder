---
status: accepted
---

# Saves are versioned state snapshots, not command logs

A save is a full snapshot of the city state with a schema version and a chain of migration functions. We do not save "seed + command log" and replay it on load, even though the simulation is deterministic and a log would be smaller.

## Considered Options

- **Seed + command log, replayed on load.** Tiny files and free replays, but every change to sim logic or `balance.ts` changes what a log replays into, so old saves would silently turn into different cities. We expect to tune balance constantly, so this was rejected.
- **Snapshot + migrations (chosen).** Old saves keep loading as the game evolves. Migrations are explicit and unit-tested.

## Consequences

- Command logs may still be recorded for bug reports and golden-seed tests, but they are tied to a specific build and are never a save format.
- Every change to the shape of the world state (for example, a new layer) needs a save migration.
