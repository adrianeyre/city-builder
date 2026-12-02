# `src/save`

Serialisation, schema versions, migrations and IndexedDB storage. Saves are versioned
snapshots, never command logs ([ADR-0001](../../docs/architectural-decision-record/0001-saves-are-versioned-snapshots.md)).
[`snapshot.ts`](snapshot.ts) defines the format: JSON with every Layer as little-endian base64,
a schema version and a migration chain (version 2 added the M7 rail, motorway, junction, bridge
and ridership Layers; version 3 the tax rate, budget, bankruptcy stage, and the `density` and
`level` Layers). `validateSave` checks a save's shape before it is trusted.

- [`compress.ts`](compress.ts): gzip compression with the platform `CompressionStream`, and
  `decompressSave`, which reads gzip or plain JSON and turns bad files into plain-language errors.
- [`storage.ts`](storage.ts): save slots in IndexedDB (`IndexedDbSaveStore`), with an in-memory
  store for tests and private windows. The autosave has its own slot, `autosave`.
- [`autosave.ts`](autosave.ts): when to autosave (every `AUTOSAVE.everyMonths`, and when the page
  is hidden, never twice for the same Tick).
- [`file.ts`](file.ts): the `.citybuilder` file name for export.

The worker makes snapshots (`requestSnapshot`) and loads them (`load`), so the main thread only
compresses, stores and reads bytes. A loaded city is not recomputed: its Layers are exactly as
saved, so it carries on exactly as it would have without the save (`pnpm soak` checks this).
