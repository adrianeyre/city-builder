<script lang="ts">
  import { getGame } from './context';
  import ExploreTouch from './ExploreTouch.svelte';
  import Icon from './Icon.svelte';
  import { SIREN_TONE_NAMES } from '../explore/beacons';
  import { flightKeys, flightKeysTitle } from '../explore/flightKeys';
  import { loadSpeedUnit, saveSpeedUnit, showSpeed, unitLabel, type SpeedUnit } from './speedUnit';

  /**
   * Explore's HUD (ADR-0014): the loading screen, then a light frame round the 3D view: the way
   * back to the map, what the Explorer can do next ("E: get in"), the speed when driving, the
   * branch picked at the next points on a train, the horn and (in an emergency vehicle) the blue lights
   * and siren, and how to look round. The map's own HUD is
   * hidden meanwhile. On a touch screen (or once the view is touched) the touch controls show,
   * and the keyboard hints step back. The speed is shown in km/h or mph: click it to switch.
   * Flying a plane or helicopter, a card lists the keys that fly it.
   */
  const game = getGame();
  const gameStore = game.store;
  const ui = $derived($gameStore.explore!);
  let helpOpen = $state(false);
  let unit = $state<SpeedUnit>(loadSpeedUnit());

  /** Touch controls: on touch-first devices, and from the first touch on any other. */
  let touchMode = $state(
    typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(pointer: coarse)').matches,
  );
  $effect(() => {
    const onDown = (e: PointerEvent): void => {
      if (e.pointerType === 'touch') touchMode = true;
    };
    window.addEventListener('pointerdown', onDown, true);
    return () => window.removeEventListener('pointerdown', onDown, true);
  });

  function toggleUnit(): void {
    unit = unit === 'kmh' ? 'mph' : 'kmh';
    saveSpeedUnit(unit);
  }

  // "E: get in", perhaps after a note ("“Hello!” · E: chat"): the key, what it does, and the note.
  const promptParts = $derived.by(() => {
    const parts = (ui.prompt ?? '').split(' · ');
    const last = parts[parts.length - 1] ?? '';
    const m = /^([A-Z]): (.*)$/.exec(last);
    return m
      ? { note: parts.slice(0, -1).join(' · '), key: m[1]!, text: m[2]! }
      : { note: parts.join(' · '), key: '', text: '' };
  });
  /** What the Explorer is doing when not on foot, in the Run button's place. */
  const MODE_NAMES: Readonly<Record<string, string>> = {
    walking: 'Walking',
    driving: 'Driving',
    flying: 'Flying',
    train: 'On a train',
    ride: 'On a ride',
  };
  const branchText = $derived(
    ui.branch === -1 ? 'Left branch' : ui.branch === 1 ? 'Right branch' : 'Straight on',
  );
</script>

<div
  class="explore-hud"
  class:touch-mode={touchMode}
  data-testid="explore-hud"
  data-phase={ui.phase}
  data-mode={ui.mode}
  data-touch={touchMode ? 'true' : 'false'}
