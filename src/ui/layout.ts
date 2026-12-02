/**
 * Where the player has dragged the HUD's panels and dialogs, how big they have made them, and
 * which panels they have closed, kept in local storage between visits. Storage can be missing or full (private windows, blocked
 * site data), so every read and write is guarded and the defaults always work.
 */
import { createStore, type Store } from './store';
import type { StorageLike } from './settings';

/** How far a panel has been dragged from where it starts, in CSS pixels of the HUD. */
export interface Offset {
  readonly x: number;
  readonly y: number;
}

/** A panel's size after the player resized it by its corner, in CSS pixels of the HUD. */
export interface Size {
  readonly width: number;
  readonly height: number;
}

export interface Layout {
  /** Each moved panel's offset, by panel id (see `PANEL_IDS`); missing ones are where they start. */
  readonly offsets: Readonly<Record<string, Offset>>;
  /** Each resized panel's size, by panel id; missing ones keep their natural size. */
  readonly sizes: Readonly<Record<string, Size>>;
  /** The tool menu, docked full height to the left edge (the rest of the HUD makes room for it). */
  readonly toolsOpen: boolean;
  /** The view options in the bottom right corner (pan, zoom, rotate, heatmap). */
  readonly viewOptionsOpen: boolean;
  /** The information panel (why a click built nothing, and how to fix it). */
  readonly infoOpen: boolean;
  /** Open the information panel by itself whenever a click or drag builds nothing. */
  readonly infoAutoOpen: boolean;
}

export const DEFAULT_LAYOUT: Layout = {
  offsets: {},
  sizes: {},
  toolsOpen: true,
  viewOptionsOpen: true,
  infoOpen: false,
  infoAutoOpen: true,
};

export const LAYOUT_STORAGE_KEY = 'city-builder:layout';
/** Where the view options' closed state was kept before the layout was (read once, then removed). */
export const LEGACY_VIEW_OPTIONS_KEY = 'city-builder:view-options-closed';

/** Offsets beyond this are nonsense (a corrupt store), so they are dropped. */
const MAX_OFFSET = 10_000;

function storage(): (StorageLike & { removeItem?(key: string): void }) | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

function isOffset(value: unknown): value is Offset {
  if (typeof value !== 'object' || value === null) return false;
  const { x, y } = value as Record<string, unknown>;
  return (
    typeof x === 'number' &&
    typeof y === 'number' &&
    Number.isFinite(x) &&
    Number.isFinite(y) &&
    Math.abs(x) <= MAX_OFFSET &&
    Math.abs(y) <= MAX_OFFSET
  );
}

/** Sizes beyond this are nonsense (a corrupt store), so they are dropped. */
const MAX_SIZE = 10_000;
/** The smallest a panel can be made, in CSS pixels. */
export const MIN_SIZE: Size = { width: 96, height: 48 };

function isSize(value: unknown): value is Size {
  if (typeof value !== 'object' || value === null) return false;
  const { width, height } = value as Record<string, unknown>;
  return (
    typeof width === 'number' &&
    typeof height === 'number' &&
    Number.isFinite(width) &&
    Number.isFinite(height) &&
    width >= MIN_SIZE.width &&
    height >= MIN_SIZE.height &&
    width <= MAX_SIZE &&
    height <= MAX_SIZE
  );
}

