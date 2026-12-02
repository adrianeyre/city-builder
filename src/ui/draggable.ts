/**
 * Lets the player move a panel or dialog by dragging it with the mouse (or a finger or pen), and
 * remembers where it was left (see `layout.ts`). The panel keeps its usual place in the CSS and is
 * shifted from there with the `translate` property, so it composes with any `transform` the panel
 * already has, and a reset puts it straight back.
 *
 * A drag starts on the panel's background, its title or its grip: anything a press does something
 * on (buttons, links, form fields) keeps working as before, except a panel that is itself a button
 * (a closed menu's reopen button), which drags by its whole body and still clicks when not dragged.
 * A grip (an element with
 * `data-drag-grip`) also moves the panel from the keyboard: the arrow keys nudge it, and Home puts
 * it back. Settings has a button that puts every panel back, the single-pointer alternative to
 * dragging (WCAG 2.5.7).
 */
import type { Action } from 'svelte/action';
import { clampOffset, layout, setOffset, type Offset } from './layout';

export interface DraggableOptions {
  /** The panel's id in the saved layout; panels sharing an id move together. */
  readonly id: string;
  /** A selector for the part that starts a drag (for example a dialog's header); default all. */
  readonly handle?: string;
  /** While true the panel stays where the CSS puts it and cannot be dragged (a pinned menu). */
  readonly disabled?: boolean;
}

/** Presses on these do something themselves, so they never start a drag. */
const INTERACTIVE =
  'button, a[href], input, select, textarea, label, summary, option, [contenteditable], [role="slider"], [data-no-drag]';
/** Pixels the pointer must travel before a press becomes a drag (so clicks stay clicks). */
const THRESHOLD = 4;
/** Pixels an arrow key moves a panel, and with Shift. */
const NUDGE = 16;
const NUDGE_FAR = 64;

const ZERO: Offset = { x: 0, y: 0 };

