/**
 * A Svelte action that names an item in a tooltip as soon as the pointer rests on it, or when it
 * takes keyboard focus. It replaces the browser's `title` tooltip, which is slow to appear,
 * cannot be styled to the theme and never shows on keyboard focus.
 *
 * The text should start with what the item is ("Pause (Space)", "Population: residents of every
 * home"). It is also given to assistive technology as the item's description.
 *
 * One tooltip element is shared by every item. It can be dismissed with Escape and stays until
 * the pointer or focus leaves (WCAG 1.4.13). Like the browser's own tooltip it lets the pointer
 * through, so it never blocks the item next to the one it names (the top bar wraps onto two rows
 * on narrower screens).
 */

const SHOW_DELAY_MS = 150;
const HIDE_DELAY_MS = 120;
const GAP_PX = 8;
const MARGIN_PX = 8;

let bubble: HTMLDivElement | null = null;
let owner: HTMLElement | null = null;
let showTimer: ReturnType<typeof setTimeout> | undefined;
let hideTimer: ReturnType<typeof setTimeout> | undefined;
let listening = false;

function ensureBubble(): HTMLDivElement {
  if (bubble?.isConnected) return bubble;
  bubble = document.createElement('div');
  bubble.className = 'ui-tooltip';
  bubble.setAttribute('role', 'tooltip');
  bubble.setAttribute('data-testid', 'tooltip');
  bubble.hidden = true;
  document.body.append(bubble);
  if (!listening) {
    listening = true;
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && owner) hide();
    });
  }
  return bubble;
}

function uiScale(): number {
  const value = parseFloat(
    getComputedStyle(document.documentElement).getPropertyValue('--ui-scale'),
  );
  return Number.isFinite(value) && value > 0 ? value : 1;
}

/** Below items in the top half of the window, above those in the bottom half; kept inside it. */
function place(node: HTMLElement, el: HTMLDivElement): void {
  const scale = uiScale();
  const target = node.getBoundingClientRect();
  const tip = el.getBoundingClientRect();
  const width = window.innerWidth;
  const height = window.innerHeight;
  let left = target.left + target.width / 2 - tip.width / 2;
  left = Math.max(MARGIN_PX, Math.min(left, width - tip.width - MARGIN_PX));
  const below = target.top + target.height / 2 < height / 2;
  let top = below ? target.bottom + GAP_PX : target.top - GAP_PX - tip.height;
  if (below && top + tip.height > height - MARGIN_PX) top = target.top - GAP_PX - tip.height;
  top = Math.max(MARGIN_PX, top);
  // The bubble is zoomed with the interface size, so its offsets are in zoomed pixels.
  el.style.left = `${left / scale}px`;
  el.style.top = `${top / scale}px`;
}

function show(node: HTMLElement, text: string): void {
  clearTimeout(showTimer);
  clearTimeout(hideTimer);
  const el = ensureBubble();
  owner = node;
  el.textContent = text;
  el.hidden = false;
  place(node, el);
}

function hide(): void {
  clearTimeout(showTimer);
  clearTimeout(hideTimer);
  owner = null;
  if (bubble) bubble.hidden = true;
}

function scheduleHide(): void {
  clearTimeout(hideTimer);
  hideTimer = setTimeout(hide, HIDE_DELAY_MS);
}

export function tooltip(node: HTMLElement, text: string) {
  let current = text;
  node.setAttribute('aria-description', current);

  const onPointerEnter = (event: PointerEvent): void => {
    if (event.pointerType === 'touch') return;
    clearTimeout(showTimer);
    clearTimeout(hideTimer);
    // Moving straight from one item to the next swaps the text without waiting.
    if (owner && bubble && !bubble.hidden) show(node, current);
    else showTimer = setTimeout(() => show(node, current), SHOW_DELAY_MS);
  };
  const onLeave = (): void => {
    clearTimeout(showTimer);
    if (owner === node) scheduleHide();
  };
  const onFocusIn = (): void => {
    if (node.matches(':focus-visible') || node.querySelector(':focus-visible')) show(node, current);
  };
  const onPointerDown = (): void => {
    if (owner === node) hide();
  };

  node.addEventListener('pointerenter', onPointerEnter);
  node.addEventListener('pointerleave', onLeave);
  node.addEventListener('focusin', onFocusIn);
  node.addEventListener('focusout', onLeave);
  node.addEventListener('pointerdown', onPointerDown);

  return {
    update(next: string): void {
      current = next;
      node.setAttribute('aria-description', current);
      if (owner === node && bubble) {
        bubble.textContent = current;
        place(node, bubble);
      }
    },
    destroy(): void {
      node.removeEventListener('pointerenter', onPointerEnter);
      node.removeEventListener('pointerleave', onLeave);
      node.removeEventListener('focusin', onFocusIn);
      node.removeEventListener('focusout', onLeave);
      node.removeEventListener('pointerdown', onPointerDown);
      if (owner === node) hide();
    },
  };
}
