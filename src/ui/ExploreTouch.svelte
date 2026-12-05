<script lang="ts">
  import { getGame } from './context';
  import Icon from './Icon.svelte';
  import { SIREN_TONE_NAMES } from '../explore/beacons';
  import type { TouchHold, TouchTap } from '../explore/input';

  /**
   * Explore's touch controls (#117), a twin-stick layout. Touch anywhere on the left of the screen
   * and a stick appears under the thumb: push it to walk (or to drive: up is the throttle, down
   * the brake, sideways steers). Drag on the right to look round. Buttons, in reach of the right
   * thumb, get in and out (labelled with what it will do), switch the camera, run, hold the
   * handbrake or the horn, switch an emergency vehicle's blue lights and siren, and pick a branch at the
   * points. Every button is at least 48 pixels and the whole
   * layout keeps clear of the screen's safe-area insets.
   */
  const game = getGame();
  const gameStore = game.store;
  const ui = $derived($gameStore.explore!);

  /** How far (CSS pixels) the stick's knob travels from its centre. */
  const RADIUS = 56;

  let stick = $state<{ id: number; cx: number; cy: number; dx: number; dy: number } | null>(null);
  let lookId: number | null = null;
  /** The move zone's top-left on the page, so the stick is drawn inside it. */
  let zoneOrigin = $state({ x: 0, y: 0 });
  /** The look hint fades once the player has looked round. */
  let looked = $state(false);
  let lookLast = { x: 0, y: 0 };

  const pad = () => game.exploreTouch();

  function moveStart(event: PointerEvent): void {
    if (stick) return;
    const el = event.currentTarget as HTMLElement;
    el.setPointerCapture(event.pointerId);
    // The stick appears where the thumb lands, kept wholly on screen.
    const r = el.getBoundingClientRect();
    const cx = Math.min(Math.max(event.clientX, r.left + RADIUS + 8), r.right - RADIUS - 8);
    const cy = Math.min(Math.max(event.clientY, r.top + RADIUS + 8), r.bottom - RADIUS - 8);
    stick = { id: event.pointerId, cx, cy, dx: 0, dy: 0 };
    zoneOrigin = { x: r.left, y: r.top };
    moveTo(event);
    event.preventDefault();
  }

  function moveTo(event: PointerEvent): void {
    if (!stick || event.pointerId !== stick.id) return;
    let dx = event.clientX - stick.cx;
    let dy = event.clientY - stick.cy;
    const len = Math.hypot(dx, dy);
    if (len > RADIUS) {
      dx = (dx / len) * RADIUS;
      dy = (dy / len) * RADIUS;
    }
    stick = { ...stick, dx, dy };
    // A small dead zone in the middle, so resting a thumb does not creep.
    const nx = dx / RADIUS;
    const ny = -dy / RADIUS;
    const mag = Math.hypot(nx, ny);
    const k = mag < 0.12 ? 0 : (mag - 0.12) / (0.88 * mag);
    pad()?.move(nx * k, ny * k);
  }

  function moveEnd(event: PointerEvent): void {
    if (!stick || event.pointerId !== stick.id) return;
    stick = null;
    pad()?.move(0, 0);
  }

  function lookStart(event: PointerEvent): void {
    if (lookId !== null) return;
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    lookId = event.pointerId;
    looked = true;
    lookLast = { x: event.clientX, y: event.clientY };
    event.preventDefault();
  }

  function lookMove(event: PointerEvent): void {
    if (event.pointerId !== lookId) return;
    pad()?.look(event.clientX - lookLast.x, event.clientY - lookLast.y);
    lookLast = { x: event.clientX, y: event.clientY };
  }

  function lookEnd(event: PointerEvent): void {
    if (event.pointerId === lookId) lookId = null;
  }

  /** A held button: down while pressed, let go however the touch ends. */
  function hold(node: HTMLElement, button: TouchHold): { destroy(): void } {
    const down = (e: PointerEvent): void => {
      node.setPointerCapture(e.pointerId);
      node.dataset['held'] = 'true';
      pad()?.hold(button, true);
      e.preventDefault();
    };
    const up = (): void => {
      delete node.dataset['held'];
      pad()?.hold(button, false);
    };
    node.addEventListener('pointerdown', down);
    node.addEventListener('pointerup', up);
    node.addEventListener('pointercancel', up);
    node.addEventListener('lostpointercapture', up);
    return {
      destroy() {
        up();
        node.removeEventListener('pointerdown', down);
        node.removeEventListener('pointerup', up);
        node.removeEventListener('pointercancel', up);
        node.removeEventListener('lostpointercapture', up);
      },
    };
  }

  function tap(button: TouchTap): void {
    pad()?.tap(button);
  }

  /** What the main button does now: the prompt without its key ("Get in"), or nothing. */
  const useLabel = $derived.by(() => {
    if (!ui.prompt) return null;
    const text = ui.prompt.slice(ui.prompt.indexOf(':') + 1).trim();
    return text.charAt(0).toUpperCase() + text.slice(1);
  });

  $effect(() => () => pad()?.release());
