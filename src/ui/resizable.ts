/**
 * Lets the player resize a panel, menu or dialog by dragging its bottom-right corner with the
 * mouse (or a finger or pen), and remembers the size between visits (see `layout.ts`). The corner
 * is a `ResizeGrip`, an element with `data-resize-grip` inside the panel.
 *
 * Panels are placed by the CSS from different corners (the view options from the bottom right,
 * the tool menu from the middle of the left edge, dialogs from the middle of the screen), so a
 * bigger panel could grow up or to the left. While resizing, the panel's dragged offset (its
 * `draggable` id, `dragId`) is shifted to make up for that, so the top-left corner stays put and
 * the grip stays under the pointer. A panel that can move (one with a `dragId`) can be made as tall
 * as the window: once its bottom reaches the window's, it grows upwards instead.
 *
 * A panel docked to the right edge is resized by its bottom-left corner
 * instead (`edge: 'left'`), and a full-height one only in width (`axis: 'width'`).
 *
 * The grip also works from the keyboard: the arrow keys make the panel narrower, wider, shorter
 * or taller (Shift for bigger steps), and Home, like a double click, gives it back its natural
 * size. Settings has a button that resets every panel, the single-pointer alternative to dragging
 * (WCAG 2.5.7).
 */
import type { Action } from 'svelte/action';
import { layout, MIN_SIZE, setOffset, setSize, type Size } from './layout';

export interface ResizableOptions {
  /** The panel's id in the saved layout; panels sharing an id share a size. */
  readonly id: string;
  /** The id of the `draggable` that moves this panel, so resizing never moves its top-left. */
  readonly dragId?: string;
  /** The side the grip is on: `left` for a panel fixed by its right edge. Default `right`. */
  readonly edge?: 'left' | 'right';
  /** `width` for a panel whose height the CSS sets (full height); default both. */
  readonly axis?: 'both' | 'width';
}

/** Pixels an arrow key changes the size by, and with Shift. */
const STEP = 16;
const STEP_FAR = 64;
/** Room kept between a panel and the window's edge, in client pixels. */
const MARGIN = 4;

const GRIP = '[data-resize-grip]';

