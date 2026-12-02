---
status: accepted
---

# Undo only covers commands issued since the last tick

The undo history holds only the commands issued since the simulation last ticked. Undo within that window restores the exact prior state and refunds the cost in full. Every tick commits and clears the history. We chose this because, in a living simulation, "undo" after time has passed has no clean meaning (buildings may have grown along an undone road), and this rule keeps the property "do-then-undo equals the original state" true and testable.

## Considered Options

- **Reverse only the command's own effect at the current time.** Simple, but the result is unpredictable and breaks the do-then-undo property.
- **Rewind the whole simulation.** Expensive (it needs snapshots), and it confusingly rolls back time and growth.
- **Clear history on tick (chosen).**

## Consequences

- Undo is mostly a "planning while paused" tool. The game does not auto-pause when a build tool is selected. Instead, the UI shows undo as clearly available while paused and greyed out while time runs.