function bool(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

/** The layout from storage, with anything missing or malformed replaced by its default. */
export function loadLayout(store: StorageLike | null = storage()): Layout {
  try {
    const raw = store?.getItem(LAYOUT_STORAGE_KEY);
    // Before the layout was saved, only the view options' closed state was.
    const legacyClosed = store?.getItem(LEGACY_VIEW_OPTIONS_KEY) === '1';
    if (!raw) return { ...DEFAULT_LAYOUT, viewOptionsOpen: !legacyClosed };
    const parsed = JSON.parse(raw) as Partial<Record<keyof Layout, unknown>>;
    const offsets: Record<string, Offset> = {};
    if (typeof parsed.offsets === 'object' && parsed.offsets !== null)
      for (const [id, offset] of Object.entries(parsed.offsets))
        if (isOffset(offset)) offsets[id] = { x: Math.round(offset.x), y: Math.round(offset.y) };
    const sizes: Record<string, Size> = {};
    if (typeof parsed.sizes === 'object' && parsed.sizes !== null)
      for (const [id, size] of Object.entries(parsed.sizes))
        if (isSize(size))
          sizes[id] = { width: Math.round(size.width), height: Math.round(size.height) };
    return {
      offsets,
      sizes,
      toolsOpen: bool(parsed.toolsOpen, DEFAULT_LAYOUT.toolsOpen),
      viewOptionsOpen: bool(parsed.viewOptionsOpen, DEFAULT_LAYOUT.viewOptionsOpen),
      infoOpen: bool(parsed.infoOpen, DEFAULT_LAYOUT.infoOpen),
      infoAutoOpen: bool(parsed.infoAutoOpen, DEFAULT_LAYOUT.infoAutoOpen),
    };
  } catch {
    return DEFAULT_LAYOUT;
  }
}

export function saveLayout(
  layout: Layout,
  store: (StorageLike & { removeItem?(key: string): void }) | null = storage(),
): void {
  try {
    store?.setItem(LAYOUT_STORAGE_KEY, JSON.stringify(layout));
    // The layout now holds the view options' state, so the old key is no longer needed.
    store?.removeItem?.(LEGACY_VIEW_OPTIONS_KEY);
  } catch {
    // Storage is unavailable: the layout still applies for this visit.
  }
}

/** The HUD's layout, shared by every panel; each change is saved. */
export const layout: Store<Layout> = createStore<Layout>(loadLayout());

/** Changes the layout and saves it. */
export function updateLayout(patch: Partial<Layout>): void {
  layout.update(patch);
  saveLayout(layout.get());
}

/** Remembers where panel `id` was dragged to. */
export function setOffset(id: string, offset: Offset): void {
  const current = layout.get().offsets[id];
  if (current?.x === offset.x && current?.y === offset.y) return;
  updateLayout({ offsets: { ...layout.get().offsets, [id]: offset } });
}

/** Remembers the size panel `id` was resized to, or forgets it (`null`: its natural size). */
export function setSize(id: string, size: Size | null): void {
  const current = layout.get().sizes[id];
  if (size === null) {
    if (!current) return;
    const { [id]: _dropped, ...rest } = layout.get().sizes;
    void _dropped;
    updateLayout({ sizes: rest });
    return;
  }
  if (current?.width === size.width && current?.height === size.height) return;
  updateLayout({ sizes: { ...layout.get().sizes, [id]: size } });
}

/**
 * Puts every panel and dialog back where it starts, at its natural size (open or closed states
 * are kept).
 */
export function resetPositions(): void {
  updateLayout({ offsets: {}, sizes: {} });
}

/** A screen rectangle in client pixels. */
export interface Rect {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

/** How much of a panel larger than the screen must stay in view, in client pixels. */
const KEEP_VISIBLE = 48;

function clampAxis(
  value: number,
  start: number,
  end: number,
  size: number,
  margin: number,
): number {
  // The range of on-screen shifts that keep [start, end] inside [margin, size - margin], or, for
  // a panel bigger than the screen, at least KEEP_VISIBLE pixels of it in view.
  let min = margin - start;
  let max = size - margin - end;
  if (min > max) {
    min = KEEP_VISIBLE - end;
    max = size - KEEP_VISIBLE - start;
  }
  return Math.min(max, Math.max(min, value));
}

/**
 * `offset` changed as little as possible so the panel stays on screen. `base` is where the panel
 * is with no offset, in client pixels; `scale` is client pixels per offset pixel (the HUD's
 * interface size).
 */
export function clampOffset(
  offset: Offset,
  base: Rect,
  viewport: { readonly width: number; readonly height: number },
  scale = 1,
  margin = 4,
): Offset {
  const s = scale > 0 ? scale : 1;
  const x = clampAxis(offset.x * s, base.left, base.right, viewport.width, margin) / s;
  const y = clampAxis(offset.y * s, base.top, base.bottom, viewport.height, margin) / s;
  return { x: Math.round(x), y: Math.round(y) };
}

/**
 * How much room the docked tool menu takes at each edge of the HUD, in CSS pixels of the HUD, so
 * the rest of the HUD (the top bar, the view options, dialogs) makes room for it. Measured while
 * the game runs, never saved.
 */
export interface Dock {
  readonly left: number;
  readonly right: number;
}

export const dock: Store<Dock> = createStore<Dock>({ left: 0, right: 0 });