</script>

{#snippet small()}
  <button
    type="button"
    class="round"
    onclick={() => tap('camera')}
    data-testid="touch-camera"
    aria-label={ui.camera === 'third' ? 'Switch to first person' : 'Switch to third person'}
  >
    <Icon name="eye" size={22} />
    <span class="label">{ui.camera === 'third' ? '1st' : '3rd'}</span>
  </button>

  {#if ui.mode === 'walking'}
    <button
      type="button"
      class="round"
      aria-pressed={ui.running}
      onclick={() => tap('runLock')}
      data-testid="touch-run"
      aria-label="Run"
    >
      <Icon name="run" size={22} />
      <span class="label">Run</span>
    </button>
  {:else if ui.mode === 'driving'}
    <button
      type="button"
      class="round"
      use:hold={'handbrake'}
      data-testid="touch-handbrake"
      aria-label="Handbrake (hold)"
    >
      <Icon name="handbrake" size={22} />
      <span class="label">Brake</span>
    </button>
    <button
      type="button"
      class="round"
      use:hold={'horn'}
      data-testid="touch-horn"
      aria-label={ui.gun ? 'Fire' : 'Horn (hold)'}
    >
      <Icon name="horn" size={22} />
      <span class="label">{ui.gun ? 'Fire' : 'Horn'}</span>
    </button>
  {:else if ui.mode === 'flying'}
    <button
      type="button"
      class="round"
      use:hold={'up'}
      data-testid="touch-up"
      aria-label={ui.aircraft === 'plane' ? 'More throttle (hold)' : 'Climb (hold)'}
    >
      <Icon name="up" size={22} />
      <span class="label">{ui.aircraft === 'plane' ? 'Faster' : 'Up'}</span>
    </button>
    <button
      type="button"
      class="round"
      use:hold={'down'}
      data-testid="touch-down"
      aria-label={ui.aircraft === 'plane' ? 'Less throttle (hold)' : 'Descend (hold)'}
    >
      <Icon name="down" size={22} />
      <span class="label">{ui.aircraft === 'plane' ? 'Slower' : 'Down'}</span>
    </button>
    {#if ui.aircraft === 'plane' && !ui.airborne}
      <button
        type="button"
        class="round"
        use:hold={'handbrake'}
        data-testid="touch-handbrake"
        aria-label="Wheel brakes (hold)"
      >
        <Icon name="handbrake" size={22} />
        <span class="label">Brake</span>
      </button>
    {/if}
  {:else}
    <button
      type="button"
      class="round"
      use:hold={'branchLeft'}
      data-testid="touch-branch-left"
      aria-label="Left branch at the next points (hold)"
    >
      <Icon name="branchLeft" size={22} />
      <span class="label">Left</span>
    </button>
    <button
      type="button"
      class="round"
      use:hold={'branchRight'}
      data-testid="touch-branch-right"
      aria-label="Right branch at the next points (hold)"
    >
      <Icon name="branchRight" size={22} />
      <span class="label">Right</span>
    </button>
  {/if}
{/snippet}

<div class="touch" data-testid="explore-touch">
  <div
    class="move-zone"
    data-testid="touch-move"
    role="presentation"
    onpointerdown={moveStart}
    onpointermove={moveTo}
    onpointerup={moveEnd}
    onpointercancel={moveEnd}
  >
    <div
      class="stick"
      class:active={stick !== null}
      style:left={stick ? `${stick.cx - zoneOrigin.x}px` : null}
      style:top={stick ? `${stick.cy - zoneOrigin.y}px` : null}
      aria-hidden="true"
    >
      <span class="knob" style:transform={stick ? `translate(${stick.dx}px, ${stick.dy}px)` : null}
      ></span>
    </div>
    <span class="zone-hint" class:gone={stick !== null} aria-hidden="true">
      {ui.mode === 'walking'
        ? 'Move'
        : ui.mode === 'flying'
          ? 'Fly'
          : ui.mode === 'ride'
            ? 'Riding'
            : 'Drive'}
    </span>
  </div>

  <div
    class="look-zone"
    data-testid="touch-look"
    role="presentation"
    onpointerdown={lookStart}
    onpointermove={lookMove}
    onpointerup={lookEnd}
    onpointercancel={lookEnd}
  >
    <span class="zone-hint" class:gone={looked} aria-hidden="true">Drag to look</span>
  </div>

  <div class="buttons" role="group" aria-label="Explore controls">
    {#if ui.mode === 'driving' && ui.lightBar}
      <!-- An emergency vehicle's switches, in a column of their own. -->
      <div class="small">
        <button
          type="button"
          class="round"
          aria-pressed={ui.lights}
          onclick={() => tap('lights')}
          data-testid="touch-lights"
          aria-label="Blue lights"
        >
          <Icon name="beacon" size={22} />
          <span class="label">Lights</span>
        </button>
        <button
          type="button"
          class="round"
          aria-pressed={ui.siren}
          onclick={() => tap('siren')}
          data-testid="touch-siren"
          aria-label={ui.sirenTone ? `Siren: ${SIREN_TONE_NAMES[ui.sirenTone]}` : 'Siren'}
        >
          <Icon name="siren" size={22} />
          <span class="label">{ui.sirenTone ? SIREN_TONE_NAMES[ui.sirenTone] : 'Siren'}</span>
        </button>
      </div>
    {/if}
    <div class="small">
      <!-- The smaller buttons, stacked beside the main one. -->
      {@render small()}
    </div>
    <button
      type="button"
      class="round main"
      disabled={!useLabel}
      onclick={() => tap('use')}
      data-testid="touch-use"
      aria-label={useLabel ?? 'Get in or out (nothing in reach)'}
    >
      <Icon name={ui.mode === 'walking' ? 'enter' : 'explorer'} size={26} />
      <span class="label">{useLabel ?? 'Get in'}</span>
    </button>
  </div>
</div>

<style>
  .touch {
    position: absolute;
    inset: 0;
    pointer-events: none;
    user-select: none;
    -webkit-user-select: none;
    -webkit-touch-callout: none;
  }
  .move-zone,
  .look-zone {
    position: absolute;
    top: calc(68px + env(safe-area-inset-top));
    bottom: 0;
    pointer-events: auto;
    touch-action: none;
  }
  .move-zone {
    left: 0;
    width: 46%;
  }
  .look-zone {
    right: 0;
    width: 54%;
  }
  .zone-hint {
    position: absolute;
    bottom: calc(18px + env(safe-area-inset-bottom));
    font-size: 12px;
    font-weight: 600;
    letter-spacing: 0.02em;
    color: rgb(255 255 255 / 0.85);
    text-shadow: 0 1px 2px rgb(0 0 0 / 0.5);
    pointer-events: none;
  }
  .move-zone .zone-hint {
    left: calc(28px + 66px + env(safe-area-inset-left));
    transform: translateX(-50%);
  }
  .look-zone .zone-hint {
    /* Above the buttons, in the open part of the zone. */
    bottom: auto;
    top: 38%;
    left: 50%;
    transform: translateX(-50%);
    padding: 6px 12px;
    border-radius: 999px;
    background: rgb(22 30 40 / 0.4);
    text-shadow: none;
  }
  .zone-hint.gone {
    opacity: 0;
  }

  .stick {
    position: absolute;
    left: calc(28px + 66px + env(safe-area-inset-left));
    top: calc(100% - 40px - 66px - env(safe-area-inset-bottom));
    width: 132px;
    height: 132px;
    margin: -66px 0 0 -66px;
    border-radius: 50%;
    background: radial-gradient(circle, rgb(255 255 255 / 0.1) 0 55%, rgb(255 255 255 / 0.2) 100%);
    border: 2px solid rgb(255 255 255 / 0.55);
    box-shadow:
      0 2px 12px rgb(0 0 0 / 0.25),
      inset 0 0 0 1px rgb(0 0 0 / 0.12);
    backdrop-filter: blur(3px);
    opacity: 0.7;
    pointer-events: none;
  }
  .stick.active {
    opacity: 1;
  }
  .knob {
    position: absolute;
    left: 50%;
    top: 50%;
    width: 58px;
    height: 58px;
    margin: -29px 0 0 -29px;
    border-radius: 50%;
    background: radial-gradient(circle at 35% 30%, #fff, #dfe6ee 70%);
    box-shadow:
      0 3px 10px rgb(0 0 0 / 0.35),
      inset 0 -2px 0 rgb(0 0 0 / 0.12);
  }

  .buttons {
    position: absolute;
    right: calc(20px + env(safe-area-inset-right));
    bottom: calc(24px + env(safe-area-inset-bottom));
    display: flex;
    align-items: flex-end;
    gap: 14px;
    pointer-events: none;
  }
  .small {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  .round {
    display: grid;
    place-items: center;
    align-content: center;
    gap: 1px;
    width: 60px;
    height: 60px;
    padding: 0;
    border-radius: 50%;
    border: 1px solid rgb(255 255 255 / 0.6);
    background: rgb(22 30 40 / 0.55);
    color: #fff;
    font: inherit;
    font-size: 11px;
    font-weight: 600;
    box-shadow: 0 3px 12px rgb(0 0 0 / 0.3);
    backdrop-filter: blur(6px);
    pointer-events: auto;
    touch-action: none;
    -webkit-tap-highlight-color: transparent;
  }
  .round:active,
  .round:global([data-held]),
  .round[aria-pressed='true'] {
    background: var(--accent);
    border-color: #fff;
  }
  .round:disabled {
    opacity: 0.45;
  }
  .main {
    width: 84px;
    height: 84px;
    font-size: 12px;
    background: rgb(22 30 40 / 0.65);
  }
  .main:not(:disabled) {
    background: var(--accent);
  }
  .label {
    line-height: 1.1;
    max-width: 76px;
    text-align: center;
  }
  @media (prefers-reduced-motion: no-preference) {
    .knob {
      transition: transform 40ms linear;
    }
    .stick {
      transition: opacity 120ms ease-out;
    }
  }
</style>