>
  {#if ui.phase === 'loading'}
    <div class="loading panel" role="status" aria-live="polite">
      <span class="mark" aria-hidden="true"><Icon name="explorer" size={28} /></span>
      <h2>{ui.message}…</h2>
      <div
        class="bar"
        role="progressbar"
        aria-label="Loading the 3D city"
        aria-valuemin="0"
        aria-valuemax="100"
        aria-valuenow={Math.round(ui.progress * 100)}
      >
        <span style:inline-size={`${Math.round(ui.progress * 100)}%`}></span>
      </div>
      <p class="muted">The city is paused while you explore. Nothing you do here changes it.</p>
      <button type="button" onclick={() => game.exitExplore()} data-testid="explore-cancel">
        Back to the map
      </button>
    </div>
  {:else if ui.phase === 'failed'}
    <div class="loading panel" role="alert">
      <h2>Explore is not available</h2>
      <p>{ui.message}</p>
      <button type="button" onclick={() => game.exitExplore()} data-testid="explore-exit">
        Back to the map
      </button>
    </div>
  {:else}
    {#if touchMode}
      <ExploreTouch />
    {/if}
    <div class="top-left">
      <button
        type="button"
        class="panel chip back"
        onclick={() => game.exitExplore()}
        data-testid="explore-exit"
      >
        <Icon name="map" />
        <span>Back to the map</span>
        <kbd>Esc</kbd>
      </button>
    </div>

    <div class="top-right">
      <button
        type="button"
        class="panel chip"
        onclick={() => game.openExplorerPanel()}
        data-testid="explore-dress"
      >
        <Icon name="top" />
        <span>Explorer</span>
        <kbd>O</kbd>
      </button>
      <span class="panel chip static" data-testid="explore-camera">
        <span>{ui.camera === 'third' ? 'Third person' : 'First person'}</span>
        <kbd>V</kbd>
      </span>
      {#if ui.mode === 'walking'}
        <button
          type="button"
          class="panel chip run"
          aria-pressed={ui.running}
          onclick={() => game.toggleExploreRun()}
          data-testid="explore-run"
        >
          <Icon name="run" />
          <span>{ui.running ? 'Running' : 'Walking'}</span>
          <kbd>R</kbd>
        </button>
      {:else}
        <!-- The same width as the Run button, so the row never changes length. -->
        <span class="panel chip run static" data-testid="explore-moving">
          <Icon name="run" />
          <span>{MODE_NAMES[ui.mode]}</span>
        </span>
      {/if}
      <button
        type="button"
        class="panel chip"
        aria-expanded={helpOpen}
        aria-controls="explore-help"
        onclick={() => (helpOpen = !helpOpen)}
      >
        Controls
      </button>
    </div>

    {#if helpOpen}
      <div class="help panel" id="explore-help" data-testid="explore-help">
        <h2>Controls</h2>
        <dl>
          <dt>Walk</dt>
          <dd>
            <kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd>, hold <kbd>Shift</kbd> to run or
            <kbd>R</kbd> to keep running
          </dd>
          <dt>Look round</dt>
          <dd>Mouse (click the view first), or <kbd>←</kbd> <kbd>→</kbd></dd>
          <dt>Camera</dt>
          <dd><kbd>V</kbd> first or third person, wheel to zoom</dd>
          <dt>Vehicles</dt>
          <dd>
            <kbd>E</kbd> get in and out, <kbd>W</kbd>/<kbd>S</kbd> drive and brake, <kbd>Space</kbd> handbrake
          </dd>
          <dt>Horn</dt>
          <dd>
            Hold <kbd>H</kbd> in any vehicle or train; in a tank <kbd>H</kbd> fires the gun, which turns
            to where you look
          </dd>
          <dt>Blue lights</dt>
          <dd>
            <kbd>L</kbd> blue lights on and off; <kbd>N</kbd> steps the siren through wail, yelp, two-tone,
            phaser and rumbler, then off
          </dd>
          <dt>Planes</dt>
          <dd>
            <kbd>E</kbd> beside one at the airport; <kbd>W</kbd>/<kbd>S</kbd> throttle up and down,
            <kbd>↑</kbd>/<kbd>↓</kbd> nose up and down, <kbd>A</kbd>/<kbd>D</kbd> bank (steer on the
            ground), <kbd>Space</kbd> wheel brakes. Take off at speed with the nose up; land gently.
          </dd>
          <dt>Helicopters</dt>
          <dd>
            <kbd>E</kbd> beside one on its pad, or beside a Police headquarters or Hospital to go up
            to the one on its roof; <kbd>↑</kbd>/<kbd>↓</kbd> climb and descend once the rotor is up
            to speed, <kbd>W</kbd>/<kbd>S</kbd> fly forwards and back,
            <kbd>A</kbd>/<kbd>D</kbd> turn
          </dd>
          <dt>Trains</dt>
          <dd><kbd>Q</kbd>/<kbd>Z</kbd> left or right at the next points</dd>
          <dt>Rides</dt>
          <dd>
            <kbd>E</kbd> at an observation wheel's platform, or a funfair's carousel, roller
            coaster, drop tower or helter-skelter, to go on it; look round as it carries you, and
            <kbd>E</kbd> to get off when it stops (if the coaster's train is out, wait on the platform
            for it)
          </dd>
          <dt>Swim</dt>
          <dd>
            Walk into a pool to swim, <kbd>Shift</kbd> to swim fast; <kbd>E</kbd> to get into or out of
            a rubber ring
          </dd>
          <dt>Horses</dt>
          <dd>
            <kbd>E</kbd> by a horse to ride it, <kbd>Shift</kbd> to gallop, <kbd>E</kbd> to get off
          </dd>
          <dt>Shows</dt>
          <dd>
            Walk into the circus or the football stadium, climb the stands and <kbd>E</kbd> by a free
            seat to sit and watch
          </dd>
          <dt>Ice rink</dt>
          <dd>
            Walk onto the ice to skate: push off with the move keys, let go to glide, push back to
            stop
          </dd>
          <dt>Skate park</dt>
          <dd>
            <kbd>E</kbd> by a skateboard, scooter or rollerskates to take them; push off with the
            move keys, let go to roll on, push back to brake, <kbd>E</kbd> to put them down
          </dd>
          <dt>Gates</dt>
          <dd><kbd>E</kbd> at the dog park's inner gate to open or shut it</dd>
          <dt>Explorer</dt>
          <dd><kbd>O</kbd> choose the Figure and Outfit</dd>
          <dt>Back</dt>
          <dd><kbd>Esc</kbd> (twice when the mouse is captured)</dd>
          <dt>Gamepad</dt>
          <dd>
            Sticks move and look (click the left to keep running), triggers drive (or work a plane's
            throttle and a helicopter's climb), A gets in, Y camera, click the right stick for the
            horn, d-pad up and down for an emergency vehicle's lights and siren, Back returns
          </dd>
          <dt>Touch</dt>
          <dd>
            Left thumb moves or drives, drag on the right to look; buttons get in, run, switch the
            camera, brake, sound the horn and switch an emergency vehicle's lights and siren
          </dd>
        </dl>
      </div>
    {/if}

    {#if ui.camera === 'first' && ui.mode === 'walking'}
      <span class="crosshair" aria-hidden="true"></span>
    {/if}

    {#if !ui.pointerLocked && (ui.mode === 'walking' || ui.mode === 'ride') && !touchMode}
      <button type="button" class="look panel" onclick={() => game.captureExplorePointer()}>
        Click to look round with the mouse
      </button>
    {/if}

    <div class="bottom" aria-live="polite">
      {#if ui.prompt && !touchMode}
        <span class="panel prompt" data-testid="explore-prompt">
          {#if promptParts.note}<span class="note">{promptParts.note}</span>{/if}
          {#if promptParts.key}<kbd>{promptParts.key}</kbd>
            {promptParts.text}{/if}
        </span>
      {/if}
    </div>

    {#if ui.place && !touchMode && !(ui.mode === 'flying' && ui.aircraft)}
      <div class="place panel" data-testid="explore-place" aria-live="polite">
        <span class="label">You are at</span>
        <strong>{ui.place}</strong>
      </div>
    {/if}

    {#if ui.mode === 'flying' && ui.aircraft && !touchMode}
      <section
        class="flight-keys panel"
        data-testid="explore-flight-keys"
        data-aircraft={ui.aircraft}
        aria-label={flightKeysTitle(ui.aircraft, ui.craft)}
      >
        <h2>{flightKeysTitle(ui.aircraft, ui.craft)}</h2>
        <dl>
          {#each flightKeys(ui.aircraft, ui.craft) as row (row.action)}
            <dt>
              {#each row.keys as key (key)}<kbd>{key}</kbd>{/each}
            </dt>
            <dd>{row.action}</dd>
          {/each}
        </dl>
      </section>
    {/if}

    {#if ui.mode !== 'walking' && ui.mode !== 'ride'}
      <div class="gauge panel" data-testid="explore-speed">
        <button
          type="button"
          class="speed-toggle"
          onclick={toggleUnit}
          data-testid="explore-speed-unit"
          aria-label={`${showSpeed(ui.speedKmh, unit)} ${unitLabel(unit)}: show in ${unit === 'kmh' ? 'miles' : 'kilometres'} an hour`}
          title={`Show in ${unit === 'kmh' ? 'mph' : 'km/h'}`}
        >
          <span class="speed">{showSpeed(ui.speedKmh, unit)}</span>
          <span class="unit">{unitLabel(unit)}</span>
        </button>
        {#if ui.mode === 'train'}
          <span class="branch" data-testid="explore-branch">
            Next points: <strong>{branchText}</strong> <kbd>Q</kbd>/<kbd>Z</kbd>
          </span>
        {/if}
        {#if ui.mode === 'flying'}
          <span class="flight" data-testid="explore-altitude">
            <span class="label">Altitude</span>
            <strong>
              {unit === 'kmh' ? `${ui.altitude} m` : `${Math.round(ui.altitude * 3.28084)} ft`}
            </strong>
          </span>
          {#if ui.aircraft === 'plane'}
            <span class="flight" data-testid="explore-throttle">
              <span class="label">Throttle</span>
              <span class="bar" aria-hidden="true">
                <span style:width={`${Math.round(ui.throttle * 100)}%`}></span>
              </span>
              <strong>{Math.round(ui.throttle * 100)}%</strong>
            </span>
          {/if}
          <span class="branch" data-testid="explore-airborne">
            {ui.airborne ? 'Flying' : 'On the ground'}
          </span>
        {:else if !touchMode}
          <span class="branch" data-testid="explore-horn">
            {ui.gun ? 'Fire' : 'Horn'} <kbd>H</kbd>
          </span>
        {/if}
        {#if ui.mode === 'driving' && ui.lightBar}
          <div class="beacons" role="group" aria-label="Blue lights and siren">
            <button
              type="button"
              class="beacon"
              aria-pressed={ui.lights}
              onclick={() => game.toggleExploreBeacon('lights')}
              data-testid="explore-lights"
            >
              <Icon name="beacon" />
              <span>Lights</span>
              <kbd>L</kbd>
            </button>
            <button
              type="button"
              class="beacon"
              aria-pressed={ui.siren}
              onclick={() => game.toggleExploreBeacon('siren')}
              data-testid="explore-siren"
            >
              <Icon name="siren" />
              <span data-testid="explore-siren-tone">
                {ui.sirenTone ? `Siren: ${SIREN_TONE_NAMES[ui.sirenTone]}` : 'Siren'}
              </span>
              <kbd>N</kbd>
            </button>
          </div>
        {/if}
      </div>
    {/if}
  {/if}
</div>

<style>
  .explore-hud {
    position: absolute;
    inset: 0;
    pointer-events: none;
    font-size: 14px;
  }
  .explore-hud > * {
    pointer-events: auto;
  }
  .loading {
    position: absolute;
    inset: 50% auto auto 50%;
    transform: translate(-50%, -50%);
    display: grid;
    justify-items: center;
    gap: 14px;
    inline-size: min(26rem, calc(100vw - 32px));
    padding: 28px 28px 22px;
    text-align: center;
  }
  .loading h2 {
    margin: 0;
    font-size: 1.25rem;
  }
  .mark {
    display: inline-grid;
    place-items: center;
    inline-size: 52px;
    block-size: 52px;
    border-radius: 50%;
    background: var(--tint-info);
    color: var(--accent);
  }
  .bar {
    inline-size: 100%;
    block-size: 8px;
    border-radius: 999px;
    background: var(--track);
    overflow: hidden;
  }
  .bar span {
    display: block;
    block-size: 100%;
    background: var(--accent);
    border-radius: inherit;
  }
  @media (prefers-reduced-motion: no-preference) {
    .bar span {
      transition: inline-size 200ms ease-out;
    }
  }
  .muted {
    margin: 0;
    color: var(--text-muted);
  }
  .loading button {
    min-block-size: 40px;
    padding: 0 18px;
  }
  .top-left,
  .top-right {
    position: absolute;
    top: 12px;
    display: flex;
    gap: 8px;
  }
  .top-left {
    left: 12px;
  }
  .top-right {
    right: 12px;
  }
  .chip {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-block-size: 40px;
    padding: 0 12px;
    font: inherit;
    font-weight: 600;
    color: var(--text);
  }
  .chip.static {
    font-weight: 500;
  }
  /* Fixed widths, so the row stays the same length whatever the chips say. */
  [data-testid='explore-camera'] {
    justify-content: center;
    min-inline-size: 9.5rem;
  }
  .run {
    justify-content: flex-start;
    min-inline-size: 8.25rem;
  }
  /* Where the Explorer is: a card of one size in the bottom-right corner. */
  .place {
    position: absolute;
    right: 16px;
    bottom: 16px;
    display: grid;
    gap: 2px;
    inline-size: 15rem;
    padding: 10px 16px;
  }
  .place .label {
    color: var(--text-muted);
    font-size: 12px;
    font-weight: 600;
  }
  .place strong {
    overflow: hidden;
    color: var(--text);
    font-size: 15px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  @media (max-width: 700px) {
    .place {
      display: none;
    }
  }
  .back {
    padding-inline-start: 10px;
  }
  kbd {
    display: inline-grid;
    place-items: center;
    min-inline-size: 1.7em;
    padding: 1px 6px;
    border: 1px solid var(--panel-border-strong);
    border-block-end-width: 2px;
    border-radius: 5px;
    background: var(--surface-raised);
    font:
      600 12px/1.4 ui-monospace,
      'SF Mono',
      Menlo,
      monospace;
    color: var(--text);
  }
  .help {
    position: absolute;
    top: 64px;
    right: 12px;
    inline-size: min(24rem, calc(100vw - 24px));
    padding: 14px 18px;
  }
  .help h2 {
    margin: 0 0 8px;
    font-size: 1rem;
  }
  .help dl {
    display: grid;
    grid-template-columns: max-content 1fr;
    gap: 8px 14px;
    margin: 0;
  }
  .help dt {
    font-weight: 600;
  }
  .help dd {
    margin: 0;
    color: var(--text-muted);
  }
  .crosshair {
    position: absolute;
    left: 50%;
    top: 50%;
    inline-size: 6px;
    block-size: 6px;
    margin: -3px 0 0 -3px;
    border-radius: 50%;
    background: rgb(255 255 255 / 0.9);
    box-shadow: 0 0 0 1.5px rgb(0 0 0 / 0.45);
    pointer-events: none;
  }
  .look {
    position: absolute;
    left: 50%;
    top: 22%;
    transform: translateX(-50%);
    padding: 10px 16px;
    font: inherit;
    font-weight: 600;
    color: var(--text);
    cursor: pointer;
  }
  .bottom {
    position: absolute;
    left: 50%;
    bottom: 32px;
    transform: translateX(-50%);
    pointer-events: none;
  }
  .prompt {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    padding: 10px 16px;
    font-size: 15px;
    font-weight: 600;
    color: var(--text);
  }

  /* What someone said, or where the Explorer is, before the key to press. */
  .prompt .note {
    font-weight: 500;
  }
  .gauge {
    position: absolute;
    left: 16px;
    bottom: 16px;
    display: grid;
    grid-template-columns: auto auto;
    align-items: baseline;
    gap: 2px 8px;
    padding: 10px 16px;
  }
  .flight-keys {
    position: absolute;
    right: 16px;
    bottom: 16px;
    inline-size: min(19rem, calc(100vw - 32px));
    padding: 12px 16px;
  }
  .flight-keys h2 {
    margin: 0 0 8px;
    font-size: 0.95rem;
  }
  .flight-keys dl {
    display: grid;
    grid-template-columns: max-content 1fr;
    gap: 6px 12px;
    align-items: center;
    margin: 0;
  }
  .flight-keys dt {
    display: flex;
    gap: 4px;
  }
  .flight-keys dd {
    margin: 0;
    color: var(--text-muted);
  }
  /* On a narrower screen the card would sit on the prompt: the Controls list still has it. */
  @media (max-width: 900px) {
    .flight-keys {
      display: none;
    }
  }
  .speed-toggle {
    grid-column: 1 / -1;
    display: inline-flex;
    align-items: baseline;
    gap: 8px;
    padding: 0;
    border: 0;
    background: none;
    font: inherit;
    color: inherit;
    cursor: pointer;
    border-radius: 6px;
  }
  .speed-toggle:hover .unit {
    color: var(--text);
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  .run[aria-pressed='true'] {
    background: var(--accent);
    color: var(--on-accent, #fff);
    border-color: transparent;
  }
  .run[aria-pressed='true'] kbd {
    color: var(--text);
  }
  /* Touch: the speed moves to the top middle, clear of the move stick, and key hints step back. */
  .touch-mode .gauge {
    left: 50%;
    bottom: auto;
    top: calc(64px + env(safe-area-inset-top));
    transform: translateX(-50%);
  }
  .touch-mode kbd {
    display: none;
  }
  .touch-mode .top-left {
    left: calc(12px + env(safe-area-inset-left));
    top: calc(12px + env(safe-area-inset-top));
  }
  .touch-mode .top-right {
    right: calc(12px + env(safe-area-inset-right));
    top: calc(12px + env(safe-area-inset-top));
    flex-wrap: wrap;
    justify-content: flex-end;
  }
  .touch-mode .chip.static,
  .touch-mode .run {
    display: none;
  }
  .speed {
    font-size: 2.2rem;
    font-weight: 700;
    line-height: 1;
    font-variant-numeric: tabular-nums;
    color: var(--text);
  }
  .unit {
    color: var(--text-muted);
    font-weight: 600;
  }
  .branch {
    grid-column: 1 / -1;
    display: flex;
    gap: 6px;
    align-items: center;
    color: var(--text-muted);
  }
  .branch strong {
    color: var(--text);
  }
  .flight {
    grid-column: 1 / -1;
    display: grid;
    grid-template-columns: auto 1fr auto;
    gap: 8px;
    align-items: center;
    color: var(--text-muted);
    font-variant-numeric: tabular-nums;
  }
  .flight strong {
    grid-column: 3;
    color: var(--text);
  }
  .flight .bar {
    width: 64px;
    height: 6px;
    border-radius: 3px;
    background: color-mix(in srgb, var(--text-muted) 25%, transparent);
    overflow: hidden;
  }
  .flight .bar > span {
    display: block;
    height: 100%;
    background: var(--accent, #3b82f6);
    transition: width 0.15s linear;
  }
  .beacons {
    grid-column: 1 / -1;
    display: flex;
    gap: 6px;
    margin-block-start: 6px;
  }
  .beacon {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-block-size: 32px;
    padding: 4px 10px;
    border-radius: 999px;
  }
  .beacon[aria-pressed='true'] {
    background: var(--accent);
    color: var(--on-accent, #fff);
    border-color: transparent;
  }
  .beacon[aria-pressed='true'] kbd {
    color: var(--text);
  }
</style>