export const resizable: Action<HTMLElement, ResizableOptions> = (node, initial) => {
  let options = initial;
  let size: Size | null = null;
  let press: {
    pointerId: number;
    x: number;
    y: number;
    start: Size;
    scale: number;
    /** The panel's top-left corner when the drag started, in client pixels. */
    corner: { left: number; top: number };
  } | null = null;
  node.dataset['resizable'] = '';
  // The grip is placed in the panel's corner, so the panel must be its containing block.
  if (getComputedStyle(node).position === 'static') node.style.position = 'relative';
  /** Whether the panel scrolls by itself, before any resizing (otherwise it scrolls once sized). */
  const scrollsAlready = /auto|scroll|hidden/.test(getComputedStyle(node).overflow);

  /** The grip that belongs to this panel (not one of a panel nested inside it). */
  const gripOf = (target: EventTarget | null): HTMLElement | null => {
    if (!(target instanceof Element)) return null;
    const grip = target.closest<HTMLElement>(GRIP);
    return grip && grip.parentElement?.closest('[data-resizable]') === node ? grip : null;
  };

  /** Client pixels per CSS pixel of the panel (the HUD is zoomed by the interface size). */
  const scaleOf = (): number => {
    const width = node.offsetWidth;
    return width > 0 ? node.getBoundingClientRect().width / width : 1;
  };

  const widthOnly = (): boolean => options.axis === 'width';
  const fromLeft = (): boolean => options.edge === 'left';

  const apply = (next: Size | null): void => {
    size = next;
    const style = node.style;
    for (const key of ['width', 'height', 'maxWidth', 'maxHeight', 'boxSizing'] as const)
      style[key] = '';
    if (!next) {
      if (!scrollsAlready) style.overflow = '';
      return;
    }
    // Made smaller than its content, the panel scrolls rather than spilling out.
    if (!scrollsAlready) style.overflow = 'auto';
    style.boxSizing = 'border-box';
    style.width = `${next.width}px`;
    style.maxWidth = 'none';
    if (widthOnly()) return;
    style.height = `${next.height}px`;
    style.maxHeight = 'none';
  };

  /**
   * `next` kept between the smallest size and the window's edges: the right edge (the left one
   * for a grip on the left), and the bottom, or for a panel that can move up, the window's height.
   */
  const clamp = (next: Size, scale: number): Size => {
    const rect = node.getBoundingClientRect();
    const roomX = fromLeft() ? rect.right - MARGIN : innerWidth - MARGIN - rect.left;
    const roomY = options.dragId ? innerHeight - 2 * MARGIN : innerHeight - MARGIN - rect.top;
    const maxWidth = Math.max(MIN_SIZE.width, roomX / scale);
    const maxHeight = Math.max(MIN_SIZE.height, roomY / scale);
    return {
      width: Math.round(Math.min(maxWidth, Math.max(MIN_SIZE.width, next.width))),
      height: Math.round(Math.min(maxHeight, Math.max(MIN_SIZE.height, next.height))),
    };
  };

  /**
   * Applies `next`, then shifts the panel so its top-left corner is at `anchor` (where it was
   * before, by default), or higher if the panel would otherwise run off the bottom of the window.
   * A drag passes the corner from its start, so rounding never builds up.
   */
  const resizeTo = (
    next: Size | null,
    scale: number,
    anchor: { left: number; top: number } = node.getBoundingClientRect(),
  ): void => {
    apply(next);
    const dragId = options.dragId;
    if (!dragId) return;
    const after = node.getBoundingClientRect();
    const top = Math.max(MARGIN, Math.min(anchor.top, innerHeight - MARGIN - after.height));
    const dx = Math.round((after.left - anchor.left) / scale);
    const dy = Math.round((after.top - top) / scale);
    if (dx === 0 && dy === 0) return;
    const offset = layout.get().offsets[dragId] ?? { x: 0, y: 0 };
    setOffset(dragId, { x: offset.x - dx, y: offset.y - dy });
  };

  const onPointerDown = (e: PointerEvent): void => {
    if (e.button !== 0 || !e.isPrimary) return;
    const grip = gripOf(e.target);
    if (!grip) return;
    // The press is the grip's: no drag of the panel, no text selection, no click on the map.
    e.preventDefault();
    e.stopPropagation();
    press = {
      pointerId: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      start: { width: node.offsetWidth, height: node.offsetHeight },
      scale: scaleOf(),
      corner: { left: node.getBoundingClientRect().left, top: node.getBoundingClientRect().top },
    };
    grip.setPointerCapture(e.pointerId);
    node.dataset['resizing'] = '';
  };

  const onPointerMove = (e: PointerEvent): void => {
    if (!press || e.pointerId !== press.pointerId) return;
    e.preventDefault();
    const next = clamp(
      {
        width: press.start.width + ((fromLeft() ? -1 : 1) * (e.clientX - press.x)) / press.scale,
        height: press.start.height + (e.clientY - press.y) / press.scale,
      },
      press.scale,
    );
    if (next.width !== size?.width || next.height !== size?.height)
      resizeTo(next, press.scale, press.corner);
  };

  const onPointerUp = (e: PointerEvent): void => {
    if (!press || e.pointerId !== press.pointerId) return;
    press = null;
    delete node.dataset['resizing'];
    if (size) setSize(options.id, size);
  };

  const reset = (): void => {
    resizeTo(null, scaleOf());
    setSize(options.id, null);
  };

  const onKeyDown = (e: KeyboardEvent): void => {
    if (!gripOf(e.target)) return;
    if (e.key === 'Home') {
      e.preventDefault();
      e.stopPropagation();
      reset();
      return;
    }
    const step = e.shiftKey ? STEP_FAR : STEP;
    // The arrows move the grip: with the grip on the left, left makes the panel wider.
    const wider = fromLeft() ? -step : step;
    const changes: Record<string, [number, number]> = {
      ArrowLeft: [-wider, 0],
      ArrowRight: [wider, 0],
      ...(widthOnly() ? {} : { ArrowUp: [0, -step], ArrowDown: [0, step] }),
    };
    const change = changes[e.key];
    if (!change) return;
    // The map pans with the arrow keys too; this press is the grip's.
    e.preventDefault();
    e.stopPropagation();
    const scale = scaleOf();
    const next = clamp(
      { width: node.offsetWidth + change[0], height: node.offsetHeight + change[1] },
      scale,
    );
    resizeTo(next, scale);
    setSize(options.id, next);
  };

  const onDoubleClick = (e: MouseEvent): void => {
    if (!gripOf(e.target)) return;
    e.preventDefault();
    reset();
  };

  /** A panel that scrolls carries its grip along, so the grip stays in the visible corner. */
  const onScroll = (): void => {
    for (const grip of node.querySelectorAll<HTMLElement>(GRIP))
      if (grip.parentElement?.closest('[data-resizable]') === node)
        grip.style.translate =
          node.scrollLeft === 0 && node.scrollTop === 0
            ? ''
            : `${node.scrollLeft}px ${node.scrollTop}px`;
  };

  node.addEventListener('scroll', onScroll, { passive: true });
  node.addEventListener('pointerdown', onPointerDown);
  node.addEventListener('pointermove', onPointerMove);
  node.addEventListener('pointerup', onPointerUp);
  node.addEventListener('pointercancel', onPointerUp);
  node.addEventListener('lostpointercapture', onPointerUp);
  node.addEventListener('keydown', onKeyDown);
  node.addEventListener('dblclick', onDoubleClick);
  // Follows the saved layout, so "Reset panel positions and sizes" resizes open panels at once.
  const unsubscribe = layout.subscribe((value) => {
    if (press) return;
    const saved = value.sizes[options.id] ?? null;
    if (saved?.width !== size?.width || saved?.height !== size?.height) apply(saved);
  });
  apply(layout.get().sizes[options.id] ?? null);

  return {
    update(next) {
      options = next;
      apply(layout.get().sizes[options.id] ?? null);
    },
    destroy() {
      unsubscribe();
      delete node.dataset['resizable'];
      node.removeEventListener('scroll', onScroll);
      node.removeEventListener('pointerdown', onPointerDown);
      node.removeEventListener('pointermove', onPointerMove);
      node.removeEventListener('pointerup', onPointerUp);
      node.removeEventListener('pointercancel', onPointerUp);
      node.removeEventListener('lostpointercapture', onPointerUp);
      node.removeEventListener('keydown', onKeyDown);
      node.removeEventListener('dblclick', onDoubleClick);
    },
  };
};