export const draggable: Action<HTMLElement, DraggableOptions> = (node, initial) => {
  let options = initial;
  let offset: Offset = layout.get().offsets[options.id] ?? ZERO;
  let press: {
    pointerId: number;
    x: number;
    y: number;
    start: Offset;
    scale: number;
    moving: boolean;
  } | null = null;

  const apply = (next: Offset): void => {
    offset = next;
    // A disabled panel keeps its saved offset, for when it floats again, but is not moved by it.
    node.style.translate =
      options.disabled || (next.x === 0 && next.y === 0) ? '' : `${next.x}px ${next.y}px`;
  };

  /** Client pixels per CSS pixel of the panel (the HUD is zoomed by the interface size). */
  const scaleOf = (): number => {
    const width = node.offsetWidth;
    return width > 0 ? node.getBoundingClientRect().width / width : 1;
  };

  /** `next`, kept on screen (nothing to keep while the panel is hidden). */
  const clamped = (next: Offset): Offset => {
    const rect = node.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) return next;
    const scale = scaleOf();
    const dx = offset.x * scale;
    const dy = offset.y * scale;
    const base = {
      left: rect.left - dx,
      top: rect.top - dy,
      right: rect.right - dx,
      bottom: rect.bottom - dy,
    };
    return clampOffset(next, base, { width: innerWidth, height: innerHeight }, scale);
  };

  const startsDrag = (target: Element): boolean => {
    if (options.disabled || !node.contains(target)) return false;
    if (target.closest('[data-drag-grip]')) return true;
    if (options.handle && !target.closest(options.handle)) return false;
    const interactive = target.closest(INTERACTIVE);
    // A panel that is itself a button (a closed menu's reopen button) is dragged by its whole body;
    // a press without a drag still clicks it.
    return !interactive || interactive === node || !node.contains(interactive);
  };

  const onPointerDown = (e: PointerEvent): void => {
    if (e.button !== 0 || !e.isPrimary || !(e.target instanceof Element)) return;
    if (!startsDrag(e.target)) return;
    // A press on a scroll bar scrolls; the bar sits outside the element's client box.
    const target = e.target as HTMLElement;
    if (
      target.clientWidth > 0 &&
      (e.offsetX > target.clientWidth || e.offsetY > target.clientHeight)
    )
      return;
    press = {
      pointerId: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      start: offset,
      scale: scaleOf(),
      moving: false,
    };
    // Captured at once: a quick flick can leave a thin title bar before the first move arrives.
    node.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: PointerEvent): void => {
    if (!press || e.pointerId !== press.pointerId) return;
    const dx = e.clientX - press.x;
    const dy = e.clientY - press.y;
    if (!press.moving) {
      if (Math.abs(dx) + Math.abs(dy) < THRESHOLD) return;
      press.moving = true;
      node.dataset['dragging'] = '';
    }
    e.preventDefault();
    apply(
      clamped({
        x: Math.round(press.start.x + dx / press.scale),
        y: Math.round(press.start.y + dy / press.scale),
      }),
    );
  };

  const onPointerUp = (e: PointerEvent): void => {
    if (!press || e.pointerId !== press.pointerId) return;
    const moved = press.moving;
    press = null;
    delete node.dataset['dragging'];
    if (node.hasPointerCapture(e.pointerId)) node.releasePointerCapture(e.pointerId);
    if (moved) setOffset(options.id, offset);
  };

  /** A finished drag ends in a click on whatever it started on; that click must do nothing. */
  let swallowClick = false;
  const onPointerUpCapture = (): void => {
    swallowClick = press?.moving ?? false;
  };
  const onClickCapture = (e: MouseEvent): void => {
    if (!swallowClick) return;
    swallowClick = false;
    e.stopPropagation();
    e.preventDefault();
  };

  const onKeyDown = (e: KeyboardEvent): void => {
    if (options.disabled || !(e.target instanceof Element)) return;
    // A grip, or a panel that is itself a button (a closed menu), moves from the keyboard.
    if (e.target !== node && !e.target.closest('[data-drag-grip]')) return;
    const step = e.shiftKey ? NUDGE_FAR : NUDGE;
    const moves: Record<string, Offset> = {
      ArrowLeft: { x: offset.x - step, y: offset.y },
      ArrowRight: { x: offset.x + step, y: offset.y },
      ArrowUp: { x: offset.x, y: offset.y - step },
      ArrowDown: { x: offset.x, y: offset.y + step },
      Home: ZERO,
    };
    const next = moves[e.key];
    if (!next) return;
    // The map pans with the arrow keys too; this press is the panel's.
    e.preventDefault();
    e.stopPropagation();
    apply(e.key === 'Home' ? ZERO : clamped(next));
    setOffset(options.id, offset);
  };

  /** Keeps the panel on screen when the window shrinks or the panel appears or grows. */
  const keepOnScreen = (): void => {
    if (press?.moving || options.disabled) return;
    const next = clamped(offset);
    if (next.x !== offset.x || next.y !== offset.y) apply(next);
  };

  node.addEventListener('pointerdown', onPointerDown);
  node.addEventListener('pointermove', onPointerMove);
  node.addEventListener('pointerup', onPointerUpCapture, true);
  node.addEventListener('pointerup', onPointerUp);
  node.addEventListener('pointercancel', onPointerUp);
  node.addEventListener('lostpointercapture', onPointerUp);
  node.addEventListener('click', onClickCapture, true);
  node.addEventListener('keydown', onKeyDown);
  addEventListener('resize', keepOnScreen);
  const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(keepOnScreen);
  observer?.observe(node);
  // Follows the saved layout, so "Reset panel positions" moves open panels straight back.
  const unsubscribe = layout.subscribe((value) => {
    if (press?.moving || options.disabled) return;
    const saved = value.offsets[options.id] ?? ZERO;
    if (saved.x !== offset.x || saved.y !== offset.y || node.style.translate === '') apply(saved);
  });
  apply(offset);

  return {
    update(next) {
      options = next;
      apply(layout.get().offsets[options.id] ?? ZERO);
    },
    destroy() {
      unsubscribe();
      observer?.disconnect();
      removeEventListener('resize', keepOnScreen);
      node.removeEventListener('pointerdown', onPointerDown);
      node.removeEventListener('pointermove', onPointerMove);
      node.removeEventListener('pointerup', onPointerUpCapture, true);
      node.removeEventListener('pointerup', onPointerUp);
      node.removeEventListener('pointercancel', onPointerUp);
      node.removeEventListener('lostpointercapture', onPointerUp);
      node.removeEventListener('click', onClickCapture, true);
      node.removeEventListener('keydown', onKeyDown);
    },
  };
};
