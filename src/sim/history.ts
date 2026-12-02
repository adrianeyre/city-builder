/**
 * Undo history: the Commands issued since the last Tick (ADR-0004). Undo restores the exact
 * previous state; redo re-applies the exact post-command state. Each Tick commits and clears it.
 */
import { applyPatch, patchChanges, type Command, type Patch } from './commands';
import type { World } from './world';

export interface HistoryEntry {
  readonly command: Command;
  readonly patch: Patch;
}

export class UndoHistory {
  private done: HistoryEntry[] = [];
  private undone: HistoryEntry[] = [];

  get canUndo(): boolean {
    return this.done.length > 0;
  }

  get canRedo(): boolean {
    return this.undone.length > 0;
  }

  /** Records a Command that has just been applied. Issuing a new Command clears the redo stack. */
  record(command: Command, patch: Patch): void {
    this.undone = [];
    // A Command that changed nothing is not worth an undo step.
    if (patchChanges(patch)) this.done.push({ command, patch });
  }

  /** Reverts the most recent Command. Returns its Patch, or null if there is nothing to undo. */
  undo(world: World): Patch | null {
    const entry = this.done.pop();
    if (!entry) return null;
    applyPatch(world, entry.patch, 'before');
    this.undone.push(entry);
    return entry.patch;
  }

  /** Re-applies the most recently undone Command. Returns its Patch, or null. */
  redo(world: World): Patch | null {
    const entry = this.undone.pop();
    if (!entry) return null;
    applyPatch(world, entry.patch, 'after');
    this.done.push(entry);
    return entry.patch;
  }

  /** Commits everything: called on every Tick, after which nothing can be undone. */
  commit(): void {
    this.done = [];
    this.undone = [];
  }
}
