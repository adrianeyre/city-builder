/** The HUD layout: where panels were dragged and which are open, kept in local storage. */
import { describe, expect, it } from 'vitest';
import {
  clampOffset,
  DEFAULT_LAYOUT,
  LAYOUT_STORAGE_KEY,
  LEGACY_VIEW_OPTIONS_KEY,
  loadLayout,
  saveLayout,
  type Layout,
} from '../../src/ui/layout';

class FakeStorage {
  readonly items = new Map<string, string>();
  getItem(key: string): string | null {
    return this.items.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.items.set(key, value);
  }
  removeItem(key: string): void {
    this.items.delete(key);
  }
}

describe('layout storage', () => {
  it('starts with every panel where it belongs, the tools open and the information panel closed', () => {
    expect(loadLayout(new FakeStorage())).toEqual(DEFAULT_LAYOUT);
    expect(loadLayout(null)).toEqual(DEFAULT_LAYOUT);
    expect(DEFAULT_LAYOUT).toMatchObject({
      offsets: {},
      toolsOpen: true,
      viewOptionsOpen: true,
      infoOpen: false,
      infoAutoOpen: true,
    });
  });

  it('round-trips offsets and open states', () => {
    const store = new FakeStorage();
    const layout: Layout = {
      offsets: { tools: { x: 120, y: -40 }, 'dialog:Budget': { x: -8, y: 30 } },
      sizes: {
        'tools-menu': { width: 420, height: 300 },
        'dialog:Budget': { width: 600, height: 480 },
      },
      toolsOpen: false,
      viewOptionsOpen: false,
      infoOpen: true,
      infoAutoOpen: false,
    };
    saveLayout(layout, store);
    expect(store.items.has(LAYOUT_STORAGE_KEY)).toBe(true);
    expect(loadLayout(store)).toEqual(layout);
  });

  it('drops malformed values and keeps the rest', () => {
    const store = new FakeStorage();
    store.setItem(
      LAYOUT_STORAGE_KEY,
      JSON.stringify({
        offsets: {
          good: { x: 10.4, y: 20.6 },
          text: { x: '1', y: 2 },
          huge: { x: 1e9, y: 0 },
          missing: { x: 1 },
          nothing: null,
        },
        toolsOpen: 'no',
        toolsPin: 'top',
        infoOpen: true,
      }),
    );
    expect(loadLayout(store)).toEqual({
      ...DEFAULT_LAYOUT,
      offsets: { good: { x: 10, y: 21 } },
      infoOpen: true,
    });
    store.setItem(LAYOUT_STORAGE_KEY, '{not json');
    expect(loadLayout(store)).toEqual(DEFAULT_LAYOUT);
  });

  it('drops malformed or impossible sizes and keeps the rest', () => {
    const store = new FakeStorage();
    store.setItem(
      LAYOUT_STORAGE_KEY,
      JSON.stringify({
        sizes: {
          good: { width: 300.4, height: 200.6 },
          tiny: { width: 10, height: 10 },
          huge: { width: 1e9, height: 300 },
          text: { width: '300', height: 200 },
          missing: { width: 300 },
        },
      }),
    );
    expect(loadLayout(store).sizes).toEqual({ good: { width: 300, height: 201 } });
  });

  it('ignores where an older version pinned the tool menu: it is always docked left now', () => {
    const store = new FakeStorage();
    store.setItem(LAYOUT_STORAGE_KEY, JSON.stringify({ toolsPin: 'right', toolsOpen: false }));
    expect(loadLayout(store)).toEqual({ ...DEFAULT_LAYOUT, toolsOpen: false });
  });

  it("takes over the view options' old closed flag, then removes it", () => {
    const store = new FakeStorage();
    store.setItem(LEGACY_VIEW_OPTIONS_KEY, '1');
    const layout = loadLayout(store);
    expect(layout.viewOptionsOpen).toBe(false);
    saveLayout(layout, store);
    expect(store.items.has(LEGACY_VIEW_OPTIONS_KEY)).toBe(false);
    expect(loadLayout(store).viewOptionsOpen).toBe(false);
  });

  it('survives storage that throws', () => {
    const broken = {
      getItem(): string | null {
        throw new Error('blocked');
      },
      setItem(): void {
        throw new Error('full');
      },
    };
    expect(loadLayout(broken)).toEqual(DEFAULT_LAYOUT);
    expect(() => saveLayout(DEFAULT_LAYOUT, broken)).not.toThrow();
  });
});

describe('clampOffset', () => {
  const viewport = { width: 1000, height: 800 };
  // A 200×100 panel whose starting place is at (100, 100).
  const base = { left: 100, top: 100, right: 300, bottom: 200 };

  it('leaves an offset that keeps the panel on screen alone', () => {
    expect(clampOffset({ x: 50, y: -20 }, base, viewport)).toEqual({ x: 50, y: -20 });
  });

  it('stops the panel at the edges of the screen', () => {
    expect(clampOffset({ x: -500, y: -500 }, base, viewport)).toEqual({ x: -96, y: -96 });
    expect(clampOffset({ x: 5000, y: 5000 }, base, viewport)).toEqual({ x: 696, y: 596 });
  });

  it('works in the HUD scale: client pixels per offset pixel', () => {
    // At 200% the panel can move half as many CSS pixels before it reaches the edge.
    expect(clampOffset({ x: 5000, y: 0 }, base, viewport, 2)).toEqual({ x: 348, y: 0 });
  });

  it('keeps part of a panel larger than the screen in view', () => {
    const tall = { left: 100, top: 0, right: 300, bottom: 2000 };
    const y = clampOffset({ x: 0, y: -5000 }, tall, viewport).y;
    expect(tall.bottom + y).toBe(48);
    expect(clampOffset({ x: 0, y: 5000 }, tall, viewport).y).toBe(800 - 48);
  });
});
