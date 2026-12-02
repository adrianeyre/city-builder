# `src/audio`

Ambient beds and sound effects, all synthesised with Web Audio (no recordings), silent until the
first interaction (PRD §7). `select.ts` chooses what plays (pure, unit-tested), `engine.ts` makes
the sound, and `settings.ts` keeps the volume sliders. Explore (#116) adds footsteps, vehicle
engines and fire crackle on the effects bus, and sets the ambience from the Explorer's
surroundings (`src/explore/sound.ts`).
